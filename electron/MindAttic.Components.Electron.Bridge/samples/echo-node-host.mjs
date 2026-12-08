// Joined run of the bridge protocol (M.COMP-T340): a BridgeClient over the in-process Node host (createNodeHost)
// serving the echo contract. One run shows a typed call, a cancelled call, a timeout, a state patch and a
// reconnect that resumes the mirror's paths from their last seq. Run after `npm run build`:
//   node samples/echo-node-host.mjs
// The host's echo.say takes `repeat` seconds, one per repetition, so a call can be cancelled or time out.
// Exits 1 when any step does not behave as PROTOCOL.md says.
import { BridgeClient, BridgeConnection, BridgeError, BridgeEvents, StateMirror } from '@mindattic/electron-bridge';
import { createTypedClient } from '@mindattic/electron-bridge/contract';
import { createNodeHost } from '@mindattic/electron-bridge/node';
import echo from './echo.contract.ts';

const started = Date.now();
const log = (line) => console.log(`[${String(Date.now() - started).padStart(5)} ms] ${line}`);
let failures = 0;
const check = (ok, line) => {
  if (!ok) failures++;
  log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
};
const until = (predicate, timeoutMs = 5_000) =>
  new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const poll = () => (predicate() ? resolve() : Date.now() > deadline ? reject(new Error('gave up waiting')) : setTimeout(poll, 10));
    poll();
  });

// The host: the echo contract's methods, its one state path and its one event.
const host = createNodeHost({ name: 'Echo.NodeHost', version: '1.0.0' });
const aborted = [];
host.setState('echo.history', { count: 0, messages: [] });
host.mapMethod('echo.say', async ({ text, level = 'info', repeat }, { signal }) => {
  for (let i = 0; i < (repeat ?? 0); i++) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 1_000);
      signal.addEventListener('abort', () => (clearTimeout(timer), aborted.push(text), reject(signal.reason)), { once: true });
    });
  }
  const message = { id: `m${host.getState('echo.history').count + 1}`, text, level, sentAt: new Date().toISOString(), ...(repeat ? { repeat } : {}) };
  host.updateState('echo.history', (h) => ({ count: h.count + 1, messages: [...h.messages, message] }));
  host.emit('said', { id: message.id, text });
  return message;
});
host.mapMethod('echo.history.clear', () => {
  const cleared = host.getState('echo.history').count;
  host.setState('echo.history', { count: 0, messages: [] });
  return { cleared };
});
host.mapMethod('echo.stats.get', () => {
  const { messages } = host.getState('echo.history');
  const byLevel = {};
  for (const m of messages) byLevel[m.level] = (byLevel[m.level] ?? 0) + 1;
  return { total: messages.length, byLevel, ratio: messages.length ? (byLevel.info ?? 0) / messages.length : 0, ok: true, version: 1 };
});

// The client: a tap on the host's endpoint logs the protocol frames that prove each step.
const endpoint = host.endpoint();
const shown = /"method":"(session\.hello|\$\/cancel|state\.resume|host\.shuttingDown)"|"replayed"/;
const tapped = async () => {
  const transport = await endpoint();
  const tap = (direction, text) => shown.test(text) && log(`${direction} ${text.length > 150 ? `${text.slice(0, 150)}...` : text}`);
  transport.onMessage((text) => tap('<-', text));
  return { ...transport, send: (text) => (tap('->', text), transport.send(text)) };
};
const client = new BridgeClient({ transport: tapped, client: 'echo-node-host.mjs' });
const mirror = new StateMirror(client);
const events = new BridgeEvents(client);
const connection = new BridgeConnection(client, { mirror, backoff: { initialMs: 200, jitter: 0 } });
const api = createTypedClient(echo, { client: connection, mirror, events });
connection.status.subscribe((status) => log(`connection ${status.state}${status.attempt ? ` (attempt ${status.attempt})` : ''}${status.error ? `: ${status.error.code}` : ''}`));

const patches = [];
client.onNotification((n) => n.method === 'state.patch' && patches.push(n.params));
const said = [];
events.on('said', (payload) => said.push(payload));
let history;
let historyInfo;
api.state('echo.history', (value, info) => {
  history = value;
  historyInfo = info;
});

await connection.start();
check(client.connected, `hello: host ${client.hello.host}, session ${client.hello.sessionId}, epoch ${client.hello.epoch}, capabilities ${[...client.capabilities].join(',')}`);
await until(() => history !== undefined);
log(`snapshot echo.history seq ${historyInfo.seq}: count ${history.count}`);

// 1. A typed call.
const reply = await api.methods['echo.say']({ text: 'hello', level: 'info' });
check(reply.text === 'hello' && reply.level === 'info' && typeof reply.sentAt === 'string', `typed call echo.say -> ${JSON.stringify(reply)}`);
const stats = await api.methods['echo.stats.get']({ since: null });
check(stats.total === 1 && stats.version === 1, `typed call echo.stats.get -> ${JSON.stringify(stats)}`);

// 2. A state patch from that call, and its event.
await until(() => history.count === 1 && said.length === 1);
check(patches.length === 1 && patches[0].ops.length > 0, `state.patch echo.history seq ${patches[0]?.seq} ops ${JSON.stringify(patches[0]?.ops).slice(0, 120)}...; mirror count ${history.count}; event said ${JSON.stringify(said[0])}`);

// 3. A cancelled call: the signal aborts it, $/cancel reaches the host, the handler stops.
const controller = new AbortController();
const cancelled = api.methods['echo.say']({ text: 'cancel me', repeat: 5 }, { signal: controller.signal }).catch((error) => error);
setTimeout(() => controller.abort(), 150);
const cancelError = await cancelled;
await until(() => aborted.includes('cancel me'));
check(cancelError instanceof BridgeError && cancelError.code === 'cancelled', `cancelled call rejected with ${cancelError.code}: ${cancelError.message}; host handler aborted: ${aborted.includes('cancel me')}`);

// 4. A timeout: the call gives up after its timeoutMs and cancels the host's work.
const timedOut = await api.methods['echo.say']({ text: 'too slow', repeat: 3 }, { timeoutMs: 300 }).catch((error) => error);
await until(() => aborted.includes('too slow'));
check(timedOut instanceof BridgeError && timedOut.code === 'timeout', `timed-out call rejected with ${timedOut.code}: ${timedOut.message}; host handler aborted: ${aborted.includes('too slow')}`);
check(history.count === 1, `neither the cancelled nor the timed-out call changed echo.history (count ${history.count})`);

// 5. A reconnect with resume: the host restarts the sessions (1012), changes state while the client is away,
//    and the reconnected client resumes from its last seq and gets the missed patches replayed.
const seqBefore = historyInfo.seq;
host.shutdown('restart', true);
for (const text of ['missed one', 'missed two']) {
  host.updateState('echo.history', (h) => ({ count: h.count + 1, messages: [...h.messages, { id: `m${h.count + 1}`, text, level: 'info', sentAt: new Date().toISOString() }] }));
}
await until(() => connection.status.current.state === 'open' && history.count === 3);
check(
  historyInfo.seq === seqBefore + 2 && history.messages.at(-1).text === 'missed two',
  `resumed echo.history from seq ${seqBefore} to ${historyInfo.seq} by replayed patches; count ${history.count}, last "${history.messages.at(-1).text}"`,
);
const afterResume = await api.methods['echo.say']({ text: 'after resume' });
await until(() => history.count === 4);
check(afterResume.id === 'm4', `typed call after reconnect -> ${afterResume.id} "${afterResume.text}"; mirror count ${history.count}, seq ${historyInfo.seq}`);

connection.stop();
host.shutdown('done');
log(failures ? `${failures} step(s) failed` : 'typed call, cancel, timeout, state patch and reconnect with resume all worked');
process.exitCode = failures ? 1 : 0;

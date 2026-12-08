// Joined run of the .NET Electron host (M.COMP-T356): starts this sample UiHost, waits for its uihost.json, reads
// uihost.json and uihost.token, and drives a BridgeClient over WebSocket with the echo contract: a typed call, a
// state subscription with patches and an event, a dropped connection that resumes from its last seq, then
// host.shutdown and uihost.json disappearing. Build first (dotnet build of this project, npm run build in electron/):
//   node dotnet/samples/MindAttic.Components.Electron.Host.Sample/echo-client.mjs [path to the sample's .dll]
// Exits 1 when any step does not behave as PROTOCOL.md says.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BridgeClient, BridgeConnection, BridgeEvents, StateMirror, webSocketTransport } from '../../../electron/MindAttic.Components.Electron.Bridge/dist/index.js';
import { createTypedClient } from '../../../electron/MindAttic.Components.Electron.Bridge/dist/contract.js';
import echo from '../../../electron/MindAttic.Components.Electron.Bridge/samples/echo.contract.ts';

const appName = 'Echo.Sample';
const folder = join(process.env.LOCALAPPDATA ?? '', 'MindAttic', appName);
const discoveryPath = join(folder, 'uihost.json');
const tokenPath = join(folder, 'uihost.token');
const dll = process.argv[2] ?? fileURLToPath(new URL('./bin/Debug/net10.0/MindAttic.Components.Electron.Host.Sample.dll', import.meta.url));

const started = Date.now();
const log = (line) => console.log(`[${String(Date.now() - started).padStart(5)} ms] ${line}`);
let failures = 0;
const check = (ok, line) => {
  if (!ok) failures++;
  log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
};
const until = (predicate, timeoutMs = 15_000) =>
  new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const poll = () => (predicate() ? resolve() : Date.now() > deadline ? reject(new Error('gave up waiting')) : setTimeout(poll, 20));
    poll();
  });
const readDiscovery = () => {
  try {
    return JSON.parse(readFileSync(discoveryPath, 'utf8'));
  } catch {
    return undefined;
  }
};

log(`uihost.json before start: ${existsSync(discoveryPath) ? 'present' : 'absent'} (${discoveryPath})`);
const host = spawn('dotnet', [dll], { stdio: ['ignore', 'pipe', 'pipe'] });
let exited = false;
const exitedPromise = new Promise((resolve) => host.on('exit', (code) => ((exited = true), resolve(code))));
host.stdout.on('data', (data) => {
  for (const line of String(data).split(/\r?\n/)) if (/Discovery file|Now listening|Application is shutting down/.test(line)) log(`host: ${line.trim()}`);
});
host.stderr.on('data', (data) => log(`host stderr: ${String(data).trim()}`));

try {
  log(`started dotnet ${dll.split(/[\\/]/).pop()} as pid ${host.pid}`);
  await until(() => readDiscovery()?.pid === host.pid);
  const discovery = readDiscovery();
  const token = readFileSync(tokenPath, 'utf8');
  check(true, `uihost.json appeared: ${JSON.stringify(discovery)}`);
  const tokenHash = `sha256:${createHash('sha256').update(token).digest('hex')}`;
  check(tokenHash === discovery.tokenHash, `uihost.token read (${token.length} chars); its sha256 matches uihost.json tokenHash`);

  const url = `ws://127.0.0.1:${discovery.port}${discovery.path}`;
  const shown = /"method":"(state\.resume|host\.shutdown|host\.shuttingDown)"|"replayed"/;
  let current;
  let dropping = false;
  const socket = webSocketTransport(url);
  const tapped = async () => {
    const transport = await socket();
    current = transport;
    const tap = (direction, text) => shown.test(text) && log(`${direction} ${text}`);
    transport.onMessage((text) => tap('<-', text));
    return {
      ...transport,
      send: (text) => (tap('->', text), transport.send(text)),
      onClose: (listener) => transport.onClose((code, reason) => listener(dropping ? 1006 : code, dropping ? 'dropped' : reason)),
    };
  };
  const client = new BridgeClient({ transport: tapped, token, client: 'echo-client.mjs' });
  const mirror = new StateMirror(client);
  const events = new BridgeEvents(client);
  const connection = new BridgeConnection(client, { mirror, backoff: { initialMs: 500, jitter: 0 } });
  const api = createTypedClient(echo, { client: connection, mirror, events });
  connection.status.subscribe((status) => log(`connection ${status.state}${status.attempt ? ` (attempt ${status.attempt})` : ''}${status.error ? `: ${status.error.code}` : ''}`));
  const patches = [];
  client.onNotification((n) => n.method === 'state.patch' && patches.push(n.params));
  const said = [];
  events.on('said', (payload) => said.push(payload));
  let history;
  let historyInfo;

  // Connect.
  await connection.start();
  const hello = client.hello;
  check(client.connected && hello.epoch === discovery.epoch, `connected to ${url}: host ${hello.host} ${hello.hostVersion}, pid ${hello.pid}, session ${hello.sessionId}, epoch ${hello.epoch}, capabilities ${[...client.capabilities].join(',')}`);

  // Subscribe.
  api.state('echo.history', (value, info) => {
    history = value;
    historyInfo = info;
  });
  await until(() => history !== undefined);
  check(history.count === 0, `subscribed echo.history: snapshot seq ${historyInfo.seq}, count ${history.count}`);

  // Call, and get the patch and the event it causes.
  const reply = await api.methods['echo.say']({ text: 'hello from Node', level: 'warning' });
  check(reply.id === 'm1' && reply.level === 'warning', `typed call echo.say -> ${JSON.stringify(reply)}`);
  const stats = await api.methods['echo.stats.get']({ since: null });
  check(stats.total === 1 && stats.byLevel.warning === 1, `typed call echo.stats.get -> ${JSON.stringify(stats)}`);
  await until(() => history.count === 1 && said.length === 1);
  check(patches.length === 1, `state.patch echo.history seq ${patches[0]?.seq} ops ${JSON.stringify(patches[0]?.ops).slice(0, 110)}...; mirror count ${history.count}; event said ${JSON.stringify(said[0])}`);

  // Resume: the socket drops (closed here, reported to the client as 1006 like a lost network), a second client
  // says two messages while this one is away, and on reconnect state.resume replays the missed patches.
  const seqBefore = historyInfo.seq;
  dropping = true;
  current.close(4000, 'dropped by echo-client.mjs');
  await until(() => connection.status.current.state === 'reconnecting');
  dropping = false;
  const other = new BridgeClient({ transport: webSocketTransport(url), token, client: 'echo-client.mjs other' });
  await other.connect();
  for (const text of ['while away 1', 'while away 2']) await other.call('echo.say', { text });
  other.close();
  log(`second client said 2 messages while the first was away`);
  await until(() => connection.status.current.state === 'open' && history.count === 3);
  check(
    historyInfo.seq === seqBefore + 2 && history.messages.at(-1).text === 'while away 2',
    `resumed echo.history from seq ${seqBefore} to ${historyInfo.seq}; count ${history.count}, last "${history.messages.at(-1).text}"`,
  );

  // Shut down: host.shutdown answers, the host stops and removes uihost.json.
  check(existsSync(discoveryPath), `uihost.json present while the host runs`);
  await connection.call('host.shutdown', { reason: 'echo-client done' });
  const code = await Promise.race([exitedPromise, new Promise((resolve) => setTimeout(() => resolve('still running'), 10_000))]);
  check(exited, `host process exited (code ${code})`);
  check(!existsSync(discoveryPath) && !existsSync(tokenPath), `uihost.json and uihost.token gone after shutdown`);
  connection.stop();
} catch (error) {
  failures++;
  log(`FAIL ${error.stack ?? error}`);
} finally {
  if (!exited) {
    host.kill();
    log(`killed host pid ${host.pid}`);
  }
}
log(failures ? `${failures} step(s) failed` : 'connect, call, subscribe, patches, resume, and uihost.json appearing and disappearing all worked');
process.exitCode = failures ? 1 : 0;

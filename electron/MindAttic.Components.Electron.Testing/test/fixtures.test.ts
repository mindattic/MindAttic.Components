// The Bridge's golden fixtures round-trip through FakeHost (protocol/README.md matching rules). Run only when the
// owner asks (golden rule): npm test -w @mindattic/electron-testing, after a build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { applyPatch, BridgeError } from '@mindattic/electron-bridge';
import { FakeHost, type FakeHostOptions } from '../dist/index.js';

const TOKEN = 'FIXTURE_TOKEN_not_a_secret_0123456789abcdef';
const FIXTURES = new URL('../protocol/fixtures/', import.meta.resolve('@mindattic/electron-bridge'));
const VARYING = ['pid', 'sessionId', 'epoch', 'hostVersion'];

type Frame =
  | { from: 'client' | 'server'; message: Record<string, any> }
  | { from: 'client'; raw: string }
  | { from: 'client' | 'server'; close: { code: number; reason: string } };

interface Case {
  readonly options?: FakeHostOptions;
  /** Runs before the driver waits for server frame `index`: the host's own pushes (patches, events). */
  readonly push?: (host: FakeHost, index: number) => void;
}

const items = (...names: string[]) => ({ count: names.length, items: names.map((name, i) => ({ id: `i-${i + 1}`, name })) });

const cases: Record<string, Case> = {
  hello: {},
  'hello-bad-token': {},
  'hello-version-mismatch': {},
  'hello-not-first': {},
  'hello-timeout': { options: { helloTimeoutMs: 100 } },
  'batch-rejected': {},
  'parse-error': {},
  call: { options: { methods: { 'gallery.items.rename': ({ itemId, name }) => ({ itemId, name }) } } },
  'call-error': {
    options: {
      methods: {
        'gallery.items.rename': ({ itemId }: { itemId: string }) => {
          throw new BridgeError('notFound', `There is no item ${itemId}.`, { data: { itemId } });
        },
      },
    },
  },
  'call-unknown-method': {},
  'state-subscribe-unknown-path': { options: { state: { 'gallery.items': items() } } },
  'state-subscribe': {
    options: { state: { 'gallery.items': items() } },
    push: (host, index) => {
      if (index === 5) host.setState('gallery.items', items('One', 'Two'));
      if (index === 6) host.setState('gallery.items', items('First', 'Two'));
    },
  },
  event: {
    push: (host, index) => {
      if (index === 2) host.emit('toast', { level: 'info', message: 'Export finished.' });
      if (index === 3) host.emit('focus', { itemId: 'i-1' });
    },
  },
};

const hosts: FakeHost[] = [];
after(() => Promise.all(hosts.map((host) => host.stop())));

for (const [name, spec] of Object.entries(cases)) {
  test(`fixture ${name} round-trips through FakeHost`, async () => {
    const fixture = JSON.parse(readFileSync(new URL(`${name}.json`, FIXTURES), 'utf8')) as { frames: Frame[] };
    const host = await new FakeHost({ name: 'Gallery.UiHost', token: TOKEN, ...spec.options }).start();
    hosts.push(host);
    if (name === 'state-subscribe') {
      // The fixture's snapshot is at seq 4.
      host.setState('gallery.items', items('Zero'));
      host.setState('gallery.items', items('Zero', 'Zero'));
      host.setState('gallery.items', items('One'));
    }
    await replay(host, fixture.frames, spec.push);
  });
}

async function replay(host: FakeHost, frames: readonly Frame[], push: Case['push']): Promise<void> {
  const socket = new WebSocket(host.url);
  const inbox = new Inbox();
  socket.addEventListener('message', (event) => inbox.put({ message: JSON.parse(String(event.data)) }));
  socket.addEventListener('close', (event) => inbox.put({ close: { code: event.code, reason: event.reason } }));
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const values = new Map<string, unknown>();
  for (const [index, frame] of frames.entries()) {
    if (frame.from === 'client') {
      if ('close' in frame) socket.close(frame.close.code, frame.close.reason);
      else socket.send('raw' in frame ? frame.raw : JSON.stringify(frame.message));
      continue;
    }
    push?.(host, index);
    const actual = await inbox.take();
    if ('close' in frame) {
      assert.equal(actual.close?.code, frame.close.code, `frame ${index}: close code`);
      if (frame.close.code === 4426) assert.deepEqual(JSON.parse(actual.close.reason), JSON.parse(frame.close.reason));
      continue;
    }
    assert.ok(actual.message, `frame ${index}: expected a message, got close ${actual.close?.code}`);
    expectMessage(frame.message as Record<string, any>, actual.message, values, index);
  }
  socket.close();
}

function expectMessage(expected: Record<string, any>, actual: Record<string, any>, values: Map<string, unknown>, index: number): void {
  const at = `frame ${index}`;
  if (expected['error']) {
    assert.equal(actual['id'], expected['id'], at);
    assert.equal(actual['error']?.code, expected['error'].code, `${at}: error code`);
    assert.deepEqual(Object.keys(actual['error']?.data ?? {}).sort(), Object.keys(expected['error'].data ?? {}).sort(), `${at}: error data keys`);
    return;
  }
  if (expected['method'] === 'state.patch') {
    const { path, seq, ops } = expected['params'];
    assert.equal(actual['method'], 'state.patch', at);
    assert.equal(actual['params'].path, path, at);
    assert.equal(actual['params'].seq, seq, at);
    const before = values.get(path);
    const want = applyPatch(before, ops);
    assert.deepEqual(applyPatch(before, actual['params'].ops), want, `${at}: the patch gives the fixture's value`);
    values.set(path, want);
    return;
  }
  const normalized = structuredClone(actual);
  if (expected['result']?.['sessionId'] !== undefined) for (const key of VARYING) normalized['result'][key] = expected['result'][key];
  if (expected['method'] === 'state.snapshot') {
    normalized['params'].epoch = expected['params'].epoch;
    values.set(expected['params'].path, expected['params'].value);
  }
  assert.deepEqual(normalized, expected, at);
}

type Received = { message?: Record<string, any>; close?: { code: number; reason: string } };

class Inbox {
  readonly #items: Received[] = [];
  readonly #waiters: Array<(item: Received) => void> = [];

  put(item: Received): void {
    const waiter = this.#waiters.shift();
    if (waiter) waiter(item);
    else this.#items.push(item);
  }

  take(timeoutMs = 2_000): Promise<Received> {
    const item = this.#items.shift();
    if (item) return Promise.resolve(item);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No frame within ${timeoutMs} ms.`)), timeoutMs);
      this.#waiters.push((next) => {
        clearTimeout(timer);
        resolve(next);
      });
    });
  }
}

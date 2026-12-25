---
layer: contract
status: living
ticket: M.COMP-T323
---
# MindAttic.Components.Electron — Bridge protocol

The wire protocol between `@mindattic/electron-bridge` (the TypeScript client) and
`MindAttic.Components.Electron.Host` (the .NET backend). Both sides are built against this page and the golden
fixtures in `electron/MindAttic.Components.Electron.Bridge/protocol/fixtures/` (format:
[protocol/README.md](../../electron/MindAttic.Components.Electron.Bridge/protocol/README.md)). Every example below is
rendered from its fixture; when the two disagree, the fixture is wrong and both are fixed in one commit.

Design: [ARCHITECTURE.md](ARCHITECTURE.md) sections 2 to 4. Codes are Orchestrator's where it has them
(M.ORCH-T3645, `MindAttic.Orchestrator/docs/electron/protocol.md`) so Orchestrator can adopt the kit unchanged.
Orchestrator's "slice" is this page's state **path**, and its "rev" is this page's **seq**.

Protocol version: **1**. Words: *client* is the Bridge client (in the Electron main process for the desktop
transport, in the page for the browser transport); *host* is the .NET backend (`<App>.UiHost`) or a Node backend
registered on the same contract.

## 1. Transport and envelope

- One WebSocket per client session, `ws://127.0.0.1:<port>/bridge` (desktop) or `wss://<app origin>/bridge`
  (browser). The host binds loopback only (`127.0.0.1`, never `0.0.0.0`) for the desktop transport.
- The host refuses the upgrade (HTTP 403) when the request carries an `Origin` header that is not the host's own
  origin. The desktop client (Node, in Electron main) sends no `Origin`; a web page on some other site therefore
  cannot reach a loopback host.
- One JSON-RPC 2.0 message per **text** frame, UTF-8, property names camelCase. Binary frames close the socket with
  1003. A frame over the host's size cap (default 4 MiB) closes with 1009.
- **Request**: `{"jsonrpc":"2.0","id":<int>,"method":<string>,"params":<object>}`. `params` is always an object
  (`{}` when empty), never an array. Client ids are integers, unique per connection, increasing from 1.
- **Response**: `{"jsonrpc":"2.0","id":<int>,"result":<any>}` or `{"jsonrpc":"2.0","id":<int>,"error":{"code":<int>,"message":<string>,"data"?:<any>}}`.
  Exactly one response per request id, never two.
- **Notification**: a request without `id`. No response.
- Direction: the client sends requests and the `$/cancel` notification; the host sends responses and notifications.
  The host sends requests on one kind of connection only, Main's own with `main.requests` (section 4.1). Any other
  client ignores a request, and the host answers a stray response from one with `-32600`.
- Batches (JSON arrays) are not supported: the host answers one error `-32600` with `id: null`. A frame that is not
  JSON answers `-32700` with `id: null`. Neither closes the connection.
- Keepalive: the host sends a WebSocket ping every 15 s and closes with 1011 if no pong arrives within 30 s. Browsers
  and Node answer pings on their own; clients need no code for it.
- Method names are dotted lower camelCase (`area.noun.verb`). The prefixes `session.`, `state.`, `host.`,
  `event.` and `$/` are reserved for this protocol, and `main.` for the kit's own requests to Main; app methods use
  their app's prefix (`gallery.items.rename`).

<!-- fixture:batch-rejected -->
Fixture `fixtures/batch-rejected.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> [{"jsonrpc":"2.0","id":2,"method":"gallery.items.list","params":{}},{"jsonrpc":"2.0","id":3,"method":"gallery.items.list","params":{}}]
S-> {"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"Batches are not supported."}}
```
<!-- /fixture -->

<!-- fixture:parse-error -->
Fixture `fixtures/parse-error.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> (raw text) {"jsonrpc":"2.0","id":2,
S-> {"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error."}}
```
<!-- /fixture -->

## 2. Token handoff

No token ever reaches the renderer, a log, a command line or the discovery file.

**Token format.** 32 bytes from a cryptographic RNG, base64url without padding (43 characters). **Token hash**:
`"sha256:" + lowercase hex(SHA-256(UTF-8 bytes of the token))`. The host compares tokens in constant time.

### 2.1 A backend Main starts

1. Main generates a per-launch token.
2. Main starts the backend exe with the environment variable `MINDATTIC_UIHOST_TOKEN=<token>` (and, optionally,
   `MINDATTIC_UIHOST_PORT=<port>`; absent or `0` means the host picks a free loopback port). The token is not passed
   as an argument, because arguments are visible to every process.
3. The host reads the variable, removes it from its own environment so child processes do not inherit it, binds,
   then writes the discovery file and the token file (2.3).
4. Main waits for a discovery file whose `pid` is the child's pid and whose `tokenHash` is the hash of its token, then
   connects and sends `session.hello`. While the process runs it waits up to `discoveryTimeoutMs` (default 3 minutes),
   and the window says the app is still starting. A process that exits first is a failed start at once. One that misses
   the limit is killed, and the next is started only when it is gone.

A host started without `MINDATTIC_UIHOST_TOKEN` (run by hand, by a service, by another tool) generates its own token
the same way and writes the same files.

### 2.2 A backend Main reuses

1. Main reads `uihost.json`. Missing, unparsable, a `protocolVersion` range that excludes the client's version, or a
   `pid` that is not alive: the file is stale; start a backend (2.1).
2. Main reads `uihost.token` beside it and checks its hash equals `tokenHash`. Mismatch: stale; start a backend.
3. Main connects to `ws://127.0.0.1:<port><path>` and sends `session.hello` with that token. A hello result means
   reuse; a close with 4401, a refused connection or a hello timeout means stale; start a backend.

### 2.3 The discovery file and the token file

- `%LOCALAPPDATA%\MindAttic\<App>\uihost.json`: written by the host after it is listening. It holds the hash only.
- `%LOCALAPPDATA%\MindAttic\<App>\uihost.token`: the token as UTF-8 text, no newline, nothing else. Its ACL is
  protected (no inherited entries) and grants the current user only; on non-Windows the mode is `0600`.
- Both are written atomically (write `*.tmp`, then rename over), token file first. The host deletes both on a clean
  exit, and only if their `pid` is still its own.

| `uihost.json` field | Type | Meaning |
|---|---|---|
| `protocolVersion` | int | the newest protocol the host speaks |
| `minProtocolVersion` | int | the oldest protocol the host speaks |
| `host` | string | host name, e.g. `Gallery.UiHost` |
| `hostVersion` | string | the host build's version |
| `pid` | int | the host process id |
| `startedAt` | string | ISO 8601 UTC start time (guards against a reused pid) |
| `port` | int | the loopback port |
| `path` | string | the WebSocket path the host mapped (`MapElectronHost` at `ElectronHostOptions.Path`): `/bridge` by default, e.g. `/ui`; Main's relay connects to it. Optional for readers: a file without it means `/bridge` |
| `epoch` | string | the state epoch of this host start (section 5) |
| `tokenHash` | string | `sha256:<hex>` of the token |

<!-- fixture:discovery-file -->
Fixture `fixtures/discovery-file.json`:

```json
{
  "protocolVersion": 1,
  "minProtocolVersion": 1,
  "host": "Gallery.UiHost",
  "hostVersion": "1.0.0",
  "pid": 4242,
  "startedAt": "2026-12-07T10:00:00Z",
  "port": 51234,
  "path": "/bridge",
  "epoch": "e7f3a9c1",
  "tokenHash": "sha256:bdd9668337ada9ea6eb5778fa176930251f17fa56cd90c0e0c87af5edfbf21eb"
}
```
<!-- /fixture -->

### 2.4 The renderer never sees a token (desktop)

The renderer's Bridge client talks to Main over the preload's IPC channel, and Main relays frames to the socket.
The renderer's `session.hello` carries **no `token`**; Main's relay adds `params.token` to that one frame before
forwarding it. Every other frame passes through unchanged. A renderer that sends a `token` has it replaced, and one that
offers the `main.requests` capability has it removed (section 4.1).

An app can have several backends (Main's `createApp({ backends })`), each with its own discovery, supervisor, token
and role. Main attaches one relay per window and backend, and the bridge IPC channels are namespaced by backend:
every bridge frame's first argument is the backend's name (`open(backend)`, `send(backend, id, text)`,
`close(backend, id, code, reason)`, and Main's `message(backend, id, text)` and `closed(backend, id, code, reason)`).
Each relay adds only its own backend's token. The renderer reaches a backend with `ipcTransport(name)` or
`window.mindattic.bridgeFor(name)`; `window.mindattic.bridge` and `ipcTransport()` reach the backend named `default`,
which is an app's single `backend` (or `bridgeEndpoint`). A name Main has no relay for is refused.

A backend can also serve a second socket that is not the Bridge's (e.g. a terminal's binary `/term`). Main's
`createApp({ streams: { <name>: { backend, path, firstFrame(token, params) } } })` names it, and
`attachStreamRelay` serves it per window. The renderer calls `window.mindattic.openStream(name, params)`
(`invoke('mindattic:stream:open', name, requestId, params)`); Main opens a socket to `ws://127.0.0.1:<port><path>` of
that supervised backend, sends `firstFrame(token, params)` as its first frame, so the token stays in Main, and hands
the preload a MessagePort on `mindattic:stream:port` (`{ requestId }`). The port carries the socket's messages both
ways unchanged, text as strings and binary as `Uint8Array`, and its last message is `{ type: "closed", code, reason }`
(1013 when the backend isn't running, 1009 for a renderer message over the size limit). The preload keeps the port
and gives the page a wrapper (`send`, `close`, `onMessage`, `onClose`). Only the app's main frame, at the app's own
origin, may open a stream; navigating or closing the window closes its streams.

### 2.5 Browser transport

The page's own ASP.NET host (the same process as the Bridge host) issues a session token:

- `POST /bridge/session`, same origin, authenticated by the app's own sign-in (cookie), answered with
  `Cache-Control: no-store` and `{"token": <string>, "expiresInSeconds": 60}`. Cross-origin requests get 403.
- The token is single-use: it is valid for one `session.hello` within its lifetime and is then spent. A reconnect
  asks for a new one.
- The page connects to `wss://<same origin>/bridge` and sends the token in `session.hello` as on the desktop.
- The .NET Host serves it when the app sets `ElectronHostOptions.BrowserSessions.Enabled` (off by default). The
  caller must be authenticated, or pass `AuthorizationPolicy` and the `Authorize` callback when set; a foreign or
  missing `Origin` gets 403 and an unauthorized caller 401. `TokenLifetime` sets `expiresInSeconds`. A gateway in front
  of the Host issues tokens for a user through `IBridgeSessionIssuer.Issue(user)` (with `MapEndpoint = false` it is the
  only issuer), and the socket then also accepts the page's own origin.
- A browser session may not call `host.shutdown` (1006) and is not offered `shutdown`, unless the app sets
  `BrowserSessions.AllowShutdown`. Section 4.3 is how an app limits its other calls.

<!-- fixture:browser-session-token -->
Fixture `fixtures/browser-session-token.json`:

```text
POST /bridge/session
Origin: https://gallery.example.test

200
Content-Type: application/json
Cache-Control: no-store

{"token":"SESSION_TOKEN_fixture_only_000000000000000","expiresInSeconds":60}
```
<!-- /fixture -->

## 3. Hello, version and capabilities

The first frame on every connection is the `session.hello` request.

| `session.hello` params | Type | |
|---|---|---|
| `token` | string | required on the wire (added by Main's relay on the desktop transport) |
| `protocolVersion` | int | the client's protocol version |
| `client` | string | client name, e.g. `electron-bridge` |
| `clientVersion` | string | client package version |
| `capabilities` | string[] | the flags the client supports |
| `role` | string | optional: the caller's role, e.g. `electron`, `chathost`, `test` (BridgeClient's `role` option). A host may restrict methods by it and answer 1006 `forbidden`; it is self-declared by a client that already passed the token check, so it scopes callers, it does not authenticate them. A host that ignores roles ignores it. Unset by default: the renderer sends one when the Shell's `mountApp` gets `role` (or `createBridge({ role })`), and Main's own probe and shutdown connections (client `electron-main`) when `createApp` gets `bridgeRole` |

| `session.hello` result | Type | |
|---|---|---|
| `protocolVersion` | int | the version this session speaks: always the client's `protocolVersion` |
| `minProtocolVersion` | int | the oldest version the host speaks |
| `host` | string | host name |
| `hostVersion` | string | host build version |
| `pid` | int | host process id |
| `sessionId` | string | opaque id of this session, for logs |
| `epoch` | string | the host's state epoch (section 5) |
| `capabilities` | string[] | the flags the host supports |

**Version rule.** The protocol version is one integer. It changes only for a breaking change to this page (envelope,
hello, state rules). The host speaks every version from `minProtocolVersion` to `protocolVersion`. If the client's
version is outside that range the host closes with **4426** and the close reason is
`{"protocolVersion":<max>,"minProtocolVersion":<min>}`. A client that gets a result whose `protocolVersion` is not
its own fails the connection with a version error. Additive changes never bump the version: they add a capability.

**Capabilities.** A feature is used only when both sides list it; the effective set is the intersection. Unknown
names are ignored by both sides, so an old app and a newer host (and the reverse) interoperate. The host leaves out
a flag whose methods the session may not call (section 4.3).

| Flag | When both list it |
|---|---|
| `cancel` | the host honours `$/cancel` (section 4). Without it the client still times out locally but sends nothing. |
| `state` | `state.subscribe`, `state.unsubscribe`, `state.snapshot` (section 5). |
| `state.patch` | changes arrive as `state.patch`. Without it the host sends a full `state.snapshot` (next seq) per change. |
| `state.resume` | `state.resume` (section 6). Without it a reconnecting client re-subscribes and gets snapshots. |
| `events` | the host sends `event.*` notifications (section 7). Without it the host sends none. |
| `shutdown` | `host.shutdown` is accepted (section 8). |
| `main.requests` | the host may send requests to this client, Electron's main process (section 4.1). Offered only by Main's own connection, and the host lists it only in the answer to a hello that offers it with the launch token. |

**Close codes during hello.** The host sends no JSON-RPC response for these; it closes the socket.

| Close | Name | When |
|---|---|---|
| 4400 | badHello | the first frame was not `session.hello`, or its params were malformed |
| 4401 | unauthorized | wrong, missing, expired or spent token |
| 4408 | helloTimeout | no hello within 10 s of the upgrade |
| 4426 | protocolMismatch | the client's version is outside the host's range |

After a successful hello, another `session.hello` answers `-32600`.

<!-- fixture:hello -->
Fixture `fixtures/hello.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
```
<!-- /fixture -->

<!-- fixture:hello-bad-token -->
Fixture `fixtures/hello-bad-token.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"wrong-token","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> close 4401 "unauthorized"
```
<!-- /fixture -->

<!-- fixture:hello-version-mismatch -->
Fixture `fixtures/hello-version-mismatch.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":2,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> close 4426 "{\"protocolVersion\":1,\"minProtocolVersion\":1}"
```
<!-- /fixture -->

<!-- fixture:hello-not-first -->
Fixture `fixtures/hello-not-first.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"app.ping","params":{}}
S-> close 4400 "expected session.hello"
```
<!-- /fixture -->

<!-- fixture:hello-timeout -->
Fixture `fixtures/hello-timeout.json`:

```text
S-> close 4408 "hello timeout"
```
<!-- /fixture -->

## 4. Calls, timeouts and cancellation

- An app call is a request whose method the host registered (`[HostMethod]` or `MapMethod`). `params` binds to the
  handler's parameter object; the return value is `result` (`{}` for none).
- **Timeouts are the client's.** Every call has one (default 30 s, overridable per call and per method in the app's
  contract). When it passes, the client sends `$/cancel` for that id (if `cancel` is effective) and rejects the call
  with `timeout`. The renderer never waits on the host without a timer.
- **`$/cancel`** is a notification `{"id": <the call's id>}`. The host signals the handler's cancellation token. If
  the handler stops, the host answers `-32800`; if it had already finished, the host sends the result it had. Either
  way the client has already rejected the call and drops the late response. `$/cancel` for an unknown or answered id
  is ignored.
- A client rejects every pending call with `connectionClosed` when its socket closes; calls are never retried by the
  Bridge (the app decides).

<!-- fixture:call -->
Fixture `fixtures/call.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"gallery.items.rename","params":{"itemId":"i-7","name":"Renamed"}}
S-> {"jsonrpc":"2.0","id":2,"result":{"itemId":"i-7","name":"Renamed"}}
```
<!-- /fixture -->

<!-- fixture:call-error -->
Fixture `fixtures/call-error.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"gallery.items.rename","params":{"itemId":"i-404","name":"x"}}
S-> {"jsonrpc":"2.0","id":2,"error":{"code":1002,"message":"There is no item i-404.","data":{"itemId":"i-404"}}}
```
<!-- /fixture -->

<!-- fixture:call-unknown-method -->
Fixture `fixtures/call-unknown-method.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"gallery.nope","params":{}}
S-> {"jsonrpc":"2.0","id":2,"error":{"code":-32601,"message":"Unknown method gallery.nope.","data":{"method":"gallery.nope"}}}
```
<!-- /fixture -->

<!-- fixture:call-bad-params -->
Fixture `fixtures/call-bad-params.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"gallery.items.rename","params":{"itemId":7}}
S-> {"jsonrpc":"2.0","id":2,"error":{"code":-32602,"message":"itemId must be a string; name is required.","data":{"fields":["itemId","name"]}}}
```
<!-- /fixture -->

<!-- fixture:cancel -->
Fixture `fixtures/cancel.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"gallery.export","params":{"format":"pdf"}}
C-> {"jsonrpc":"2.0","method":"$/cancel","params":{"id":2}}
S-> {"jsonrpc":"2.0","id":2,"error":{"code":-32800,"message":"Cancelled."}}
```
<!-- /fixture -->

### 4.1 Requests from the host to Main

A backend that needs main-process work (a file picker, a dialog, a window) asks Main for it. Requests travel on a
connection of Main's own, never on a renderer's.

- **The connection.** For each supervised backend with registered handlers, Main opens a socket like any client's, with
  the token, `client: "electron-main"` and the capabilities `cancel` and `main.requests`. It is open while the backend
  runs and reconnects with backoff. A fixed `{ endpoint }` backend gets none.
- **Who may ask.** Main accepts requests only on that connection, which it opened to the host its supervisor names, with
  that host's token. When another host takes over, Main closes it and connects to the new one.
- **Who may answer.** The host sends requests only to a session granted `main.requests`: it offered the flag and gave
  the launch token (a browser session token, section 2.5, never earns it). Main's relay removes the flag from every
  renderer hello it adds the token to, so a renderer is never sent a request. A response counts only on the session its
  request went out on. When two sessions hold the flag, the newest gets the requests.
- **Frames.** The host sends `{"jsonrpc":"2.0","id":<int>,"method":<string>,"params":<object>}` and Main answers with one
  response of the same shape as section 1's; `result` may be `null`. The two directions number their ids apart.
- **Unknown methods.** Main answers only what the app registered for that backend, `-32601` for the rest. Error codes are
  section 10's. A failing handler answers `-32603` with its message, because the reader is the app's own backend.
- **Timeouts are the host's.** Every request has one: 30 s unless the method or the call sets another, and a method that
  waits for a person needs a long one. When it passes, or the caller cancels, the host sends `$/cancel` with the
  request's id; Main aborts the handler's signal, and the host drops a late answer.
- **Disconnects.** When the socket closes, the host fails every request in flight and Main aborts every running handler.
  Nothing is retried: the backend decides, and is told each time Main connects again.

In .NET this is `IElectronMain` (`RequestAsync`, `Connected`, `ElectronHostOptions.Main`); in Main it is
`createApp({ mainRequests })`.

### 4.2 Approved media: `main.media.set`

With `createApp({ approvedMedia: true })` (or a supervised backend's name) Main itself answers one request from that
backend: **`main.media.set {revision: int, folders: string[], files: string[]}`** → `{refused: string[]}`. It replaces
the whole list of local folders (with everything below them) and single files the page may read.

- **Who.** It is a section 4.1 request, so only Main's own connection to the supervised backend carries it. A renderer
  can neither send it nor change the list any other way. `mainRequests` may not use a `main.` name.
- **Revision.** Rises with each list one host process sends. A lower one than the last arrived late and changes nothing;
  the same one again (sent when Main reconnects) is applied again.
- **Effect.** A path the new list leaves out stops being served at once. A new one is served as soon as Main knows its
  real path. `refused` names the paths not approved: missing, unreachable, a file listed as a folder or the reverse, or
  not a plain absolute path. Send the list again when a missing one is back.
- **End.** The list is empty until the first request, and again whenever the backend stops, restarts or is replaced by
  another host.
- **URLs.** `mediaUrl(file)` from `@mindattic/electron-bridge` gives `app://<name>/media-file/C%3A/Pics/a.png` for
  `C:\Pics\a.png`, `.../media-file/unc/server/share/a.png` for `\\server\share\a.png` and
  `.../media-file/root/home/me/a.png` for `/home/me/a.png`, each name percent-encoded. GET and HEAD only, Range honoured,
  the headers of `/media/<root>/`; anything not approved, or missing, is the same 404.
- **The check.** Both sides are compared by real path: `..`, symbolic links, junctions, 8.3 short names, mapped drives and
  letter case are resolved first, and whole names are compared, so `C:\Pics` does not cover `C:\Pics2`. Device paths
  (`\\?\`, `\\.\`), alternate data streams (`a.txt:hidden`), device names (`NUL`) and names ending in a dot or a space
  are refused. A share no approved path is on is refused without contacting its server. A hard link is a file of the
  folder it is in. A volume whose real paths Windows cannot give (some RAM disk drivers) can't be approved.

In .NET this is `IElectronMedia.ApproveAsync(folders, files)`, which numbers the lists and sends the last one again each
time Main connects.

### 4.3 Which calls a session may make

The .NET Host asks the app before it runs any method: `ElectronHostOptions.AuthorizeCall` (Electron.Host 10 or later)
gets the `HostCallContext` and answers whether the call may run. Without one every call is allowed, except
`host.shutdown` from a browser session (section 2.5).

```csharp
builder.AddElectronHost(options =>
{
    options.BrowserSessions.Enabled = true;
    options.AuthorizeCall = call => ValueTask.FromResult(
        call.Session.TokenKind == HostTokenKind.Launch || call.Method is "app.info");
});
```

- **What it covers.** Every request after hello: the app's methods, `host.info`, `host.shutdown`, `state.*`, and names no
  handler has, which a refused caller therefore cannot tell from real ones. Listing what is allowed and answering `false`
  for the rest refuses a method added later until it is listed.
- **What it sees.** `call.Method`, `call.Session` with `TokenKind` (`Launch` or `Browser`, from the token the host itself
  checked) and `User`, and the call's `Services`. `Role` is whatever the client said, so it is no basis for security.
- **A refusal** answers `1006` with `data.method`, and nothing runs. A hook that throws refuses the call; the host logs why.
- **Capabilities.** At hello the host asks the hook about `state.subscribe`, `state.resume`, `host.shutdown` and `event.*`,
  and leaves out `state` with `state.patch`, `state.resume`, `shutdown` or `events` when the answer is no. `event.*` is not
  a method: it stands for receiving the section 7 events, which arrive without a call. `state.resume` subscribes, so it
  needs `state.subscribe` allowed too.
- **Changing rights.** The flags are fixed at hello, and a subscription or a running call outlives a later refusal. When
  a session's rights change, close it (`HostSession.Close`) so it reconnects.
- **Not asked about:** `session.hello`, which the token decides; `$/cancel`, which reaches only the session's own calls;
  any other notification, which the host drops; batches and binary frames, which it never runs; and section 4.1's
  requests, which the host itself sends to Main.

## 5. State: subscribe, snapshot, patch

The host publishes named **state paths**. A path is one or more segments of `[A-Za-z0-9_-]+` joined by `.`
(`gallery.items`, `host`); it names a whole JSON value the host owns, not a JSON Pointer into one.

- **`state.subscribe {paths: string[]}`** → `{paths: string[]}`. The host answers first, then sends one
  `state.snapshot` per path. Subscribing to a path already subscribed is allowed and always sends a fresh snapshot;
  this is how a client re-syncs one path. If any path is unknown the call fails with `1002` (`data.paths` lists the
  unknown ones) and nothing is subscribed.
- **`state.unsubscribe {paths: string[]}`** → `{}`. Pushes for those paths stop. Unknown or unsubscribed paths are
  ignored.
- **`state.snapshot`** notification `{path, epoch, seq, value}`: the whole value at that seq.
- **`state.patch`** notification `{path, seq, ops}`: RFC 6902 operations (`add`, `remove`, `replace`, `move`,
  `copy`, `test`; `path` and `from` are JSON Pointers into the value) that turn the value at `seq - 1` into the value
  at `seq`.
- **seq** is per path, an integer, and gapless: every change increments it by exactly 1, and a snapshot carries the
  seq of the value it holds. Seq restarts at 1 when the host starts.
- **epoch** is an opaque string the host generates at start (also in the hello result and the discovery file). A
  seq is meaningful only with its epoch.
- **Client rule.** Apply a patch only if the client holds that path at `seq - 1`. A patch with a lower seq is a
  duplicate: drop it. A higher seq is a gap: drop it and call `state.subscribe` for that path. A patch that fails to
  apply (a failed `test`, a missing target) is treated as a gap. Patches arriving before the first snapshot of a
  path are dropped.
- The host may coalesce several changes into one patch (one seq) within its batching window; it never splits one
  change across seqs.

<!-- fixture:state-subscribe -->
Fixture `fixtures/state-subscribe.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"state.subscribe","params":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","id":2,"result":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","method":"state.snapshot","params":{"path":"gallery.items","epoch":"e7f3a9c1","seq":4,"value":{"count":1,"items":[{"id":"i-1","name":"One"}]}}}
S-> {"jsonrpc":"2.0","method":"state.patch","params":{"path":"gallery.items","seq":5,"ops":[{"op":"add","path":"/items/-","value":{"id":"i-2","name":"Two"}},{"op":"replace","path":"/count","value":2}]}}
S-> {"jsonrpc":"2.0","method":"state.patch","params":{"path":"gallery.items","seq":6,"ops":[{"op":"replace","path":"/items/0/name","value":"First"}]}}
```
<!-- /fixture -->

<!-- fixture:state-subscribe-unknown-path -->
Fixture `fixtures/state-subscribe-unknown-path.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"state.subscribe","params":{"paths":["gallery.nope"]}}
S-> {"jsonrpc":"2.0","id":2,"error":{"code":1002,"message":"There is no state path gallery.nope.","data":{"paths":["gallery.nope"]}}}
```
<!-- /fixture -->

<!-- fixture:state-gap-resnapshot -->
Fixture `fixtures/state-gap-resnapshot.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"state.subscribe","params":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","id":2,"result":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","method":"state.snapshot","params":{"path":"gallery.items","epoch":"e7f3a9c1","seq":6,"value":{"count":0,"items":[]}}}
S-> {"jsonrpc":"2.0","method":"state.patch","params":{"path":"gallery.items","seq":8,"ops":[{"op":"replace","path":"/count","value":3}]}}
C-> {"jsonrpc":"2.0","id":3,"method":"state.subscribe","params":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","id":3,"result":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","method":"state.snapshot","params":{"path":"gallery.items","epoch":"e7f3a9c1","seq":8,"value":{"count":3,"items":[]}}}
```
<!-- /fixture -->

<!-- fixture:state-unsubscribe -->
Fixture `fixtures/state-unsubscribe.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"state.subscribe","params":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","id":2,"result":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","method":"state.snapshot","params":{"path":"gallery.items","epoch":"e7f3a9c1","seq":1,"value":{"count":0,"items":[]}}}
C-> {"jsonrpc":"2.0","id":3,"method":"state.unsubscribe","params":{"paths":["gallery.items"]}}
S-> {"jsonrpc":"2.0","id":3,"result":{}}
```
<!-- /fixture -->

## 6. Resume after reconnect

A reconnecting client opens a new socket, sends a new `session.hello` (a new token on the browser transport) and
then, if `state.resume` is effective, sends:

- **`state.resume {epoch, paths: {<path>: <last seq>}}`** → `{replayed: string[], snapshots: string[]}`. Every path
  named is subscribed again. If `epoch` is the host's and the host still holds every patch after the client's seq
  (its patch window, default the last 256 per path), the path is in `replayed` and the host sends the missed
  `state.patch` notifications in order. Otherwise the path is in `snapshots` and the host sends one
  `state.snapshot`. A different epoch puts every path in `snapshots`. Unknown paths fail the call with `1002` as in
  `state.subscribe`.
- The response comes first, then the notifications.
- Without `state.resume`, the client calls `state.subscribe` for its paths and takes the snapshots.

<!-- fixture:resume -->
Fixture `fixtures/resume.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0002","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"state.resume","params":{"epoch":"e7f3a9c1","paths":{"gallery.items":6,"gallery.settings":2}}}
S-> {"jsonrpc":"2.0","id":2,"result":{"replayed":["gallery.items"],"snapshots":["gallery.settings"]}}
S-> {"jsonrpc":"2.0","method":"state.patch","params":{"path":"gallery.items","seq":7,"ops":[{"op":"remove","path":"/items/1"},{"op":"replace","path":"/count","value":1}]}}
S-> {"jsonrpc":"2.0","method":"state.patch","params":{"path":"gallery.items","seq":8,"ops":[{"op":"test","path":"/count","value":1},{"op":"copy","from":"/items/0","path":"/items/-"},{"op":"replace","path":"/count","value":2}]}}
S-> {"jsonrpc":"2.0","method":"state.snapshot","params":{"path":"gallery.settings","epoch":"e7f3a9c1","seq":40,"value":{"theme":"cyberspace","density":"compact"}}}
```
<!-- /fixture -->

<!-- fixture:resume-new-epoch -->
Fixture `fixtures/resume-new-epoch.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":5150,"sessionId":"s-0001","epoch":"b21d4e08","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"state.resume","params":{"epoch":"e7f3a9c1","paths":{"gallery.items":8}}}
S-> {"jsonrpc":"2.0","id":2,"result":{"replayed":[],"snapshots":["gallery.items"]}}
S-> {"jsonrpc":"2.0","method":"state.snapshot","params":{"path":"gallery.items","epoch":"b21d4e08","seq":1,"value":{"count":1,"items":[{"id":"i-1","name":"First"}]}}}
```
<!-- /fixture -->

## 7. Events

A named event is a notification whose method is `event.<name>` (`event.toast`, `event.focus`); `params` is its
payload object. The host sends every event to every session with `events` effective; the client filters by name.
Events have no seq and are not replayed after a reconnect: anything that must survive a reconnect belongs in state.

<!-- fixture:event -->
Fixture `fixtures/event.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","method":"event.toast","params":{"level":"info","message":"Export finished."}}
S-> {"jsonrpc":"2.0","method":"event.focus","params":{"itemId":"i-1"}}
```
<!-- /fixture -->

## 8. Shutdown

- **`host.shutdown {reason?: string}`** → `{}`. Requires `shutdown`; a browser session gets 1006 (section 2.5). The host answers, sends
  `host.shuttingDown {reason, restart: false}` to every other session, closes every socket with **1001**, deletes its
  discovery and token files and exits. Main calls it on quit unless the backend outlives the UI by design.
- **`host.shuttingDown {reason, restart}`** notification: the host is stopping on its own. It is followed by a close
  with **1012** when `restart` is true or **1001** when false. The client reconnects with backoff after either: the
  shell finds or starts the next host on the relay's next connect, so a host that was shut down and started again
  (or replaced) is picked up without a manual retry.

<!-- fixture:shutdown -->
Fixture `fixtures/shutdown.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
C-> {"jsonrpc":"2.0","id":2,"method":"host.shutdown","params":{"reason":"app quit"}}
S-> {"jsonrpc":"2.0","id":2,"result":{}}
S-> close 1001 "shutdown"
```
<!-- /fixture -->

<!-- fixture:host-restarting -->
Fixture `fixtures/host-restarting.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","method":"host.shuttingDown","params":{"reason":"restart","restart":true}}
S-> close 1012 "restart"
```
<!-- /fixture -->

## 9. Close codes

| Close | Name | Sent by | Client then |
|---|---|---|---|
| 1000 | normal | client | stays closed (the client chose to close) |
| 1001 | goingAway | host | reconnects with backoff (host shut down, `restart: false`; the shell finds or starts the next host) |
| 1003 | unsupportedData | host | reconnects (a client bug sent a binary frame) |
| 1009 | tooBig | host | reconnects |
| 1011 | keepaliveTimeout | host | reconnects |
| 1012 | serviceRestart | host | reconnects with backoff, then resumes |
| 4400 | badHello | host | down (a client bug) |
| 4401 | unauthorized | host | down on the desktop (Main restarts or rediscovers the backend); on the browser, fetch a new session token once, then down |
| 4408 | helloTimeout | host | reconnects |
| 4426 | protocolMismatch | host | down, with a version error |
| 4429 | tooFarBehind | host | reconnects and resumes |
| any other, or the socket drops | | | reconnects with backoff, then resumes |

<!-- fixture:too-far-behind -->
Fixture `fixtures/too-far-behind.json`:

```text
C-> {"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"FIXTURE_TOKEN_not_a_secret_0123456789abcdef","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"minProtocolVersion":1,"host":"Gallery.UiHost","hostVersion":"1.0.0","pid":4242,"sessionId":"s-0001","epoch":"e7f3a9c1","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}
S-> close 4429 "send queue full"
```
<!-- /fixture -->

## 10. Error codes

`message` is plain English for the person; `data` never carries a secret, a token or a stack trace.

| Code | Name | When |
|---|---|---|
| -32700 | parseError | the frame is not JSON (`id: null`) |
| -32600 | invalidRequest | not a JSON-RPC request, a batch, or a second hello |
| -32601 | methodNotFound | no handler for the method; `data.method` names it |
| -32602 | invalidParams | params do not bind; `data.fields` names the fields |
| -32603 | internal | the handler threw something unexpected |
| -32800 | cancelled | `$/cancel` stopped the handler |
| 1001 | hostUnavailable | a service behind the method is down |
| 1002 | notFound | an id or state path does not exist |
| 1003 | conflict | the target changed since the client's seq; `data` carries the current value |
| 1004 | refused | a rule refused it; `message` is shown as is |
| 1005 | busy | the target is mid-operation |
| 1006 | forbidden | the caller is not authenticated, or its hello `role` may not call the method (`data.role` and `data.allowed` name them), or the host refused the call (section 4.3; `data.method` names it) |

Apps may define their own codes from 2000 up; -32000 to -32099 are reserved for this protocol.

**Client-side errors.** The client surfaces every failure as a `BridgeError` with `code` (a name), `message`,
`data` and `method`. Wire errors map to the names above; any other wire code is `remote` with the number in
`rpcCode`. These names never appear on the wire:

| Name | When |
|---|---|
| `timeout` | the call's timeout passed |
| `cancelled` | the caller's AbortSignal fired (also the name for wire `-32800`) |
| `notConnected` | a call was made while not connected and the caller did not opt to wait |
| `connectionClosed` | the socket closed with the call pending |
| `protocolMismatch` | close 4426, or a hello result with another version |
| `unauthorized` | close 4401 |
| `badHello` | close 4400 |
| `capabilityMissing` | the call needs a capability that is not effective |

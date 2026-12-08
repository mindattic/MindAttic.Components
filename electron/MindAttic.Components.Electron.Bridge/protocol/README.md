# Bridge protocol fixtures

Golden exchanges for the protocol in [docs/electron/PROTOCOL.md](../../../docs/electron/PROTOCOL.md). The
TypeScript client (`@mindattic/electron-bridge`) and the .NET host (`MindAttic.Components.Electron.Host`) are both
checked against these files. Every example in PROTOCOL.md is one of these fixtures, between
`<!-- fixture:<name> -->` and `<!-- /fixture -->` markers.

## Format

One exchange per file, `fixtures/<name>.json`:

```json
{
  "name": "<file name without .json>",
  "description": "<what the exchange shows>",
  "frames": [
    { "from": "client", "message": { "jsonrpc": "2.0", "id": 1, "method": "session.hello", "params": {} } },
    { "from": "server", "message": { "jsonrpc": "2.0", "id": 1, "result": {} } },
    { "from": "client", "raw": "<a text frame that is not JSON>" },
    { "from": "server", "close": { "code": 4401, "reason": "unauthorized" } }
  ]
}
```

- `frames` is in wire order. Each frame has `from` (`client` or `server`) and exactly one of `message` (one
  WebSocket text frame, as JSON), `raw` (a text frame sent verbatim, for malformed input) or `close` (the WebSocket
  close frame).
- Two fixtures are not socket exchanges and carry `file` or `http` instead of `frames`:
  `discovery-file.json` (`file.path`, `file.content`: the `uihost.json` a host writes) and
  `browser-session-token.json` (`http.request`, `http.response`: the browser transport's session-token call).

## Matching rules

- Compare messages as JSON values, not text: key order and whitespace do not matter.
- `pid`, `sessionId`, `epoch`, `hostVersion`, `startedAt`, `port` and `tokenHash` vary per run; a test substitutes
  the fixture's values or ignores those keys. Every other value must match exactly.
- `message` and `data` text in errors is the host's choice; a test compares `code` and the keys of `data`.
- Tokens here are fixture values, never real secrets. `FIXTURE_TOKEN_not_a_secret_0123456789abcdef` hashes to the
  `tokenHash` in `discovery-file.json`.

## Index

| Fixture | PROTOCOL.md section |
|---|---|
| `batch-rejected`, `parse-error` | 1 Transport and envelope |
| `discovery-file`, `browser-session-token` | 2 Token handoff |
| `hello`, `hello-bad-token`, `hello-version-mismatch`, `hello-not-first`, `hello-timeout` | 3 Hello |
| `call`, `call-error`, `call-unknown-method`, `call-bad-params`, `cancel` | 4 Calls |
| `state-subscribe`, `state-subscribe-unknown-path`, `state-gap-resnapshot`, `state-unsubscribe` | 5 State |
| `resume`, `resume-new-epoch` | 6 Resume |
| `event` | 7 Events |
| `shutdown`, `host-restarting` | 8 Shutdown |
| `too-far-behind` | 9 Close codes |

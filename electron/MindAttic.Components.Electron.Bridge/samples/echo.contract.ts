import { defineContract, t } from '@mindattic/electron-bridge/contract';

const message = t.object({
  id: t.string(),
  text: t.string(),
  level: t.enum(['info', 'warning', 'error']),
  sentAt: t.string().describe('ISO 8601 UTC time.'),
  repeat: t.optional(t.integer()),
}).named('EchoMessage');

/** The sample contract: an echo backend with one state path and one event. */
export default defineContract({
  name: 'Echo',
  methods: {
    'echo.say': {
      params: t.object({ text: t.string(), level: t.optional(t.enum(['info', 'warning', 'error'])), repeat: t.optional(t.integer()) }),
      result: message,
      description: 'Echoes the text back as a message and appends it to the history.',
    },
    'echo.history.clear': {
      params: t.object({}),
      result: t.object({ cleared: t.integer() }),
      timeoutMs: 5_000,
    },
    'echo.stats.get': {
      params: t.object({ since: t.nullable(t.string()) }),
      result: t.object({ total: t.integer(), byLevel: t.record(t.integer()), ratio: t.number(), ok: t.boolean(), version: t.literal(1) }),
    },
  },
  state: {
    'echo.history': t.object({ count: t.integer(), messages: t.array(message) }),
  },
  events: {
    said: t.object({ id: t.string(), text: t.string() }),
  },
});

const REDACTED = "[redacted]";

/** Exact values that must never be logged: tokens the main process holds. */
const secrets = new Set<string>();

/** Registers a value (a backend token) to be replaced wherever it appears in a log line. */
export function addSecret(value: string | undefined): void {
  if (value && value.length >= 8) secrets.add(value);
}

export function removeSecret(value: string | undefined): void {
  if (value) secrets.delete(value);
}

const PATTERNS: readonly [RegExp, string][] = [
  [
    /("(?:token|password|passwd|secret|apiKey|api_key|accessToken|refreshToken|authorization|cookie)"\s*:\s*")[^"]*(")/gi,
    `$1${REDACTED}$2`,
  ],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, `$1 ${REDACTED}`],
  [/\b(MINDATTIC_UIHOST_TOKEN\s*=\s*)\S+/g, `$1${REDACTED}`],
  [/([?&](?:token|access_token|key|api_key|secret|password|sig)=)[^&\s"']+/gi, `$1${REDACTED}`],
  [/\b((?:password|passwd|secret|token|api[-_]?key)\s*[=:]\s*)(?!\[redacted\])[^\s,;"']+/gi, `$1${REDACTED}`],
];

/** Removes registered secrets and anything shaped like a credential from a log line. */
export function redact(text: string): string {
  let result = text;
  for (const secret of secrets) result = result.split(secret).join(REDACTED);
  for (const [pattern, replacement] of PATTERNS) result = result.replace(pattern, replacement);
  return result;
}

/**
 * Sent with every media file: a file opened as a page gets no script, no plugins and an opaque origin, so a local
 * HTML or SVG file can never act as the app.
 */
const MEDIA_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

/** Headers a media response carries; `readableBy` is the one other origin whose pages may read it with fetch(). */
export function mediaHeaders(readableBy?: string): Readonly<Record<string, string>> {
  return readableBy === undefined ? MEDIA_HEADERS : { ...MEDIA_HEADERS, "Access-Control-Allow-Origin": readableBy, Vary: "Origin" };
}

// Exclude browser-controlled headers, routing overrides and transport metadata.
const reserved = new Set([
  "accept",
  "accept-charset",
  "accept-encoding",
  "access-control-request-headers",
  "access-control-request-method",
  "authorization",
  "connection",
  "content-length",
  "content-type",
  "cookie",
  "cookie2",
  "date",
  "dnt",
  "expect",
  "host",
  "keep-alive",
  "origin",
  "permissions-policy",
  "referer",
  "set-cookie",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "user-agent",
  "via",
  "x-http-method",
  "x-http-method-override",
  "x-method-override",
  "constructor",
  "prototype",
]);

export function validKeyHeader(header: string) {
  return (
    /^[a-z][a-z0-9_-]*$/i.test(header) &&
    !/^(?:proxy|sec)-/i.test(header) &&
    !reserved.has(header.toLowerCase())
  );
}

export const unsafe = () => new TypeError("Invalid or out-of-scope API path.");

// Check before URL normalization. Encoded separators can reveal hidden dot segments.
export function checkPath(path: string) {
  for (let depth = 0; depth < 8; depth++) {
    if (
      path.startsWith("//") ||
      path.includes("\\") ||
      /(?:^|\/)\.{1,2}(?:\/|$)/.test(path)
    )
      throw unsafe();
    const next = path.replace(/%(25|2e|2f|5c)/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
    if (next === path) return;
    path = next;
  }
  throw unsafe();
}

export function apiBase(baseUrl: string) {
  if (
    !/^https:\/\/[^/?#@\s]+(\/[^?#\s]*)?$/.test(baseUrl) ||
    /[{}\\]/.test(baseUrl) ||
    !URL.canParse(baseUrl)
  )
    throw unsafe();
  checkPath(baseUrl.slice("https://".length));
  return new URL(baseUrl);
}

import { apiBase, checkPath, unsafe } from "../configuration/authentication.js";
import { resolvePath } from "../configuration/path.js";
import type { ConnectorRequest } from "./registry.js";
import { requestUrl } from "./rest.js";

export function continuation(data: unknown, path: string) {
  const value = resolvePath(data, path);
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || /[\uD800-\uDFFF]/u.test(value))
    throw new TypeError("Invalid pagination continuation.");
  return value;
}

// A caller can resume a cursor query by supplying its first token.
export function initialCursors(
  baseUrl: string | undefined,
  initial: ConnectorRequest,
  parameter: string,
) {
  if (baseUrl)
    return requestUrl(apiBase(baseUrl), initial).searchParams.getAll(parameter);
  const token = initial.parameters?.[parameter];
  return token ? [token] : [];
}

// Compare normalized query encodings without rewriting the URL sent to the server.
function identity(url: URL) {
  return url.origin + url.pathname + "?" + url.searchParams.toString();
}

export function nextLinks(
  baseUrl: string | undefined,
  initial: ConnectorRequest,
) {
  if (!baseUrl)
    throw new TypeError("Next links require a configured API base URL.");
  const base = apiBase(baseUrl);
  const prefix = base.pathname.replace(/\/$/, "") + "/";
  let current = requestUrl(base, initial);
  let seen = new Set([identity(current)]);

  function follow(link: string): ConnectorRequest {
    // Reject traversal before URL resolution can discard dot segments.
    if (
      /[\s#\\{}]/.test(link) ||
      Array.from(link).some(
        (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
      ) ||
      link.startsWith("//") ||
      (/^[a-z][a-z\d+.-]*:/i.test(link) &&
        !/^https:\/\/[^/@?#]+(?:[/?]|$)/i.test(link)) ||
      !URL.canParse(link, current)
    )
      throw unsafe();
    checkPath(link.split("?", 1)[0]!);
    const target = new URL(link, current);
    if (
      target.origin !== base.origin ||
      target.username ||
      target.password ||
      !target.pathname.startsWith(prefix)
    )
      throw unsafe();
    // A next link is a complete GET. Do not copy a POST body or earlier query.
    const request: ConnectorRequest = {
      api: initial.api,
      method: "GET",
      endpoint: target.pathname.slice(prefix.length - 1) + target.search,
    };
    if (requestUrl(base, request).href !== target.href) throw unsafe();
    const key = identity(target);
    if (seen.has(key)) throw new Error("Repeated next URL.");
    seen.add(key);
    current = target;
    return request;
  }
  return Object.assign(follow, {
    checkpoint() {
      const base = current,
        visited = new Set(seen);
      return () => {
        current = base;
        seen = new Set(visited);
      };
    },
  });
}

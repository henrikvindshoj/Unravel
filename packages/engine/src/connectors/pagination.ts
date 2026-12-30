import { RequestFailure } from "./recovery.js";
import { continuation, initialCursors, nextLinks } from "./continuation.js";
import { resolvePath } from "../configuration/path.js";
import type { Configuration } from "../configuration/references.js";
import type { ConnectorRegistry, ConnectorRequest } from "./registry.js";

export type BatchRequest = ConnectorRequest &
  Pick<
    Configuration["search"][number],
    "pagination" | "resultsPath" | "totalPath"
  >;

export interface BatchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  validateRows?: (rows: readonly unknown[]) => boolean;
}

export interface ResultPage {
  readonly rows: readonly unknown[];
  readonly loaded: number;
  readonly total: number | undefined;
  readonly hasMore: boolean;
}

function readRows(data: unknown, path?: string): unknown[] {
  const value = path === undefined ? data : resolvePath(data, path);
  if (Array.isArray(value)) return value;
  if (value === null) return [];
  if (typeof value === "object") return [value];
  throw new RequestFailure("malformed");
}

/** Create one isolated batch for an action and parent. Nothing is fetched until loadMore. */
export function createResultBatch(
  registry: ConnectorRegistry,
  connector: string,
  request: BatchRequest,
  { timeoutMs = 30000, signal: lifetime, validateRows }: BatchOptions = {},
) {
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2147483647
  )
    throw new RangeError("Invalid request timeout.");
  const { pagination, resultsPath, totalPath, ...base } =
    structuredClone(request);
  const mode = pagination?.type ?? "local";
  if (!["local", "offset", "page", "cursor", "next"].includes(mode))
    throw new TypeError("Unsupported pagination mode.");
  const size = pagination?.size ?? 20;
  const start = pagination?.start ?? (mode === "page" ? 1 : 0);
  const { parameter, limit } = pagination ?? {};
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    !Number.isSafeInteger(start) ||
    start < 0
  )
    throw new RangeError("Invalid pagination size or start.");
  const numbered = mode === "page" || mode === "offset";
  if (
    (numbered || mode === "cursor") &&
    (!parameter?.trim() ||
      ((numbered || limit !== undefined) &&
        (!limit?.trim() || parameter === limit)))
  )
    throw new TypeError("Expected distinct pagination parameters.");

  const path =
    mode === "cursor"
      ? pagination?.cursorPath
      : mode === "next"
        ? pagination?.nextPath
        : undefined;
  if ((mode === "cursor" || mode === "next") && !path)
    throw new TypeError("Missing continuation path.");
  const baseUrl = path ? registry.apiBaseUrl(connector, base.api) : undefined;
  const follow = mode === "next" ? nextLinks(baseUrl, base) : undefined;
  let seen = new Set(
    mode === "cursor" && parameter
      ? initialCursors(baseUrl, base, parameter)
      : [],
  );
  let next: ConnectorRequest | undefined;
  let cursor: string | undefined;

  function pageRequest(): ConnectorRequest {
    if (path && registry.apiBaseUrl(connector, base.api) !== baseUrl)
      throw new Error("Pagination destination changed.");
    if (!numbered && mode !== "cursor") return next ?? base;
    const parameters = { ...base.parameters };
    if (limit) parameters[limit] = String(size);
    if (numbered) parameters[parameter!] = String(position);
    else if (cursor !== undefined) parameters[parameter!] = cursor;
    return { ...base, parameters };
  }

  let position = start,
    loaded = 0,
    done = false;
  let pending: AbortController | undefined;
  let total: number | undefined;
  let local: unknown[] | undefined;

  async function loadMore(caller?: AbortSignal): Promise<ResultPage> {
    lifetime?.throwIfAborted();
    caller?.throwIfAborted();
    if (pending || done)
      throw new Error(pending ? "Page already loading." : "Batch exhausted.");
    const attempt = new AbortController();
    pending = attempt;
    const signal = AbortSignal.any([
      attempt.signal,
      ...(caller ? [caller] : []),
      ...(lifetime ? [lifetime] : []),
    ]);
    const timer = setTimeout(
      () => attempt.abort(new RequestFailure("timeout")),
      timeoutMs,
    );
    try {
      if (!Number.isSafeInteger(position))
        throw new RangeError(
          "Pagination position exceeds the safe integer range.",
        );
      let rows: unknown[];
      let count = total;
      if (local) {
        rows = local.slice(loaded, loaded + size);
      } else {
        const response = await registry.execute(
          connector,
          pageRequest(),
          signal,
        );
        signal.throwIfAborted();
        if (!response || !Number.isInteger(response.status))
          throw new RequestFailure("malformed");
        const { status, data } = response;
        if (status < 200 || status >= 300) throw RequestFailure.http(status);
        rows = readRows(data, resultsPath);
        if (mode !== "local" && rows.length > size)
          throw new RangeError("Page exceeds the requested limit.");
        const reported =
          totalPath === undefined ? undefined : resolvePath(data, totalPath);
        if (reported !== undefined) {
          if (
            typeof reported !== "number" ||
            !Number.isSafeInteger(reported) ||
            reported < 0
          )
            throw new RequestFailure("malformed");
          count = reported;
        }
        if (validateRows && !validateRows(rows))
          throw new RequestFailure("malformed");
        signal.throwIfAborted();
        if (path) {
          const token = continuation(data, path);
          if (follow) next = token === undefined ? undefined : follow(token);
          else {
            if (token !== undefined) {
              if (seen.has(token)) throw new Error("Repeated cursor.");
              seen.add(token);
            }
            cursor = token;
          }
        }
        if (mode === "local") {
          count = rows.length;
          local = rows;
          rows = local.slice(loaded, loaded + size);
        }
      }
      loaded += rows.length;
      total = count;
      position += mode === "page" ? 1 : rows.length;
      const consumed = mode === "offset" ? position : loaded;
      const short =
        rows.length < size && !(mode === "offset" && total !== undefined);
      done = path
        ? next === undefined && cursor === undefined
        : rows.length === 0 ||
          short ||
          (total !== undefined && consumed >= total);
      if (done) local = undefined;
      return { rows, loaded, total, hasMore: !done };
    } finally {
      clearTimeout(timer);
      pending = undefined;
    }
  }
  return {
    // Only continuation metadata is retained. A completed local batch drops
    // its overflow and can re-read the source at the restored offset.
    checkpoint() {
      const state = { next, cursor, position, loaded, done, total };
      const visited = new Set(seen);
      const rewind = follow?.checkpoint();
      return () => {
        pending?.abort();
        ({ next, cursor, position, loaded, done, total } = state);
        seen = new Set(visited);
        rewind?.();
        if (done || !loaded) local = undefined;
      };
    },
    loadMore,
    cancel: () => pending?.abort(),
    get pending() {
      return !!pending;
    },
  };
}

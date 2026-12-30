import { resolvePath } from "../configuration/path.js";
import type { Configuration } from "../configuration/references.js";
import type { ConnectorRegistry, ConnectorRequest } from "./registry.js";

type BatchRequest = ConnectorRequest &
  Pick<
    Configuration["search"][number],
    "pagination" | "resultsPath" | "totalPath"
  >;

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
  throw new TypeError("Expected an array or result object.");
}

/** Create one isolated batch for an action and parent. Nothing is fetched until loadMore. */
export function createResultBatch(
  registry: ConnectorRegistry,
  connector: string,
  request: BatchRequest,
) {
  const { pagination, resultsPath, totalPath, ...base } =
    structuredClone(request);
  const mode = pagination?.type ?? "local";
  if (mode !== "local" && mode !== "offset" && mode !== "page")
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
  if (
    mode !== "local" &&
    (!parameter?.trim() || !limit?.trim() || parameter === limit)
  )
    throw new TypeError("Expected distinct pagination parameters.");

  let position = start,
    loaded = 0,
    pending = false,
    done = false;
  let total: number | undefined;
  let local: unknown[] | undefined;

  async function loadMore(signal?: AbortSignal): Promise<ResultPage> {
    signal?.throwIfAborted();
    if (pending || done)
      throw new Error(pending ? "Page already loading." : "Batch exhausted.");
    pending = true;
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
        const input =
          mode === "local"
            ? base
            : {
                ...base,
                parameters: {
                  ...base.parameters,
                  [parameter!]: String(position),
                  [limit!]: String(size),
                },
              };
        const { status, data } = await registry.execute(
          connector,
          input,
          signal,
        );
        signal?.throwIfAborted();
        if (status < 200 || status >= 300)
          throw new Error("Page request failed.");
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
            throw new TypeError("Expected a non-negative integer total.");
          count = reported;
        }
        if (mode === "local") {
          count = rows.length;
          local = rows;
          rows = local.slice(0, size);
        }
      }
      loaded += rows.length;
      total = count;
      position += mode === "page" ? 1 : rows.length;
      const consumed = mode === "offset" ? position : loaded;
      const short =
        rows.length < size && !(mode === "offset" && total !== undefined);
      done =
        rows.length === 0 ||
        short ||
        (total !== undefined && consumed >= total);
      if (done) local = undefined;
      return { rows, loaded, total, hasMore: !done };
    } finally {
      pending = false;
    }
  }
  return { loadMore };
}

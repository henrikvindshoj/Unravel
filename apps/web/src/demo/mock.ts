import {
  buildRestRequest,
  type Connector,
  type ConnectorResponse,
  type Entity,
} from "@unravel/engine";
import configuration from "./preview.json";

type Action = { endpoint: string };
export function bankingRoutes() {
  const routes = new Map<string, unknown[]>();
  function rows(id: string, action: Action) {
    const path = action.endpoint.replace("{{id}}", encodeURIComponent(id));
    if (!routes.has(path)) routes.set(path, []);
    return routes.get(path)!;
  }
  return { routes, rows };
}

export function bankingConnector(
  records: ReadonlyMap<string, Entity>,
  index: readonly { id: string; text: string }[],
  routes: ReadonlyMap<string, unknown[]>,
  simulate?: (
    signal: AbortSignal,
    action?: "page" | "customer" | "details" | "bulk",
  ) => Promise<ConnectorResponse | undefined>,
): Connector {
  const missing = { status: 404, data: null };
  return {
    async execute(request, signal) {
      signal.throwIfAborted();
      const { url, init } = buildRestRequest(configuration.apis, request);
      if (init.method !== "GET") return { status: 405, data: null };
      const { pathname, searchParams } = url;
      const type = pathname.startsWith("/search/") ? pathname.slice(8) : "";
      if (type && Object.hasOwn(configuration.entities, type)) {
        const query = (searchParams.get("q") ?? "").trim().toLowerCase();
        const matches = index.filter(
          ({ id, text }) =>
            text.includes(query) && records.get(id)!.key.type === type,
        );
        const after = searchParams.get("after");
        if (after === null && type === "customer" && matches.length) {
          const failure = await simulate?.(signal, "customer");
          if (failure) return failure;
        }
        if (after !== null && simulate) {
          const failure = await simulate(signal);
          if (failure) return failure;
        }
        const start =
          after === null
            ? 0
            : matches.findIndex(({ id }) => "record/" + id === after) + 1;
        const limit = Number(searchParams.get("limit") ?? 20);
        if (
          (after !== null && !start) ||
          !Number.isSafeInteger(limit) ||
          limit < 1
        )
          return { status: 400, data: null };
        const page = matches.slice(start, start + limit);
        const items = page.map(({ id }) => records.get(id)!.record);
        const cursor =
          start + items.length < matches.length
            ? "record/" + page.at(-1)!.id
            : null;
        return {
          status: 200,
          data: {
            items: structuredClone(items),
            cursor,
            total: matches.length,
          },
        };
      }
      if (pathname.startsWith("/records/")) {
        const entity = records.get(pathname.slice("/records/".length));
        if (!entity) return missing;
        const data = structuredClone(entity.record);
        // Supplemental fields are absent from search and expansion responses.
        if (entity.key.type === "payment") {
          const failure = await simulate?.(signal, "details");
          if (failure) return failure;
          data.reference = "DEMO-" + entity.key.id;
        } else if (entity.key.type === "account") {
          const { sent, received } = data.payments as {
            sent: number;
            received: number;
          };
          data.activityTotal = sent + received;
        } else if (entity.key.type === "customer") {
          data.accountCount =
            routes.get("/customers/" + entity.key.id + "/account")?.length ?? 0;
        }
        return { status: 200, data };
      }
      if (pathname.startsWith("/customers/U103/")) {
        const failure = await simulate?.(signal, "bulk");
        if (failure) return failure;
      }
      const rows = routes.get(pathname);
      return rows ? { status: 200, data: structuredClone(rows) } : missing;
    },
  };
}

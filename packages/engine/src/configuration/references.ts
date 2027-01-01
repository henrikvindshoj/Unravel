import { apiBase, validKeyHeader } from "./authentication.js";
import type { PropertyConfig } from "./text.js";
import { member, reservedKey, validSegment } from "./path.js";
import type { ConfigurationError } from "./validate.js";

// Shapes returned after the version 1.0 schema and reference checks.
type Authentication =
  | { type: "none" }
  | { type: "bearer"; credential: string }
  | { type: "apiKey"; credential: string; header: string };
interface Request {
  api: string;
  endpoint: string;
  method?: "GET" | "POST";
  label?: string;
  body?: Record<string, unknown>;
  resultsPath?: string;
  totalPath?: string;
  pagination?: {
    type: "page" | "offset" | "cursor" | "next" | "local";
    parameter?: string;
    size?: number;
    start?: number;
    limit?: string;
    cursorPath?: string;
    nextPath?: string;
  };
  map: {
    entities: Record<string, { type: string; path?: string }>;
    links?: {
      type: string;
      from: string;
      to: string;
      id: string;
      path?: string;
    }[];
  };
}
export type ResultMapping = Request["map"];

export interface Configuration {
  $schema?: string;
  name: string;
  version: "1.0";
  layout?: { spacing?: number; connectionSpacing?: number };
  apis: Record<
    string,
    { connector?: string; baseUrl: string; authentication: Authentication }
  >;
  entities: Record<
    string,
    {
      id: string;
      label: string;
      icon: string;
      color: string;
      properties: PropertyConfig[];
      title: string;
      subtitle?: string;
      actions?: Record<string, Request>;
      details?: { request: Request; policy?: "inspect" | "add" | "manual" };
      refresh?: Request;
    }
  >;
  relationships: Record<
    string,
    {
      properties?: PropertyConfig[];
      label: string;
      directed: boolean;
      style?: "solid" | "dashed";
      color?: string;
      refresh?: Request;
    }
  >;
  search: Request[];
}

type Scope = "search" | "entity" | "relationship";
function validTemplate(text: string, scope: Scope) {
  const tokens = text.split(/({{|}})/);
  // Literal, opening braces, field, closing braces, literal, ...
  if (tokens.length % 4 !== 1) return false;
  for (let i = 1; i < tokens.length; i += 4) {
    const field = tokens[i + 1]!.trim();
    if (
      tokens[i] !== "{{" ||
      tokens[i + 2] !== "}}" ||
      tokens[i - 1]!.endsWith("{") ||
      tokens[i + 3]!.startsWith("}")
    )
      return false;
    if (scope === "search") {
      if (field !== "query") return false;
    } else {
      const segments = field.split(".");
      if (segments[0] === "query" || !segments.every(validSegment))
        return false;
    }
  }
  return true;
}

export function checkReferences(
  config: Configuration,
  connectors: readonly string[] = [],
) {
  const errors: ConfigurationError[] = [];
  const apis = Object.keys(config.apis);
  const entities = Object.keys(config.entities);
  const relationships = Object.keys(config.relationships);
  const available = Array.from(new Set(["rest", ...connectors]));
  function reference(
    path: string,
    value: string,
    kind: string,
    names: string[],
  ) {
    if (!names.includes(value))
      errors.push({
        path,
        message:
          "Unknown " +
          kind +
          ". " +
          (names.length === 1 ? "Use " : "Choose from ") +
          names.join(", ") +
          ".",
      });
  }
  function fieldPath(path: string, field: string) {
    if (!field.split(".").every(validSegment))
      errors.push({
        path,
        message: "Field paths cannot contain prototype keys.",
      });
  }
  function properties(path: string, fields: { field: string }[]) {
    fields.forEach((p, i) =>
      fieldPath(path + ".properties[" + i + "].field", p.field),
    );
  }
  function template(path: string, text: string, scope: Scope) {
    if (!validTemplate(text, scope))
      errors.push({
        path,
        message:
          scope === "search"
            ? "Search placeholders must use {{query}}."
            : "Expected a safe " +
              scope +
              " field path such as {{id}}. The query variable is only available in search.",
      });
  }
  function body(path: string, value: unknown, scope: Scope) {
    // JSON bodies have no schema depth limit.
    const pending = [{ path, value }];
    while (pending.length) {
      const item = pending.pop()!;
      if (typeof item.value === "string")
        template(item.path, item.value, scope);
      else if (item.value && typeof item.value === "object") {
        for (const [key, child] of Object.entries(item.value)) {
          const childPath =
            item.path +
            (Array.isArray(item.value) ? "[" + key + "]" : member(key));
          if (reservedKey(key) || key.includes("{{") || key.includes("}}"))
            errors.push({
              path: childPath,
              message: "Use a literal, non-reserved JSON key.",
            });
          else pending.push({ path: childPath, value: child });
        }
      }
    }
  }
  function request(path: string, req: Request, scope: Scope) {
    reference(path + ".api", req.api, "API", apis);
    template(path + ".endpoint", req.endpoint, scope);
    for (const key of ["resultsPath", "totalPath"] as const) {
      if (req[key]) fieldPath(path + "." + key, req[key]);
    }
    const paging = req.pagination;
    if (
      paging?.type === "page" ||
      paging?.type === "offset" ||
      paging?.type === "cursor"
    ) {
      if (!paging.parameter?.trim())
        errors.push({
          path: path + ".pagination.parameter",
          message: "Enter a parameter name.",
        });
      if (
        (paging.type !== "cursor" || paging.limit !== undefined) &&
        (!paging.limit?.trim() || paging.parameter === paging.limit)
      )
        errors.push({
          path: path + ".pagination.limit",
          message: "Use a separate limit parameter.",
        });
    }
    for (const key of ["size", "start"] as const) {
      if (paging?.[key] !== undefined && !Number.isSafeInteger(paging[key]))
        errors.push({
          path: path + ".pagination." + key,
          message: "Expected a safe integer.",
        });
    }
    for (const key of ["cursorPath", "nextPath"] as const) {
      if (req.pagination?.[key])
        fieldPath(path + ".pagination." + key, req.pagination[key]);
    }
    if (req.body) {
      if (req.method !== "POST")
        errors.push({
          path: path + ".body",
          message: "Only retrieval POST requests accept a JSON body.",
        });
      body(path + ".body", req.body, scope);
    }
    const aliases = Object.keys(req.map.entities);
    if (scope === "entity") aliases.push("$source");
    for (const [name, entry] of Object.entries(req.map.entities)) {
      const base = path + ".map.entities" + member(name);
      if (entry.path) fieldPath(base + ".path", entry.path);
      reference(base + ".type", entry.type, "entity type", entities);
    }
    req.map.links?.forEach((link, i) => {
      const base = path + ".map.links[" + i + "]";
      fieldPath(base + ".id", link.id);
      if (link.path) fieldPath(base + ".path", link.path);
      reference(base + ".type", link.type, "relationship type", relationships);
      for (const end of ["from", "to"] as const)
        reference(base + "." + end, link[end], "endpoint", aliases);
    });
  }

  for (const [name, api] of Object.entries(config.apis)) {
    const path = "$.apis" + member(name);
    reference(
      path + ".connector",
      api.connector ?? "rest",
      "connector",
      available,
    );
    const auth = api.authentication;
    if (auth.type !== "none" && !auth.credential.trim())
      errors.push({
        path: path + ".authentication.credential",
        message: "Enter a credential lookup name.",
      });
    if (auth.type === "apiKey" && !validKeyHeader(auth.header))
      errors.push({
        path: path + ".authentication.header",
        message: "Use a custom API key header such as X-API-Key.",
      });
    if (api.baseUrl.includes("{{") || api.baseUrl.includes("}}"))
      errors.push({
        path: path + ".baseUrl",
        message: "API base URLs cannot contain placeholders.",
      });
    else {
      try {
        apiBase(api.baseUrl);
      } catch {
        errors.push({
          path: path + ".baseUrl",
          message: "Expected a valid HTTPS API base URL.",
        });
      }
    }
  }
  config.search.forEach((req, i) =>
    request("$.search[" + i + "]", req, "search"),
  );
  for (const [name, entity] of Object.entries(config.entities)) {
    const path = "$.entities" + member(name);
    fieldPath(path + ".id", entity.id);
    properties(path, entity.properties);
    template(path + ".title", entity.title, "entity");
    if (entity.subtitle)
      template(path + ".subtitle", entity.subtitle, "entity");
    for (const [action, req] of Object.entries(entity.actions ?? {})) {
      const actionPath = path + ".actions" + member(action);
      if (!req.label?.trim())
        errors.push({
          path: actionPath + ".label",
          message: "An action requires a display label.",
        });
      request(actionPath, req, "entity");
    }
    if (entity.details)
      request(path + ".details.request", entity.details.request, "entity");
    if (entity.refresh) request(path + ".refresh", entity.refresh, "entity");
  }
  for (const [name, relationship] of Object.entries(config.relationships)) {
    const path = "$.relationships" + member(name);
    properties(path, relationship.properties ?? []);
    template(path + ".label", relationship.label, "relationship");
    if (relationship.refresh)
      request(path + ".refresh", relationship.refresh, "relationship");
  }
  return errors;
}

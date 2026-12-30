import { RequestFailure } from "./recovery.js";
import { apiBase, checkPath, unsafe } from "../configuration/authentication.js";
import {
  credentialScope,
  checkCredential,
  type CredentialProvider,
  type CredentialScope,
  type AuthSettings,
} from "./credentials.js";
import { reservedKey, resolvePath } from "../configuration/path.js";
import type { Connector, ConnectorRequest } from "./registry.js";
import { read } from "./read.js";

type APIs = Readonly<
  Record<
    string,
    {
      baseUrl: string;
      authentication: AuthSettings;
      connector?: string;
    }
  >
>;

const placeholder = /{{\s*([\w.-]+)\s*}}/g;
function value(variables: unknown, path: string) {
  const result = resolvePath(variables, path);
  if (result === undefined) throw new TypeError("Missing request variable.");
  return result;
}

function substitute(text: string, variables: unknown, encode: boolean) {
  if (/{{|}}/.test(text.replace(placeholder, "")))
    throw new TypeError("Invalid request template.");
  return text.replace(placeholder, (_, path: string) => {
    const field = value(variables, path);
    if (
      typeof field !== "string" &&
      typeof field !== "boolean" &&
      !(typeof field === "number" && Number.isFinite(field))
    )
      throw new TypeError("Expected a scalar request variable.");
    return encode
      ? encodeURIComponent(String(field)).replace(
          /[!'()*]/g,
          (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
        )
      : String(field);
  });
}

// Copy data into plain JSON. Never evaluate accessors or interpolate replacements again.
function json(input: unknown, variables: unknown, depth = 0): unknown {
  if (depth > 64) throw new TypeError("Request body is too deep.");
  if (typeof input === "string" && variables !== undefined) {
    const token = /^{{\s*([\w.-]+)\s*}}$/.exec(input);
    return token
      ? json(value(variables, token[1]!), undefined, depth + 1)
      : substitute(input, variables, false);
  }
  if (
    input === null ||
    typeof input === "string" ||
    typeof input === "boolean" ||
    (typeof input === "number" && Number.isFinite(input))
  )
    return input;
  if (typeof input !== "object")
    throw new TypeError("Expected JSON request data.");
  const prototype = Object.getPrototypeOf(input);
  const array = Array.isArray(input);
  if (
    prototype !== null &&
    prototype !== (array ? Array.prototype : Object.prototype)
  )
    throw new TypeError("Expected plain JSON request data.");
  const output: Record<string, unknown> = {};
  const keys = Object.keys(input);
  if (
    array &&
    (keys.length !== input.length || keys.some((key, i) => key !== String(i)))
  )
    throw new TypeError("Expected a dense JSON array.");
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(input, key)!;
    if (
      reservedKey(key) ||
      !Object.hasOwn(field, "value") ||
      (variables !== undefined && /{{|}}/.test(key))
    )
      throw new TypeError("Unsafe request property.");
    output[key] = json(field.value, variables, depth + 1);
  }
  return array ? Object.values(output) : output;
}

export function requestUrl(base: URL, request: ConnectorRequest) {
  const prefix = base.pathname.replace(/\/$/, "") + "/";
  const { endpoint, variables = {} } = request;
  if (
    !/^\/[^/]/.test(endpoint) ||
    /[#\\]/.test(endpoint) ||
    endpoint.trim() !== endpoint ||
    /[\r\n\t]/.test(endpoint)
  )
    throw unsafe();
  const relative = substitute(endpoint, variables, true);
  const path = relative.split("?", 1)[0]!;
  checkPath(path);
  const url = new URL(base.origin + prefix + relative.slice(1));
  if (url.origin !== base.origin || !url.pathname.startsWith(prefix))
    throw unsafe();
  for (const [key, param] of Object.entries(request.parameters ?? {}))
    url.searchParams.set(key, param);

  return url;
}

/** Resolve one configured action without dispatching it. */
export function buildRestRequest(apis: APIs, request: ConnectorRequest) {
  const api = Object.hasOwn(apis, request.api) ? apis[request.api] : undefined;
  if (!api) throw new TypeError("Unknown API.");
  const base = apiBase(api.baseUrl);
  const url = requestUrl(base, request);
  const method = request.method ?? "GET";
  if (method !== "GET" && method !== "POST")
    throw new TypeError("Unsupported request method.");
  const headers: Record<string, string> = { Accept: "application/json" };
  const init: RequestInit = {
    method,
    headers,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    mode: "cors",
    referrerPolicy: "no-referrer",
  };
  if (request.body !== undefined) {
    if (method !== "POST")
      throw new TypeError("GET cannot have a request body.");
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(json(request.body, request.variables ?? {}));
    if (new TextEncoder().encode(init.body).length > 1024 * 1024)
      throw new RangeError("Request body exceeds 1 MiB.");
  }
  return { url, init };
}

export function getCredentialScope(apis: APIs, api: string) {
  if (!Object.hasOwn(apis, api)) throw new TypeError("Unknown API.");
  const settings = apis[api]!;
  if ((settings.connector ?? "rest") !== "rest")
    throw new TypeError("Expected a REST API.");
  return settings.authentication.type === "none"
    ? undefined
    : credentialScope(
        api,
        apiBase(settings.baseUrl).origin,
        settings.authentication,
      );
}

export function createRestConnector(
  apis: APIs,
  provider?: CredentialProvider,
  onAuthenticationRequired?: (scope: CredentialScope) => void,
): Connector {
  const scope = structuredClone(apis);
  return {
    apiBaseUrl(api) {
      if (!Object.hasOwn(scope, api)) throw new TypeError("Unknown API.");
      return scope[api]!.baseUrl;
    },
    async execute(request, signal) {
      signal.throwIfAborted();
      const name = request.api;
      const { url, init } = buildRestRequest(scope, { ...request, api: name });
      const api = scope[name]!;
      if ((api.connector ?? "rest") !== "rest")
        throw new TypeError("Expected a REST API.");
      let secret: string | undefined;
      const destination =
        api.authentication.type === "none"
          ? undefined
          : credentialScope(name, url.origin, api.authentication);
      if (destination) {
        try {
          secret = await provider?.(destination, signal);
        } catch {
          signal.throwIfAborted();
          throw new Error("Credential provider failed.");
        }
        signal.throwIfAborted();
        if (secret === undefined) {
          onAuthenticationRequired?.(destination);
          throw new RequestFailure("authentication");
        }
        checkCredential(secret);
        const headers = new Headers(init.headers);
        headers.set(
          destination.header,
          destination.type === "bearer" ? "Bearer " + secret : secret,
        );
        init.headers = headers;
      }
      let response: Response;
      try {
        response = await fetch(url, { ...init, signal });
      } catch {
        signal.throwIfAborted();
        throw new RequestFailure("network");
      }
      if (
        response.redirected ||
        (response.status >= 300 && response.status < 400)
      ) {
        void response.body?.cancel().catch(() => {});
        throw new Error("API redirect refused.");
      }
      const headers = Object.fromEntries(response.headers);
      const echoesSecret = (text: unknown) =>
        secret !== undefined &&
        typeof text === "string" &&
        text.includes(secret);
      if (
        secret &&
        Object.entries(headers).some(
          ([key, value]) => echoesSecret(key) || echoesSecret(value),
        )
      ) {
        void response.body?.cancel().catch(() => {});
        throw new Error("Unsafe API response.");
      }
      const text = response.body
        ? await read(
            response.body,
            signal,
            16 * 1024 * 1024,
            new RangeError("API response exceeds 16 MiB."),
          ).catch((error) => {
            signal.throwIfAborted();
            if (secret) throw new Error("Could not read API response.");
            throw error;
          })
        : "";
      let data: unknown = null;
      if (response.ok && text) {
        try {
          data = JSON.parse(text, (key, field: unknown) => {
            if (reservedKey(key) || echoesSecret(key) || echoesSecret(field))
              throw new TypeError();
            return field;
          });
        } catch {
          throw new RequestFailure("malformed");
        }
      }
      signal.throwIfAborted();
      if (response.status === 401 && destination)
        onAuthenticationRequired?.(destination);
      return {
        status: response.status,
        headers,
        data,
      };
    },
  };
}

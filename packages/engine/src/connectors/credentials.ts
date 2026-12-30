import { validKeyHeader } from "../configuration/authentication.js";

export interface CredentialScope {
  readonly api: string;
  readonly origin: string;
  readonly type: "apiKey" | "bearer";
  readonly credential: string;
  readonly header: string;
}

export type CredentialProvider = (
  scope: CredentialScope,
  signal: AbortSignal,
) => string | undefined | Promise<string | undefined>;

export interface AuthSettings {
  type: string;
  credential?: string;
  header?: string;
}

export function credentialScope(
  api: string,
  origin: string,
  auth: AuthSettings,
): CredentialScope {
  const { type, credential } = auth;
  const header = type === "bearer" ? "Authorization" : auth.header;
  if (
    !credential?.trim() ||
    (type !== "bearer" && type !== "apiKey") ||
    !header ||
    (type === "apiKey" && !validKeyHeader(header))
  )
    throw new TypeError("Invalid API authentication settings.");
  return Object.freeze({ api, origin, type, header, credential });
}

export function checkCredential(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[!-~]+$/.test(value))
    throw new TypeError(
      "Enter a credential without spaces or control characters.",
    );
}

function key(scope: CredentialScope) {
  return JSON.stringify([
    scope.api,
    scope.origin,
    scope.type,
    scope.header,
    scope.credential,
  ]);
}

/** A workspace owns this store. Only the provider reads the private values. */
export class SessionCredentials {
  readonly #values = new Map<string, string>();
  readonly provide: CredentialProvider = (scope) =>
    this.#values.get(key(scope));

  set(scope: CredentialScope, value: string) {
    checkCredential(value);
    this.#values.set(key(scope), value);
  }
  has(scope: CredentialScope) {
    return this.#values.has(key(scope));
  }
  remove(scope: CredentialScope) {
    this.#values.delete(key(scope));
  }
  clear() {
    this.#values.clear();
  }
}

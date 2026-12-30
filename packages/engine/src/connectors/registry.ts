export interface ConnectorRequest {
  readonly api: string;
  readonly endpoint: string;
  readonly method?: "GET" | "POST";
  readonly variables?: Readonly<Record<string, unknown>>;
  readonly parameters?: Readonly<Record<string, string>>;
  readonly body?: Readonly<Record<string, unknown>>;
}

export interface ConnectorResponse {
  readonly status: number;
  readonly data: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface Connector {
  /** Trusted destination for validating next links, never supplied by a response. */
  apiBaseUrl?(api: string): string;
  execute(
    request: ConnectorRequest,
    signal: AbortSignal,
  ): Promise<ConnectorResponse>;
  dispose?(): void;
}

interface Entry {
  connector: Connector;
  lifetime: AbortController;
}

function release(entry: Entry) {
  entry.lifetime.abort();
  entry.connector.dispose?.();
}

/** One registry per engine. Only trusted host code supplies implementations. */
export class ConnectorRegistry {
  readonly #entries = new Map<string, Entry>();
  #disposed = false;

  get names(): readonly string[] {
    return [...this.#entries.keys()];
  }

  #active() {
    if (this.#disposed) throw new Error("Connector registry is disposed");
  }

  register(
    name: string,
    connector: Connector,
    options: { replace?: boolean } = {},
  ) {
    this.#active();
    if (!name || name.trim() !== name)
      throw new TypeError("Invalid connector name");
    if (typeof connector?.execute !== "function")
      throw new TypeError("Expected a connector with execute()");
    const previous = this.#entries.get(name);
    if (previous && !options.replace)
      throw new Error("Duplicate connector: " + name);
    if (previous?.connector === connector) return;
    if (
      [...this.#entries.values()].some((entry) => entry.connector === connector)
    )
      throw new Error("Connector instance already registered");
    this.#entries.set(name, { connector, lifetime: new AbortController() });
    if (previous) release(previous);
  }

  apiBaseUrl(name: string, api: string) {
    this.#active();
    return this.#entries.get(name)?.connector.apiBaseUrl?.(api);
  }

  async execute(
    name: string,
    request: ConnectorRequest,
    caller?: AbortSignal,
  ): Promise<ConnectorResponse> {
    this.#active();
    const entry = this.#entries.get(name);
    if (!entry) throw new Error("Unknown connector: " + name);
    const signal = AbortSignal.any(
      caller ? [entry.lifetime.signal, caller] : [entry.lifetime.signal],
    );
    signal.throwIfAborted();
    // Settle even if a host ignores cancellation or never responds.
    const response = await new Promise<ConnectorResponse>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      const cleanup = () => signal.removeEventListener("abort", abort);
      try {
        entry.connector.execute(request, signal).then(
          (value) => {
            cleanup();
            resolve(value);
          },
          (error) => {
            cleanup();
            reject(error);
          },
        );
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
    signal.throwIfAborted();
    return response;
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    const entries = [...this.#entries.values()];
    this.#entries.clear();
    const errors: unknown[] = [];
    for (const entry of entries) {
      try {
        release(entry);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(errors, "Connector cleanup failed");
  }
}

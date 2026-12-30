import {
  validateConfiguration,
  type ConfigurationError,
} from "../configuration/validate.js";
import type { Configuration } from "../configuration/references.js";
import { reservedKey } from "../configuration/path.js";

export const configurationByteLimit = 1024 * 1024;
const tooLarge = "Configuration exceeds the 1 MiB limit.";
const networkError =
  "Could not read the configuration. Check the URL, network and server CORS settings.";

export class ConfigurationLoadError extends Error {
  constructor(
    message: string,
    readonly errors: ConfigurationError[] = [],
  ) {
    super(message);
    this.name = "ConfigurationLoadError";
  }
}

async function retrieve(source: string, signal: AbortSignal) {
  const url = URL.canParse(source) ? new URL(source) : undefined;
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new ConfigurationLoadError(
      "Enter an HTTPS URL without credentials or a fragment.",
    );
  }
  const response = await fetch(url, {
    method: "GET",
    credentials: "omit",
    mode: "cors",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw new ConfigurationLoadError(
      "The server returned HTTP " +
        response.status +
        " without a usable configuration.",
    );
  }
  return response.body;
}

// Bound decoded response bytes even with compression or no Content-Length.
async function read(stream: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = stream.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      text = "";
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) return text + decoder.decode();
      size += chunk.value.byteLength;
      if (size > configurationByteLimit)
        throw new ConfigurationLoadError(tooLarge);
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

/** Stage a candidate. The caller decides when to replace its active workspace. */
export async function loadConfiguration(
  source: Blob | string,
  options: { signal?: AbortSignal; connectors?: readonly string[] } = {},
): Promise<Configuration> {
  const signal = options.signal ?? new AbortController().signal;
  signal.throwIfAborted();
  if (typeof source !== "string" && source.size > configurationByteLimit)
    throw new ConfigurationLoadError(tooLarge);
  let text: string;
  try {
    const stream =
      typeof source === "string"
        ? await retrieve(source, signal)
        : source.stream();
    text = await read(stream, signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ConfigurationLoadError) throw error;
    throw new ConfigurationLoadError(
      typeof source === "string"
        ? networkError
        : "Could not read the file. Choose a UTF-8 JSON file.",
    );
  }
  signal.throwIfAborted();
  let data: unknown;
  try {
    data = JSON.parse(text, (key, value: unknown) => {
      if (reservedKey(key))
        throw new ConfigurationLoadError(
          "The configuration contains a reserved property name.",
        );
      return value;
    });
  } catch (error) {
    if (error instanceof ConfigurationLoadError) throw error;
    throw new ConfigurationLoadError(
      "Invalid JSON. Check the file contents and try again.",
    );
  }
  const errors = validateConfiguration(data, options);
  if (errors.length)
    throw new ConfigurationLoadError("Check the configuration fields.", errors);
  return data as Configuration;
}

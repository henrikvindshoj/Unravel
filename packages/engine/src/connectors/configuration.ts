import { read } from "./read.js";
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
    text = await read(
      stream,
      signal,
      configurationByteLimit,
      new ConfigurationLoadError(tooLarge),
    );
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

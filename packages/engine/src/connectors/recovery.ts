const messages = {
  timeout: "The request timed out.",
  authentication: "API credential required. Sign in again to continue.",
  forbidden: "You don’t have access to these records.",
  rateLimit: "Too many requests. Wait before retrying.",
  server: "The service is temporarily unavailable.",
  malformed: "The service returned invalid data.",
  network: "Could not reach the service.",
  rejected: "The service rejected the request.",
};

export class RequestFailure extends Error {
  constructor(
    readonly category: keyof typeof messages,
    readonly status?: number,
  ) {
    super(messages[category]);
    this.name = "RequestFailure";
  }

  static http(status: number) {
    if (!Number.isInteger(status) || status < 100 || status > 599)
      return new RequestFailure("malformed");
    if (status === 401) return new RequestFailure("authentication", status);
    if (status === 403) return new RequestFailure("forbidden", status);
    if (status === 429) return new RequestFailure("rateLimit", status);
    if (status === 408 || status === 504)
      return new RequestFailure("timeout", status);
    return new RequestFailure(status >= 500 ? "server" : "rejected", status);
  }
}

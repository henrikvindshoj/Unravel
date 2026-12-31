# Security and privacy

Use synthetic data while the project is in development. Snapshots and PNG files can contain private information. The initial format is plaintext. Do not post genuine records, credentials, request logs or customer screenshots in issues.

## Implementation rules

- No telemetry, runtime CDN or implicit transmission to a project server. Requests require configured destinations and deliberate action.
- Validate untrusted files and API records. Render text only. Never execute configuration code. Reject dangerous object keys and private data in URLs. Limit accepted document and record sizes.
- Use in-memory credentials scoped to a confirmed API and origin. Never serialize secrets, include them in logs or attach them to a redirected request. Validate every continuation before dispatch. Credentials supplied through host adapters follow the same rules.
- Keep production deployment separate from PR checks. Use read-only workflow permissions by default. Do not execute untrusted PR code with deployment credentials.

Report suspected issues privately to the maintainer using GitHub private vulnerability reporting if available. Otherwise request a private contact channel without publishing reproduction details.

See the [production privacy and license review](docs/PRIVACY_REVIEW.md) for audited data flows, offline traces and shipped notices.

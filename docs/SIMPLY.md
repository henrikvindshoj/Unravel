# Unravel on Simply.com

The [Quality workflow](../.github/workflows/contracts.yml) tests pull requests without deployment credentials. On pushes to main or a manual run on main, it archives the tested app. With the repository variable `SIMPLY_DEPLOY_ENABLED=true`, it deploys that artifact to TEST. Review the live TEST build before approving production in GitHub Actions. Both jobs check the current main revision and use the same artifact ID. Production also compares every current TEST file with that artifact.

| GitHub environment | Host | SIMPLY_REMOTE_DIR | Review |
|---|---|---|---|
| TEST | test-unravel.vindshoej.dk | /test-unravel/ | Automatic |
| production | unravel.vindshoej.dk | /unravel/ | Owner approval |

## Set up each site

1. In Simply.com under the vindshoej.dk website, create the subdomain with the dedicated folder in the table. Confirm DNS points to this hosting product. Leave other sites and the domain root unchanged.
2. Enable a certificate for this exact host and forced HTTPS. The HTTP root must redirect directly to its HTTPS equivalent. Provide a temporary index.html if needed so the HTTPS root returns 200. Preserve host-managed rules and certificate validation paths. Verify JavaScript and CSS MIME types. Do not copy another app's content security policy. The engine compiles bundled schemas with Ajv, uses blob previews and allows configured HTTPS API destinations.
3. Restrict both GitHub environments to main. Require owner review for production and disable admin bypass. In each environment set the directory variable above and add `SIMPLY_FTP_USERNAME` and `SIMPLY_FTP_PASSWORD` as secrets. Use folder-restricted accounts where possible. Never put passwords in variables, files or logs.
4. Once TEST is ready, enable the repository variable and run Quality on main. Open the TEST homepage and `?banking`. Check search, a saved snapshot, PNG export and the plain TypeScript example. Only approve production when its own site is ready. GitHub Pages remains an independent manual workflow.

## Failure and recovery

The publisher requires verified TLS, encrypted FTP data and an HTTPS probe of the destination. It stages files before renaming, publishes index.html last and checks the public bytes against the archive. It leaves existing hashed assets and .htaccess intact. A failure during renames can leave a partial update. Retry the current main build after correcting the cause or merge a revert and promote the restored build. Disable future deployments by setting `SIMPLY_DEPLOY_ENABLED=false`. Reject any obsolete pending reviews.

Run `python3 -B -m unittest discover -s deploy` and, after `pnpm build`, `python3 -B deploy/simply.py --check` for offline checks.

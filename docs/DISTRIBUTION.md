# Static distribution and GitHub Pages

One production build serves the app at a domain root or a project directory such as `/Unravel/`. The banking demo uses local assets and synthetic data. Live configurations can send requests to their configured APIs. Review the [privacy notes](PRIVACY_REVIEW.md) before hosting.

## Download and serve

1. Open [Quality runs](https://github.com/henrikvindshoj/Unravel/actions/workflows/contracts.yml). Choose a successful **push** to **main** and check its commit SHA.
2. Download `unravel-static-<sha>-<attempt>` under Artifacts. Extract the ZIP into an empty directory. Keep both HTML files, the complete `assets` directory and the three license files together. Artifacts are retained for 30 days.
3. Serve the extracted directory over HTTP. For a local check, run this inside the directory containing `index.html`.

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [the app](http://127.0.0.1:8080/) or [the banking demo](http://127.0.0.1:8080/?banking). Stop the server with Ctrl+C. To serve under a prefix, place the same files in an `Unravel` directory, serve its parent and open [the nested demo](http://127.0.0.1:8080/Unravel/?banking). Use a trailing slash. The application requires an HTTP origin for its JavaScript modules.

To build locally, run `pnpm install --frozen-lockfile` and `pnpm build` at the repository root. Serve the contents of `apps/web/dist`. A static server should serve index.html for directories and return the correct JavaScript and CSS media types. Missing assets must return 404. Replace the whole directory together on upgrade and revalidate HTML so it points to the current hashed files.

## Review and publish

The [Quality workflow](../.github/workflows/contracts.yml) produces the downloadable site only after the checks on a main push pass. Pull requests run the same tests with read-only repository access. Neither event publishes a site.

The [Pages workflow](../.github/workflows/pages.yml) requires a manual dispatch followed by environment review. It promotes files from Quality without installing dependencies, running a build or checking out application code in the publishing job.

1. For the first approved publication, select **GitHub Actions** as the source in **Settings → Pages**. In **Settings → Environments → github-pages**, require a maintainer reviewer and restrict deployment to the `main` branch. Keep these protections when changing the hosting configuration.
2. Review the candidate's Quality report and extracted files. Under **Actions → Publish reviewed Pages build**, choose **Run workflow**, select `main` and enter the full reviewed commit SHA. A different branch or mismatched SHA skips preparation.
3. Preparation checks for a required reviewer rule, finds a successful Quality push for that exact SHA and downloads its static artifact. Missing protection, failed checks or expired artifacts stop publication. If the artifact expired, rerun Quality on current main and review the new artifact before dispatch.
4. Review the pending **github-pages** deployment in Actions. Only the deployment job has Pages write and identity token permissions. It checks that main still points to the reviewed SHA before publishing. If main advanced, review the new build and start again.
5. Use the deployment URL from Actions. Check the home page, `?banking`, `vanilla.html?adapters` and `third-party-licenses.md` beneath that URL. Keep the last known good ZIP for static-server rollback. For Pages, revert the change through a reviewed PR and publish the resulting tested main build.

See GitHub's [Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and [environment protection rules](https://docs.github.com/en/rest/deployments/environments) for hosting prerequisites.

## Verify the distribution

After building and [installing Playwright browsers](TESTING.md#running-the-suites), run `pnpm test:browser tests/browser/distribution.spec.ts`. The [test](../tests/browser/distribution.spec.ts) serves the same files at `/` and `/Unravel/` using a loopback server without a history fallback. It checks relative script, preload and stylesheet paths, the archived prototype link, the plain TypeScript example, lazy-loaded embedded graphs and navigation back to banking.

External requests and sockets are blocked. After the shell loads, the test disconnects the browser, changes theme, resizes the window, searches for U101 and expands outgoing payments to 17 entities and 16 connections. The first page load still requires the static host.

# Clipstack

Paste a batch of public X or Twitter post links to download the attached videos. Clipstack picks the highest-bitrate MP4 for each attachment and skips duplicate post links. You can save files individually or as a ZIP of up to 256 MiB of video data.

## Run locally

1. Install Node.js 24 or newer and run `npm ci`.
2. Copy `.env.example` to `.env`. Set `X_BEARER_TOKEN` to an X API app bearer token with access to [Get Posts by IDs](https://docs.x.com/x-api/posts/get-posts-by-ids).
3. Run `npm run resolver` in one terminal and `npm run dev` in another.
4. Open the local URL Vite prints. The dev server forwards resolver requests to port 8787.

## Publish on GitHub Pages

1. Run `npm run resolver` on a Node host behind HTTPS. Set `HOST=0.0.0.0` if the host needs it, and set `ALLOWED_ORIGIN` to the Pages origin, such as `https://your-account.github.io`. Keep the repository path and trailing slash out of the origin.
2. Set `X_BEARER_TOKEN` on the Node host. Set `RESOLVER_KEY` to a private access key if the resolver is reachable from the internet. Lookup requests use your X API account.
3. Push the project to GitHub. In **Settings → Pages → Build and deployment**, select **GitHub Actions**.
4. Optionally set the repository Actions variable `VITE_RESOLVER_URL` to your HTTPS resolver URL, then run **Deploy to GitHub Pages**.
5. On the published site, open **Settings** to enter or override the resolver URL. Enter the resolver access key if you configured one.

GitHub Pages serves the compiled interface. The Node service handles X API requests and streams MP4s from X’s video CDN. Keep the X API token out of the repository and frontend build. [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

# BulkTwitterDL

Paste up to 100 public X or Twitter post links to download the attached videos as MP4s or a ZIP. BulkTwitterDL skips duplicate links and selects the highest-bitrate MP4 that FxTwitter lists for each video. ZIPs can include up to 256 MiB of video data.

The browser sends public post IDs to [FxTwitter](https://github.com/FxEmbed/FxEmbed) for lookup and downloads videos directly from X's video CDN. No API key or separate server is required. Downloads depend on both services being available.

## Run locally

Install Node.js 24 or newer. Run `npm ci` and then `npm run dev`. Open the URL Vite prints.

## Publish on GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the source. The included workflow builds and publishes the site on each push to `main`. You can also run **Deploy to GitHub Pages** from the Actions tab.

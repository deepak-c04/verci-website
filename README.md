# Aurafy website preview

This is a self-contained, dependency-free static site. The current Mac early preview is Aurafy 2.2.40 build 96 (tag `aurafy-preview-2026-12-11-2.2.40-build-96-macos`). The Windows ZIPs remain Aurafy 2.2.22 build 55 (tag `aurafy-preview-2026-12-02-2.2.22-build-55-windows`). The GitHub Pages workflow validates the pages, JavaScript, and release assets before deploying. App ZIPs stay attached to GitHub Releases.

## Preview locally

From the project root, run:

```sh
python3 -m http.server 8080
```

Then open http://localhost:8080/ from this repository root. In the larger verci workspace, use http://localhost:8080/website/.

Download buttons in `index.html` link straight to the platform-specific GitHub preview assets, so they work without JavaScript. When the page is opened from a file or from a path containing `/website/`, `site.js` points them at ZIPs built in `../dist/` instead. The `lyrics.html` route is a local-file Web Lyrics stage: audio, artwork, lyrics, and translations stay in the browser and it does not connect to Spotify.

## Published layout

The site expects the published files to preserve this relationship:

```text
verci-website/       # public repository; contains only this website and its Pages workflow
  index.html
  lyrics.html
  lyrics-stage.css
  lyrics-stage.mjs
  lyrics-stage-core.mjs
  styles.css
  site.js
  privacy.html
  aurafy-mark.svg
  aurafy.ico
  aurafy-apple-touch-icon.png
  og-image.png
  assets/visualizer-examples/  # three responsive product screenshots
  robots.txt
  sitemap.xml
  .github/workflows/pages.yml
Aurafy early preview # GitHub prerelease assets: Mac build 96 and Windows build 55 ZIPs
```

The large ZIPs stay in GitHub Releases so the Pages artifact remains small. The repository contains no desktop app source or unpacked build directories; the visualizer examples are the only product screenshots shipped with the site. The app packages are early previews: the Mac app is not notarized and the Windows packages are unsigned.

Before calling Aurafy a production release, replace the preview downloads with signed/notarized releases, verify installation on target Mac and Windows devices, and update the download links and support notes. The website itself makes no analytics, cookie, or third-party font requests. Browsers contact GitHub only when a visitor chooses a release download.

## Copyright

© 2026 Aurafy. All rights reserved. No licence is granted to copy, modify or redistribute this website, the Aurafy apps or their code.

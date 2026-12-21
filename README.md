# ango.down

A Portuguese-language, responsive audio downloader interface with a small Node HTTP service. The flow accepts one public YouTube video link at a time, converts its audio to MP3, M4A, WAV, or OPUS, then streams the result to the browser.

## Run locally

Requirements: Node.js 20+, `yt-dlp`, and FFmpeg available on the server's `PATH`. For example, on Debian/Ubuntu:

```sh
sudo apt-get install ffmpeg
python3 -m pip install -U yt-dlp
```

Then start the app:

```sh
npm install
npm run dev
```

Open `http://localhost:4174`. In development, Vite serves the frontend on port `4174` and proxies `/api` to the Node service on port `4175`.

For a production build:

```sh
npm run build
npm start
```

The Node process serves `dist/` and the `/api/health` and `/api/download` endpoints on `PORT` (default `4174`). Optional executable overrides: `YTDLP_PATH` and `FFMPEG_PATH`.

The conversion service has bounded defaults: two simultaneous jobs, six requests per minute per address, 20-minute source limit, and 80 MB output limit. It only accepts standard public YouTube URL forms; it does not accept cookies, accounts, playlists, private links, or DRM workarounds.

## Usage and rights

Only download audio you created, are authorized to use, or that is explicitly offered for download. Users must confirm authorization before a request is sent. The service does not bypass private access controls or DRM. Review the applicable platform terms and local law before deploying the service.

## Project references

- [difyz9/ytb2bili](https://github.com/difyz9/ytb2bili): informed the staged download → audio-extraction workflow and the visible processing states. No source code from that project is vendored.
- [pbakaus/impeccable](https://github.com/pbakaus/impeccable): informed the accessibility, responsive, and interaction-quality checklist and the deliberate visual direction. Its full design-agent engine could not be fetched in this environment.

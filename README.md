# Video Extractor

Paste a video link and get its title, thumbnail, duration and a direct stream URL, with an HTML5
player and a download/open link. Nothing is downloaded on the server: yt-dlp runs with
`download=False`, so the response is a few KB of JSON and no file touches the function's disk.

- **Frontend** — React + Vite (`src/App.jsx`), responsive, with a spinner, error handling and a
  results card.
- **Backend** — a Vercel Python function at `api/index.py` using FastAPI and yt-dlp.
- **Routing** — `vercel.json` sends `/api/*` to the Python function and every other path to the
  built React app.

```
.
├── api/index.py          # FastAPI app: GET /api/extract
├── src/
│   ├── App.jsx           # URL input, submit flow, results card
│   ├── main.jsx
│   └── index.css
├── index.html
├── package.json
├── vite.config.js        # React plugin + /api dev proxy
├── requirements.txt      # fastapi + yt-dlp[default]
└── vercel.json           # /api/* → api/index.py, everything else → index.html
```

## API

`GET /api/extract?url=<video-url>`

```json
{
  "title": "Big Buck Bunny",
  "thumbnail": "https://…/thumb.jpg",
  "duration": 596,
  "url": "https://…/video.mp4",
  "ext": "mp4",
  "uploader": "Blender Foundation",
  "webpage_url": "https://…"
}
```

yt-dlp is configured with `download=False` and `format="best[ext=mp4]/best"`, so it resolves a
single progressive MP4 where one exists and otherwise the best single file. Playlists are rejected
rather than expanded.

| Status | Meaning                                                                |
| ------ | ---------------------------------------------------------------------- |
| `200`  | Metadata and a direct stream URL.                                      |
| `400`  | Not an http(s) URL, or the URL points to a playlist.                   |
| `422`  | yt-dlp could not read the page, the host is unreachable, or no direct file URL exists. |
| `502`  | Unexpected extractor failure.                                          |

CORS is enabled for `GET`/`OPTIONS` so the API can also be called directly from another origin.
Interactive docs: `/api/docs`.

## Run it locally

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt uvicorn[standard]

# Terminal 1 — API on port 8000
cd api && uvicorn index:app --reload --port 8000

# Terminal 2 — React app on port 3000
npm install
npm run dev
```

Open http://localhost:3000. Vite proxies `/api` to `127.0.0.1:8000` (override with
`VITE_API_PROXY_TARGET`), so the frontend uses the same relative URLs it uses in production.

## Deploy on Vercel

1. Push this repository to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new), keeping Root Directory at the repo root.
3. Deploy — build settings come from `vercel.json`; there are no environment variables to set.

What `vercel.json` does:

- pins `"framework": "vite"` so the project stays a Vite site (without this, Vercel's FastAPI
  preset would detect `api/index.py` and route every request to the function, hiding the React app);
- configures `api/index.py` with `maxDuration: 60`, since extraction can take several seconds;
- rewrites `/api/(.*)` to `/api/index.py` — the function receives the original path, which is why
  the route is declared as `/api/extract`;
- rewrites every other path to `/index.html` for the single-page app.

`requirements.txt` uses `yt-dlp[default]`, which installs the `yt-dlp-ejs` challenge scripts yt-dlp
needs for full YouTube support.

## Limitations to know about

These come from running yt-dlp on a serverless host, not from the code:

- **YouTube on cloud IPs.** YouTube frequently answers datacenter IPs with *"Sign in to confirm
  you're not a bot"*; the API returns that message as a `422`. Passing cookies fixes it, but a login
  cookie does not belong in a public endpoint — treat YouTube support as best-effort here.
- **JavaScript runtime.** Full YouTube format coverage expects Deno, which the Vercel Python
  runtime does not provide, so some formats may be missing for YouTube links.
- **Stream URLs are ephemeral.** Direct media URLs from many hosts expire within hours and are
  bound to the IP that resolved them, so the browser player may refuse a link that the server
  fetched. The open/download link is the reliable fallback.
- **4.5 MB response limit.** Never hit: only metadata and a URL are returned, never media bytes.
- **No private or local URLs.** Only `http(s)` URLs are accepted, which also blocks `file:` reads.

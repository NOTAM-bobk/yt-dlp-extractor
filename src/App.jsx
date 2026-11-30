import { useState } from "react";

const PLACEHOLDER = "https://www.youtube.com/watch?v=…";

function formatDuration(seconds) {
  if (typeof seconds !== "number") return null;
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;

  const parts = [];
  if (hours) parts.push(`${hours}h`);
  if (hours || minutes) parts.push(`${minutes}m`);
  parts.push(`${rest}s`);
  return parts.join(" ");
}

function errorMessage(data, status) {
  const detail = data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return `The request failed with status ${status}.`;
}

export default function App() {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("idle");
  const [video, setVideo] = useState(null);
  const [error, setError] = useState(null);

  const loading = status === "loading";

  async function handleSubmit(event) {
    event.preventDefault();
    const target = url.trim();

    if (!target) {
      setVideo(null);
      setStatus("error");
      setError("Paste a video URL first.");
      return;
    }

    setStatus("loading");
    setError(null);
    setVideo(null);

    try {
      const response = await fetch(`/api/extract?url=${encodeURIComponent(target)}`);
      const data = await response.json().catch(() => null);

      if (!response.ok) throw new Error(errorMessage(data, response.status));

      setVideo(data);
      setStatus("success");
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof TypeError
          ? "Could not reach the API. Is the backend running?"
          : err.message || "Something went wrong while extracting that video.",
      );
    }
  }

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Video Extractor</span>
        </div>
        <p className="lede">
          Paste a video link. The server resolves the title, thumbnail, duration and a direct stream
          URL without downloading the file.
        </p>
      </header>

      <main>
        <form className="search" onSubmit={handleSubmit} noValidate>
          <label className="sr-only" htmlFor="video-url">
            Video URL
          </label>
          <input
            id="video-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck="false"
            placeholder={PLACEHOLDER}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            disabled={loading}
          />
          <button type="submit" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Extracting
              </>
            ) : (
              "Get Video"
            )}
          </button>
        </form>

        <p className="hint">
          Works with YouTube, Vimeo, direct media URLs and other yt-dlp supported sites.
        </p>

        {status === "error" && error ? (
          <p className="alert" role="alert">
            {error}
          </p>
        ) : null}

        {loading ? (
          <section className="loading" aria-live="polite">
            <span className="spinner spinner-large" aria-hidden="true" />
            <p>Reading video information…</p>
          </section>
        ) : null}

        {status === "success" && video ? (
          <article className="card" aria-live="polite">
            {video.thumbnail ? (
              <img className="thumb" src={video.thumbnail} alt="" loading="lazy" />
            ) : null}

            <div className="card-body">
              <h2 className="title">{video.title}</h2>

              <p className="meta">
                {video.uploader ? <span>{video.uploader}</span> : null}
                {formatDuration(video.duration) ? (
                  <span>{formatDuration(video.duration)}</span>
                ) : null}
                {video.ext ? <span>{video.ext}</span> : null}
              </p>

              {video.url ? (
                <video className="player" controls preload="metadata" src={video.url} />
              ) : null}

              <div className="actions">
                {video.url ? (
                  <a className="button-link" href={video.url} target="_blank" rel="noreferrer">
                    Open / download video
                  </a>
                ) : null}
                {video.webpage_url ? (
                  <a className="link-quiet" href={video.webpage_url} target="_blank" rel="noreferrer">
                    Source page ↗
                  </a>
                ) : null}
              </div>

              <p className="notice">
                Direct links from some hosts are short-lived and tied to the server's IP, so the
                player may refuse to stream them. Use the open link if that happens.
              </p>
            </div>
          </article>
        ) : null}
      </main>

      <footer className="colophon">
        <span>FastAPI + yt-dlp on Vercel</span>
        <a href="/api/docs">API docs ↗</a>
      </footer>
    </div>
  );
}

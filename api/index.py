"""Vercel Python function: resolve a video URL into metadata and a stream URL.

Extraction runs with ``download=False`` and ``format="best[ext=mp4]/best"``,
so yt-dlp only resolves the media URL: nothing is written to the function's
ephemeral disk and the JSON response stays far below Vercel's 4.5 MB limit.
"""

from __future__ import annotations

import re
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

MAX_URL_LENGTH = 2048
ALLOWED_SCHEMES = {"http", "https"}
ANSI_ESCAPE = re.compile(r"\x1b\[[0-9;]*m")

app = FastAPI(
    title="Video Extractor API",
    version="1.0.0",
    description="Title, thumbnail, duration and direct stream URL for a video page.",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["*"],
)

YDL_OPTIONS: dict = {
    # Prefer a single progressive MP4, then fall back to the best single file.
    "format": "best[ext=mp4]/best",
    "download": False,
    "skip_download": True,
    "noplaylist": True,
    "quiet": True,
    "no_warnings": True,
    "socket_timeout": 20,
    "retries": 2,
}


class VideoInfo(BaseModel):
    title: str
    thumbnail: str | None = None
    duration: int | None = None
    url: str | None = None
    ext: str | None = None
    uploader: str | None = None
    webpage_url: str | None = None


def _normalise_url(raw: str) -> str:
    """Accept http(s) URLs only; yt-dlp can read far more than we should expose."""
    candidate = raw.strip()
    parsed = urlparse(candidate)

    if parsed.scheme.lower() not in ALLOWED_SCHEMES or not parsed.netloc:
        raise HTTPException(status_code=400, detail="Provide a full http(s) video URL.")

    return candidate


def _clean_error(exc: Exception) -> str:
    message = ANSI_ESCAPE.sub("", str(exc)).replace("ERROR:", "").strip()
    return message.splitlines()[0] if message else "The extractor could not read that URL."


@app.get(
    "/api/extract",
    response_model=VideoInfo,
    summary="Extract video metadata and a direct stream URL",
)
def extract(
    url: str = Query(
        ...,
        min_length=8,
        max_length=MAX_URL_LENGTH,
        description="Public video page or direct media URL.",
        examples=["https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ),
) -> VideoInfo:
    target = _normalise_url(url)

    try:
        with YoutubeDL(YDL_OPTIONS) as ydl:
            info = ydl.extract_info(target, download=False)
    except DownloadError as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Could not extract this video: {_clean_error(exc)}",
        ) from exc
    except Exception as exc:  # noqa: BLE001 - surface an honest 502 to the client
        raise HTTPException(
            status_code=502,
            detail="The extractor failed unexpectedly. Try another URL.",
        ) from exc

    if not isinstance(info, dict):
        raise HTTPException(status_code=422, detail="No video information for that URL.")

    if info.get("entries"):
        raise HTTPException(
            status_code=400,
            detail="That URL points to a playlist. Submit a single video URL.",
        )

    stream_url = info.get("url")
    if not stream_url:
        raise HTTPException(
            status_code=422,
            detail="No directly playable file URL was found for this video.",
        )

    duration = info.get("duration")

    return VideoInfo(
        title=info.get("title") or "Untitled video",
        thumbnail=info.get("thumbnail"),
        duration=int(duration) if duration else None,
        url=stream_url,
        ext=info.get("ext"),
        uploader=info.get("uploader") or info.get("channel"),
        webpage_url=info.get("webpage_url") or target,
    )

"""Client HTTP résilient partagé par tous les connecteurs.

- retries avec backoff exponentiel + jitter sur erreurs réseau, timeouts, 429 et 5xx ;
- respect de l'en-tête Retry-After ;
- rate-limiting côté client (intervalle minimal entre deux requêtes vers un même hôte) ;
- téléchargement en streaming, écriture atomique et revalidation ETag/Last-Modified
  (un fichier inchangé n'est pas re-téléchargé : job idempotent et économe).

Le temps (sleep/clock) et le transport sont injectables pour des tests sans réseau ni attente.
"""

from __future__ import annotations

import json
import logging
import random
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx

from finsim.config import HttpSettings
from finsim.log import get_logger, log_event

log = get_logger(__name__)

RETRY_STATUS = {429, 500, 502, 503, 504}


class HttpError(RuntimeError):
    """Erreur définitive (4xx hors 429, ou retries épuisés)."""

    def __init__(self, message: str, status: int | None = None, body: str = "") -> None:
        super().__init__(message)
        self.status = status
        self.body = body


class HttpClient:
    def __init__(
        self,
        settings: HttpSettings | None = None,
        *,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        rng: random.Random | None = None,
    ) -> None:
        self.settings = settings or HttpSettings()
        self._client = httpx.Client(
            timeout=self.settings.timeout_s,
            headers={"User-Agent": self.settings.user_agent},
            follow_redirects=True,
            transport=transport,
        )
        self._sleep = sleep
        self._clock = clock
        self._rng = rng or random.Random()
        self._last_call: dict[str, float] = {}

    # -- API publique -------------------------------------------------------------------

    def get_json(self, url: str, params: dict[str, Any] | None = None,
                 headers: dict[str, str] | None = None) -> Any:
        response = self._request("GET", url, params=params, headers=headers)
        try:
            return response.json()
        except json.JSONDecodeError as exc:
            raise HttpError(f"réponse non JSON pour {url}", response.status_code) from exc

    def get_text(self, url: str, params: dict[str, Any] | None = None) -> str:
        return self._request("GET", url, params=params).text

    def get_bytes(self, url: str, params: dict[str, Any] | None = None) -> bytes:
        return self._request("GET", url, params=params).content

    def download(self, url: str, dest: Path) -> bool:
        """Télécharge ``url`` vers ``dest``. Renvoie False si le fichier local est à jour."""
        dest.parent.mkdir(parents=True, exist_ok=True)
        meta_path = dest.with_suffix(dest.suffix + ".meta.json")
        headers: dict[str, str] = {}
        if dest.exists() and meta_path.exists():
            meta = json.loads(meta_path.read_text())
            if meta.get("etag"):
                headers["If-None-Match"] = meta["etag"]
            if meta.get("last_modified"):
                headers["If-Modified-Since"] = meta["last_modified"]

        tmp = dest.with_suffix(dest.suffix + ".part")
        for attempt in range(self.settings.max_retries + 1):
            self._throttle(url)
            try:
                with self._client.stream("GET", url, headers=headers) as resp:
                    if resp.status_code == 304:
                        log_event(log, "http.download.not_modified", url=url)
                        return False
                    if resp.status_code in RETRY_STATUS:
                        self._backoff(attempt, url, resp.status_code, resp.headers)
                        continue
                    if resp.status_code >= 400:
                        raise HttpError(f"HTTP {resp.status_code} sur {url}", resp.status_code)
                    with tmp.open("wb") as fh:
                        for chunk in resp.iter_bytes(1 << 20):
                            fh.write(chunk)
                    tmp.replace(dest)  # atomique : jamais de fichier à moitié écrit
                    meta_path.write_text(
                        json.dumps(
                            {
                                "url": url,
                                "etag": resp.headers.get("etag"),
                                "last_modified": resp.headers.get("last-modified"),
                            }
                        )
                    )
                    log_event(log, "http.download.done", url=url, bytes=dest.stat().st_size)
                    return True
            except (httpx.TransportError, httpx.TimeoutException) as exc:
                tmp.unlink(missing_ok=True)
                self._backoff(attempt, url, None, {}, exc)
        raise HttpError(f"téléchargement impossible après retries : {url}")

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> HttpClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    # -- mécanique interne --------------------------------------------------------------

    def _request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        for attempt in range(self.settings.max_retries + 1):
            self._throttle(url)
            try:
                resp = self._client.request(method, url, **kwargs)
            except (httpx.TransportError, httpx.TimeoutException) as exc:
                self._backoff(attempt, url, None, {}, exc)
                continue
            if resp.status_code in RETRY_STATUS:
                self._backoff(attempt, url, resp.status_code, resp.headers)
                continue
            if resp.status_code >= 400:
                raise HttpError(
                    f"HTTP {resp.status_code} sur {url}", resp.status_code, resp.text[:2000]
                )
            return resp
        raise HttpError(f"échec après {self.settings.max_retries + 1} tentatives : {url}")

    def _throttle(self, url: str) -> None:
        host = urlsplit(url).netloc
        last = self._last_call.get(host)
        if last is not None:
            wait = self.settings.min_interval_s - (self._clock() - last)
            if wait > 0:
                self._sleep(wait)
        self._last_call[host] = self._clock()

    def _backoff(
        self,
        attempt: int,
        url: str,
        status: int | None,
        headers: Any,
        exc: Exception | None = None,
    ) -> None:
        if attempt >= self.settings.max_retries:
            raise HttpError(
                f"échec après {attempt + 1} tentatives : {url}", status
            ) from exc
        retry_after = headers.get("retry-after") if headers else None
        if retry_after and retry_after.isdigit():
            delay = float(retry_after)
        else:
            delay = self.settings.backoff_base_s * (2**attempt)
            delay *= 0.5 + self._rng.random() / 2  # jitter : évite les rafales synchronisées
        delay = min(delay, self.settings.backoff_max_s)
        log_event(
            log,
            "http.retry",
            logging.WARNING,
            url=url,
            attempt=attempt + 1,
            status=status,
            error=type(exc).__name__ if exc else None,
            delay_s=round(delay, 2),
        )
        self._sleep(delay)

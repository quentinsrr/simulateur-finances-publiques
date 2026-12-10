import httpx
import pytest
import respx

from finsim.config import HttpSettings
from finsim.http import HttpClient, HttpError

URL = "https://api.test/data"


@respx.mock
def test_retry_sur_503_puis_succes(http, sleeps):
    route = respx.get(URL).mock(
        side_effect=[httpx.Response(503), httpx.Response(503), httpx.Response(200, json={"ok": 1})]
    )
    assert http.get_json(URL) == {"ok": 1}
    assert route.call_count == 3
    assert len(sleeps) == 2
    assert sleeps[1] > sleeps[0] * 0.9  # backoff croissant (au jitter près)


@respx.mock
def test_retry_after_respecte(http, sleeps):
    respx.get(URL).mock(
        side_effect=[httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(200, json=[])]
    )
    http.get_json(URL)
    assert sleeps == [7.0]


@respx.mock
def test_erreur_client_sans_retry(http, sleeps):
    route = respx.get(URL).mock(return_value=httpx.Response(404, text="absent"))
    with pytest.raises(HttpError) as exc:
        http.get_json(URL)
    assert exc.value.status == 404
    assert route.call_count == 1
    assert sleeps == []


@respx.mock
def test_timeout_puis_abandon(http, sleeps):
    route = respx.get(URL).mock(side_effect=httpx.ConnectTimeout("lent"))
    with pytest.raises(HttpError):
        http.get_json(URL)
    assert route.call_count == 4  # 1 + max_retries


@respx.mock
def test_rate_limit_par_hote():
    sleeps: list[float] = []
    horloge = iter([0.0, 0.1, 0.1])  # 1er appel à t=0, 2e à t=0,1 s
    client = HttpClient(HttpSettings(min_interval_s=0.5), sleep=sleeps.append,
                        clock=lambda: next(horloge))
    respx.get(URL).mock(return_value=httpx.Response(200, json={}))
    client.get_json(URL)
    client.get_json(URL)
    assert sleeps == [pytest.approx(0.4)]


@respx.mock
def test_download_atomique_et_revalidation(http, tmp_path):
    dest = tmp_path / "f.bin"
    route = respx.get(URL).mock(
        side_effect=[
            httpx.Response(200, content=b"abc", headers={"ETag": '"v1"'}),
            httpx.Response(304),
        ]
    )
    assert http.download(URL, dest) is True
    assert dest.read_bytes() == b"abc"
    assert http.download(URL, dest) is False  # inchangé : pas de re-téléchargement
    assert route.calls[1].request.headers["If-None-Match"] == '"v1"'
    assert not list(tmp_path.glob("*.part"))

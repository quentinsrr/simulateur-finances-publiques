"""Fixtures partagées : client HTTP sans attente ni réseau réel, configuration de test."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from finsim.config import HttpSettings, load_mapping, load_sources
from finsim.http import HttpClient

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def sleeps() -> list[float]:
    return []


@pytest.fixture
def http(sleeps: list[float]) -> HttpClient:
    """Client avec retries rapides : les attentes sont enregistrées au lieu d'être subies."""
    settings = HttpSettings(max_retries=3, backoff_base_s=1, backoff_max_s=10, min_interval_s=0)
    client = HttpClient(settings, sleep=sleeps.append)
    yield client
    client.close()


@pytest.fixture
def sources():
    return load_sources()


@pytest.fixture
def mapping():
    return load_mapping()


@pytest.fixture
def baseline_exemple() -> dict:
    return json.loads((FIXTURES / "baseline_exemple.json").read_text())

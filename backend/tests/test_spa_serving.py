"""Single-port mode: FastAPI should serve the built SPA instead of a JSON root."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import mount_frontend


def _dist_with_build(tmp_path: Path) -> Path:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>spa</title>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log(1);", encoding="utf-8")
    return dist


def test_root_serves_spa_when_build_exists(tmp_path: Path) -> None:
    app = FastAPI()
    assert mount_frontend(app, _dist_with_build(tmp_path)) is True
    client = TestClient(app)

    root = client.get("/")
    assert root.status_code == 200
    assert "spa" in root.text

    deep_link = client.get("/s/share-token")
    assert deep_link.status_code == 200
    assert "spa" in deep_link.text

    # The HTML entry must never be cached: it points at hashed bundle names.
    assert "no-store" in root.headers["cache-control"]
    assert "no-store" in deep_link.headers["cache-control"]

    asset = client.get("/assets/app.js")
    assert asset.status_code == 200
    assert "console.log" in asset.text
    assert "immutable" in asset.headers["cache-control"]


def test_api_paths_are_never_rewritten_to_the_spa() -> None:
    app = FastAPI()
    mount_frontend(app, _dist_with_build(_tmp_dist()))
    client = TestClient(app)
    assert client.get("/api/health").status_code == 404


def test_path_traversal_never_leaks_files_outside_dist(tmp_path: Path) -> None:
    mount_frontend(app := FastAPI(), _dist_with_build(tmp_path))
    (tmp_path / "secret.txt").write_text("TOP_SECRET", encoding="utf-8")
    client = TestClient(app)

    for path in ("/../../secret.txt", "/..%2Fsecret.txt"):
        response = client.get(path)
        assert "TOP_SECRET" not in response.text


@pytest.mark.parametrize("missing", ["missing-dir", "dist-without-index"])
def test_root_falls_back_to_json_without_build(tmp_path: Path, missing: str) -> None:
    target = tmp_path / missing
    if missing == "dist-without-index":
        target.mkdir()
    app = FastAPI()
    assert mount_frontend(app, target) is False


def _tmp_dist() -> Path:
    import tempfile

    base = Path(tempfile.mkdtemp(prefix="spa-dist-"))
    return _dist_with_build(base)

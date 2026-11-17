"""Regression guards for the developer entry points documented in README.md.

These tests are cheap but catch the two paper cuts that break a fresh clone:
`pytest` losing the `app` import path and the E2E script being unusable from a
non-root working directory.
"""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_pytest_ini_makes_backend_importable_without_pythonpath() -> None:
    content = (REPO_ROOT / "pytest.ini").read_text(encoding="utf-8")
    assert "pythonpath = backend" in content
    assert "testpaths = backend/tests" in content


def test_e2e_scripts_are_reachable_from_root_and_frontend() -> None:
    script = REPO_ROOT / "scripts" / "e2e-local.ps1"
    assert script.is_file()
    # Path resolution must not depend on the caller's current directory.
    assert "$PSScriptRoot" in script.read_text(encoding="utf-8")

    package = json.loads((REPO_ROOT / "frontend" / "package.json").read_text(encoding="utf-8"))
    assert package["scripts"]["e2e:local"].endswith("scripts/e2e-local.ps1")


def test_eval_script_bootstraps_its_own_import_path() -> None:
    content = (REPO_ROOT / "backend" / "scripts" / "run_eval.py").read_text(encoding="utf-8")
    assert "sys.path.insert(0, str(ROOT))" in content

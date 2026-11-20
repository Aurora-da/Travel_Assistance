from __future__ import annotations

import logging


def test_outbound_http_client_urls_are_not_info_logged():
    # Importing the app applies the logging policy used in production.
    from app import main  # noqa: F401

    assert logging.getLogger("httpx").getEffectiveLevel() >= logging.WARNING
    assert logging.getLogger("httpcore").getEffectiveLevel() >= logging.WARNING

from __future__ import annotations

import asyncio

import pytest

from app.services.pdf import PDFUnavailable, launch_pdf_browser


class FakeChromium:
    def __init__(self, failing_channels: set[str | None]) -> None:
        self.failing_channels = failing_channels
        self.calls: list[str | None] = []

    async def launch(self, **kwargs):
        channel = kwargs.get("channel")
        self.calls.append(channel)
        if channel in self.failing_channels:
            raise RuntimeError(f"{channel or 'default'} unavailable")
        return f"browser:{channel or 'default'}"


class FakePlaywright:
    def __init__(self, failing_channels: set[str | None]) -> None:
        self.chromium = FakeChromium(failing_channels)


def test_pdf_browser_falls_back_to_full_chromium_channel() -> None:
    playwright = FakePlaywright({None})

    browser = asyncio.run(launch_pdf_browser(playwright))

    assert browser == "browser:chromium"
    assert playwright.chromium.calls == [None, "chromium"]


def test_pdf_browser_reports_every_failed_channel() -> None:
    playwright = FakePlaywright({None, "chromium", "msedge"})

    with pytest.raises(PDFUnavailable, match="msedge unavailable"):
        asyncio.run(launch_pdf_browser(playwright))

    assert playwright.chromium.calls == [None, "chromium", "msedge"]

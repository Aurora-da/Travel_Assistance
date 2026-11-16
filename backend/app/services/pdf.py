from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path

from ..config import Settings


class PDFUnavailable(RuntimeError):
    pass


class PDFRenderer:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.cache_dir = Path(tempfile.gettempdir()) / "travel_assistant_pdfs"
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    async def render(self, token: str, title: str) -> Path:
        if not self.settings.pdf_enabled:
            raise PDFUnavailable("PDF 导出未启用")
        target = self.cache_dir / f"{token}.pdf"
        if target.exists() and time.time() - target.stat().st_mtime < 3600:
            return target
        url = f"{self.settings.public_base_url}/s/{token}?print=1"
        try:
            from playwright.async_api import async_playwright
        except ImportError as exc:
            raise PDFUnavailable("服务器未安装 PDF 渲染组件") from exc
        try:
            async with async_playwright() as playwright:
                try:
                    browser = await playwright.chromium.launch(args=["--no-sandbox"])
                except Exception:
                    browser = await playwright.chromium.launch(channel="msedge", args=["--no-sandbox"])
                page = await browser.new_page()
                await page.goto(url, wait_until="networkidle", timeout=45000)
                await page.emulate_media(media="print")
                await page.pdf(
                    path=str(target),
                    format="A4",
                    print_background=True,
                    margin={"top": "14mm", "bottom": "14mm", "left": "12mm", "right": "12mm"},
                )
                await browser.close()
        except Exception as exc:
            if target.exists():
                target.unlink(missing_ok=True)
            raise PDFUnavailable(f"PDF 渲染失败：{exc}") from exc
        if not target.exists():
            raise PDFUnavailable("PDF 渲染未生成文件")
        return target

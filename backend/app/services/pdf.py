from __future__ import annotations

import tempfile
import time
from pathlib import Path
from typing import Any

from app.core.config import Settings


class PDFUnavailable(RuntimeError):
    pass


async def launch_pdf_browser(playwright: Any) -> Any:
    """Launch a Chromium build suitable for server-side PDF rendering.

    Minimal local installs sometimes contain only the full Chromium build and
    no separate headless shell, so the plain launch fails. Try the bundled
    default first, then the new headless mode of the full build, then a local
    Edge installation as a last resort.
    """
    errors: list[str] = []
    for channel in (None, "chromium", "msedge"):
        kwargs: dict[str, Any] = {"args": ["--no-sandbox"]}
        if channel:
            kwargs["channel"] = channel
        try:
            return await playwright.chromium.launch(**kwargs)
        except Exception as exc:  # message varies with the installed build
            errors.append(f"{channel or 'default'}: {exc}")
    raise PDFUnavailable("无法启动 PDF 渲染浏览器：" + "; ".join(errors))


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
                browser = await launch_pdf_browser(playwright)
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
        except PDFUnavailable:
            if target.exists():
                target.unlink(missing_ok=True)
            raise
        except Exception as exc:
            if target.exists():
                target.unlink(missing_ok=True)
            raise PDFUnavailable(f"PDF 渲染失败：{exc}") from exc
        if not target.exists():
            raise PDFUnavailable("PDF 渲染未生成文件")
        return target

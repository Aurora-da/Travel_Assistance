"""README 中引用的本地文件必须真实存在，避免文档出现失效图片或链接。"""

from __future__ import annotations

import re
from pathlib import Path

README = Path(__file__).resolve().parents[2] / "README.md"
MARKDOWN_LINK = re.compile(r"\]\(([^)\s]+)\)")
HTML_SRC = re.compile(r'src="([^"]+)"')


def _local_targets(text: str) -> set[str]:
    targets = MARKDOWN_LINK.findall(text) + HTML_SRC.findall(text)
    local: set[str] = set()
    for raw in targets:
        path = raw.split("#", 1)[0]
        if not path or "://" in path or path.startswith("mailto:"):
            continue
        local.add(path)
    return local


def test_readme_local_references_exist() -> None:
    text = README.read_text(encoding="utf-8")
    missing = sorted(
        target for target in _local_targets(text) if not (README.parent / target).exists()
    )
    assert missing == [], f"README 引用了不存在的文件: {missing}"

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
README = (ROOT / "README.md").read_text(encoding="utf-8")


class ReadmeTest(unittest.TestCase):
    def test_relative_links_and_section_anchors(self):
        headings = re.findall(r"^#{1,6} (.+)$", README, re.M)
        anchors = {re.sub(r"[^\w -]", "", title.lower()).replace(" ", "-")
                   for title in headings}
        targets = re.findall(r"\]\(([^)]+)\)|href=\"([^\"]+)\"", README)
        self.assertTrue(targets)
        for markdown, html in targets:
            target = markdown or html
            if "://" in target:
                continue
            with self.subTest(target=target):
                if target.startswith("#"):
                    self.assertIn(target[1:], anchors)
                else:
                    self.assertTrue((ROOT / target).is_file())

    def test_displayed_version_matches_frontend(self):
        package = json.loads((ROOT / "frontend/package.json").read_text(encoding="utf-8"))
        self.assertIn(f"**v{package['version']}**", README)


if __name__ == "__main__":
    unittest.main()

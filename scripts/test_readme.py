import json
import re
import unittest
import xml.etree.ElementTree as ET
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

    def test_logo_is_valid_svg_and_precedes_stack(self):
        logo = 'src="docs/logo.svg"'
        self.assertIn(logo, README)
        self.assertLess(README.index(logo), README.index('alt="React 19"'))
        svg = ET.parse(str(ROOT / "docs/logo.svg")).getroot()
        self.assertEqual(svg.tag, "{http://www.w3.org/2000/svg}svg")
        self.assertIn("viewBox", svg.attrib)

    def test_stack_badges_use_distinct_colors(self):
        badges = re.findall(
            r'src="https://img\.shields\.io/badge/[^"]+-([0-9A-F]{6})\?[^"]+" alt="([^"]+)"',
            README,
        )
        self.assertEqual(
            [name for _, name in badges],
            ["React 19", "TypeScript", "Vite", "Tailwind CSS", "Python 3.12",
             "FastAPI", "PostgreSQL 16", "Docker Compose", "Caddy"],
        )
        self.assertEqual(len({color for color, _ in badges}), len(badges))

    def test_route_illustration_is_valid_svg(self):
        self.assertIn('src="docs/route.svg"', README)
        svg = ET.parse(str(ROOT / "docs/route.svg")).getroot()
        self.assertEqual(svg.tag, "{http://www.w3.org/2000/svg}svg")

    def test_deployment_examples_follow_environment_template(self):
        template = (ROOT / ".env.example").read_text(encoding="utf-8")
        keys = set(re.findall(r"^([A-Z_]+)=", template, re.M))
        examples = re.findall(r"```dotenv\n(.*?)\n```", README, re.S)
        self.assertEqual(len(examples), 2)
        for example in examples:
            self.assertTrue(set(re.findall(r"^([A-Z_]+)=", example, re.M)) <= keys)
        self.assertIn("AUTH_DEV_CODE=true", examples[0])
        self.assertIn("AUTH_DEV_CODE=false", examples[1])

    def test_displayed_version_matches_frontend(self):
        package = json.loads((ROOT / "frontend/package.json").read_text(encoding="utf-8"))
        self.assertIn(f"**v{package['version']}**", README)


if __name__ == "__main__":
    unittest.main()

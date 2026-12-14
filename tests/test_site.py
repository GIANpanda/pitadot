"""Check paths the static Pages deployment depends on, without a browser."""
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest
from urllib.parse import urlsplit

from scripts.import_stages import inspect_png

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "docs"


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.scripts.append(attrs)
        if tag in ("link", "script", "img"):
            self.paths.append(attrs.get("href") or attrs.get("src"))


class SiteTest(unittest.TestCase):
    def test_local_assets(self):
        assets = Assets()
        assets.feed((WEB / "index.html").read_text(encoding="utf-8"))
        for path in assets.paths:
            self.assertTrue(path and (WEB / urlsplit(path).path).is_file(), path)
        self.assertTrue(all("defer" in s and "async" not in s for s in assets.scripts))
        self.assertEqual(Path(urlsplit(assets.scripts[-1]["src"]).path).name, "app.js")
        self.assertTrue((WEB / "js/preview.js").is_file())

    def test_stage_files(self):
        pack = json.loads((WEB / "stages.json").read_text(encoding="utf-8"))
        registry = json.loads((ROOT / "data/stage_registry.json").read_text(encoding="utf-8"))
        self.assertEqual(len(pack["stages"]), len(registry["stages"]))
        for entry, record in zip(pack["stages"], registry["stages"]):
            with self.subTest(stage=entry["id"]):
                image = urlsplit(entry["image"])
                self.assertEqual(image.path, "stages/" + record["filename"])
                self.assertEqual(entry["id"], f"stage{record['number']:03d}")
                info = inspect_png((WEB / image.path).read_bytes())
                self.assertEqual(info.sha256, record["sha256"])
                self.assertEqual(image.query, "v=" + info.sha256[:12])

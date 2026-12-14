#!/usr/bin/env python3
"""Smoke-test real v1.0 stage loader and route planner in headless Chromium.

Tests that an auto-solve route can be GENERATED from each initial position,
not that every animation has played or that the route is mathematically optimal.
"""
from __future__ import annotations
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "docs"


def main() -> None:
    pack = json.loads((WEB / "stages.json").read_text(encoding="utf-8"))
    total = len(pack["stages"])
    if not total:
        raise SystemExit("No stages imported")
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(WEB))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    errors: list[str] = []
    try:
        with sync_playwright() as pw:
            launch_args = {"headless": True}
            if os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"):
                launch_args["executable_path"] = os.environ["PLAYWRIGHT_CHROMIUM_EXECUTABLE"]
            browser = pw.chromium.launch(**launch_args)
            page = browser.new_page(viewport={"width": 390, "height": 760})
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
            page.goto(f"http://127.0.0.1:{server.server_port}/", wait_until="domcontentloaded")
            page.locator("#splashStart").wait_for(state="attached")
            page.wait_for_function("!document.getElementById('splashStart').disabled", timeout=30000)
            loaded_pack_id = page.evaluate("window.PitadotStages.packId()")
            if loaded_pack_id != pack["packId"]:
                raise RuntimeError(f"External stage pack did not load: {loaded_pack_id!r}")
            loaded = page.evaluate("window.PitadotStages.count()")
            if loaded != total:
                raise RuntimeError(f"Loaded {loaded} stages but pack declares {total}")
            if pack.get("mode") == "replace" and page.evaluate(
                "performance.getEntriesByType('resource').some(e => e.name.endsWith('/js/preview.js'))"
            ):
                raise RuntimeError("Preview data downloaded for a replacement pack")
            page.locator("#splashStart").click()
            if not page.evaluate("window.__cp27.integrity().ok"):
                raise RuntimeError("Invalid board after starting the game")
            for index in range(total):
                page.evaluate("i => window.__cp27.setLevel(i)", index)
                audit = page.evaluate("window.__cp27.integrity()")
                if not audit["ok"]:
                    raise RuntimeError(f"stage{index+1:03d}: integrity failure {audit['problems']}")
                result = page.evaluate("window.__cp27.testSolve()")
                if not result["found"]:
                    raise RuntimeError(f"stage{index+1:03d}: couldn't find an auto-solve route")
                print(f"stage{index+1:03d}: OK / route {result['moves']} actions")
            if errors:
                raise RuntimeError("Browser JavaScript errors: " + "; ".join(errors))
            browser.close()
        print(f"Validation complete: {total} stage routes found")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()

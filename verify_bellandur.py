"""Run against local FlashTwin on port 8741. Pass --live to allow billed streaming."""

import os, sys, time, re
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        args=["--no-sandbox", "--enable-unsafe-swiftshader"],
    )
    page = b.new_page(viewport={"width": 1580, "height": 980})
    page.on("pageerror", lambda e: print("Renderer exception", e.name))
    page.goto("http://127.0.0.1:8741/#lab")

    def stats():
        return page.evaluate("fetch('/tiles/status').then(r=>r.json())")

    live = "--live" in sys.argv
    assert stats()["configured"] == live, "Use --live only with a configured key"
    page.on("dialog", lambda d: d.accept() if live else d.dismiss())
    roots = []

    def record(r):
        if "/v1/3dtiles/root.json" in r.url:
            roots.append(r.status)
            print("Root HTTP", r.status)

    page.on("response", record)

    def btn(n):
        return page.get_by_role("button", name=n, exact=True)

    btn("Google Maps").click()
    btn("Test Bellandur").click()
    panel = page.locator(".tilePanel")
    try:
        for _ in range(55):
            page.wait_for_timeout(1000)
            s = stats()
            if s["lastError"] or (
                s["content"]
                and re.search(r"Frames with tiles\s+[1-9]", panel.inner_text())
            ):
                break
        page.wait_for_timeout(2200)
        print(stats(), panel.inner_text())
        if not live:
            btn("Region").wait_for()
            page.get_by_text("Loading geographic tiles…").wait_for(state="hidden")
            page.wait_for_timeout(3200)
            assert roots == [403] and "ACCESS_DENIED" in panel.inner_text()
            assert page.locator(".origin").inner_text().startswith("Satellite")
        else:
            assert roots == [200] and s["content"] and not s["lastError"]
            assert re.search(r"Frames with tiles\s+[1-9]", panel.inner_text())
            print("Inspect local buildings manually before concluding coverage.")
            page.wait_for_timeout(15000)
    finally:
        if not live:
            page.screenshot(path=os.getenv("SHOT", "Bellandur-Diagnostics.png"))
        b.close()

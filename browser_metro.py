import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        args=["--no-sandbox", "--enable-unsafe-swiftshader"],
    )
    page = b.new_page(viewport={"width": 1490, "height": 940})
    errors = []
    page.on(
        "pageerror", lambda e: (errors.append(str(e)), print("ERROR", str(e)[:200]))
    )
    page.on("console", lambda m: print(m.text[:250]) if m.type == "error" else None)
    page.set_default_timeout(100000)
    page.goto("http://127.0.0.1:8741/")

    def shot(name):
        page.wait_for_timeout(2200)
        print(name, page.locator(".desk").inner_text()[:210])
        page.screenshot(path=os.getenv("OUT", "/tmp") + "/" + name + ".png")

    def click(n):
        page.get_by_role("button", name=n, exact=True).first.click()

    try:
        page.wait_for_selector(".earth canvas")
        page.get_by_text("Loading terrain…").wait_for(state="hidden")
        page.wait_for_timeout(3500)
        shot("Bengaluru")
        page.locator(".finder input").fill("Whitefield")
        page.locator(".finder button").first.click()
        page.get_by_text("Detail loaded").wait_for()
        page.wait_for_timeout(4200)
        click("Drone")
        page.wait_for_timeout(3800)
        shot("Whitefield")
        click("Layers")
        for n in ["Lakes", "Roads", "Wards"]:
            page.locator(".desk label").filter(has_text=n).first.click()
        click("City view")
        page.wait_for_timeout(3200)
        shot("Networks")
        click("Storm")
        click("Run simulation")
        page.get_by_text("Export run").wait_for()
        shot("Storm")
        page.locator(".desk select").last.select_option("Speed")
        page.wait_for_timeout(1500)
        assert "Peak outgoing" in page.locator(".desk").inner_text()
        click("Data")
        assert "downloaded" in page.locator(".desk").inner_text()
        assert not errors and not page.locator(".notice").count()
        print("PASS")
    except:
        shot("debug")
        raise
    finally:
        b.close()

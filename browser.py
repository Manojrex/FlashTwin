from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=__import__("os").getenv("CHROMIUM"),
        args=["--no-sandbox", "--enable-unsafe-swiftshader"],
    )
    page = b.new_page(viewport={"width": 1440, "height": 900})
    page.on("pageerror", lambda e: print("ERROR", e))
    page.goto("http://127.0.0.1:8741/#lab")
    page.set_default_timeout(60000)
    page.wait_for_selector("canvas", timeout=60000)
    page.get_by_role("button", name="Region", exact=True).wait_for()
    page.get_by_text("Loading geographic tiles…").wait_for(state="hidden")
    assert page.locator(".origin").inner_text().startswith("Satellite")
    page.wait_for_timeout(2100)
    page.wait_for_timeout(700)
    page.screenshot(path="/tmp/ui.png")
    page.get_by_role("button",name="Show GIS").click()
    page.get_by_role("button",name="Hide GIS").click()
    page.locator(".cesium-widget canvas").first.click()

    def nav(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    page.get_by_text("Surface elevation").wait_for(timeout=20000)
    nav("Flood lab")
    nav("Run simulation")
    page.get_by_text("Peak depth").first.wait_for(timeout=40000)
    page.screenshot(path="/tmp/impact.png")
    page.get_by_label("Scene", exact=True).select_option("Architecture")
    page.get_by_role("button", name="Flyover", exact=True).wait_for()
    nav("Back")
    assert page.get_by_role("slider").input_value() == "89"
    nav("Flash Assistant")
    page.get_by_text("Compare normal and 50% blockage").click()
    nav("Execute locally")
    page.get_by_text("Two runs saved.", exact=False).wait_for(timeout=30000)
    nav("Report")
    with page.expect_download() as d:
        page.get_by_text("JSON", exact=True).click()
    import json

    r = json.load(open(d.value.path()))
    assert abs(r["balance"]["residual"]) < 0.001
    page.reload()
    nav("Run history")
    page.locator("aside label button").first.click()
    page.get_by_text("Peak depth").first.wait_for()
    page.locator("header select").select_option("Demo")
    nav("Subsurface")
    page.get_by_text("Drain lines", exact=True).wait_for()
    print("Browser passed")

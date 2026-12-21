"""Exercise the actual local Web UI on each requested browser engine (Playwright)."""
from pathlib import Path
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ["ui", "snapgene_ui", "sequence_edit", "history", "records", "gel", "trace", "compare", "appearance", "analyze", "annotations",
           "structure", "editing", "sequence", "lab_ui", "lab_operations_ui", "audit_ui", "lab_audit_ui"]


def run(browser):
    for script in SCRIPTS:
        page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme="dark")
        failures = []
        page.on("pageerror", lambda error: failures.append(str(error)))
        page.on("requestfailed", lambda request: failures.append(request.url))
        page.add_init_script("""window.sent=[];
            window.webkit={messageHandlers:{native:{postMessage:m=>window.sent.push(m)}}};""")
        page.goto((ROOT / "Web/index.html").as_uri())
        body = (ROOT / f"Tests/{script}.js").read_text()
        print(page.evaluate("async files=>{\n" + body + "\n}", []))
        if script == "appearance":
            page.emulate_media(color_scheme="light")
            page.wait_for_selector('html[data-theme="light"]')
            page.evaluate("applyOptions({...prefs,appearance:'light'})")
            page.emulate_media(color_scheme="dark")
            assert page.evaluate("""async () => {
                for (let n=0; n<60 && !systemDark.matches; n++) {
                    await new Promise(resolve=>requestAnimationFrame(resolve));
                }
                return systemDark.matches;
            }""")
            assert page.evaluate("document.documentElement.dataset.theme") == "light"
            page.evaluate("applyOptions(defaults)")
            page.wait_for_selector('html[data-theme="dark"]')
        if script == "ui":
            page.set_viewport_size({"width": 390, "height": 844})
            for tab in ("map", "features", "sequence", "analyze", "compare", "gel", "trace",
                        "records", "file", "library"):
                page.locator(f'[data-tab="{tab}"]').click()
                assert page.evaluate("document.body.scrollWidth <= innerWidth"), tab
                assert page.evaluate("tab") == tab
        assert not failures, failures
        assert not page.evaluate("uiErrors"), page.evaluate("uiErrors")
        page.close()


with sync_playwright() as playwright:
    for engine in sys.argv[1:] or ["webkit", "chromium"]:
        options = {}
        if executable := os.environ.get(engine.upper() + "_EXECUTABLE"):
            options["executable_path"] = executable
        browser = getattr(playwright, engine).launch(**options)
        try:
            print(engine, browser.version, flush=True)
            run(browser)
        finally:
            browser.close()

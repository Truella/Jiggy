"""Run after npm run build without the Node server or a Vercel account."""
from functools import partial
from pathlib import Path
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright

with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="dist")) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(err))
        page.set_default_timeout(5000)
        response = page.goto(f"http://127.0.0.1:{server.server_port}/")
        assert response.status == 200
        page.wait_for_selector(".card")
        daily=json.loads(Path("dist/daily.json").read_text())
        assert page.locator(".card").count() == min(100,60+len(daily))
        assert page.locator(".card img").first.get_attribute("src")==f"thumb{55+len(daily)}.webp"
        page.locator(".card").first.click()
        assert page.locator("#create").is_hidden()
        page.click("#solo")
        page.wait_for_selector("#tray button:visible")
        assert page.locator("#tray button").count() == 9
        page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        page.context.set_offline(True)
        page.reload()
        page.wait_for_selector(".card")
        page.click("#mine")
        assert page.locator(".badge").count() == 1
        page.click("#library")
        page.click("#allcats")
        page.locator("#categories").get_by_text(daily[-2]["tags"][0], exact=True).click()
        page.locator(".card").first.click()
        page.click("#solo")
        page.wait_for_selector("#tray button:visible")
        page.click("#expand")
        assert page.locator("#drawer.expanded").is_visible()
        page.locator("#tray button").first.click()
        assert page.locator("#tray .chosen").count() == 1
        page.locator("#tray button").nth(1).click()
        assert page.inner_text("#sendPieces") == "Send to board (2)"
        page.click("#sendPieces")
        assert page.locator("#tray button:visible").count() == 7
        assert page.inner_text("#progress") == "0 / 9"
        piece = page.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('save:')).flatMap(k=>JSON.parse(localStorage[k]).b).find(p=>!p.tray)")
        rect = page.locator(".stage canvas").bounding_box()
        scale = min(rect["width"], rect["height"]) / 3.2
        cx = rect["x"] + rect["width"] / 2
        cy = rect["y"] + rect["height"] / 2
        page.mouse.move(cx + (piece["x"]-1)*scale, cy + (piece["y"]-1)*scale)
        page.mouse.down()
        page.mouse.move(cx, page.locator("#tray").bounding_box()["y"]+30, steps=4)
        page.mouse.up()
        assert page.locator("#tray button:visible").count() == 8
        page.click("#brush")
        assert page.locator("#tray button:visible").count() == 9
        page.evaluate("window.buzzes=[]; navigator.vibrate=ms=>buzzes.push(ms); true")
        page.get_by_role("button", name="Piece 5", exact=True).click()
        page.mouse.click(cx,cy)
        page.click("#brush")
        assert page.inner_text("#progress") == "1 / 9"
        assert page.evaluate("buzzes") == [12]
        page.click("#feedback")
        page.get_by_role("button", name="Piece 1", exact=True).click()
        page.mouse.click(cx-scale,cy-scale)
        assert page.inner_text("#progress") == "2 / 9"
        assert page.evaluate("buzzes") == [12]
        page.reload()
        page.click("#mine")
        page.locator(".card").filter(has_text="22%").first.click()
        page.get_by_role("button", name="25", exact=True).click()
        assert page.is_hidden("#resume")
        page.click("#solo")
        page.wait_for_selector("#tray button:visible")
        page.reload()
        page.click("#mine")
        page.locator(".card").filter(has_text="22%").click()
        page.click("#resume")
        page.wait_for_selector("#tray button:visible")
        assert page.inner_text("#progress") == "2 / 9"
        assert not errors, errors
        # Advance a second client beyond the retirement threshold.
        client = browser.new_page(service_workers="block")
        client.set_default_timeout(5000)
        client.on("pageerror", lambda err: errors.append(err))
        client.add_init_script("""localStorage.favs = '[12]';
            localStorage["times:13:3"] = JSON.stringify({Solo:{last:62,best:62}})""")
        fake = [dict(item, date=f"2025-01-{d:02}") for d in range(1,12) for item in daily[:5]]
        client.clock.set_fixed_time("2025-01-11T12:00:00Z")
        client.route("**/daily.json", lambda r: r.fulfill(json=fake))
        client.goto(page.url)
        client.wait_for_selector(".card")
        assert client.locator(".card").count() == 100
        assert client.locator('img[src="thumb12.webp"]').count() == 0
        client.get_by_text("New Today", exact=True).click()
        assert client.locator(".card").count() == 5
        assert client.locator(".newTag").count() == 5
        client.click("#mine")
        client.locator(".card").click()
        assert client.inner_text(".picker h2") == "Turquoise Cove"
        client.click("#close")
        client.click("#completed")
        client.locator(".card").click()
        assert client.inner_text(".picker h2") == "Catnap"
        assert client.inner_text("#sizes small") == "100%"
        client.click("#solo")
        client.wait_for_selector("#tray button:visible")
        assert not errors, errors
        browser.close()
    server.shutdown()
print("Static homepage, daily puzzles, solo board and offline reload passed")

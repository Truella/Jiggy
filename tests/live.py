"""Manually triggered smoke test against the public Jiggy deployment."""
import os
import re
import traceback

from playwright.sync_api import sync_playwright, expect

SITE = "https://jiggy-seven.vercel.app"
ROOMS = "wss://jiggy-server.onrender.com/"
cloudflare = os.environ.get("CLOUDFLARE_SITE", "").rstrip("/")
if cloudflare:
    if not re.fullmatch(r"https://jiggy\.[a-z0-9-]+\.workers\.dev", cloudflare):
        raise ValueError("Expected https://jiggy.<subdomain>.workers.dev")
    SITE = cloudflare
    ROOMS = SITE.replace("https:", "wss:") + "/ws"


def play(browser, mode):
    mobile = dict(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True)
    host = browser.new_page(**mobile) if mode == "Race" else browser.new_context().new_page()
    guest = browser.new_context().new_page()
    for page in (host, guest):
        page.on("pageerror", lambda err: print("::warning::Browser error " + str(err).splitlines()[0][:180]))
        page.on("websocket", lambda ws: ws.on("socketerror", lambda err: print("::warning::WebSocket error " + str(err)[:160])))
    response = host.goto(SITE, wait_until="domcontentloaded")
    assert response.ok, f"Homepage returned {response.status}"
    host.locator(".card").first.click()
    assert host.is_visible("#multi"), "Multiplayer is hidden. Check the deployed endpoint.js build."
    host.click("#multi")
    host.select_option("#mode", mode)
    with host.expect_websocket() as connection:
        if mode == "Race":
            host.tap("#create")
        else:
            host.click("#create")
    assert connection.value.url.startswith(ROOMS + "?ref=")
    host.wait_for_selector("#copy", timeout=95000)
    assert host.url.startswith(SITE + "/?room=")
    guest.goto(host.url, wait_until="domcontentloaded")
    guest.fill("#nick", "Polly")
    guest.click("#enter")
    expect(guest.locator("#ready")).to_contain_text("Undo")
    expect(host.locator("#start")).to_be_enabled()
    if mode == "Together":
        context, invite = host.context, host.url
        host.close()
        expect(guest.locator("#hostStatus")).to_be_visible(timeout=12000)
        expect(guest.locator("#start")).to_have_count(0)
        host = context.new_page()
        host.goto(invite, wait_until="domcontentloaded")
        expect(host.locator("#start")).to_be_enabled()
        expect(host.locator("#guests .player")).to_have_count(2)
        expect(guest.locator("#hostStatus")).to_be_hidden()
        print("::notice::Host recovered the lobby after losing the tab")
        previous = guest
        guest = previous.context.new_page()
        guest.goto(host.url, wait_until="domcontentloaded")
        expect(guest.locator("#ready")).to_contain_text("Undo")
        expect(guest.locator("#guests")).to_contain_text("Polly (you)")
        expect(guest.locator("#guests .player")).to_have_count(2)
        expect(previous.locator("#join")).to_be_visible()
        print("::notice::Guest reclaimed the ready seat from another tab")
    host.click("#start")
    for page in (host, guest):
        page.wait_for_selector("#tray button:visible")
        page.wait_for_selector("#countdown", state="hidden")
    remaining = list(range(9))
    if mode == "Together":
        late = browser.new_page()
        late.goto(invite, wait_until="domcontentloaded")
        late.click("#enter")
        expect(late.locator("#codeError")).to_contain_text("game has started")
        late.close()
        box = host.locator(".stage canvas").bounding_box()
        cell = min(box["width"], box["height"]) / 3.2
        x = box["x"] + box["width"]/2 - 2*cell
        y = box["y"] + box["height"]/2 - cell
        for count, (piece, row) in enumerate([(1, 0), (4, 1), (9, 2)], 1):
            button = host.get_by_role("button", name=f"Piece {piece}", exact=True)
            if piece == 4:
                button.scroll_into_view_if_needed()
                pos = button.bounding_box()
                host.mouse.move(pos["x"] + pos["width"]/2, pos["y"] + pos["height"]/2)
                host.mouse.down()
                host.mouse.move(x+6, y+cell, steps=5)
                # The guest sees the join before the host releases the pointer.
                expect(guest.locator("#tray button:visible")).to_have_count(7)
                host.mouse.up()
            else:
                button.click()
                host.mouse.click(x, y + row*cell)
            expect(guest.locator("#tray button:visible")).to_have_count(9-count)
        guest.click("#brush")
        expect(host.locator("#tray button:visible")).to_have_count(7)
        host.mouse.move(x, y)
        host.mouse.down()
        host.mouse.move(x+cell, y, steps=5)
        host.mouse.up()
        expect(guest.locator("#progress")).to_have_text("2 / 9")
        context = guest.context
        guest.close()
        guest = context.new_page()
        guest.goto(SITE, wait_until="domcontentloaded")
        guest.click("#join")
        guest.fill("#code", host.url.split("room=")[1])
        guest.click("#enter")
        expect(guest.locator("#progress")).to_have_text("2 / 9")
        expect(guest.locator("#scores")).to_contain_text("Polly (you)")
        print("::notice::Guest rejoined the active puzzle by room code")
        remaining.remove(0)
        remaining.remove(3)
    for count, i in enumerate(remaining, 10-len(remaining)):
        player = guest if mode == "Together" and i % 2 else host
        player.get_by_role("button", name=f"Piece {i+1}", exact=True).click()
        board = player.locator(".stage canvas")
        box = board.bounding_box()
        cell = min(box["width"], box["height"]) / 3.2
        board.click(position=dict(x=box["width"]/2 + (i%3-1)*cell,
                                  y=box["height"]/2 + (i//3-1)*cell))
        expect(host.locator("#progress")).to_have_text(f"{count} / 9", timeout=10000)
        if count < 9:
            shared = count if mode == "Together" else 0
            expect(guest.locator("#progress")).to_have_text(f"{shared} / 9", timeout=10000)
    for page in (host, guest):
        expect(page.locator("#result")).to_be_visible(timeout=10000)
    assert host.inner_text("#result") == guest.inner_text("#result")
    host.click("#rematch")
    expect(guest.locator("#ready")).to_have_text("I'm ready")
    expect(host.locator("#start")).to_be_disabled()
    guest.click("#ready")
    expect(host.locator("#start")).to_be_enabled()
    print(f"::notice::{mode} passed auto-ready, matching results and manual rematch confirmation")
    host.context.close()
    guest.context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for mode in ("Race", "Together", "Timed"):
            try:
                play(browser, mode)
            except Exception as error:
                frames = traceback.extract_tb(error.__traceback__)
                step = [frame for frame in frames if frame.name == "play"]
                print(f"::error::{mode} failed at {step[-1].line if step else 'startup'} - {str(error).splitlines()[0][:160]}")
                for ctx in browser.contexts:
                    for page in ctx.pages:
                        print("::warning::Page state " + page.title()[:60] + " " + page.locator("body").inner_text()[:100].replace("\n"," "))
                raise
        check = browser.new_page()
        check.goto(SITE + "/check.html")
        expect(check.locator("#health")).to_have_text("Passed", timeout=30000)
        expect(check.locator("#socket")).to_have_text("Passed", timeout=30000)
        browser.close()

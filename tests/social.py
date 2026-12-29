"""Use TEST_SITE for a local Worker or Node server."""
import os
from playwright.sync_api import sync_playwright, expect

site = os.environ.get("TEST_SITE", "http://localhost:3000")
errors = []


def capture(p, name):
    if os.environ.get("SCREEN_DIR"):
        p.screenshot(path=os.path.join(os.environ["SCREEN_DIR"], name+".png"))


def check(browser, mode):
    host = browser.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)
    guest = browser.new_page(viewport={"width":844,"height":390}, is_mobile=True, has_touch=True)
    for p in (host, guest):
        p.set_default_timeout(15000)
        p.on("pageerror", lambda e: errors.append(str(e)))
    host.goto(site)
    host.locator(".card").first.click()
    host.click("#multi")
    host.select_option("#mode", mode)
    host.click("#create")
    host.wait_for_selector("#copy")
    guest.goto(host.url)
    guest.fill("#nick","Molly")
    guest.click("#enter")
    host.click("#start")
    for p in (host, guest):
        p.wait_for_selector("#chatOpen:enabled")
    host.click("#chatOpen")
    assert host.is_visible("#point") == (mode == "Together")
    host.click("#reactions button")
    expect(guest.locator("#chatFlash")).to_contain_text("👋")
    guest.click("#chatOpen")
    guest.fill("#chatText","https://example.com")
    guest.press("#chatText","Enter")
    expect(guest.locator("#chatStatus")).to_contain_text("without links")
    guest.fill("#chatText","I'll start with the corners")
    guest.press("#chatText","Enter")
    expect(host.locator("#chatFeed")).to_contain_text("Molly")
    expect(guest.locator("#chatText")).to_have_value("")
    if mode=="Together":
        capture(host,"chat")
        capture(guest,"chat-landscape")
        guest.click("#chatClose")
        guest.click("#plus")
        host.click("#point")
        host.locator(".stage canvas").click()
        expect(guest.locator(".boardPing")).to_be_visible()
        expect(guest.locator("#chatFlash")).to_contain_text("Row 2, column 2")
        assert guest.inner_text("#progress")=="0 / 9"
        capture(guest,"ping")
        guest.click("#fit")
        guest.click("#chatOpen")
        host.click("#chatOpen")
    host.click("#chatPrefs")
    host.get_by_role("button",name="Mute",exact=True).click()
    guest.locator("#reactions button").nth(2).click()
    expect(guest.locator("#chatFeed")).to_contain_text("💜")
    host.get_by_role("button",name="Mute for room").click()
    expect(guest.locator("#chatStatus")).to_contain_text("host muted")
    host.get_by_role("button",name="Allow in room").click()
    expect(guest.locator("#chatText")).to_be_visible()
    host.click("#chatPrefs")
    assert "💜" not in host.inner_text("#chatFeed")
    host.click("#chatClose")
    guest.click("#chatClose")
    host.get_by_role("button",name="Piece 5",exact=True).click()
    host.locator(".stage canvas").click()
    expect(host.locator("#progress")).to_have_text("1 / 9")
    expect(guest.locator("#progress")).to_have_text("1 / 9" if mode=="Together" else "0 / 9")
    guest.reload()
    guest.click("#chatOpen")
    expect(guest.locator("#chatFeed > div")).to_have_count(0)
    guest.close()
    host.close()
    print(mode, "chat, moderation, privacy and gameplay passed")


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    try:
        for mode in ("Together","Race","Timed"):
            check(browser,mode)
    finally:
        print("Browser errors",errors)
        browser.close()
    assert not errors

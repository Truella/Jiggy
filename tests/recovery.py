"""Run against a local Jiggy server, optionally setting TEST_SITE."""
import os
from playwright.sync_api import sync_playwright, expect

site = os.getenv("TEST_SITE", "http://localhost:3000").rstrip("/") + "/"
errors = []


def phone(browser, width=390, height=844, offline_cache=False):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        is_mobile=True, has_touch=True,
        service_workers="allow" if offline_cache else "block",
    )
    page.set_default_timeout(15000)
    page.on("pageerror", lambda err: errors.append(str(err)))
    return page


def tray_and_storage(browser):
    page = phone(browser)
    page.add_init_script("localStorage['save:42:3']='{'")
    white = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><rect width="900" height="900" fill="white"/></svg>'
    page.route("**/photo*.webp", lambda r: r.fulfill(content_type="image/svg+xml", body=white))
    page.goto(site)
    page.locator(".card").first.click()
    page.click("#solo")
    page.wait_for_selector("#tray button")
    for _ in range(2):
        assert page.locator("#tray canvas").first.evaluate("""c=>{
          const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          let white=0,outline=0;
          for(let i=0;i<pixels.length;i+=4){
            if(pixels[i+3]>100){
              if(pixels[i]>245)white++;
              if(pixels[i]<200)outline++;
            }
          }
          return white>1000 && outline>60;
        }""")
        page.click("#expand")
    page.get_by_role("button", name="Piece 1", exact=True).press("Enter")
    page.keyboard.press("Enter")
    expect(page.locator("#progress")).to_have_text("1 / 9")
    page.goto(site)
    page.locator("#recent button").first.click()
    page.on("dialog", lambda d: d.dismiss())
    page.click("#solo")
    page.click("#resume")
    expect(page.locator("#progress")).to_have_text("1 / 9")
    page.close()
    print("White tray outlines, damaged save isolation, keyboard placement and safe restart passed")


def recovery(browser):
    page = phone(browser)
    page.route("**/*webp", lambda r: r.abort())
    page.goto(site)
    page.locator(".card").first.click()
    page.click("#solo")
    expect(page.locator("#notice")).to_contain_text("Picture unavailable")
    assert page.is_hidden("#game")
    page.unroute("**/*webp")
    page.evaluate("Storage.prototype.setItem=()=>{throw new Error('quota')};true")
    page.click("#solo")
    page.wait_for_selector("#tray button")
    expect(page.locator("#notice")).to_contain_text("Saving is unavailable")
    page.close()
    page = phone(browser, offline_cache=True)
    page.goto(site)
    page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    page.context.set_offline(True)
    page.goto(site + "?room=ABCDEF")
    page.click("#enter")
    expect(page.locator("#networkStatus")).to_contain_text("offline")
    page.close()
    print("Blocked images, storage quota and offline invite recovery passed")


def lobby(browser, width, height):
    host = phone(browser, width, height)
    guest = phone(browser)
    host.goto(site)
    host.locator(".card").first.click()
    host.click("#multi")
    expect(host.locator("#create")).to_be_in_viewport(ratio=0.95)
    host.click("#create")
    host.click("#qr")
    guest.goto(site)
    guest.click("#join")
    guest.fill("#code", host.url)
    guest.click("#enter")
    host.wait_for_selector("#start:enabled")
    assert host.is_visible("#scan svg")
    host.click("#qr")
    host.click("#start")
    guest.wait_for_selector("#tray button:visible")
    host.close()
    guest.close()
    print("Persistent QR, invite paste and room start passed", width, height)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    tray_and_storage(browser)
    recovery(browser)
    lobby(browser, 320, 568)
    lobby(browser, 844, 390)
    browser.close()
    assert not errors, errors

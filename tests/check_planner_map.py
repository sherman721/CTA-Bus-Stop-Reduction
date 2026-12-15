"""Optional browser test. Install Playwright and Chromium separately."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

def check(page):
    page.on('dialog',lambda dialog: dialog.accept())
    page.goto(f'http://127.0.0.1:{server.server_port}/scenarios/')
    page.wait_for_selector('#planMap canvas')
    page.fill('#search','DAMEN & WILSON')
    page.fill('#local-max','900')
    page.click('#run')
    page.wait_for_selector('#csv')
    for view,status in [('existing','Served'),('algorithm','Kept'),('published','Removed')]:
        page.select_option('#view',view)
        assert [v.title() for v in page.locator('#list .badge').all_text_contents()]==[status,status]
        for i in (0,1):
            page.locator('.findStop').nth(i).click()
            page.wait_for_selector('.stopCard')
            if view!='existing':
                assert page.inner_text('.comparison.current b')==status
            page.click('.leaflet-popup-close-button')
    assert page.inner_text('#counts .removed strong')=='63'
    page.locator('.row').first.click()
    page.select_option('#decision','keep')
    page.click('#apply')
    page.select_option('#view','published')
    assert [v.title() for v in page.locator('#list .badge').all_text_contents()]==['Removed','Removed']
    page.click('#reset')
    page.wait_for_function("document.querySelector('#local-max').value==='1500'")
    page.fill('#search','4804')
    page.click('.findStop')
    page.click('.stopCard button')
    page.select_option('#targets','pair')
    page.select_option('#decision','keep')
    page.fill('#note','Check paired stops')
    page.click('#apply')
    assert '2 manual' in page.inner_text('#summary')
    page.click('#undo')
    assert '0 manual' in page.inner_text('#summary')
    page.select_option('#scope','all')
    page.wait_for_function('!document.querySelector("#app").inert')
    page.select_option('#coverage','all')
    assert 'Reduced service 333' in page.inner_text('#legend')
    page.fill('#search','4804')
    page.click('.findStop')
    page.wait_for_selector('.stopCard')
    assert page.locator('.stopCard button').count()==2
    page.locator('.stopCard button').first.click()
    page.select_option('#targets','shared')
    page.select_option('#decision','remove')
    warning=page.inner_text('#warning')
    assert '1,508 ft' in warning and 'No route' in warning
    page.click('#apply')
    assert '2 manual edits in this scenario' in page.inner_text('#summary')
    page.click('#undo')
    page.click('#run')
    page.wait_for_selector('#csv')
    assert '0 changes vs. Sherman before edits' in page.inner_text('#totals')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')

root=Path(__file__).resolve().parents[1]
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'map'))) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for width in [1280,375]:
        page=browser.new_page(viewport={'width':width,'height':812},has_touch=width<500)
        check(page)
        page.close()
        print('Planner map passed at width',width)
    browser.close()
    server.shutdown()

import asyncio, sys
from playwright.async_api import async_playwright
BASE = 'http://localhost:4000'
async def login(pg, u, p):
    await pg.goto(BASE + '/login'); await pg.fill('#u', u); await pg.fill('#p', p); await pg.click('button:has-text("Sign in")'); await pg.wait_for_url('**/deal')
async def pick(pg, model, fuel, trans, variant):
    sels = pg.locator('select.inp')
    # selects: branch, model, fuel, trans, variant
    await sels.nth(1).select_option(model); await pg.wait_for_timeout(150)
    await sels.nth(2).select_option(fuel); await pg.wait_for_timeout(150)
    await sels.nth(3).select_option(trans); await pg.wait_for_timeout(150)
    await sels.nth(4).select_option(variant); await pg.wait_for_timeout(400)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 2200}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await login(pg, 'sc1', 'Test@1234')
        await pg.fill('input.inp >> nth=0', 'Rahul Patil')
        await pick(pg, 'New Creta', 'Petrol', 'IVT', '1.5 S (O) iVT')
        await pg.click('button.opt:has-text("Festival bonus")')
        await pg.locator('.field:has(label:text-is("Total discount (₹)")) input').fill('155000'); await pg.wait_for_timeout(900)
        sheet = await pg.inner_text('aside.summary'); print('SC SHEET:', sheet.replace('\n', ' | ')[:900])
        assert '17,30,277' in sheet, 'net mismatch'
        assert 'Net deal margin' not in sheet, 'SC must not see margin'
        await pg.screenshot(path='/home/claude/khg-app/tools/e2e/sc_deal.png')
        await pg.click('button:has-text("Save deal")'); await pg.wait_for_timeout(800)
        print('SAVE:', await pg.inner_text('aside.summary .actions'))
        await pg.goto(BASE + '/deals'); await pg.wait_for_timeout(800); print('SC DEALS:', (await pg.inner_text('table')).replace('\n', ' | ')[:300])
        await pg.click('button:has-text("Sign out")'); await pg.wait_for_timeout(500)
        # manager approves
        await login(pg, 'manager1', 'Test@1234')
        await pg.goto(BASE + '/deals'); await pg.wait_for_timeout(800)
        await pg.click('table tbody tr >> nth=0'); await pg.wait_for_timeout(600)
        modal = await pg.inner_text('.modal'); print('MGR MODAL:', modal.replace('\n', ' | ')[:700])
        assert 'Net deal margin' in modal and '20,486' in modal
        await pg.screenshot(path='/home/claude/khg-app/tools/e2e/mgr_modal.png')
        await pg.click('.modal button:has-text("Approve")'); await pg.wait_for_timeout(700)
        print('STATUS after approve:', await pg.inner_text('.modal .status'))
        await pg.click('.modal button:has-text("Close")')
        # manager deal: Venue 85% 70k
        await pg.goto(BASE + '/deal'); await pg.wait_for_timeout(800)
        await pick(pg, 'New Venue', 'Petrol', 'MT', '1.2 Kappa MT HX5+')
        await pg.locator('.field:has(label:text-is("Policy OD discount % (blank = practice)")) input').fill('85')
        await pg.locator('.field:has(label:text-is("Total discount (₹)")) input').fill('70000'); await pg.wait_for_timeout(900)
        sheet = await pg.inner_text('aside.summary'); print('MGR VENUE:', sheet.replace('\n', ' | ')[:1200])
        assert '11,20,699' in sheet and '12,958' in sheet and '8,751' in sheet
        await pg.screenshot(path='/home/claude/khg-app/tools/e2e/mgr_deal.png')
        await pg.goto(BASE + '/pricelist'); await pg.wait_for_timeout(1000); await pg.screenshot(path='/home/claude/khg-app/tools/e2e/pricelist.png')
        await pg.goto(BASE + '/admin'); await pg.wait_for_timeout(800)
        await pg.click('.tabs button:has-text("Rates & insurance")'); await pg.wait_for_timeout(800); await pg.screenshot(path='/home/claude/khg-app/tools/e2e/admin_rates.png')
        print('errors', errs)
        await b.close()
asyncio.run(main())

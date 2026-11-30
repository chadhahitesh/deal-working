import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':1600}); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file:///home/claude/khg-app/client/dist-hosted/index.html'); await pg.wait_for_timeout(2500)
        sels = pg.locator('select.inp')
        for i,v in [(1,'New Creta'),(2,'Petrol'),(3,'IVT'),(4,'1.5 S (O) iVT')]:
            await sels.nth(i).select_option(v); await pg.wait_for_timeout(200)
        await pg.click('button.opt:has-text("Festival bonus")')
        await pg.locator('.field:has(label:text-is("Total discount (₹)")) input').fill('155000'); await pg.wait_for_timeout(800)
        t = await pg.inner_text('aside.summary'); print('17,30,277' in t, '20,486' in t)
        await pg.goto('file:///home/claude/khg-app/client/dist-hosted/index.html'); await pg.wait_for_timeout(1500)
        await pg.click('nav a:has-text("Price list")'); await pg.wait_for_timeout(1200); print((await pg.inner_text('table'))[:200].replace('\n',' | '))
        print('errors', errs); await b.close()
asyncio.run(main())

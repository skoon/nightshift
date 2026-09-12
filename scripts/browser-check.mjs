import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(process.env.PLAYWRIGHT_PACKAGE || import.meta.url);
const { chromium } = require('playwright');
const base = process.env.GAME_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const errors = [], budget = [], checks = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') {
    if (m.text().includes('[FrameBudget]'))
        budget.push(m.text());
    else
        errors.push(m.text());
} });
mkdirSync('work', { recursive: true });
const getSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('nightshift.save.v1')));
async function travel(id) { await page.locator('[data-action="map"]').first().click(); await page.locator(`[data-action="travel"][data-id="${id}"]`).click(); await page.waitForFunction(id => JSON.parse(localStorage.getItem('nightshift.save.v1')).position.interior === null, id); }
async function finishConversation() { let guard = 0; while (await page.locator('.dialogue').isVisible()) {
    assert.ok(guard++ < 12);
    await page.locator('[data-skip]').click();
    await page.locator('[data-choice]').first().click();
} }
async function talkAll(id) { await travel(id); let guard = 0; while (await page.locator('[data-action="talk"]').isVisible()) {
    assert.ok(guard++ < 5);
    await page.locator('[data-action="talk"]').click();
    await finishConversation();
    await page.waitForTimeout(120);
} }
try {
    const started = performance.now();
    await page.goto(base);
    await page.locator('[data-menu="new"]').waitFor();
    const interactiveMs = performance.now() - started;
    await page.screenshot({ path: 'work/title.png' });
    await page.locator('[data-menu="new"]').click();
    checks.push('title/new game');
    for (const id of ['kudo', 'clinic', 'relay', 'dock', 'market', 'garden', 'laundry', 'archive', 'substation', 'shelter', 'union', 'ferry']) {
        await travel(id);
        await page.locator('.location h2').waitFor();
    }
    checks.push('all twelve destinations');
    for (const id of ['kudo', 'clinic', 'relay']) {
        await travel(id);
        await page.keyboard.down('KeyW');
        await page.keyboard.down('KeyD');
        await page.waitForTimeout(650);
        await page.keyboard.up('KeyW');
        await page.keyboard.up('KeyD');
        await page.waitForFunction(id => JSON.parse(localStorage.getItem('nightshift.save.v1')).position.interior === id, id);
        await page.screenshot({ path: `work/interior-${id}.png` });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('nightshift.save.v1')).position.interior === null);
    }
    checks.push('three physical doorway round trips');
    await travel('kudo');
    await page.locator('[data-action="talk"]').click();
    await page.locator('[data-skip]').click();
    await page.locator('[data-choice="1"]').click();
    await page.locator('[data-skip]').click();
    const before = await page.locator('.prose').innerText();
    await page.locator('[data-save]').click();
    await page.screenshot({ path: 'work/dialogue.png' });
    await page.reload();
    await page.locator('[data-menu="continue"]').click();
    await page.locator('[data-skip]').click();
    assert.equal(await page.locator('.prose').innerText(), before);
    assert.equal((await getSave()).state.resources.cred, 3);
    await page.locator('[data-choice]').first().click();
    await finishConversation();
    checks.push('exact conversation continue; effect charged once');
    await talkAll('clinic');
    await talkAll('relay');
    for (let turns = 0; turns < 130; turns++) {
        const s = (await getSave()).state;
        if (s.status === 'won')
            break;
        assert.equal(s.status, 'playing');
        const die = s.dice.filter(d => !d.spent).sort((a, b) => b.value - a.value)[0];
        if (!die) {
            await page.locator('[data-action="advance"]').click();
            continue;
        }
        let place, slot;
        if (s.resources.energy <= 1) {
            place = 'shelter';
            slot = 'rest';
        }
        else if (s.clocks.body < 10) {
            place = 'archive';
            slot = 'serials';
        }
        else if (s.clocks.signal < 10) {
            place = 'ferry';
            slot = 'manifest';
        }
        else if (s.clocks['kudo-trust'] < 6) {
            place = 'kudo';
            slot = 'dishes';
        }
        else if (s.clocks.lease < 8) {
            place = 'dock';
            slot = 'ledgers';
        }
        else {
            place = 'union';
            slot = 'signatures';
        }
        await travel(place);
        await page.locator(`[data-action="die"][data-id="${die.id}"]`).click();
        await page.locator(`[data-action="assign"][data-id="${slot}"]`).click();
        const next = (await getSave()).state;
        if (next.clocks.body >= 5 && !next.flags.includes('done:body-middle') || next.clocks.body >= 10 && !next.flags.includes('done:body-end'))
            await talkAll('clinic');
        if (next.clocks.signal >= 5 && !next.flags.includes('done:signal-middle') || next.clocks.signal >= 10 && !next.flags.includes('done:signal-end'))
            await talkAll('relay');
        if (next.clocks['kudo-trust'] >= 6 && !next.flags.includes('done:counter-trust') || next.clocks.lease >= 8 && !next.flags.includes('done:counter-lease') || next.clocks.tenants >= 6 && !next.flags.includes('done:counter-end'))
            await talkAll('kudo');
    }
    const won = (await getSave()).state;
    assert.equal(won.status, 'won');
    assert.ok(won.flags.includes('done:body-end'));
    assert.ok(won.flags.includes('done:signal-end'));
    await page.locator('.ending-screen').waitFor();
    await page.screenshot({ path: 'work/ending.png' });
    checks.push(`all three threads, housing ending in ${won.cycle} cycles / ${won.actions} actions`);
    await page.locator('[data-menu="new"]').click();
    await page.locator('[data-menu="confirm-new"]').click();
    assert.equal((await getSave()).state.cycle, 1);
    checks.push('restart replaces save');
    // A fixture reaches the failure boundary without making a person click through sixty idle cycles.
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('nightshift.save.v1')); s.state.resources.condition = 1; s.state.resources.energy = 0; localStorage.setItem('nightshift.save.v1', JSON.stringify(s)); });
    // Reload closes the old page, whose unload save would overwrite the fixture: a new page reads it first.
    const deathPage = await context.newPage();
    await deathPage.goto(base);
    await deathPage.locator('[data-menu="continue"]').click();
    await deathPage.locator('[data-action="advance"]').click();
    await deathPage.locator('[data-action="confirm"]').click();
    await deathPage.locator('.ending-screen').waitFor();
    assert.match(await deathPage.locator('.ending-screen').innerText(), /CONDITION ZERO/);
    checks.push('condition-zero ending');
    await deathPage.close();
    await page.locator('[data-action="map"]').first().click();
    await page.locator('[data-action="travel"][data-id="dock"]').click();
    await page.context().setOffline(true);
    await page.locator('[data-action="die"]:not([disabled])').first().click();
    await page.locator('[data-id="freight"]').click();
    assert.ok(await page.locator('#bark').innerText());
    await page.context().setOffline(false);
    checks.push('offline action with ambient fallback');
    await page.screenshot({ path: 'work/gameplay.png' });
    const metrics = await page.locator('#perf').innerText();
    const gpu = await page.evaluate(() => { const gl = document.querySelector('canvas').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
    const results = { checks, interactiveMs, metrics, gpu, errors, budget };
    writeFileSync('work/browser-results.json', JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    assert.deepEqual(errors, []);
}
finally {
    await browser.close();
}

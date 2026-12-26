// Browser checks for the site. Starts its own local server.
// Usage: npm run test:browser -- --only=home
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createSiteServer } from './preview.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7).toLowerCase() || '';
const PARALLEL = Math.min(8, Math.max(2, Math.floor(os.cpus().length / 2)));

const PAGES = {
  home: '/',
  product: '/custom-id-card-holders/',
  event: '/event-badge-holders/',
  'blog list': '/blog/',
  'blog clearscore': '/blog/clearscore-820-custom-badge-holders',
  'blog amex': '/blog/amex-custom-badge-holders',
  'blog checklist': '/blog/event-badge-holder-checklist',
  'utility thanks': '/thanks',
  'utility privacy': '/privacy.html',
  'utility production': '/production-details/',
  'utility received': '/production-details/received/',
};
const FILES = {
  '/': 'index.html',
  '/custom-id-card-holders/': 'custom-id-card-holders/index.html',
  '/event-badge-holders/': 'event-badge-holders/index.html',
  '/blog/': 'blog/index.html',
  '/blog/clearscore-820-custom-badge-holders': 'blog/clearscore-820-custom-badge-holders.html',
  '/blog/amex-custom-badge-holders': 'blog/amex-custom-badge-holders.html',
  '/blog/event-badge-holder-checklist': 'blog/event-badge-holder-checklist.html',
  '/thanks': 'thanks.html',
  '/privacy.html': 'privacy.html',
  '/production-details/': 'production-details/index.html',
  '/production-details/received/': 'production-details/received/index.html',
};
// The site before the redesign, used to prove that content and forms are unchanged.
const BASELINE = '5a8b78d';
const before = (route) => execFileSync('git', ['show', `${BASELINE}:public/${FILES[route]}`], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 });

const tests = [];
function test(name, options, run) {
  tests.push({ name, options: { width: 1440, height: 900, javaScript: true, cookies: 'answered', ...options }, run });
}
function check(condition, message) {
  if (!condition) throw new Error(message);
}
function same(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  let i = 0;
  while (a[i] === b[i]) i += 1;
  throw new Error(`${label} differs\n      now:    ...${a.slice(Math.max(0, i - 60), i + 120)}\n      before: ...${b.slice(Math.max(0, i - 60), i + 120)}`);
}
/** Runs `read` against the old page's HTML, parsed in this browser. */
const onBefore = (page, route, read) => page.evaluate(
  ([html, source]) => (0, eval)(`(${source})`)(new DOMParser().parseFromString(html, 'text/html')),
  [before(route), read.toString()],
);

const readForm = (doc) => {
  const form = (doc || document).querySelector('form[data-netlify]');
  return {
    form: ['name', 'method', 'action', 'enctype', 'netlify-honeypot'].map((key) => form.getAttribute(key)),
    fields: [...form.querySelectorAll('input, select, textarea')].map((el) => [
      el.tagName, el.name, el.getAttribute('type'), el.required, el.id, el.getAttribute('accept'),
      // Other hidden fields are filled in by lead-form.js.
      ['form-name', 'project_type', 'form_stage'].includes(el.name) ? el.getAttribute('value') : null,
      el.tagName === 'SELECT' ? [...el.options].map((option) => option.getAttribute('value')) : null,
    ]).sort((x, y) => String(x[1]).localeCompare(String(y[1]))),
  };
};
const readHeadings = (doc) => [...(doc || document).querySelectorAll('main h1, main h2, main h3')].map((el) => el.textContent.replace(/\s+/g, ' ').trim());
// Small capitals above headings were removed on purpose, so they are left out.
const readText = (doc) => {
  const main = (doc || document).querySelector('main').cloneNode(true);
  main.querySelectorAll('script, style').forEach((el) => el.remove());
  [...main.querySelectorAll('p')].filter((el) => el.className.includes('tracking-[0.2em]')).forEach((el) => el.remove());
  // Paragraph by paragraph, so a missing space between words is noticed.
  return [...main.querySelectorAll('h1, h2, h3, p, li, label, summary, a, button')].map((el) => el.textContent.replace(/\s+/g, ' ').trim());
};

for (const [label, route] of Object.entries(PAGES)) {
  for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
    test(`${label}: no sideways scroll at ${width}`, { path: route, width }, async (page) => {
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(extra <= 0, `page is ${extra}px too wide`);
    });
  }
  test(`${label}: uses the new font from this site`, { path: route }, async (page, seen) => {
    await page.evaluate(() => document.fonts.ready);
    check(await page.evaluate(() => [...document.fonts].some((font) => /Schibsted/.test(font.family) && font.status === 'loaded')), 'Schibsted Grotesk is not loaded');
    check(!seen.urls.some((url) => /fonts\.googleapis|fonts\.gstatic|font-awesome/.test(url)), 'still loads an outside font');
  });
  // Heights are what is left once the phone browser's own bars are showing.
  for (const [width, height] of [[390, 844], [390, 664], [375, 667], [360, 640], [412, 732]]) {
    test(`${label}: cookie banner clear of heading at ${width}x${height}`, { path: route, width, height, cookies: 'ask' }, async (page) => {
      await page.waitForSelector('#cookie-consent:not([hidden])');
      await page.evaluate(() => document.fonts.ready);
      const [banner, heading] = await page.evaluate(() => ['#cookie-consent', 'h1'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
      check(heading.bottom <= banner.top, `banner starts at ${Math.round(banner.top)}, heading ends at ${Math.round(heading.bottom)}`);
      await page.click('[data-cookie-choice="rejected"]');
      check(await page.locator('#cookie-consent').isHidden(), 'banner stays after choosing');
    });
  }
  for (const [width, height] of [[320, 568], [844, 390]]) {
    test(`${label}: menu usable with cookie banner at ${width}x${height}`, { path: route, width, height, cookies: 'ask' }, async (page) => {
      await page.waitForSelector('#cookie-consent:not([hidden])');
      await page.click('#menu-toggle');
      const last = page.locator('#mobile-menu a').last();
      await last.scrollIntoViewIfNeeded();
      check(await last.evaluate((el) => { const box = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(box.x + 20, box.y + box.height / 2)); }), 'the last menu link is covered');
    });
  }
  test(`${label}: menu opens and closes`, { path: route, width: 390, height: 844 }, async (page) => {
    const button = page.locator('#menu-toggle');
    const menu = page.locator('#mobile-menu');
    check(await button.getAttribute('aria-expanded') === 'false' && await menu.isHidden(), 'menu should start closed');
    check((await page.locator('.site-header .btn').boundingBox()).height < 50, 'header button wraps onto two lines');
    await button.click();
    check(await button.getAttribute('aria-expanded') === 'true' && await menu.isVisible(), 'menu did not open');
    await page.keyboard.press('Escape');
    check(await button.getAttribute('aria-expanded') === 'false' && await menu.isHidden(), 'Escape did not close the menu');
    check(await page.evaluate(() => document.activeElement.id === 'menu-toggle'), 'focus did not return to the button');
  });
}

const HOME = PAGES.home;
const CONTACT_LINKS = 'a[href$="#contact"]';

test('home order', { path: HOME }, async (page) => {
  same(await page.$$eval('main > section', (all) => all.map((el) => el.id)), ['home', 'portfolio', 'pricing', 'designer', 'testimonials', 'about', 'faq', 'contact'], 'section order');
  same(await page.$$eval('[data-track-view]', (all) => all.map((el) => `${el.id}:${el.dataset.trackView}`)), ['pricing:pricing', 'testimonials:proof', 'contact:quote_form'], 'tracked sections');
});
test('home facts', { path: HOME }, async (page) => {
  const text = (await page.innerText('main')).replace(/\s+/g, ' ');
  for (const fact of ['£5.50', '£6', '£5 plus postage', '20 holders', '820 holders']) check(text.includes(fact), `missing "${fact}"`);
});
test('home form unchanged', { path: HOME }, async (page) => {
  same(await page.evaluate(readForm), await onBefore(page, HOME, readForm), 'form');
});
test('home works without JavaScript', { path: HOME, javaScript: false }, async (page) => {
  for (const selector of ['#desk-photos img[data-client="clearscore"]', 'h1', '#pricing dl', 'form[name="contact"] [type="submit"]']) {
    check(await page.locator(selector).isVisible(), `${selector} is not visible`);
  }
  check(await page.locator('#desk-photos img[data-client="clearscore"]').evaluate((el) => el.naturalWidth > 0 && getComputedStyle(el).opacity === '1'), 'first photo is not showing');
});
test('home quote buttons tracked', { path: HOME }, async (page) => {
  const links = await page.$$eval(CONTACT_LINKS, (all) => all.map((el) => [el.dataset.trackCta, el.dataset.trackLocation]));
  check(links.length >= 3 && links.every(([cta, place]) => cta === 'quote' && place), `untracked: ${JSON.stringify(links)}`);
  check(new Set(links.map(([, place]) => place)).size === links.length, 'two buttons share a location');
});

// Counts which desk photo is showing, on every frame.
const watchPhotos = () => {
  window.shown = new Set();
  const look = () => {
    document.querySelectorAll('#desk-photos img').forEach((el) => { if (Number(getComputedStyle(el).opacity) > 0.01) window.shown.add(el.dataset.client); });
    requestAnimationFrame(look);
  };
  look();
};
const pick = (page, client) => page.click(`#client-picker button[data-client="${client}"]`);
const photoShows = (page, client) => page.waitForFunction((name) => [...document.querySelectorAll('#desk-photos img')].every((el) => (getComputedStyle(el).opacity === '1') === (el.dataset.client === name) && (getComputedStyle(el).opacity === '0') === (el.dataset.client !== name)), client);

test('home client picker', { path: HOME }, async (page) => {
  await pick(page, 'amex');
  await photoShows(page, 'amex');
  same(await page.$$eval('#client-picker button', (all) => all.map((el) => el.getAttribute('aria-pressed'))), ['false', 'true', 'false'], 'pressed buttons');
  check(await page.inputValue('#holder-colour') === '#254a72', 'holder colour did not follow');
  same(await page.$$eval('#desk-photos img:not([aria-hidden])', (all) => all.map((el) => el.dataset.client)), ['amex'], 'photo read by screen readers');
});
// Holds the other photos back until the test lets them through, however busy the computer is.
const releasePhotos = new WeakMap();
const heldPhotos = async (context) => {
  const released = new Promise((resolve) => releasePhotos.set(context, resolve));
  await context.route(/desk-(amex|drivescore)/, async (route) => { await released; await route.continue(); });
};
test('home last client wins', { path: HOME, before: heldPhotos }, async (page) => {
  await page.evaluate(watchPhotos);
  await pick(page, 'amex');
  await pick(page, 'drivescore');
  await page.waitForTimeout(300);
  check(await page.locator('#desk-photos img[data-client="clearscore"]').evaluate((el) => getComputedStyle(el).opacity === '1'), 'old photo left before the new one arrived');
  releasePhotos.get(page.context())();
  await photoShows(page, 'drivescore');
  check(!(await page.evaluate(() => [...window.shown])).includes('amex'), 'the skipped photo flashed up');
});
test('home reduced motion', { path: HOME, reducedMotion: true }, async (page) => {
  const styles = await page.$$eval('#desk-photos img', (all) => all.map((el) => [getComputedStyle(el).transitionProperty, parseFloat(getComputedStyle(el).transitionDuration)]));
  check(styles.every(([property, seconds]) => property === 'opacity' && seconds <= 0.2), JSON.stringify(styles));
});

const openDesigner = async (page) => {
  await page.locator('#designer').scrollIntoViewIfNeeded();
  await page.waitForSelector('#three-container canvas', { timeout: 10000 });
};
test('home designer follows colour', { path: HOME }, async (page) => {
  await pick(page, 'amex');
  await openDesigner(page);
  check(await page.textContent('#colour-hex') === '#254A72', `shows ${await page.textContent('#colour-hex')}`);
  await page.evaluate(() => scrollTo(0, 0));
  await pick(page, 'drivescore');
  check(await page.textContent('#colour-hex') === '#7F3FAE', 'open designer did not follow the picker');
});
const recordText = (context) => context.addInitScript(() => {
  window.drawn = [];
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
    window.drawn.push({ text, right: x + this.measureText(text).width, width: this.canvas.width });
    fillText.call(this, text, x, y);
  };
});
test('home designer long name', { path: HOME, before: recordText }, async (page) => {
  await openDesigner(page);
  for (const name of ['WWWWWWWWWWWWWWWWWWWW', '\u{1F600} Sam', '<b>x</b>']) {
    await page.evaluate(() => { window.drawn = []; });
    await page.fill('#primary-text', name);
    await page.waitForFunction((text) => window.drawn.some((item) => item.text === text), name.toUpperCase());
    const item = await page.evaluate((text) => window.drawn.find((entry) => entry.text === text), name.toUpperCase());
    check(item.right <= item.width * 0.92, `"${name}" runs off the holder (${Math.round(item.right)} of ${item.width})`);
  }
});
const noWebGl = (context) => context.addInitScript(() => {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : getContext.call(this, type, ...rest); };
});
const fallbackWorks = async (page) => {
  await page.locator('#designer').scrollIntoViewIfNeeded();
  await page.waitForSelector('#designer-fallback:not([hidden])', { timeout: 10000 });
  check((await page.textContent('#designer-fallback')).trim() === "The 3D preview isn't available on this device. You can still send your design below.", 'wrong message');
  await page.click('#get-quote');
  await page.waitForFunction(() => { const top = document.querySelector('#contact').getBoundingClientRect().top; return top > -5 && top < 200; });
};
test('home designer fallback without 3D', { path: HOME, before: noWebGl }, async (page) => {
  await fallbackWorks(page);
  check((await page.inputValue('#message')).includes('#E8502A'), 'the design was not carried into the form');
});
test('home designer fallback when 3D files are blocked', { path: HOME, before: (context) => context.route(/three/, (route) => route.abort()) }, fallbackWorks);
test('home designer lets phones scroll', { path: HOME, width: 390, height: 844, touch: true }, async (page) => {
  await openDesigner(page);
  const touch = await page.context().newCDPSession(page);
  // Drags a finger from the middle of an element and returns how far the page moved.
  const swipe = async (selector, x, y) => {
    await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = await page.locator(selector).boundingBox();
    const from = [box.x + box.width / 2, box.y + box.height / 2];
    const start = await page.evaluate(() => scrollY);
    const send = (type, step) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from[0] + (x * step) / 10, y: from[1] + (y * step) / 10 }] });
    await send('touchStart', 0);
    for (let step = 1; step <= 10; step += 1) {
      await send('touchMove', step);
      await page.waitForTimeout(16);
    }
    await send('touchEnd');
    await page.waitForTimeout(150);
    return page.evaluate((y0) => scrollY - y0, start);
  };
  const plain = await swipe('#designer h2', 0, -200);
  check(plain > 100, `the test swipe does not work (${plain}px over plain text)`);
  const holder = await swipe('#three-container canvas', 0, -200);
  check(holder > 100, `swiping up over the holder moved the page ${holder}px`);
  const look = () => page.locator('#three-container').screenshot();
  await page.locator('#three-container canvas').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const sideways = await swipe('#three-container canvas', -120, 0);
  check(Math.abs(sideways) < 5, 'a sideways swipe scrolled the page');
  await page.waitForTimeout(2000); // It eases to a stop.
  const first = await look();
  await page.waitForTimeout(300);
  check(first.equals(await look()), 'the holder kept spinning after it was touched');
});
test('home designer fallback when the model is missing', { path: HOME, allowProblems: true, before: (context) => context.route(/blank\.glb/, (route) => route.abort()) }, fallbackWorks);
test('home designer fallback when 3D files hang', { path: HOME, before: (context) => context.route(/three/, () => {}) }, fallbackWorks);
test('home review matches search data', { path: HOME }, async (page) => {
  const review = await page.$$eval('script[type="application/ld+json"]', (all) => all.map((el) => JSON.parse(el.textContent)).find((item) => item.reviewBody).reviewBody);
  check((await page.innerText('#testimonials')).replace(/\s+/g, ' ').includes(review), 'the marked-up review is not on the page');
});
test('home client photo retries', { path: HOME, allowProblems: true, before: async (context) => {
  let failed = false;
  await context.route(/desk-amex/, (route) => { if (failed) return route.continue(); failed = true; return route.abort(); });
} }, async (page) => {
  await page.waitForTimeout(300);
  await pick(page, 'amex');
  await page.waitForTimeout(300);
  await pick(page, 'amex');
  await photoShows(page, 'amex');
});
test('home designer large logo', { path: HOME }, async (page) => {
  await openDesigner(page);
  await page.setInputFiles('#logo-upload', { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  check(/under 5 ?MB/.test(await page.textContent('#logo-info')), 'no message about the size');
});

// A real 1x1 PNG, so the designer can draw it.
const logo = (name) => ({ name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
// The logo and message exactly as the browser would submit them.
const submitted = (page) => page.evaluate(() => {
  const data = new FormData(document.querySelector('form[name="contact"]'));
  return { file: data.get('logo_file').name, bytes: data.get('logo_file').size, message: data.get('message') };
});
test('home designer sends the logo with the quote', { path: HOME }, async (page) => {
  await openDesigner(page);
  await page.setInputFiles('#logo-upload', logo('acme.png'));
  await page.click('#get-quote');
  let sent = await submitted(page);
  check(sent.file === 'acme.png' && sent.bytes === logo('').buffer.length, `sent "${sent.file}", ${sent.bytes} bytes`);
  check(sent.message.includes('Logo: acme.png') && !sent.message.includes('attached in preview'), sent.message);
  await page.setInputFiles('#logo-upload', logo('newer.png'));
  await page.click('#get-quote');
  check((await submitted(page)).file === 'newer.png', 'a changed logo was not updated');
  await page.click('#logo-remove');
  await page.click('#get-quote');
  sent = await submitted(page);
  check(!sent.file && sent.message.includes('No logo uploaded'), `a removed logo was still sent: "${sent.file}"`);
});
test('home designer sends a dropped logo', { path: HOME }, async (page) => {
  await openDesigner(page);
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['logo'], 'dropped.png', { type: 'image/png' }));
    document.getElementById('logo-dropzone').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await page.click('#get-quote');
  check((await submitted(page)).file === 'dropped.png', 'the dropped logo was not sent');
});
test('home designer handles files without an image label', { path: HOME }, async (page) => {
  await openDesigner(page);
  await page.setInputFiles('#logo-upload', { ...logo('plain.PNG'), mimeType: '' });
  await page.click('#get-quote');
  check((await submitted(page)).file === 'plain.PNG', 'an image with no label was ignored');
  await page.setInputFiles('#logo-upload', { name: 'artwork.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') });
  check(/PNG, JPG or SVG/.test(await page.textContent('#logo-info')), 'no message about the file type');
  await page.click('#get-quote');
  check((await submitted(page)).file === 'plain.PNG', 'the logo still in the preview was lost');
});
test('home designer keeps a file chosen in the form', { path: HOME }, async (page) => {
  await openDesigner(page);
  await page.setInputFiles('#logo-file', { name: 'artwork.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') });
  await page.setInputFiles('#logo-upload', logo('acme.png'));
  await page.click('#get-quote');
  check((await submitted(page)).file === 'artwork.pdf', 'the file chosen in the form was replaced');
  await page.click('#logo-remove');
  await page.click('#get-quote');
  check((await submitted(page)).file === 'artwork.pdf', 'the file chosen in the form was removed');
});
test('home designer is honest when a logo cannot be attached', { path: HOME }, async (page) => {
  await openDesigner(page);
  await page.setInputFiles('#logo-upload', logo('acme.png'));
  await page.evaluate(() => { window.DataTransfer = undefined; });
  await page.click('#get-quote');
  check((await submitted(page)).message.includes('Logo: acme.png (I will send this separately)'), 'the message does not say the logo is missing');
});

for (const [label, action] of [['product', 'Get a Free Mock-up'], ['event', 'Request a Quote']]) {
  const route = PAGES[label];
  test(`${label} copy unchanged`, { path: route }, async (page) => {
    same(await page.evaluate(readHeadings), await onBefore(page, route, readHeadings), 'headings');
    same(await page.evaluate(readText), await onBefore(page, route, readText), 'text');
  });
  for (const [width, height] of [[390, 844], [1280, 680], [1440, 900]]) {
    test(`${label} actions visible at ${width}`, { path: route, width, height }, async (page) => {
      const box = await page.locator('main a', { hasText: action }).first().boundingBox();
      check(box && box.y + box.height <= height, `"${action}" is below the screen (${box && Math.round(box.y + box.height)})`);
    });
  }
  test(`${label} uses photos`, { path: route }, async (page) => {
    const sources = await page.$$eval('main img', (all) => all.map((el) => el.getAttribute('src')));
    check(sources.length && !sources.some((src) => /holder-rotation|hero-image/.test(src)), `renders: ${sources.join(', ')}`);
  });
}
test('product form unchanged', { path: PAGES.product }, async (page) => {
  same(await page.evaluate(readForm), await onBefore(page, PAGES.product, readForm), 'form');
});
const readTracking = (doc) => [...(doc || document).querySelectorAll('main [data-track-cta], main [data-track-view]')].map((el) => [el.dataset.trackCta || '', el.dataset.trackLocation || '', el.dataset.trackView || '']);
test('product tracking unchanged', { path: PAGES.product }, async (page) => {
  same(await page.evaluate(readTracking), await onBefore(page, PAGES.product, readTracking), 'tracking markers');
});

for (const label of ['blog list', 'blog clearscore', 'blog amex', 'blog checklist', 'utility thanks', 'utility privacy', 'utility production', 'utility received']) {
  test(`${label}: text unchanged`, { path: PAGES[label] }, async (page) => {
    same(await page.evaluate(readText), await onBefore(page, PAGES[label], readText), 'text');
  });
}
for (const label of ['blog clearscore', 'blog amex', 'blog checklist']) {
  test(`${label}: comfortable line length`, { path: PAGES[label] }, async (page) => {
    const longest = await page.evaluate(() => {
      const range = document.createRange();
      let most = 0;
      document.querySelectorAll('.prose p').forEach((el) => {
        const chars = el.textContent.length;
        range.selectNodeContents(el);
        const lines = new Set([...range.getClientRects()].map((box) => Math.round(box.bottom / 8))).size;
        if (lines > 3) most = Math.max(most, chars / lines);
      });
      return most;
    });
    check(longest > 20 && longest <= 75, `${Math.round(longest)} characters on a line`);
  });
}
for (const client of ['clearscore', 'amex']) {
  test(`blog ${client}: leads with its desk photo`, { path: PAGES[`blog ${client}`] }, async (page) => {
    check((await page.locator('main img').first().getAttribute('src')).includes(`desk-${client}`), 'wrong first photo');
  });
}
test('utility production form unchanged', { path: PAGES['utility production'] }, async (page) => {
  same(await page.evaluate(readForm), await onBefore(page, PAGES['utility production'], readForm), 'form');
  const small = await page.$$eval('form .field', (all) => all.filter((el) => !document.querySelector(`label[for="${el.id}"]`)?.offsetHeight || el.offsetHeight < 44).map((el) => el.name));
  check(!small.length, `no visible label, or too small to tap: ${small.join(', ')}`);
});
test('utility thanks conversion code unchanged', { path: PAGES['utility thanks'] }, async (page) => {
  const readScripts = (doc) => [...(doc || document).querySelectorAll('head script:not([src])')].map((el) => el.textContent.replace(/\r/g, '')).filter((text) => /generate_lead|conversion/.test(text));
  const now = await page.evaluate(readScripts);
  check(now.length > 0, 'conversion code is missing');
  same(now, await onBefore(page, PAGES['utility thanks'], readScripts), 'conversion code');
});

// Runs in the page. With no picture it checks text on plain backgrounds. With a
// screenshot taken while the text is hidden, it checks text on top of the photo.
async function findLowContrast(picture) {
  const channel = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const light = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const numbers = (colour) => colour.match(/[\d.]+/g).map(Number);
  let pixels = null;
  if (picture) {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    pixels = canvas.getContext('2d', { willReadFrequently: true });
    pixels.drawImage(image, 0, 0);
  }
  const onPhoto = (el) => el.closest('.photo-top') || el.closest('.site-header--photo.is-top');
  const plainBackground = (el) => {
    for (let at = el; at; at = at.parentElement) {
      const [r, g, b, a = 1] = numbers(getComputedStyle(at).backgroundColor);
      if (a > 0.99) return [r, g, b];
    }
    return [255, 255, 255];
  };
  const bad = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    const words = walker.currentNode.textContent.trim();
    if (!words || !el.checkVisibility() || el.closest('script, style, noscript, .skip-link, option')) continue;
    const photo = onPhoto(el) && !el.closest('.btn');
    if (Boolean(pixels) !== Boolean(photo)) continue;
    const text = light(numbers(el.dataset.colour || getComputedStyle(el).color));
    let behind = light(plainBackground(el));
    if (pixels) {
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      const box = range.getBoundingClientRect();
      if (box.bottom > innerHeight || box.top < 0) continue;
      const { data } = pixels.getImageData(box.x, box.y, Math.max(1, box.width), Math.max(1, box.height));
      const all = [];
      for (let i = 0; i < data.length; i += 16) all.push(light([data[i], data[i + 1], data[i + 2]]));
      behind = all.sort((a, b) => a - b)[Math.floor(all.length * 0.98)]; // Ignores single bright specks.
    }
    const value = ratio(text, behind);
    if (value < 4.5) bad.push(`"${words.slice(0, 40)}" ${value.toFixed(1)}`);
  }
  return bad;
}
for (const [label, route] of Object.entries(PAGES)) {
  for (const width of [390, 1440]) {
    test(`${label}: contrast at ${width}`, { path: route, width, height: 1000 }, async (page) => {
      await page.evaluate(() => document.querySelectorAll('details').forEach((el) => { el.open = true; }));
      let bad = await page.evaluate(findLowContrast);
      if (await page.locator('.photo-top').count()) {
        await page.evaluate(() => document.querySelectorAll('.photo-top *, .site-header *').forEach((el) => { el.dataset.colour = getComputedStyle(el).color; }));
        await page.addStyleTag({ content: '.photo-top *, .site-header * { color: transparent !important; transition: none !important; }' });
        bad = bad.concat(await page.evaluate(findLowContrast, (await page.screenshot()).toString('base64')));
      }
      check(!bad.length, bad.join('; '));
    });
    test(`${label}: layout shift at ${width}`, {
      path: route,
      width,
      before: async (context) => {
        await context.route(/\.(webp|jpg|png|woff2)/, async (request) => {
          await new Promise((resolve) => setTimeout(resolve, 500));
          await request.continue();
        });
        await context.addInitScript(() => {
          window.moved = 0;
          new PerformanceObserver((list) => list.getEntries().forEach((entry) => { window.moved += entry.value; })).observe({ type: 'layout-shift', buffered: true });
        });
      },
    }, async (page) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(200);
      const moved = await page.evaluate(() => window.moved);
      check(moved < 0.1, `page moved by ${moved.toFixed(3)}`);
    });
  }
}

async function runTest(browser, origin, { name, options, run }) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference',
    javaScriptEnabled: options.javaScript,
    hasTouch: Boolean(options.touch),
    isMobile: Boolean(options.touch),
  });
  if (options.cookies === 'answered') {
    await context.addInitScript(() => localStorage.setItem('fc_cookie_consent', JSON.stringify({ status: 'rejected', updatedAt: Date.now(), version: 2 })));
  }
  // Tests never reach Google or Microsoft.
  await context.route(/googletagmanager|clarity\.ms|google-analytics|doubleclick/, (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  if (options.before) await options.before(context);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const seen = { urls: [], problems: [] };
  page.on('request', (request) => seen.urls.push(request.url()));
  page.on('pageerror', (error) => seen.problems.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) seen.problems.push(`${response.status()} ${response.url()}`); });
  try {
    await page.goto(origin + options.path, { waitUntil: 'load' });
    await run(page, seen);
    if (!options.allowProblems) check(!seen.problems.length, `page problems: ${seen.problems.join('; ')}`);
    return { name };
  } catch (error) {
    return { name, error: error.message.split('\nCall log')[0] };
  } finally {
    await context.close();
  }
}

const server = createSiteServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const queue = tests.filter((item) => item.name.toLowerCase().includes(only));
const total = queue.length;
const failures = [];
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  while (queue.length) {
    const result = await runTest(browser, origin, queue.shift());
    if (result.error) failures.push(result);
  }
}));
await browser.close();
server.close();
for (const { name, error } of failures) console.log(`FAIL ${name}\n      ${error}`);
console.log(`${total - failures.length} of ${total} browser checks passed.`);
if (!total || failures.length) process.exitCode = 1;

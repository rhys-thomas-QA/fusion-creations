// Browser checks for the site. Starts its own local server.
// Usage: npm run test:browser -- --only=home
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7).toLowerCase() || '';
const PARALLEL = 4;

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
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.pdf': 'application/pdf' };

// The site before the redesign, used to prove that content and forms are unchanged.
const BASELINE = '5a8b78d';
const before = (route) => execFileSync('git', ['show', `${BASELINE}:public/${FILES[route]}`], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 });

const server = http.createServer((req, res) => {
  const route = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = [route, `${route}.html`, `${route}/index.html`]
    .map((name) => path.join(publicDir, name))
    .find((name) => name.startsWith(publicDir) && fs.existsSync(name) && fs.statSync(name).isFile());
  if (!file) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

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
      el.type === 'hidden' ? el.getAttribute('value') : null,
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
  return main.textContent.replace(/\s+/g, '');
};

for (const [label, route] of Object.entries(PAGES)) {
  for (const width of [390, 1440]) {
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
  test(`${label}: cookie banner clear of heading`, { path: route, width: 390, height: 844, cookies: 'ask' }, async (page) => {
    await page.waitForSelector('#cookie-consent:not([hidden])');
    const [banner, heading] = await page.evaluate(() => ['#cookie-consent', 'h1'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    check(heading.bottom <= banner.top || heading.top >= banner.bottom, `banner (${banner.top}) covers heading (${heading.bottom})`);
    await page.click('[data-cookie-choice="rejected"]');
    check(await page.locator('#cookie-consent').isHidden(), 'banner stays after choosing');
  });
  test(`${label}: menu opens and closes`, { path: route, width: 390, height: 844 }, async (page) => {
    const button = page.locator('#menu-toggle');
    const menu = page.locator('#mobile-menu');
    check(await button.getAttribute('aria-expanded') === 'false' && await menu.isHidden(), 'menu should start closed');
    await button.click();
    check(await button.getAttribute('aria-expanded') === 'true' && await menu.isVisible(), 'menu did not open');
    await page.keyboard.press('Escape');
    check(await button.getAttribute('aria-expanded') === 'false' && await menu.isHidden(), 'Escape did not close the menu');
    check(await page.evaluate(() => document.activeElement.id === 'menu-toggle'), 'focus did not return to the button');
  });
}

async function runTest(browser, origin, { name, options, run }) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference',
    javaScriptEnabled: options.javaScript,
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

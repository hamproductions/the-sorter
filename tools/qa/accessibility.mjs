import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { statfsSync } from 'node:fs';
import { extname, resolve } from 'node:path';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const fixed = process.env.SORTER_EXPECT_FIXED === '1';
const phase = fixed ? 'after' : 'before';
const directory = resolve('dist/client');
const output = resolve('qa-results');
await mkdir(output, { recursive: true });
const texts = Object.fromEntries(
  await Promise.all(
    ['ja', 'en'].map(async (lang) => [
      lang,
      JSON.parse(await readFile(`src/i18n/locales/${lang}.json`, 'utf8'))
    ])
  )
);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path.includes('/~partytown/')) {
    response.writeHead(403);
    return response.end();
  }
  if (!path.startsWith('/the-sorter/')) {
    response.writeHead(404);
    return response.end();
  }
  let file = resolve(
    directory,
    decodeURIComponent(path.slice('/the-sorter/'.length)) || 'index.html'
  );
  if (!file.startsWith(directory + '/')) {
    response.writeHead(403);
    return response.end();
  }
  try {
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    response.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store'
    });
    response.end(await readFile(file));
  } catch {
    response.writeHead(404, { 'content-type': 'text/html' });
    response.end(await readFile(resolve(directory, '404.html')));
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/the-sorter/`;
const result = { at: new Date().toISOString(), phase, cases: [] };
let browser;
try {
  for (const engine of ['WebKit', 'Chromium']) {
    browser =
      engine === 'WebKit'
        ? await webkit.launch({ headless: true })
        : await chromium.launch({
            headless: true,
            args: ['--use-mock-keychain', '--password-store=basic', '--mute-audio']
          });
    for (const lang of ['ja', 'en']) {
      const sizes = fixed
        ? [
            [390, 844],
            [844, 390],
            [768, 1024]
          ]
        : [[390, 844]];
      for (const [width, height] of sizes) {
        const disk = statfsSync(process.cwd());
        if (process.env.CI !== 'true' && disk.bavail * disk.bsize < 10 * 2 ** 30)
          throw new Error('Disk below 10 GiB');
        const context = await browser.newContext({
          viewport: { width, height },
          locale: lang === 'ja' ? 'ja-JP' : 'en-US'
        });
        await context.route('**/*', (route) => {
          const request = route.request();
          const url = new URL(request.url());
          return url.origin === new URL(base).origin &&
            request.resourceType() !== 'media' &&
            !/~partytown|\.(?:mp3|m4a|ogg|wav|mp4)(?:$|\?)/i.test(url.href)
            ? route.continue()
            : route.abort();
        });
        await context.addInitScript((language) => {
          if (!localStorage.getItem('i18nextLng')) localStorage.setItem('i18nextLng', language);
        }, lang);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const item = { engine, version: browser.version(), lang, width, height, errors: [] };
        result.cases.push(item);
        page.on('pageerror', (error) => item.errors.push(error.stack ?? error.message));
        try {
          const text = { ...texts.en.setlistPrediction, ...texts[lang].setlistPrediction };
          await page.goto(new URL('setlist-prediction', base).href);
          await page.waitForFunction(
            (title) => document.body.textContent.includes(title),
            text.title
          );
          const search = page.getByPlaceholder(text.searchPlaceholder, { exact: true });
          const sort = page.locator('select');
          await search.waitFor();
          item.documentLanguage = await page.locator('html').getAttribute('lang');
          item.searchLabels = await search.evaluate((element) =>
            [...element.labels].map((label) => label.textContent.trim())
          );
          item.sortLabels = await sort.evaluate((element) =>
            [...element.labels].map((label) => label.textContent.trim())
          );
          item.accessibility = await page.locator('body').ariaSnapshot();
          assert.equal(item.documentLanguage, fixed ? lang : 'en');
          assert.equal(item.searchLabels.length, fixed ? 1 : 0);
          assert.equal(item.sortLabels.length, fixed ? 1 : 0);
          assert.equal(await sort.locator('option').count(), 5);
          if (fixed) {
            assert.equal(
              await page.getByRole('textbox', { name: text.search, exact: true }).count(),
              1
            );
            assert.equal(
              await page.getByRole('combobox', { name: text.sortBy, exact: true }).count(),
              1
            );
            await sort.selectOption('date-desc');
            assert.equal(await sort.inputValue(), 'date-desc');
            await search.fill('qa-no-matching-performance-72941');
            await page.getByText(text.noPerformances, { exact: true }).waitFor();
            await search.fill('');
            await page.reload();
            await page.waitForFunction(
              (language) => document.documentElement.lang === language,
              lang
            );
            const menu = page.getByRole('button', { name: 'Open Menu', exact: true });
            const chooseLanguage = async (language) => {
              if (await menu.isVisible()) await menu.click();
              await page
                .getByRole('button', {
                  name: language === 'ja' ? '日本語' : 'English',
                  exact: true
                })
                .filter({ visible: true })
                .click();
              await page.waitForFunction(
                (value) => document.documentElement.lang === value,
                language
              );
              if (await page.getByRole('dialog').isVisible()) {
                await page.keyboard.press('Escape');
                await page.getByRole('dialog').waitFor({ state: 'hidden' });
              }
            };
            const otherLanguage = lang === 'ja' ? 'en' : 'ja';
            await chooseLanguage(otherLanguage);
            assert.equal(
              await page.evaluate(() => localStorage.getItem('i18nextLng')),
              otherLanguage
            );
            await chooseLanguage(lang);
            item.navigation = [];
            for (const route of ['', 'songs', 'hasu-music', 'leaderboard', 'setlist-prediction']) {
              await page.evaluate(() => {
                window.qaDocument = true;
              });
              if (await menu.isVisible()) await menu.click();
              await page
                .locator(`a[href="${new URL(route || './', base).pathname}"]:visible`)
                .first()
                .click();
              await page.waitForURL(new URL(route || './', base).href);
              if (await page.getByRole('dialog').isVisible())
                await page.getByRole('dialog').waitFor({ state: 'hidden' });
              await page.waitForFunction((value) => document.documentElement.lang === value, lang);
              const retainedDocument = await page.evaluate(() => window.qaDocument === true);
              assert.equal(retainedDocument, true);
              item.navigation.push({
                route,
                retainedDocument,
                language: await page.locator('html').getAttribute('lang')
              });
            }
          }
          item.activeMedia = await page
            .locator('audio,video')
            .evaluateAll(
              (elements) => elements.filter((element) => !element.paused && !element.muted).length
            );
          assert.equal(item.activeMedia, 0);
          assert.equal(
            await page.evaluate(
              async () => (await navigator.serviceWorker.getRegistrations()).length
            ),
            0
          );
          await page.screenshot({
            path: resolve(output, `${phase}-${engine}-${lang}-${width}.png`)
          });
          assert.deepEqual(item.errors, []);
          item.pass = true;
        } catch (error) {
          item.error = error.stack;
          await page
            .screenshot({ path: resolve(output, `${phase}-${engine}-${lang}-${width}-failed.png`) })
            .catch(() => {});
        } finally {
          await context.close();
        }
        console.log(JSON.stringify(item));
      }
    }
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  server.close();
  await writeFile(resolve(output, `${phase}-runtime.json`), JSON.stringify(result, null, 2) + '\n');
}
assert.equal(
  result.cases.every((item) => item.pass),
  true
);

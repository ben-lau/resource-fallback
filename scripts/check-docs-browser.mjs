import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { serveDocs } from './docs-server.mjs';

const require = createRequire(new URL('../examples/vite-vue/package.json', import.meta.url));
const { chromium, expect } = require('@playwright/test');
const output = fileURLToPath(new URL('../test-results/docs/', import.meta.url));
await mkdir(output, { recursive: true });
const server = await serveDocs();
const systemChrome =
  process.platform === 'win32'
    ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe')
    : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath =
  process.env.DOCS_BROWSER_PATH ||
  (existsSync(chromium.executablePath())
    ? undefined
    : existsSync(systemChrome)
      ? systemChrome
      : undefined);
let browser;
const report = { pages: [], searches: [], interactions: [], failures: [] };

try {
  browser = await chromium.launch({ executablePath });
  // Let each turn finish on its own. Seeking to End would mask lost playback time.
  const playback = await browser.newPage({ viewport: { width: 1214, height: 1040 } });
  playback.on('pageerror', (error) => report.failures.push(error.message));
  await playback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type === 'webgl2' ? null : original.call(this, type, ...options);
    };
    window.requestAnimationFrame = (callback) => setTimeout(() => callback(performance.now()), 250);
    window.cancelAnimationFrame = clearTimeout;
  });
  await playback.goto(server.url);
  const sources = playback.locator('#sources button');
  await expect(playback.locator('#replay')).toBeEnabled();
  // Start at 011. Each switch changes exactly one host. Exercise slow playback
  // before applying a same-origin-only stylesheet policy for the remaining turns.
  for (const [switchIndex, availability, length, result] of [
    [1, '001', 10, '源站'],
    [2, '000', 12, '翻页失败'],
    [0, '100', 2, '主 CDN'],
    [2, '101', 2, '主 CDN'],
    [1, '111', 2, '主 CDN'],
    [2, '110', 2, '主 CDN'],
    [0, '010', 7, '备用 CDN'],
    [2, '011', 7, '备用 CDN'],
  ]) {
    await sources.nth(switchIndex).click();
    const success = availability !== '000';
    expect(
      await sources.evaluateAll((buttons) =>
        buttons.map((el) => Number(el.getAttribute('aria-checked') === 'true')).join(''),
      ),
    ).toBe(availability);
    const film = playback.locator('#timeline');
    await expect(film, availability).toHaveAttribute('aria-valuemax', String(length));
    await expect(film, availability).toHaveAttribute('aria-valuenow', String(length), {
      timeout: 7000,
    });
    await expect(playback.locator('#folio')).toHaveAttribute(
      'data-kind',
      success ? 'success' : 'failed',
    );
    await expect(playback.locator('#inspect')).toContainText(result);
    await expect(playback.locator('#replay')).toHaveText(success ? '再翻一次' : '重试翻页');
    await expect(playback.locator('#pageState')).toContainText(success ? '03 — 04' : '01 — 02');
    await expect(playback.locator('.flatBook')).toHaveAttribute(
      'src',
      success ? /page-14\.webp$/ : /page-0\.webp$/,
    );
    if (availability === '001') {
      await playback.evaluate(() => {
        const policy = document.createElement('meta');
        policy.httpEquiv = 'Content-Security-Policy';
        policy.content = "style-src 'self' 'unsafe-inline'";
        document.head.append(policy);
      });
    }
  }
  // Interrupt a pending success with several switches in the same event loop.
  await sources.evaluateAll((buttons) => {
    for (const i of [0, 2, 1, 0, 2]) buttons[i].click();
  });
  await expect(playback.locator('#inspect')).toHaveText(/源站.*成功/, { timeout: 7000 });
  await expect(playback.locator('#lineTide')).toContainText('7 次请求');
  const probe = /\/tide\/leaf\.css\?/;
  await playback.route(probe, (route) => route.abort());
  await sources.first().click();
  await expect(playback.getByRole('alert')).toContainText('本地演示样式');
  await expect(playback.locator('#folio')).not.toHaveAttribute('data-kind', 'failed');
  await playback.unroute(probe);
  await playback.locator('#replay').click();
  await expect(playback.locator('#inspect')).toHaveText(/主 CDN.*成功/);
  await playback.close();
  report.interactions.push(
    'All eight host combinations at 4 fps, same-origin CSS and interrupted playback',
  );

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(server.url).origin,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => report.failures.push(error.message));

  for (const locale of ['', 'en/']) {
    for (const section of ['guide', 'design', 'experience', 'reference', 'api']) {
      const url = server.url + locale + section;
      const response = await page.goto(url + '?from=bookmark');
      expect(response.status(), url).toBe(200);
      await expect(page).toHaveURL(url + '/?from=bookmark');
      await expect(page.locator('.vp-doc h1')).toBeVisible();
      const title = await page.title();
      const reload = await page.reload();
      expect(reload.status(), url).toBe(200);
      await expect(page).toHaveTitle(title);
      await page.locator('.rf-language').click();
      await expect(page).toHaveURL(server.url + (locale ? '' : 'en/') + section + '/');
      await expect(page.locator('html')).toHaveAttribute('lang', locale ? 'zh-CN' : 'en-US');
      await expect(page.locator('.vp-doc h1')).toBeVisible();
    }
    for (const article of ['guide/introduction', 'design/architecture']) {
      const [section, name] = article.split('/');
      const url = server.url + locale + section + '/';
      await page.goto(server.url + locale + article);
      await page.locator('.rf-crumbs a').last().click();
      await expect(page).toHaveURL(url);
      await page.locator(`.vp-doc a[href*="/${name}"]`).first().click();
      await expect(page).toHaveURL(new RegExp('/' + article + '(#.*)?$'));
    }
  }
  expect((await page.request.get(server.url + 'guide/missing-page')).status()).toBe(404);
  report.interactions.push('Section URLs, reloads, locale switches and article breadcrumbs');

  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const route of [
      '',
      'en/',
      'guide/',
      'en/guide/',
      'design/',
      'en/design/',
      'guide/recovery-lab',
      'en/guide/recovery-lab',
      'experience/evolution',
      'en/experience/evolution',
      'design/architecture',
      'en/design/architecture',
      'guide/configuration',
      'guide/url-preview',
      'reference/',
      'api/types',
      'en/api/types',
      'changelog',
      'en/changelog',
      'experience/case-studies',
      'en/guide/url-preview',
    ]) {
      const response = await page.goto(server.url + route);
      expect(response.status(), route).toBe(200);
      await page.evaluate(() => document.fonts.ready);
      if (route.includes('url-preview'))
        await expect(page.locator('.rf-tool-primary')).toBeEnabled();
      const dimensions = await page.evaluate(() => ({
        width: innerWidth,
        overflow: document.documentElement.scrollWidth - innerWidth,
        height: document.documentElement.scrollHeight,
        outline: document.querySelectorAll('.VPDocAsideOutline a').length,
      }));
      expect(dimensions.overflow, `${route} at ${width}`).toBeLessThanOrEqual(1);
      if (route === 'en/api/types') {
        await expect(page.locator('.vp-doc')).toContainText('Retries per URL');
      }
      if (route === 'en/changelog') {
        await expect(page.locator('.vp-doc')).toContainText(
          'Add manifest-driven Hybrid Service Worker recovery',
        );
      }
      if (route === 'changelog') {
        await expect(page.locator('.vp-doc')).toContainText('构建时诊断回退配置');
      }
      if (route === 'experience/case-studies') expect(dimensions.outline).toBe(10);
      if (route === 'api/types') {
        await expect(page.getByRole('link', { name: '在 GitHub 上编辑此页' })).toHaveAttribute(
          'href',
          'https://github.com/ben-lau/resource-fallback/edit/main/packages/core/src/types.ts',
        );
      }
      if (route === 'guide/configuration' && width === 390) {
        const cells = await page
          .locator('.rf-option-table tbody tr')
          .first()
          .locator('td')
          .evaluateAll((elements) =>
            elements.map((element) => {
              const bounds = element.getBoundingClientRect();
              return {
                x: bounds.x,
                right: bounds.right,
                width: bounds.width,
                label: element.getAttribute('data-label'),
              };
            }),
          );
        expect(cells).toHaveLength(4);
        for (const cell of cells) {
          expect(cell.x).toBeGreaterThanOrEqual(0);
          expect(cell.right).toBeLessThanOrEqual(width);
        }
        expect(cells[3].label).toBe('说明');
      }
      const name = `${route.replaceAll('/', '-') || 'home'}-${width}`;
      await page.screenshot({ path: join(output, name + '.png') });
      report.pages.push({ route, ...dimensions });
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const locale of ['', 'en/']) {
    await page.goto(server.url + locale);
    await page.locator('.VPNavBarSearch button').click();
    const queries = locale
      ? [
          ['rf:error', '/en/guide/runtime-events#rf-error'],
          ['hooks', '/en/guide/configuration#hooks-and-serialization-limits'],
          ['timeout', '/en/guide/configuration#timeouts'],
        ]
      : [
          ['rf:error', '/guide/runtime-events#rf-error'],
          ['hooks', '/guide/configuration#hooks-与序列化限制'],
          ['超时', '/guide/configuration#timeouts'],
          ['熔断', '/guide/configuration'],
          ['白屏', '/guide/troubleshooting#entry-failure'],
          ['回源', '/guide/url-preview'],
          ['图片', '/guide/coverage'],
        ];
    for (const [query, expected] of queries) {
      await page.getByRole('searchbox').fill(query);
      // VitePress debounces queries; do not accept the preceding query's results.
      await page.waitForTimeout(250);
      const results = page.locator('.VPLocalSearchBox .results a');
      try {
        await expect
          .poll(
            async () =>
              (
                await results.evaluateAll((links) =>
                  links.slice(0, 3).map((link) => decodeURIComponent(link.getAttribute('href'))),
                )
              ).some((href) => href.includes(expected)),
            { timeout: 5000, message: `${locale}${query}: expected ${expected} in top three` },
          )
          .toBe(true);
      } catch (error) {
        report.failures.push(`${locale || 'zh'} search ${query}: ${error.message}`);
      }
      report.searches.push({
        locale: locale || 'zh',
        query,
        expected,
        hits: await results.evaluateAll((links) =>
          links
            .slice(0, 3)
            .map((link) => ({ href: link.getAttribute('href'), text: link.textContent })),
        ),
      });
    }
    await page.getByRole('searchbox').press('Escape');
    await expect(page.locator('.VPLocalSearchBox')).toHaveCount(0);
  }

  await page.goto(server.url + 'guide/url-preview');
  await expect(page.getByRole('button', { name: '预览请求地址' })).toBeEnabled();
  await page.getByLabel('首次资源 URL').fill('https://cdn1.example.com/app/assets/main.js?v=2');
  await page.getByLabel('首次资源 URL').press('Enter');
  await expect(page.locator('.rf-url-chain li').last()).toContainText(
    'https://app.example.com/app/assets/main.js?v=2',
  );
  await page.getByLabel('回退前缀，每行一个').fill('https://backup.example.com/static/\n/another/');
  await page.getByRole('button', { name: '预览请求地址' }).click();
  await expect(page.locator('.rf-url-chain li').nth(1)).toContainText(
    'https://backup.example.com/static/assets/main.js?v=2',
  );
  await expect(page.locator('.rf-url-chain li').last()).toContainText(
    'https://app.example.com/another/assets/main.js?v=2',
  );
  await page.getByLabel('回退前缀，每行一个').fill('/app/\n/app/');
  await page.getByRole('button', { name: '预览请求地址' }).click();
  await expect(page.getByRole('alert')).toContainText('duplicate');
  await page.getByRole('button', { name: '重置示例' }).click();
  await page.getByLabel('首次资源 URL').fill('https://other.example.com/assets/main.js');
  await page.getByRole('button', { name: '预览请求地址' }).click();
  await expect(page.locator('.rf-tool-result')).toContainText('没有匹配');
  await page.getByRole('button', { name: '重置示例' }).click();
  await page.getByText('多条规则（可选 JSON）', { exact: true }).click();
  await page.getByLabel('规则数组', { exact: true }).fill(
    JSON.stringify([
      { base: 'https://cdn1.example.com/', urls: ['/wrong/'] },
      { base: 'https://cdn1.example.com/app/', urls: ['/right/'], retry: { max: 0 } },
    ]),
  );
  await page.getByRole('button', { name: '预览请求地址' }).click();
  await expect(page.locator('.rf-url-chain li').last()).toContainText(
    'https://app.example.com/right/assets/app.js',
  );
  report.interactions.push(
    'URL preview: keyboard submit, query preservation, multiple candidates, validation, reset, no-match, longest-prefix selection',
  );

  await page.goto(server.url);
  const stage = page.locator('#folio');
  const strip = page.locator('#timeline');
  await expect(page.locator('#replay')).toBeEnabled();
  await expect(strip).toHaveAttribute('aria-valuemax', '7');
  await expect(stage).toHaveAttribute('data-kind', 'miss');
  const book = await page.locator('#pageTurn').boundingBox();
  await page.mouse.move(book.x + book.width * 0.83, book.y + book.height * 0.73);
  await page.mouse.down();
  await page.mouse.move(book.x + book.width * 0.54, book.y + book.height * 0.61, { steps: 8 });
  await expect(stage).toHaveAttribute('data-held', 'true');
  await expect(stage).toHaveAttribute('data-kind', 'success', { timeout: 18000 });
  await page.mouse.up();
  await expect(page.locator('#lineTide')).toContainText('4 次请求');
  await page.keyboard.down('c');
  await expect(stage).toHaveAttribute('data-kind', 'failed');
  await page.keyboard.up('c');
  await expect(stage).toHaveAttribute('data-kind', 'success');
  await page.locator('#inspect').click();
  await expect(page.locator('#cutaway .trace span')).toHaveCount(7);
  await page.locator('#explain').click();
  for (const [site, steps, result] of [
    [1, 10, 'success'],
    [2, 12, 'failed'],
    [0, 2, 'success'],
  ]) {
    await page.locator('#sources button').nth(site).click();
    await expect(strip).toHaveAttribute('aria-valuemax', String(steps));
    await strip.press('End');
    await expect(stage).toHaveAttribute('data-kind', result);
  }
  await page.locator('#defaultMode').click();
  await expect(stage).toHaveAttribute('data-kind', 'miss');
  await page.locator('#explode').click();
  await expect(page.locator('.graph-foot strong')).toHaveText('9 / 32');
  await expect(page.locator('.peak-window')).toBeVisible();
  await page.locator('#adjust .gold').click();
  await expect(page.locator('#plot .scan')).toBeVisible();
  await page.locator('#jitter').click();
  await expect(page.locator('.graph-foot strong')).toHaveText('32 / 32');
  await expect(page.locator('.peak-time')).toHaveText('875–925 ms');
  await page.locator('#counts button').last().click();
  await expect(strip).toHaveAttribute('aria-valuemax', '8');
  await page.locator('#plot').press('ArrowRight');
  await page.locator('#toFrame').click();
  await expect(stage).toHaveAttribute('data-kind', 'retry');
  await expect(strip).toHaveAttribute('aria-valuenow', '4');
  await page.locator('.bundlers button').last().click();
  await page.locator('#setup input').first().check();
  await expect(page.locator('.snippet pre')).toContainText('ResourceFallbackWebpackPlugin');
  await expect(page.locator('.snippet pre')).toContainText('max: 3');
  await expect(page.locator('.snippet pre')).toContainText('jitter: false');
  await expect(page.locator('.snippet pre')).toContainText('externalRuntime: true');
  await page.getByRole('button', { name: '复制配置' }).click();
  await expect(page.locator('.snippet')).toContainText('已复制');
  // Windows normalizes copied line endings to CRLF.
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(
    await page.locator('.snippet pre').textContent(),
  );
  report.interactions.push(
    'Book gesture, event frames, host availability, comparison, retry selection and config generation',
  );
  await page.evaluate(() => document.querySelector('#setup').scrollIntoView());
  await expect(page.locator('.rf-language')).toHaveAttribute('href', /en\/#setup$/);
  await page.locator('.rf-language').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.locator('#replay')).toHaveText('Resume');
  await expect(strip).toHaveAttribute('aria-valuenow', '4');
  await expect(strip).toHaveAttribute('aria-valuemax', '8');
  await expect(page.locator('#jitter')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.snippet pre')).toContainText('ResourceFallbackWebpackPlugin');
  await expect(page.locator('.snippet pre')).toContainText('externalRuntime: true');
  await expect(page.locator('#setup')).toBeInViewport();
  report.interactions.push(
    'The highlighted snippet matches the clipboard and survives language changes along with lab settings',
  );
  await page.locator('.VPSwitchAppearance').first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('.rf-top a').nth(2).click();
  await page.getByRole('button', { name: 'cover.webp' }).click();
  await expect(page.locator('.ownership-lab .path')).toContainText('Service Worker');
  const diagrams = page.locator('.rf-diagram .viewport svg');
  await expect(diagrams).toHaveCount(2, { timeout: 15000 });
  const diagram = page.locator('.rf-diagram').first();
  await diagram.getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(() => diagram.locator('.viewport').evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await diagram.getByRole('button', { name: 'Fit to width' }).click();
  await expect(diagram.locator('.viewport')).not.toHaveClass(/zoom/);
  await page.locator('.rf-language').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('.ownership-lab .routes button').last()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('.VPSwitchAppearance').first().click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  report.interactions.push('Language and theme across client navigation, ownership walkthrough');
  await expect(diagrams).toHaveCount(2, { timeout: 15000 });
  report.interactions.push(
    'Architecture diagrams render on demand, zoom from the center and fit the page',
  );

  await page.goto(server.url + 'experience/evolution#css');
  const puzzle = page.locator('.loader-puzzle');
  await puzzle.getByRole('button', { name: '替换节点' }).click();
  await expect(puzzle).toHaveAttribute('data-state', 'missed');
  await puzzle.getByRole('button', { name: '原节点' }).click();
  await expect(puzzle).toHaveAttribute('data-state', 'mounted');
  await puzzle.getByRole('button', { name: '重置实验' }).click();
  await expect(puzzle).toHaveAttribute('data-state', 'waiting');
  report.interactions.push('A replacement link cannot wake the listener on the original node');

  await page.goto(server.url + 'guide/recovery-lab');
  for (const [scenario, count, event] of [
    ['backup', 3, 'rf:success'],
    ['origin', 5, 'rf:success'],
    ['none', 6, 'rf:error'],
  ]) {
    await page.locator(`input[value="${scenario}"]`).check();
    await expect(page.locator('.trace-result')).toContainText(event);
    await expect(page.locator('.trace-count')).toHaveText(`(${count})`);
  }
  await page.locator('.trace-log > summary').click();
  await page.locator('.trace-payload > summary').first().click();
  await expect(page.locator('.trace-payload pre').first()).toContainText('"attempt": 1');
  await page.getByRole('button', { name: '复制事件 JSON' }).click();
  await expect(page.getByRole('button', { name: '已复制' })).toBeVisible();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(clipboard)).toHaveLength(6);
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
  );
  await page.locator('.trace-log-actions button').click();
  await expect(page.getByRole('status').filter({ hasText: '请展开数据后手动复制' })).toBeVisible();
  report.interactions.push(
    'Replay: three scenarios, event payload, clipboard success and unavailable fallback',
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(server.url + 'experience/case-studies');
  await page.getByRole('link', { name: 'Webpack ownership', exact: true }).click();
  await expect
    .poll(() =>
      page
        .locator('.vp-doc h2')
        .first()
        .evaluate((heading) => heading.getBoundingClientRect().top),
    )
    .toBeLessThanOrEqual(240);
  const headingTop = await page
    .locator('.vp-doc h2')
    .first()
    .evaluate((heading) => heading.getBoundingClientRect().top);
  expect(headingTop).toBeGreaterThanOrEqual(120);
  await page.screenshot({ path: join(output, 'case-anchor-mobile.png') });
  report.interactions.push('Case anchors remain visible below fixed mobile navigation');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(server.url + 'guide/url-preview');
  await page.locator('.VPSwitchAppearance').first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.screenshot({ path: join(output, 'url-preview-dark.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(server.url + 'guide/configuration');
  await page.screenshot({ path: join(output, 'configuration-dark-mobile.png') });
  await page.locator('.VPNavBarHamburger').click();
  await expect(page.locator('.VPNavScreen')).toBeVisible();
  await page.keyboard.press('Escape');
  report.interactions.push('Dark theme and mobile navigation');

  const reduced = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 },
  });
  const reducedPage = await reduced.newPage();
  await reducedPage.goto(server.url + 'guide/recovery-lab');
  await reducedPage.getByRole('button', { name: '播放回退' }).click();
  await expect(reducedPage.locator('.trace-log')).toHaveAttribute('open', '');
  report.interactions.push('Reduced motion reveals event log without animation');
  await reducedPage.goto(server.url);
  await expect(reducedPage.locator('#replay')).toBeEnabled();
  await expect(reducedPage.locator('#ambience')).toHaveAccessibleName('开启纸页微动');
  await reducedPage.getByRole('button', { name: '下一帧', exact: true }).click();
  await expect(reducedPage.locator('#folio')).toHaveAttribute('data-kind', 'retry');
  await reducedPage.locator('.VPNavBarHamburger').click();
  await reducedPage.locator('.rf-phone-top a[href$="#pulse"]').click();
  await expect(reducedPage.locator('.VPNavScreen')).toBeHidden();
  await expect(reducedPage.locator('#plot')).toBeInViewport();
  await reducedPage.getByRole('button', { name: '查看峰值' }).click();
  await expect(reducedPage.locator('#plot .probe')).toContainText('9 次');
  const track = reducedPage.locator('#timeline');
  await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const bounds = await track.boundingBox();
  await reducedPage.mouse.move(150, bounds.y + 45);
  await reducedPage.mouse.down();
  await reducedPage.mouse.move(386, bounds.y + 45, { steps: 4 });
  await expect(track).toHaveAttribute('aria-valuenow', '7');
  await reducedPage.mouse.up();
  report.interactions.push(
    'Mobile menu closes for in-page links and dragging the strip reveals off-screen frames',
  );
  await reducedPage.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type === 'webgl2' ? null : original.call(this, type, ...options);
    };
  });
  await reducedPage.goto(server.url + 'en/');
  await expect(reducedPage.locator('#replay')).toBeEnabled();
  await reducedPage.locator('#timeline').press('End');
  const still = reducedPage.locator('.flatBook');
  await expect(still).toBeVisible();
  await expect(still).toHaveAttribute('src', /page-14\.webp$/);
  await expect.poll(() => still.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  report.interactions.push('Reduced motion and the illustrated fallback when WebGL is unavailable');
  await reduced.close();
  await context.close();
} catch (error) {
  report.failures.push(error.stack || error.message);
} finally {
  if (browser) await browser.close();
  await server.close();
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
}

if (report.failures.length) {
  console.error(report.failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log(
    `Docs browser checks passed: ${report.pages.length} viewport/page combinations, ${report.searches.length} searches, and ${report.interactions.length} interaction groups.`,
  );
}

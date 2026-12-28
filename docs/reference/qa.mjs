// 参考URLワークスペースの受け入れ試験。IndexedDBは新規ブラウザコンテキストごとに隔離。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const base = process.env.PW_FROM ? pathToFileURL(resolve(process.env.PW_FROM) + '/').href : import.meta.url;
const { chromium } = createRequire(base)('playwright');
const url = process.env.BASE_URL || 'http://127.0.0.1:4173/';

async function createMemo(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 820 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  context.setDefaultTimeout(10000);
  await context.route('**/api/link-preview**', route => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"title":"検証用URLタイトル"}',
  }));
  const page = await context.newPage();
  await page.goto(url);
  await page.getByRole('button', { name: /新しいメモ/ }).first().click();
  await page.waitForURL(/\/memos\//);
  if (width < 920) {
    await page.getByRole('tab', { name: /^参考URL/ }).click();
    await page.locator('.entry-column--word.entry-column--active').waitFor({state:'visible'});
  }
  await page.getByRole('button', { name: '調査を開く' }).click();
  await page.locator('.reference-workspace--focused').waitFor();
  return { context, page, workspace: page.locator('.reference-workspace--focused') };
}

async function addBatch(workspace) {
  await workspace.getByRole('button', { name: '＋ まとめて追加' }).click();
  await workspace.locator('.reference-workspace__import textarea').fill([
    'https://example.com/article-one?utm_source=test',
    'https://example.com/article-one',
    'https://example.org/article-two',
    'bad text input',
  ].join('\n'));
  const preview = workspace.locator('.reference-workspace__import');
  assert.match(await preview.innerText(), /新規\s*2件/);
  assert.match(await preview.innerText(), /重複\s*1件/);
  assert.match(await preview.innerText(), /無効\s*1件/);
  await preview.getByRole('button', { name: '2件を追加' }).click();
  await workspace.locator('.reference-workspace__item').nth(1).waitFor();
  assert.equal(await workspace.locator('.reference-workspace__item').count(), 2);
}

const browser = await chromium.launch({ headless: true });
try {
  {
    const { context, page, workspace } = await createMemo(browser, 1440);
    await addBatch(workspace);
    await workspace.locator('.reference-workspace__item').first().getByRole('button', { name: '見たと記録' }).click();
    await workspace.locator('.reference-workspace__item').first().getByRole('button', { name: '注目を付ける' }).click();
    await workspace.getByRole('button', { name: '★ 注目' }).click();
    assert.equal(await workspace.locator('.reference-workspace__item').count(), 1, '★だけの絞り込み');
    await page.reload();
    await page.getByRole('button', { name: '調査を開く' }).click();
    const reloaded = page.locator('.reference-workspace--focused');
    await reloaded.getByRole('button', { name: '★ 注目' }).click();
    await reloaded.locator('.reference-workspace__item').first().waitFor();
    assert.equal(await reloaded.locator('.reference-workspace__item').count(), 1, '注目はIndexedDBへ保存');
    assert.match(await reloaded.locator('.reference-workspace__item').innerText(), /✓ 見た/, '見たも永続化');
    await reloaded.getByRole('button', { name: 'すべて' }).click();
    await reloaded.getByRole('button', { name: '選択', exact: true }).click();
    await reloaded.getByRole('button', { name: /表示中2件を選択/ }).click();
    assert.equal(await reloaded.locator('.reference-workspace__checkbox input:checked').count(), 2);
    page.once('dialog', dialog => void dialog.accept());
    await reloaded.locator('.reference-workspace__bottom-bar').getByRole('button', { name: '削除' }).click();
    await reloaded.locator('.reference-workspace__item').first().waitFor({ state: 'detached' });
    assert.equal(await reloaded.locator('.reference-workspace__item').count(), 0);
    await reloaded.getByRole('button', { name: '元に戻す' }).click();
    await reloaded.locator('.reference-workspace__item').nth(1).waitFor();
    assert.equal(await reloaded.locator('.reference-workspace__item').count(), 2, '全件復元');
    await reloaded.getByRole('button', { name: '未確認を読む' }).click();
    assert.match(await reloaded.locator('.reference-workspace__session').innerText(), /連続閲覧/);
    await page.reload();
    // 再読込の完了後、メモがIndexedDBから描かれるまで待つ
    await page.getByRole('button', { name: '調査を開く' }).waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('button', { name: '調査を開く' }).count(), 1, 'セッションの入口が残る');
    await page.getByRole('button', { name: '調査を開く' }).click();
    await page.locator('.reference-workspace__session').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.reference-workspace__session').count(), 1, 'セッション再開');
    assert.equal(await page.locator('body > .reference-workspace--focused').count(), 1, '全画面表示');
    await page.keyboard.press('Escape');
    await page.locator('.reference-workspace--focused').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.reference-workspace--focused').count(), 0, 'Escapeで戻れる');
    await context.close();
    console.log('OK desktop: add / duplicate / visited / star / select / delete / undo / session / focus');
  }
  {
    const { context, workspace } = await createMemo(browser, 375);
    await workspace.getByRole('button', { name: '＋ まとめて追加' }).click();
    await workspace.locator('.reference-workspace__import textarea').fill('https://example.net/mobile');
    await workspace.getByRole('button', { name: '1件を追加' }).click();
    await workspace.locator('.reference-workspace__item').first().waitFor();
    await workspace.getByRole('button', { name: '選択', exact: true }).click();
    await workspace.locator('.reference-workspace__checkbox input').check();
    assert.equal(await workspace.locator('.reference-workspace__bottom-bar').isVisible(), true);
    assert.equal(await workspace.locator('.reference-workspace__desktop-only').isVisible(), false, 'スマホでは複数タブボタンを隠す');
    await context.close();
    console.log('OK mobile: add / selection / toolbar / popup-safe UI');
  }
  // 書き口は一覧の先頭行。題名と左端・文字サイズが揃い、備考とタグが列の中で使える。
  for (const width of [1920, 1366, 1024, 375]) {
    const context = await browser.newContext({ viewport: { width, height: 820 }, locale: 'ja-JP' });
    context.setDefaultTimeout(10000);
    await context.route('**/api/link-preview**', route => route.fulfill({
      status: 200, contentType: 'application/json', body: '{"title":"検証用URLタイトル"}',
    }));
    const page = await context.newPage();
    await page.goto(url);
    await page.getByRole('button', { name: /新しいメモ/ }).first().click();
    await page.waitForURL(/\/memos\//);
    const desk = page.locator('.entry-composer--desk[data-slot="word"]');
    if (width < 920) await page.getByRole('tab', { name: /^参考URL/ }).click();
    else {
      await page.locator('.entry-composer--desk').first().waitFor();
      await page.keyboard.press('Control+Shift+3');
    }
    await desk.waitFor();
    const input = desk.locator('.entry-composer__textarea');
    const note = desk.getByLabel('参考URLの備考（任意）');
    assert.equal(await note.isVisible(), false, 'URLを書くまで備考は出さない');
    assert.equal(await desk.evaluate(e => getComputedStyle(e).borderLeftWidth), '0px', '左の線がない');
    await input.fill('https://example.com/a/very/long/path/that/does/not/fit/in/one/row/of/the/column');
    await note.waitFor();
    assert.ok((await input.boundingBox()).height <= 46, '長いURLも1行');
    assert.ok((await note.boundingBox()).width >= 60, `備考に書ける幅がある (${width}px)`);
    await note.fill('あとで引く');
    await desk.getByRole('button', { name: 'タグを付ける' }).click();
    const popover = await page.locator('.entry-composer__tag-popover').boundingBox();
    const column = await page.locator('.entry-column--word').boundingBox();
    assert.ok(popover.x >= column.x - 1 && popover.x + popover.width <= column.x + column.width + 1, 'タグの入力が列で切れない');
    await page.getByLabel('項目タグ', { exact: true }).fill('後日');
    await page.keyboard.press('Enter');
    await desk.getByRole('button', { name: '置く', exact: true }).click();
    const row = page.locator('.entry-column--word .entry-item--reference-url').first();
    await row.waitFor();
    assert.match(await row.innerText(), /あとで引く/, '備考が保存される');
    assert.equal(await input.inputValue(), '', '置いたら書き口が空く');
    if (width > 920) {
      const title = row.locator('.entry-item__content-text');
      assert.ok(Math.abs((await title.boundingBox()).x - (await input.boundingBox()).x) <= 1, '題名と左端が揃う');
      const size = e => getComputedStyle(e).fontSize;
      assert.equal(await input.evaluate(size), await title.evaluate(size), '題名と文字サイズが揃う');
    } else {
      assert.equal(await input.evaluate(e => getComputedStyle(e).fontSize), '16px', 'スマホは拡大を防ぐ16px');
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '横にはみ出さない');
    await context.close();
    console.log(`OK first row ${width}: align / one line / note / tag / place`);
  }
} finally { await browser.close(); }

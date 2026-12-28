// 題名の入力の受け入れ試験。開いた直後の書き直しと、保存中の書き直しで、書いた題名が残ること。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const base = process.env.PW_FROM ? pathToFileURL(resolve(process.env.PW_FROM) + '/').href : import.meta.url;
const { chromium } = createRequire(base)('playwright');
const url = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ headless: true });

async function check(name, expected, act) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 760 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  await page.goto(url);
  await page.getByRole('button', { name: /新しいメモ/ }).first().click();
  const title = page.getByRole('textbox', { name: 'メモのタイトル', exact: true });
  await page.waitForFunction(() => document.activeElement?.matches('.memo-title-input'));
  const want = expected(await title.inputValue());
  await act(page);
  await page.waitForTimeout(1300);
  assert.equal(await title.inputValue(), want, `${name}: 画面の題名`);
  await page.reload();
  await title.waitFor();
  await page.waitForTimeout(300);
  assert.equal(await title.inputValue(), want, `${name}: 保存した題名`);
  await context.close();
}
const inside = text => value => value.replace('「」', `「${text}」`);

try {
  await check('そのまま書くと「」の中に入る', inside('確認'), page => page.keyboard.type('確認'));
  for (const wait of [0, 40, 100, 250, 450]) {
    await check(`全選択して${wait}ms後に書く`, () => '書き直した題名', async page => {
      await page.keyboard.press('Control+a');
      await page.waitForTimeout(wait);
      await page.keyboard.type('書き直した題名');
    });
  }
  console.log('OK rewrite right after opening');
  for (const wait of [580, 590, 595, 600, 605, 610, 620]) {
    await check(`1字足して${wait}ms後に消す`, inside('元'), async page => {
      await page.keyboard.type('元');
      await page.waitForTimeout(1200);
      await page.keyboard.type('X');
      await page.waitForTimeout(wait);
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Tab');
    });
  }
  console.log('OK revert while saving');
} finally { await browser.close(); }

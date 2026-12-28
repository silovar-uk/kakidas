// 受け入れ確認「並べずに、編む」(kakidasの3機能のUIの守破離)
//
// 使い方: BASE_URL=http://127.0.0.1:4173/ node docs/amu/qa.mjs
//   (本番やVercelのプレビューURLでもよい。新しいブラウザー環境で動き、端末のメモやクラウドには触れない)
//   段階を絞る: QA_PHASES=P1   1項目だけ: QA_ONLY=P2-4   playwrightの場所: PW_FROM
//
// 2026-10-27に、アウトラインは「行の中で直接書く」形へ移り、段落と参考URLは独立した書き口を持つようになった。
// v0.8.0の「書き口はひとつ」を前提にした確認は、同じ狙いを今の操作で確かめる形に書き直してある。
// 試作(mock.html)は旧設計の記録として残し、この台本の対象からは外した。
//
// 測る大きさは、PCが1366×633(本人のChrome最大化の実寸)、スマホが375×667(iPhone SE)。
// 一覧の「JSONを読み込む」で見本のメモ(19項目)を入れてから測る。
// 参考URLの題名取得(/api/link-preview)は台本の中で差し替え、外へは出ない。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve, join} from 'node:path';
import {writeFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {selectKind, writerOf, nextLineReady, savedBlankReady, region as regionOf} from './kinds.mjs';

const base = process.env.PW_FROM ? pathToFileURL(resolve(process.env.PW_FROM) + '/').href : import.meta.url;
const {chromium} = createRequire(base)('playwright');
const PHASES = new Set((process.env.QA_PHASES || 'P1,P2,P3').split(',').map((s) => s.trim()));
const ONLY = process.env.QA_ONLY || '';
const PC = {viewport: {width: 1366, height: 633}, locale: 'ja-JP', timezoneId: 'Asia/Tokyo'};
const SE = {viewport: {width: 375, height: 667}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'ja-JP', timezoneId: 'Asia/Tokyo'};
const LIMIT = {pcControls: 24, pcFirstRowTop: 140, seHeader: 56, seFirstRowTop: 240, rowTools: 3, paragraphTools: 6, childShift: 12};
const MEMO_ID = '11111111-2222-4333-8444-555555555555';
const LABEL = {sentence: 'アウトライン', paragraph: '段落', word: '参考URL'};

/* ---------- 見本のメモ ---------- */
function seedBackup() {
  let n = 0, t = Date.parse('2026-10-18T09:00:00+09:00');
  const id = () => `a0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const rows = [];
  const add = (kind, content, extra = {}) => { const r = {id: id(), memo_id: MEMO_ID, user_id: null, kind, parent_id: null, content, heading: '', tag: null, note: '', link_url: '', satisfaction: 0, is_completed: false, sort_order: 0, created_at: new Date(t += 61000).toISOString(), updated_at: new Date(t).toISOString(), deleted_at: null, ...extra}; rows.push(r); return r; };
  const o1 = add('sentence', '目的', {sort_order: 0});
  add('sentence', '書き出した断片を、そのまま構成へ育てたい', {parent_id: o1.id, sort_order: 0});
  add('sentence', '調べたURLを、論点のすぐ横に置きたい', {parent_id: o1.id, sort_order: 1, note: '前回の取材で困った'});
  const o2 = add('sentence', '論点', {sort_order: 1});
  add('sentence', '3つの列は、書く順番と合っているか', {parent_id: o2.id, sort_order: 0, tag: '要検討'});
  const o22 = add('sentence', '段落はどこで書くのが自然か', {parent_id: o2.id, sort_order: 1});
  add('sentence', 'アウトラインの下で、そのまま書き下ろしたい', {parent_id: o22.id, sort_order: 0});
  add('sentence', '段落だけの画面も残したい', {parent_id: o22.id, sort_order: 1, tag: '要検討'});
  add('sentence', 'URLの題名が長いと列が詰まる', {parent_id: o2.id, sort_order: 2, is_completed: true});
  const o3 = add('sentence', '次にやること', {sort_order: 2});
  add('sentence', '試作を本番に重ねて撮る', {parent_id: o3.id, sort_order: 0});
  add('sentence', '移り変わりはView Transitionで', {parent_id: o3.id, sort_order: 1, link_url: 'https://developer.mozilla.org/ja/docs/Web/API/View_Transition_API'});
  add('sentence', 'スマホで片手のまま書けるか確かめる', {parent_id: o3.id, sort_order: 2});
  add('paragraph', 'アウトラインの行のすぐ下で書けると、骨組みを見ながら肉付けできる。段落だけを見る画面は、読み返すときに使う。', {heading: '段落はどこで書くのが自然か', sort_order: 0});
  add('paragraph', '最初は単語やURLを放り込むだけでよい。並べ替えるうちに論点が見えてきて、最後に段落として書き下ろす。順番が逆になっても構わないが、書き下ろす段階では手元に骨組みが見えていてほしい。', {heading: '書き出しの順番', sort_order: 1});
  add('paragraph', '3列を同時に見せると、どこに書けばよいか毎回迷う。迷う時間は短いが、書き始めの勢いを削ぐ。', {sort_order: 2, tag: '要検討'});
  add('word', 'Understanding Success Criterion 2.5.8: Target Size (Minimum) | WAI | W3C', {link_url: 'https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum', note: 'タップ領域の根拠', sort_order: 3});
  add('word', 'View Transition API - Web API | MDN', {link_url: 'https://developer.mozilla.org/ja/docs/Web/API/View_Transition_API', sort_order: 2});
  add('word', 'Dynalist — Your Workflowy alternative', {link_url: 'https://dynalist.io/', sort_order: 1, tag: '要検討'});
  add('word', '情報の構造化と見出し設計について考える', {link_url: 'https://example.com/articles/2026/10/structure-and-headings?utm_source=x', sort_order: 0});
  const memo = {id: MEMO_ID, user_id: null, title: '10/18 日「kakidasの次の一手」', tag: '企画', created_at: '2026-10-18T00:00:00.000Z', updated_at: new Date(t).toISOString(), deleted_at: null};
  const dir = mkdtempSync(join(tmpdir(), 'amu-qa-'));
  const file = join(dir, 'seed.json');
  writeFileSync(file, JSON.stringify({version: 8, exported_at: new Date().toISOString(), memos: [memo], entries: rows}));
  return file;
}

/* ---------- 開く ---------- */
const VT_SPY = `(() => { window.__vtSpy = 0; const o = document.startViewTransition?.bind(document); if (o) document.startViewTransition = (cb) => { window.__vtSpy++; return o(cb); }; })();`;
let SEED_FILE = null;
async function openMemo(browser, url, device, {reduced = false} = {}) {
  const ctx = await browser.newContext({...device, ...(reduced ? {reducedMotion: 'reduce'} : {})});
  ctx.setDefaultTimeout(6000);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: new URL(url).origin}).catch(() => {});
  await ctx.route('**/api/link-preview**', (r) => r.fulfill({status: 200, contentType: 'application/json', body: '{"title":"Bullet list – WorkFlowy Help"}'}));
  await ctx.addInitScript(VT_SPY);
  const page = await ctx.newPage();
  SEED_FILE ??= seedBackup();
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  await page.locator('input[type=file][accept*="json"]').setInputFiles(SEED_FILE);
  await page.getByText('バックアップを読み込みました').waitFor({timeout: 10000});
  await page.goto(new URL(`memos/${MEMO_ID}`, url).href, {waitUntil: 'domcontentloaded'});
  await page.getByRole('treeitem').first().waitFor({state: 'attached', timeout: 10000});
  await page.waitForTimeout(400);
  return {ctx, page};
}
async function openNewMemo(browser, url, device) {
  const ctx = await browser.newContext(device); ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage();
  await page.goto(url, {waitUntil: 'domcontentloaded'}); await page.getByRole('button', {name: /新しいメモ/}).first().click(); await page.waitForURL(/\/memos\//);
  await page.waitForTimeout(700);
  return {ctx, page};
}

/* ---------- 部品 ---------- */
const region = regionOf;
/** いまフォーカスしている欄が、kind の欄の書く場所か。 */
const writingIn = (page, kind) => region(page, kind).evaluate((el) => {
  const a = document.activeElement;
  return Boolean(a && el.contains(a) && a.matches('textarea.outline__edit, .desk-host textarea[aria-label="書く"]'));
});
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 行の文が「その文で始まる」行だけを選ぶ(「論点」が別の行の文中に含まれても取り違えない)
const row = (page, text) => page.getByRole('treeitem').filter({has: page.locator('.outline__content, .text, .edit', {hasText: new RegExp('^\\s*' + reEsc(text))})}).first();
const rowText = (r) => r.locator('.outline__content, .text').first();
const tab = (page, kind) => page.getByRole('tab', {name: new RegExp('^' + LABEL[kind])}).first();
const levels = (page) => page.getByRole('treeitem').evaluateAll((els) => els.map((e) => ({t: (e.querySelector('.outline__content,.text,textarea')?.textContent || e.querySelector('textarea')?.value || '').trim(), l: Number(e.getAttribute('aria-level')), sel: e.getAttribute('aria-selected') === 'true'})));
const VISIBLE = `(el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.05) return false; }
  return !el.closest('[aria-label="試作の操作"]'); }`;
// 行とカードの中の操作は件数に比例して増えるので、1つあたりの上限を P2-12 で見て、ここでは数えない
const controlNames = (page) => page.evaluate(`(() => { const vis = ${VISIBLE}; return [...document.querySelectorAll('button, select, input:not([type=hidden]), textarea, a[href], [role=tab]')].filter((el) => vis(el) && !el.closest('.entry-item, .outline__item')).map((el) => el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20)); })()`);
const iconButtonsIn = (loc) => loc.evaluate((item, src) => { const vis = (0, eval)(src); return [...item.querySelectorAll('button, select, a[href]')].filter((b) => vis(b) && !b.matches('.twisty,.outline__twisty') && (b.textContent.trim().length <= 2 || b.tagName === 'SELECT')).length; }, VISIBLE);
async function poll(fn, ms = 4000) { const until = Date.now() + ms; let last; while (Date.now() < until) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await new Promise((r) => setTimeout(r, 120)); } return last; }
async function pasteOnBody(page, text) {
  await page.evaluate((t) => { document.activeElement?.blur?.(); const dt = new DataTransfer(); dt.setData('text/plain', t); (document.activeElement || document.body).dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true})); }, text);
  await page.waitForTimeout(400);
}
async function openMemoMenuItem(page, name) {
  await page.getByRole('button', {name: 'メモの操作'}).click();
  await page.getByRole('menuitem', {name, exact: true}).click();
}

/* ====================================================================
   受け入れ確認
   ==================================================================== */
const checks = [];
const check = (phase, id, title, fn) => checks.push({phase, id, title, fn});

/* ---------------- P1 守「揃える」 ---------------- */
check('P1', 'P1-1', '欄・棚・書き口の行き先が、アウトライン→段落→参考URLの順にそろう', async ({open}) => {
  const {ctx, page} = await open(PC);
  const xs = [];
  for (const k of ['sentence', 'paragraph', 'word']) xs.push(await region(page, k).evaluate((e) => e.getBoundingClientRect().x));
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], 'PCの欄の並び ' + xs.join(','));
  const radios = page.getByRole('radiogroup', {name: '置き先'});
  if (await radios.count()) {
    const names = await radios.getByRole('radio').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
    assert.deepEqual(names, ['アウトライン', '段落', '参考URL'], '書き口の置き先の並び');
  }
  await ctx.close();
  const sp = await open(SE);
  const tabs = await sp.page.getByRole('tab').evaluateAll((els) => els.map((e) => e.textContent.replace(/\d+/g, '').trim()));
  assert.deepEqual(tabs, ['アウトライン', '段落', '参考URL'], 'スマホの棚の並び');
  await sp.ctx.close();
});
check('P1', 'P1-2', '「メモをコピー」の文も、アウトライン→段落→参考URLの順', async ({open}) => {
  const {ctx, page} = await open(PC);
  await openMemoMenuItem(page, 'メモをコピー');
  const text = await poll(() => page.evaluate(() => navigator.clipboard.readText()).then((t) => (t.includes('##') ? t : null)));
  assert.equal(typeof text, 'string', 'クリップボードを読めない');
  const a = text.indexOf('## アウトライン'), p = text.indexOf('## 段落'), w = text.indexOf('## 参考URL');
  assert.ok(a >= 0 && p > a && w > p, `見出しの順 アウトライン${a} 段落${p} 参考URL${w}`);
  await ctx.close();
});
check('P1', 'P1-3', 'スマホで開くと、アウトラインの棚から始まる', async ({open}) => {
  const {ctx, page} = await open(SE);
  assert.equal(await tab(page, 'sentence').getAttribute('aria-selected'), 'true');
  await ctx.close();
});
check('P1', 'P1-4', 'スマホでも字下げが見える(子は親より12px以上右)', async ({open}) => {
  const {ctx, page} = await open(SE);
  await tab(page, 'sentence').click();
  const x = async (t) => rowText(row(page, t)).evaluate((e) => e.getBoundingClientRect().x);
  const p = await x('論点'), c = await x('段落はどこで書くのが自然か'), g = await x('段落だけの画面も残したい');
  assert.ok(c - p >= LIMIT.childShift && g - c >= LIMIT.childShift, `字下げ 親${p} 子${c} 孫${g}`);
  await ctx.close();
});
check('P1', 'P1-5', '完了を明示的に表示したとき打ち消し線または文字色で識別できる', async ({open}) => {
  const {ctx, page} = await open(PC);
  // アウトラインの完了済みは初期非表示になった。表示ボタンで復帰してから文字装飾を検証する。
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  await page.getByRole('menuitemcheckbox',{name:'完了済みを表示'}).click();
  const style = (t) => rowText(row(page, t)).evaluate((e) => { const s = getComputedStyle(e); return {c: s.color, d: s.textDecorationLine}; });
  const done = await style('URLの題名が長いと列が詰まる'), open1 = await style('論点');
  assert.ok(done.d.includes('line-through') || done.c !== open1.c, JSON.stringify({done, open1}));
  await ctx.close();
});
check('P1', 'P1-6', '新しいメモ:題を書いてEnterで、アウトラインの次の一行へ移り、そのまま書ける(PC・スマホ)', async ({openNew}) => {
  for (const device of [PC, SE]) {
    const {ctx, page} = await openNew(device);
    const title = page.getByRole('textbox', {name: 'メモのタイトル'});
    await title.focus(); await page.keyboard.type('テスト'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const focus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    assert.equal(focus, '新しいアウトライン項目', (device === SE ? 'スマホ' : 'PC') + 'でEnter後のフォーカス');
    await page.keyboard.type('一行目'); await page.keyboard.press('Enter');
    assert.ok(await poll(() => row(page, '一行目').count()), '続けて書いた文が最初の行にならない');
    await ctx.close();
  }
});
check('P1', 'P1-7', '段落の書き口の案内に「Enterで置く」と書かず、実際にEnterは改行になる', async ({open}) => {
  const {ctx, page} = await open(PC);
  await selectKind(page, 'paragraph');
  const field = writerOf(page, 'paragraph');
  const ph = await field.getAttribute('placeholder');
  assert.ok(!/(?<![+＋])Enterで置く/.test(ph || ''), '案内 ' + ph);   // 「Ctrl+Enterで置く」はよい
  await field.pressSequentially('一行目'); await field.press('Enter'); await field.pressSequentially('二行目');
  assert.equal(await field.inputValue(), '一行目\n二行目');
  await ctx.close();
});
check('P1', 'P1-8', 'スマホで別の棚へ置いても、今の棚にとどまり、置いた先を知らせる', async ({open}) => {
  const {ctx, page} = await open(SE);
  await tab(page, 'sentence').click();
  await pasteOnBody(page, 'https://example.org/qa');
  const said = await poll(() => page.getByRole('status').filter({hasText: '参考URL'}).count());
  assert.ok(said > 0, '置いた先の知らせがない');
  assert.equal(await tab(page, 'sentence').getAttribute('aria-selected'), 'true', '棚が移った');
  await ctx.close();
});
check('P1', 'P1-9', 'スマホの帯は1行(56px以下)で、最初の行が上から240px以内', async ({open}) => {
  const {ctx, page} = await open(SE);
  await tab(page, 'sentence').click();
  const h = await page.locator('.editor-header, .bar').first().evaluate((e) => e.getBoundingClientRect().height);
  const top = await page.getByRole('treeitem').first().evaluate((e) => e.getBoundingClientRect().top);
  assert.ok(h <= LIMIT.seHeader, '帯の高さ ' + h);
  assert.ok(top <= LIMIT.seFirstRowTop, '最初の行の上端 ' + top);
  await ctx.close();
});
check('P1', 'P1-10', '開いた親の文末でEnterを押して書くと、最初の子として、見えた場所に入る', async ({open}) => {
  const {ctx, page} = await open(PC);
  // 行を押すとそのまま編集に入る。Enterで最初の子の空行ができ、そこへ書く
  await rowText(row(page, '段落はどこで書くのが自然か')).click(); await page.waitForTimeout(150);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await savedBlankReady(page);
  await page.keyboard.type('親の真下に入る行'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  const ls = await levels(page);
  const i = ls.findIndex((r) => r.t.startsWith('段落はどこで書くのが自然か'));
  assert.ok(ls[i + 1]?.t.startsWith('親の真下に入る行') && ls[i + 1].l === ls[i].l + 1, JSON.stringify(ls.slice(i, i + 3)));
  await ctx.close();
});
check('P1', 'P1-11', '項目の日時は、既定では出さない', async ({open}) => {
  const {ctx, page} = await open(PC);
  const shown = await page.evaluate(`(() => { const vis = ${VISIBLE}; return [...document.querySelectorAll('time, .time, .entry-item__created-at')].filter(vis).length; })()`);
  assert.equal(shown, 0, '見えている日時 ' + shown);
  await ctx.close();
});

/* ---------------- P2 破「そこで書く」 ---------------- */
check('P2', 'P2-1', '書く場所は欄ごとにひとつ(アウトラインは行の中、段落と参考URLは書き口)', async ({open}) => {
  const {ctx, page} = await open(PC);
  assert.equal(await region(page, 'sentence').getByRole('textbox', {name: '書く', exact: true}).count(), 0, 'アウトラインに独立した書き口が残っている');
  for (const kind of ['paragraph', 'word']) assert.equal(await region(page, kind).getByRole('textbox', {name: '書く', exact: true}).count(), 1, LABEL[kind]);
  await ctx.close();
  const sp = await open(SE);
  for (const [kind, n] of [['sentence', 0], ['paragraph', 1], ['word', 1]]) {
    await tab(sp.page, kind).click(); await sp.page.waitForTimeout(150);
    assert.equal(await sp.page.getByRole('textbox', {name: '書く', exact: true}).count(), n, 'スマホの' + LABEL[kind]);
  }
  await sp.ctx.close();
});
check('P2', 'P2-2', 'PCでは書く行がアウトラインの欄の中に開き、最初の行が上から140px以内', async ({open}) => {
  const {ctx, page} = await open(PC);
  await selectKind(page, 'sentence');
  assert.ok(await writingIn(page, 'sentence'), '書く行がアウトラインの欄の外');
  const top = await page.getByRole('treeitem').first().evaluate((e) => e.getBoundingClientRect().top);
  assert.ok(top <= LIMIT.pcFirstRowTop, '最初の行の上端 ' + top);
  await ctx.close();
});
check('P2', 'P2-3', 'PCでは画面全体が動かず、欄ごとに流れる', async ({open}) => {
  const {ctx, page} = await open(PC);
  const m = await page.evaluate(() => ({h: document.documentElement.scrollHeight, inner: innerHeight}));
  assert.ok(m.h <= m.inner + 1, `ページの高さ ${m.h}/${m.inner}`);
  const scrolls = await region(page, 'sentence').evaluate((sec) => [...sec.querySelectorAll('*')].some((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)));
  assert.ok(scrolls, 'アウトラインの欄に流れる箱がない');
  await ctx.close();
});
check('P2', 'P2-4', '書きながら組める:Enter・Tab・Shift+Tabで親子ができる', async ({open}) => {
  const {ctx, page} = await open(PC);
  await selectKind(page, 'sentence');
  const put = async (text, before) => {
    if (before) { await page.keyboard.press(before); await page.waitForTimeout(150); }
    await page.keyboard.type(text); await page.keyboard.press('Enter');
    assert.ok(await poll(() => row(page, text).count()), text + ' が置かれない');
    await nextLineReady(page);
  };
  await put('親A'); await put('子B', 'Tab'); await put('子C'); await put('親D', 'Shift+Tab');
  const ls = await levels(page); const at = (t) => ls.find((r) => r.t === t);
  const [A, B, C, D] = ['親A', '子B', '子C', '親D'].map(at);
  assert.ok(A && B && C && D, '行が見つからない ' + JSON.stringify(ls.slice(-6)));
  assert.ok(B.l === A.l + 1 && C.l === A.l + 1 && D.l === A.l, JSON.stringify({A, B, C, D}));
  const order = ls.map((r) => r.t); const iA = order.indexOf('親A');
  assert.deepEqual(order.slice(iA, iA + 4), ['親A', '子B', '子C', '親D'], '並び');
  await ctx.close();
});
check('P2', 'P2-5', '行の文末でEnterを押すと、書く行がその行のすぐ下に開く', async ({open}) => {
  const {ctx, page} = await open(PC);
  const r = row(page, '書き出した断片を、そのまま構成へ育てたい');
  await rowText(r).click(); await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await savedBlankReady(page);
  const bottom = await r.evaluate((e) => e.getBoundingClientRect().bottom);
  const top = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
  assert.ok(top - bottom >= -4 && top - bottom <= 40, '行と書く行の間 ' + (top - bottom));
  await page.keyboard.type('選んだ行の隣'); await page.getByRole('textbox', {name: 'メモのタイトル'}).focus();
  assert.ok(await poll(() => row(page, '選んだ行の隣').count()), '書いた行が残らない');
  const ls = await levels(page); const i = ls.findIndex((x) => x.t.startsWith('書き出した断片を'));
  assert.ok(ls[i + 1]?.t === '選んだ行の隣' && ls[i + 1].l === ls[i].l, JSON.stringify(ls.slice(i, i + 3)));
  await ctx.close();
});
check('P2', 'P2-6', '空の次の一行で↑を押すと、上の行の編集へ戻れる', async ({open}) => {
  const {ctx, page} = await open(PC);
  await selectKind(page, 'sentence');
  assert.ok(await writerOf(page, 'sentence').isVisible(), '次の一行が開かない');
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(250);
  const value = await page.evaluate(() => document.activeElement?.matches('.outline__edit:not(.outline__edit--pending)') ? document.activeElement.value : null);
  assert.equal(value, 'スマホで片手のまま書けるか確かめる');
  await ctx.close();
});
check('P2', 'P2-7', '参考URLの書き口にURLを書くと参考URLへ置かれ、アウトラインは増えない', async ({open}) => {
  const {ctx, page} = await open(PC);
  const before = await page.getByRole('treeitem').count();
  await selectKind(page, 'word');
  await writerOf(page, 'word').fill('https://workflowy.com/help/bullets/'); await writerOf(page, 'word').press('Control+Enter');
  assert.ok(await poll(() => region(page, 'word').getByText(/workflowy/i).count()), '参考URLに入っていない');
  assert.equal(await page.getByRole('treeitem').count(), before, 'アウトラインが増えた');
  await ctx.close();
});
check('P2', 'P2-8', 'アウトラインのShift+Enterは行の中の改行で、段落はCtrl+Enterで置かれる', async ({open}) => {
  const {ctx, page} = await open(PC);
  await selectKind(page, 'sentence');
  await page.keyboard.type('一行目'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('二行目');
  assert.equal(await writerOf(page, 'sentence').inputValue(), '一行目\n二行目', '同じ行の中で改行されない');
  await selectKind(page, 'paragraph');
  await page.keyboard.type('段落にしたい一文'); await page.keyboard.press('Control+Enter');
  assert.ok(await poll(() => region(page, 'paragraph').locator('.entry-item').filter({hasText: '段落にしたい一文'}).count()), '段落に置かれていない');
  assert.equal(await writerOf(page, 'paragraph').inputValue(), '', '置いた後の書き口が空にならない');
  await ctx.close();
});
check('P2', 'P2-9', 'どこで貼っても、URLが参考URLに入る', async ({open}) => {
  const {ctx, page} = await open(PC);
  await pasteOnBody(page, 'https://dynalist.io/help');
  assert.ok(await poll(() => region(page, 'word').getByText(/dynalist\.io\/help|dynalist/).count().then((n) => n >= 2)), '貼ったURLが入っていない');
  await ctx.close();
});
check('P2', 'P2-10', 'Ctrl+Shift+1/2/3で、アウトライン・段落・参考URLの書く場所へ移る', async ({open}) => {
  const {ctx, page} = await open(PC);
  for (const [key, kind] of [['2', 'paragraph'], ['3', 'word'], ['1', 'sentence']]) {
    await page.keyboard.press('Control+Shift+Digit' + key); await page.waitForTimeout(300);
    assert.ok(await writingIn(page, kind), `Ctrl+Shift+${key} で ${LABEL[kind]} の書く場所にフォーカスがない`);
  }
  await ctx.close();
});
check('P2', 'P2-11', '段落を「下へ移す」で並べ替えられ、読み込み直しても残る', async ({open}) => {
  const {ctx, page} = await open(PC);
  const first = () => region(page, 'paragraph').locator('article, .entry-item').first().innerText();
  const before = await first();
  const card = region(page, 'paragraph').locator('article, .entry-item').first();
  await card.hover(); await card.getByRole('button', {name: '下へ移す'}).click(); await page.waitForTimeout(500);
  assert.notEqual(await first(), before, '並びが変わらない');
  await page.reload(); await page.waitForTimeout(800);
  assert.notEqual(await first(), before, '読み込み直すと戻った');
  await ctx.close();
});
check('P2', 'P2-12', '行の道具は、アウトライン・参考URLは3つまで、段落の下の段は6つまで', async ({open}) => {
  const {ctx, page} = await open(PC);
  const r = row(page, '論点'); await r.hover(); await page.waitForTimeout(150);
  const n1 = await iconButtonsIn(r);
  const p = region(page, 'paragraph').locator('article, .entry-item').first(); await p.hover(); await page.waitForTimeout(150);
  // 段落は、紐づけ・編集・原文・上下・その他を常に見せる(2026-12-20〜)。表示範囲の切り替えは道具に数えない
  const n2 = await p.locator('.paragraph-markdown-card__actions > button').filter({visible: true}).count();
  const w = region(page, 'word').locator('article, .entry-item').first(); await w.hover(); await page.waitForTimeout(150);
  const n3 = await iconButtonsIn(w);
  assert.ok(n1 <= LIMIT.rowTools && n2 <= LIMIT.paragraphTools && n3 <= LIMIT.rowTools, `道具の数 アウトライン${n1} 段落${n2} 参考URL${n3}`);
  await ctx.close();
});
check('P2', 'P2-13', '項目の詳細に、すべての操作がそろう(アウトラインの行)', async ({open}) => {
  const {ctx, page} = await open(PC);
  const r = row(page, '調べたURLを、論点のすぐ横に置きたい'); await r.hover();
  await r.getByRole('button', {name: '項目の詳細'}).click(); await page.waitForTimeout(250);
  const dlg = page.getByRole('dialog', {name: '項目の詳細'});
  for (const name of ['上げる', '下げる', '上へ', '下へ', /完了にする/, /リンク/, /タグ/, 'コピー', '新しいメモにする', '段落と紐づける', '削除']) {
    assert.ok(await dlg.getByRole('button', {name}).count(), '詳細にない: ' + name);
  }
  assert.ok(await dlg.getByRole('textbox', {name: '備考', exact: true}).isVisible(), '備考の欄が出ていない');
  assert.ok(await dlg.getByRole('group', {name: '評価'}).count(), '評価がない');
  await ctx.close();
});
check('P2', 'P2-14', 'スマホの字下げは2タップ(行→階層を1段下げる)で、操作バーは画面内', async ({open}) => {
  const {ctx, page} = await open(SE);
  await tab(page, 'sentence').click();
  const target = '調べたURLを、論点のすぐ横に置きたい';
  const lv = async () => (await levels(page)).find((x) => x.t.startsWith(target))?.l;
  const before = await lv();
  await rowText(row(page, target)).click();
  const down = page.getByRole('toolbar').getByRole('button', {name: '階層を1段下げる', exact: true});
  await down.waitFor({state: 'visible'});
  const box = await down.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 375 && box.y >= 0 && box.y + box.height <= 667, '字下げが画面の外 ' + JSON.stringify(box));
  await down.click();
  assert.ok(await poll(async () => (await lv()) === before + 1), `深さが変わらない ${before}→${await lv()}`);
  await ctx.close();
});
check('P2', 'P2-15', 'スマホの次の一行も「階層を1段下げる」で子として書ける', async ({openNew}) => {
  const {ctx, page} = await openNew(SE);
  await tab(page, 'sentence').click();
  const line = writerOf(page, 'sentence');
  await line.click(); await line.fill('親の行'); await line.press('Enter');
  assert.ok(await poll(() => row(page, '親の行').count()), '親が置かれない');
  await nextLineReady(page);
  await line.click();
  await page.getByRole('toolbar').getByRole('button', {name: '階層を1段下げる', exact: true}).click();
  await line.fill('子として置く行'); await line.press('Enter');
  assert.ok(await poll(async () => (await levels(page)).find((x) => x.t === '子として置く行')?.l === 2), JSON.stringify(await levels(page)));
  await ctx.close();
});
check('P2', 'P2-16', `PCの最初の画面で見える枠組みの操作は${LIMIT.pcControls}個まで(行とカードの中は除く)`, async ({open}) => {
  const {ctx, page} = await open(PC);
  await page.mouse.move(1, 1);
  const names = await controlNames(page);
  assert.ok(names.length <= LIMIT.pcControls, `操作の数 ${names.length}: ${names.join('・')}`);
  await ctx.close();
});

/* ---------------- P3 離「編み上げる」 ---------------- */
check('P3', 'P3-1', '「段落と紐づける」から新しい段落を書くと、行の文が見出しに入り、置くと結ばれる', async ({open}) => {
  const {ctx, page} = await open(PC);
  const X = '3つの列は、書く順番と合っているか';
  const r = row(page, X); await r.hover();
  await r.getByRole('button', {name: '段落と紐づける', exact: true}).click();
  await page.getByRole('dialog', {name: '段落と紐づける'}).getByRole('button', {name: '新しい段落を書く', exact: true}).click();
  const heading = region(page, 'paragraph').getByRole('textbox', {name: '段落の見出し'});
  assert.ok(await poll(async () => (await heading.inputValue()) === X), '見出しに行の文が入っていない');
  assert.ok(await poll(() => writingIn(page, 'paragraph')), '段落の書き口にフォーカスがない');
  await page.keyboard.type('列の順と書く順がずれると迷う。'); await page.keyboard.press('Control+Enter');
  assert.ok(await poll(() => region(page, 'paragraph').locator('.entry-item').filter({hasText: '列の順と書く順がずれると迷う。'}).count()), '段落がない');
  assert.ok(await poll(() => row(page, X).getByRole('button', {name: '段落の紐づけを変更', exact: true}).count()), '行に紐づけの印がない');
  await ctx.close();
});
check('P3', 'P3-2', '結ばれた段落には、アウトラインの行の番号が付く', async ({open}) => {
  const {ctx, page} = await open(PC);
  const card = region(page, 'paragraph').locator('.entry-item').filter({hasText: 'アウトラインの行のすぐ下で書けると'}).first();
  // 「段落はどこで書くのが自然か」は、2つ目の「論点」の2番目の子
  assert.equal(await card.locator('.entry-item__outline-number').getAttribute('aria-label'), 'アウトライン 2.2');
  await ctx.close();
});
check('P3', 'P3-3', '結ばれた行の文を直すと、段落の見出しも同じ文になる', async ({open}) => {
  const {ctx, page} = await open(PC);
  const X = '段落はどこで書くのが自然か', X2 = '段落はどこで書くのがいちばん自然か';
  await rowText(row(page, X)).click();
  const ed = page.getByRole('textbox', {name: 'アウトラインの本文を編集'}); await ed.fill(X2); await page.getByRole('textbox', {name: 'メモのタイトル'}).focus();
  assert.ok(await poll(() => region(page, 'paragraph').getByText(X2, {exact: true}).count()), '段落の見出しが変わっていない');
  await ctx.close();
});
check('P3', 'P3-4', '参考URLの「アウトライン紐づけ」で、次の一行にリンク付きで入り、引用の印が付く', async ({open}) => {
  const {ctx, page} = await open(PC);
  const card = region(page, 'word').locator('article, .entry-item').filter({hasText: 'Dynalist'}).first();
  await card.hover(); await card.getByRole('button', {name: 'アウトライン紐づけ'}).click(); await page.waitForTimeout(700);
  const newRow = row(page, 'Dynalist');
  assert.ok(await newRow.count(), 'アウトラインに入っていない');
  assert.ok(await newRow.getByRole('link').count(), 'リンクが付いていない');
  assert.ok(await card.getByRole('button', {name: /^アウトラインで引用/}).count(), '引用の印がない');
  await ctx.close();
});
check('P3', 'P3-5', '清書では、結ばれた段落が行のすぐ後に編み込まれ、本文に重ねて出ない', async ({open}) => {
  const {ctx, page} = await open(PC);
  await page.getByRole('button', {name: '清書にする'}).click(); await page.waitForTimeout(800);
  const paper = page.getByRole('article', {name: '清書'});
  const r = await paper.evaluate((el) => {
    const secs = [...el.querySelectorAll('section')]; const find = (h) => secs.find((s) => s.querySelector('h2')?.textContent.replace(/\s/g, '') === h);
    const yoten = find('要点')?.innerText || '', honbun = find('本文')?.innerText || '';
    const body = 'アウトラインの行のすぐ下で書けると';
    return {inYoten: yoten.includes(body), inHonbun: honbun.includes(body), after: yoten.indexOf(body) > yoten.indexOf('段落はどこで書くのが自然か')};
  });
  assert.ok(r.inYoten && r.after && !r.inHonbun, JSON.stringify(r));
  await ctx.close();
});
check('P3', 'P3-6', '清書は要点・本文・参考の順(前回のP3-2を引き継ぐ)', async ({open}) => {
  const {ctx, page} = await open(PC);
  await page.getByRole('button', {name: '清書にする'}).click(); await page.waitForTimeout(800);
  const hs = await page.getByRole('article', {name: '清書'}).locator('h2').allInnerTexts();
  assert.deepEqual(hs.map((h) => h.replace(/\s/g, '')), ['要点', '本文', '参考']);
  await ctx.close();
});
check('P3', 'P3-7', '清書の切り替えと「アウトライン紐づけ」で移り変わりを使い、動きを減らす設定では使わない', async ({open}) => {
  for (const reduced of [false, true]) {
    const {ctx, page} = await open(PC, {reduced});
    const card = region(page, 'word').locator('.entry-item').filter({hasText: 'Dynalist'}).first();
    await card.hover(); await card.getByRole('button', {name: 'アウトライン紐づけ'}).click();
    assert.ok(await poll(() => row(page, 'Dynalist').count()), 'アウトラインに入らない');
    await page.getByRole('button', {name: '清書にする'}).click(); await page.waitForTimeout(600);
    const n = await page.evaluate(() => window.__vtSpy || 0);
    if (reduced) assert.equal(n, 0, '動きを減らす設定で移り変わりを使った'); else assert.ok(n >= 2, '移り変わりの回数 ' + n);
    await ctx.close();
  }
});
// P3-8「アウトラインの書き口にURLを書くと、行き先が出る」は、アウトラインを行の中で書く形にしたとき(2026-10-27)、
// URLの振り分けごとなくなったため確かめない。どこで貼っても参考URLへ入ることは P2-9 で見る。

/* ====================================================================
   実行
   ==================================================================== */
const URL0 = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({headless: true});
const results = [];
for (const c of checks) {
  if (!PHASES.has(c.phase) || (ONLY && c.id !== ONLY)) continue;
  const started = Date.now();
  try {
    await c.fn({open: (device, opts) => openMemo(browser, URL0, device, opts), openNew: (device) => openNewMemo(browser, URL0, device)});
    results.push({...c, ok: true}); console.log(`OK  ${c.id} ${c.title} (${Date.now() - started}ms)`);
  } catch (e) {
    results.push({...c, ok: false, error: String(e?.message || e).split('\n')[0].slice(0, 220)});
    console.log(`NG  ${c.id} ${c.title}\n    → ${String(e?.message || e).split('\n')[0].slice(0, 220)}`);
  }
}
await browser.close();
const by = (p) => { const r = results.filter((x) => x.phase === p); return `${p} ${r.filter((x) => x.ok).length}/${r.length}`; };
console.log(`\n${URL0}: ${['P1', 'P2', 'P3'].filter((p) => PHASES.has(p)).map(by).join('  ')}  計 ${results.filter((x) => x.ok).length}/${results.length}`);
if (results.some((x) => !x.ok)) process.exitCode = 1;

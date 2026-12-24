// 旧台本(outline・shitate・togu・layout)が書き口の行き先を選ぶための共通の小さな関数。
// v0.8.0で置き先の3択(radio)をなくしたため、PCはCtrl+Shift+1/2/3、スマホは棚(tab)を押す。
export const LABEL = {sentence: 'アウトライン', paragraph: '段落', word: '参考URL', url: '参考URL'};
const KEY = {sentence: 'Control+Shift+1', paragraph: 'Control+Shift+2', word: 'Control+Shift+3', url: 'Control+Shift+3'};

export const isMobile = (page) => page.evaluate(() => matchMedia('(max-width: 920px)').matches);

/** スマホの棚を選ぶ。アウトラインの編集中は棚の場所に操作バーが出ているので、先に閉じる。 */
export async function selectShelf(page, kind) {
  const close = page.getByRole('button', {name: '構造操作を終了', exact: true});
  if (await close.isVisible()) await close.click();
  await page.getByRole('tab', {name: new RegExp('^' + LABEL[kind])}).click();
}

/** 書き口の行き先を kind にする。PCはCtrl+Shift+数字、スマホは棚を押す。 */
export async function selectKind(page, kind) {
  if (await isMobile(page)) {
    if (kind === 'sentence' && await writerOf(page, 'sentence').isVisible()) { await writerOf(page, 'sentence').click(); return; }
    await selectShelf(page, kind);
    if (kind === 'sentence') await openNextLine(page);
  } else await page.keyboard.press(KEY[kind]);
  if (kind === 'sentence') await page.locator('.entry-column--sentence .outline__edit').first().waitFor({state:'visible'});
  else await writerOf(page, kind).waitFor({state:'visible'});
  if (await isMobile(page)) return;
  // PCはキー操作でフォーカスまで移る。移る前に打つと、前の欄へ入ってしまう。
  // 新しいメモを開いた直後は題への自動フォーカスが後から来るので、移るまで押し直す。
  const arrived = () => page.waitForFunction((k) => document.activeElement?.matches(k === 'sentence'
    ? '.entry-column--sentence .outline__edit' : `.desk-host[data-kind="${k}"] textarea[aria-label="書く"]`), kind === 'url' ? 'word' : kind, {timeout: 1200});
  for (let i = 0; ; i++) {
    try { return void await arrived(); }
    catch (error) { if (i === 3) throw error; await page.keyboard.press(KEY[kind]); }
  }
}

export const region = (page, kind) => page.getByRole('region', {name: LABEL[kind], exact: true});

/** 書き口(「書く」の欄)がいま kind の欄の中にあるか。3択が残っている版ではその選択状態で見る。 */
export async function deskIsFor(page, kind) {
  const radios = page.getByRole('radiogroup', {name: '置き先'});
  if (await radios.count()) return (await radios.getByRole('radio', {name: LABEL[kind], exact: true}).getAttribute('aria-checked')) === 'true';
  if (kind === 'sentence') return (await region(page,kind).locator('.outline__edit').count()) > 0;
  return (await region(page, kind).getByRole('textbox', {name: '書く', exact: true}).count()) > 0;
}

/**
 * 打っている内容が kind の欄へ置かれる状態か。3択が残っている版では選択状態、
 * 書き口を運ぶ版では「→ 参考URLへ置きます」の予告か、書き口がその欄にいるかで見る。
 */
export async function routedTo(page, kind) {
  if (await page.getByRole('radiogroup', {name: '置き先'}).count()) return deskIsFor(page, kind);
  if (await page.getByText('→ ' + LABEL[kind] + 'へ置きます').first().isVisible().catch(() => false)) return true;
  return deskIsFor(page, kind);
}

/** 余白を開く。PCは帯のボタン、スマホは「メモの操作」の中から(v0.7.2で帯から移した)。 */
export async function openMargin(page) {
  if (await isMobile(page)) {
    await page.getByRole('button', {name: 'メモの操作', exact: true}).click();
    await page.getByRole('menuitem', {name: '余白を開く', exact: true}).click();
  } else await page.getByRole('button', {name: '余白を開く', exact: true}).click();
}

/**
 * いま文字を書く欄。アウトラインは行の中で直接書き(2026-10-27〜)、段落と参考URLはそれぞれの書き口を持つ。
 * 「書く」という名前の欄は1つではないので、必ず kind で選ぶ。
 */
export const writerOf = (page, kind) => kind === 'sentence'
  ? page.locator('.entry-column--sentence .outline__edit--pending')
  : page.locator(`.desk-host[data-kind="${kind === 'url' ? 'word' : kind}"]`).getByRole('textbox', {name: '書く', exact: true});

/** 置いた行の保存が終わり、空の「次の一行」にもう一度書けるようになるまで待つ(保存中は入力欄が止まる)。 */
export const nextLineReady = (page) => page.waitForFunction(() => {
  const el = document.querySelector('.entry-column--sentence .outline__edit--pending');
  return el && !el.disabled && el.value === '';
});

/** 行のEnterで作った空行が保存され、その行の編集欄にフォーカスが移るまで待つ。 */
export const savedBlankReady = (page) => page.waitForFunction(() => {
  const el = document.querySelector('.entry-column--sentence .outline__edit:not(.outline__edit--pending)');
  return el && el.value === '' && document.activeElement === el;
});

/** 末尾の「次の一行」を開く。行を選んだ後は出ていないので、最後の行を選んで↓で出る。 */
export async function openNextLine(page) {
  const line = writerOf(page, 'sentence');
  if (await line.isVisible()) return;
  const last = page.locator('.outline__item[data-outline-id]').last();
  await last.focus();
  await last.press('ArrowDown');
  await line.waitFor({state: 'visible'});
}

/** kind の欄に1件書いて置く。アウトラインは、置いた行が一覧に出るまで待つ。 */
export async function writeEntry(page, kind, text, {heading = ''} = {}) {
  await selectKind(page, kind);
  if (kind === 'sentence') await openNextLine(page);
  const field = writerOf(page, kind);
  await field.waitFor({state: 'visible'});
  if (heading) await page.locator('.desk-host[data-kind="paragraph"]').getByRole('textbox', {name: '段落の見出し', exact: true}).fill(heading);
  await field.fill(text);
  await field.press(kind === 'sentence' ? 'Enter' : 'Control+Enter');
  if (kind === 'sentence') { await page.locator('.outline__item[data-outline-id]').filter({hasText: text}).first().waitFor({state: 'visible'}); await nextLineReady(page); }
  else await region(page, kind).locator('.entry-item').first().waitFor({state: 'visible'});
  await page.waitForTimeout(250);
}

/** スマホで、行の「その他の操作」のシートを開く。行を押すと操作バーが出て、その「…」から開く。 */
export async function openRowSheet(page, text) {
  await selectShelf(page, 'sentence');
  await page.locator('.outline__item[data-outline-id]').filter({hasText: text}).first().getByRole('button', {name: 'この項目の階層を操作', exact: true}).click();
  await page.getByRole('toolbar').getByRole('button', {name: 'この項目のその他の操作', exact: true}).click();
  const sheet = page.locator('.mobile-action-sheet__panel');
  await sheet.waitFor({state: 'visible'});
  return sheet;
}

/** 1件書いて置く。タグと気持ちは、置いた行の「項目の詳細」から付ける。 */
export async function writeEntryWithDetails(page, kind, text, { heading = '', tag = '', note = '' } = {}) {
  await writeEntry(page, kind, text, { heading });
  if (!tag && !note) return;
  const row = page.locator('.outline__item[data-outline-id]').filter({ hasText: text }).first();
  await row.hover();
  await row.getByRole('button', { name: '項目の詳細', exact: true }).click();
  const detail = page.getByRole('dialog', { name: '項目の詳細' });
  if (tag) {
    await detail.getByRole('button', { name: 'タグを付ける', exact: true }).click();
    const field = detail.getByRole('textbox').first();
    await field.fill(tag); await field.press('Enter');
    await row.locator('.outline__chip').waitFor({ state: 'visible' });
  }
  if (note) {
    if (!(await detail.isVisible())) { await row.hover(); await row.getByRole('button', { name: '項目の詳細', exact: true }).click(); }
    await detail.getByRole('button', { name: '気持ち・備考を書く', exact: true }).click();
    const field = detail.getByRole('textbox').first();
    await field.fill(note); await field.press('Control+Enter');
    await row.locator('.outline__mark--note').waitFor({ state: 'attached' });
  }
  if (await detail.isVisible()) await page.keyboard.press('Escape');
  await detail.waitFor({ state: 'hidden' });
}

/** 新しいメモの題を書く。開いた直後の自動フォーカス(カーソルを「」の中へ置く)が済んでから入れる。 */
export async function fillTitle(page, text) {
  const title = page.getByRole('textbox', {name: 'メモのタイトル', exact: true});
  await title.waitFor({state: 'visible'});
  await page.waitForFunction(() => document.activeElement?.matches('.memo-title-input'));
  await page.waitForTimeout(100);
  await title.fill(text);
  await title.press('Tab');
  if (await title.inputValue() !== text) throw new Error('題が入力どおりにならない: ' + await title.inputValue());
}

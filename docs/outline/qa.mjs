// kakidas v0.7.0: アウトライナー固有の受け入れ確認。
// 既存の仕立て・研ぎのQAと独立して実施する。実ユーザーデータには触れない。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { selectKind, deskIsFor, nextLineReady } from '../amu/kinds.mjs';
const base = process.env.PW_FROM ? pathToFileURL(resolve(process.env.PW_FROM) + '/').href : import.meta.url;
const { chromium } = createRequire(base)('playwright');
const url = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const phases = new Set((process.env.QA_PHASES || 'P1,P2,P3').split(',').map(x => x.trim()));
const checks = [];
function check(phase, name, fn) { checks.push({ phase, name, fn }); }
const outline = page => page.locator('.outline__tree');
const row = (page, text) => outline(page).locator('[role="treeitem"]').filter({ has: page.locator('.outline__content', { hasText: text }) }).first();
const entries = page => outline(page).locator('[role="treeitem"][data-outline-id]');
async function outlineCompletedMenu(page, { toggle = false } = {}) {
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  const item=page.getByRole('menuitemcheckbox',{name:'完了済みを表示'});
  const current=await item.getAttribute('aria-checked');
  if(toggle)await item.click();
  else await page.getByRole('button',{name:'アウトラインの操作'}).click();
  return current;
}
async function fillSavedBlank(page, content) {
  const field = page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await page.waitForFunction(() => {
    const editor=document.querySelector('.entry-column--sentence .outline__edit:not(.outline__edit--pending)');
    return editor && editor.value==='' && document.activeElement===editor;
  },undefined,{timeout:9000});
  assert.equal(await field.inputValue(),'','新しく保存された空行の編集欄');
  await field.fill(content);
  // 保存済み行の編集確定には通常のフォーカスアウト経路を使う。
  await page.getByRole('textbox',{name:'メモのタイトル'}).focus();
  await row(page,content).waitFor({state:'visible'});
}
async function put(page, content) {
  await selectKind(page, 'sentence');
  const line = page.locator('.entry-column--sentence .outline__edit--pending');
  await line.waitFor({state:'visible'});
  await line.fill(content);
  await line.press('Enter');
  await row(page, content).waitFor({ state: 'visible' });
  await nextLineReady(page); // 保存中に次を打つと文字が落ちる
}
async function fresh(browser, width = 1366) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 667 : 633 }, locale:'ja-JP', timezoneId:'Asia/Tokyo' });
  context.setDefaultTimeout(7000);
  await context.route('**/api/link-preview**', r => r.fulfill({status:200,contentType:'application/json',body:'{"title":"QAタイトル"}'}));
  const page = await context.newPage();
  // 再読込の完了と、IndexedDBから行が描かれる時点は別。どの確認でも行が出てから先へ進む。
  const reload = page.reload.bind(page);
  page.reload = async options => { const response = await reload(options); await page.locator('.outline__item[data-outline-id]').first().waitFor({state:'visible'}); return response; };
  await page.goto(url);
  await page.getByRole('button',{name:/新しいメモ/}).first().click();
  await page.waitForURL(/\/memos\//);
  await page.getByRole('textbox',{name:'メモのタイトル'}).fill('アウトライナー品質試験');
  return { context, page };
}
check('P1','3領域の入力先をキーボードで選択できる',async(page)=>{
  for(const [key,label,kind] of [['Control+Shift+1','アウトライン','sentence'],['Control+Shift+2','段落','paragraph'],['Control+Shift+3','参考URL','word']]){
    await page.keyboard.press(key);
    // 書き口が使う欄(v0.8.0以降は書き口が運ばれた欄、それ以前は置き先の選択)を確かめる
    for(let i=0;i<20&&!(await deskIsFor(page,kind));i++)await page.waitForTimeout(100);
    assert.equal(await deskIsFor(page,kind),true,label+' '+key);
    const target=kind==='sentence'
      ? page.locator('.entry-column--sentence .outline__edit').first()
      : page.getByRole('region',{name:label,exact:true}).getByRole('textbox',{name:'書く',exact:true}).first();
    assert.equal(await target.evaluate(e=>document.activeElement===e),true,key+' フォーカス');
  }
});
check('P1','アウトラインに複数の行を入力できる',async(page)=>{
  for(const text of ['構造A','構造B','構造C'])await put(page,text);
  assert.equal(await entries(page).count(),3,'作成行数');
  const before=await outline(page).locator('.outline__content').allTextContents();
  assert.deepEqual([...before].sort(),['構造A','構造B','構造C'],'3項目の保持');
  await page.reload();
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),before,'作成順序の再現性');
});
check('P1','保存済みの行があっても独立した書く欄を置かない',async(page)=>{
  await put(page,'1行目');
  assert.equal(await page.locator('.entry-column--sentence .entry-composer__textarea').count(),0);
  assert.equal(await page.locator('.entry-column--sentence .outline__content').count(),1);
  await row(page,'1行目').getByText('1行目').click();
  assert.equal(await page.locator('.entry-column--sentence .outline__edit').count(),1);
});
check('P1','PCの単一行は高密度28px・通常34px(絞りの1pxと4px)',async(page)=>{
  await put(page,'余白の計測A');
  await put(page,'余白の計測B');
  const measure=()=>row(page,'余白の計測A').evaluate(el=>({
    height:el.getBoundingClientRect().height,
    marker:el.querySelector('.outline__marker')?.getBoundingClientRect().height,
    padding:getComputedStyle(el.querySelector('.outline__content')).paddingTop,
  }));
  const dense=await measure();
  assert.ok(dense.height >= 27.5 && dense.height <= 29.5,'高密度の単一行は28px程度 '+JSON.stringify(dense));
  assert.equal(dense.padding,'1px','本文の上下余白は、絞りの標準値(1px)');
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  await page.getByRole('menuitemcheckbox',{name:'高密度で表示'}).click();
  const normal=await measure();
  assert.ok(normal.height >= 33.5 && normal.height <= 35.5,'通常表示の単一行は34px程度 '+JSON.stringify(normal));
});
check('P1','高密度表示を切り替えられる',async(page)=>{
  // v0.7.2: 切り替えは列のメニューの「高密度で表示」へ移った(上の帯は無くなった)
  const toggle=async()=>{await page.getByRole('button',{name:'アウトラインの操作'}).click();await page.getByRole('menuitemcheckbox',{name:'高密度で表示'}).click();};
  assert.equal(await page.locator('.outline--dense').count(),1);
  await toggle();
  assert.equal(await page.locator('.outline--normal').count(),1);
  await toggle();
  assert.equal(await page.locator('.outline--dense').count(),1);
});
check('P1','完了済みは既定で非表示、表示・再非表示・再読込の状態を記憶する',async(page)=>{
  await put(page,'未完了の行');
  await put(page,'完了にする行');
  await row(page,'完了にする行').focus();
  await page.keyboard.press('Control+Enter');
  // 完了操作はIndexedDBへの非同期保存。DOMから外れたことを待って検証する。
  await row(page,'完了にする行').waitFor({state:'detached'});
  assert.equal(await row(page,'完了にする行').count(),0,'完了行は初期状態では表示されない');
  // 完了後は未完了の次行が自動で編集状態へ移るため、.outline__content でなく行の存在を確認する。
  assert.equal(await outline(page).locator('[data-outline-id]').count(),1,'未完了の行は残る');
  const remaining=outline(page).locator('[data-outline-id]').first();
  assert.equal(await remaining.locator('.outline__content, .outline__edit').first().evaluate(el=>el instanceof HTMLTextAreaElement ? el.value : el.textContent),'未完了の行');
  assert.equal(await outlineCompletedMenu(page),'false','PCのアウトラインメニューで初期非表示');
  await outlineCompletedMenu(page,{toggle:true});
  assert.equal(await row(page,'完了にする行').count(),1,'表示操作で完了行が戻る');
  await page.reload();
  assert.equal(await row(page,'完了にする行').count(),1,'表示設定が再読込後も残る');
  assert.equal(await outlineCompletedMenu(page),'true','表示設定が記憶されている');
  await outlineCompletedMenu(page,{toggle:true});
  assert.equal(await row(page,'完了にする行').count(),0,'非表示に戻せる');
  await page.reload();
  assert.equal(await row(page,'完了にする行').count(),0,'非表示設定も再読込後に維持する');
});
check('P2','親を完了にすると子も完了して隠れ、子を未完了へ戻すと親も戻り、階層は変わらない',async(page)=>{
  await put(page,'親の作業');
  await put(page,'子の作業');
  await row(page,'子の作業').focus();
  await page.keyboard.press('Tab');
  await page.waitForFunction(()=>[...document.querySelectorAll('[role="treeitem"][aria-level="2"]')].some(e=>e.textContent.includes('子の作業')));
  await row(page,'親の作業').focus();
  await page.keyboard.press('Control+Enter');
  // 2026-11-02から、親の完了は子孫にもまとめて及ぶ
  await row(page,'親の作業').waitFor({state:'detached'});
  await row(page,'子の作業').waitFor({state:'detached'});
  await outlineCompletedMenu(page,{toggle:true});
  await row(page,'子の作業').waitFor({state:'visible'});
  assert.equal(await row(page,'子の作業').getAttribute('aria-level'),'2');
  // 子を未完了へ戻すと、親も未完了へ戻る(完了した親の下に未完了の子が残る古いデータの扱いは、単体テストで見る)
  await row(page,'子の作業').focus();
  await page.keyboard.press('Control+Enter');
  await page.waitForFunction(()=>[...document.querySelectorAll('.outline__item[data-outline-id]')].some(e=>e.textContent.includes('子の作業')&&!e.classList.contains('outline__item--completed')));
  await outlineCompletedMenu(page,{toggle:true});
  assert.equal(await row(page,'親の作業').count(),1,'親も未完了なので、完了済みを隠しても残る');
  assert.equal(await row(page,'子の作業').count(),1,'未完了の子は消えない');
  await page.reload();
  assert.equal(await row(page,'子の作業').getAttribute('aria-level'),'2','実データの親子関係は変えていない');
});
check('P3','スマホでも完了済みを表示・非表示できる',async(page)=>{
  await put(page,'スマホで完了した行');
  await row(page,'スマホで完了した行').focus();
  await page.keyboard.press('Control+Enter');
  await page.getByRole('button',{name:'完了済み 1件を表示'}).click();
  assert.equal(await row(page,'スマホで完了した行').isVisible(),true);
  await page.getByRole('button',{name:'完了済み 1件を隠す'}).click();
  assert.equal(await row(page,'スマホで完了した行').count(),0);
  const tap=await page.getByRole('button',{name:'完了済み 1件を表示'}).boundingBox();
  assert.ok(tap && tap.height>=44,'スマホで押しやすい高さ '+tap?.height);
});
check('P2','字下げ・字上げは親子関係を保存する',async(page)=>{
  await put(page,'親A');await put(page,'子B');await put(page,'兄弟C');
  await row(page,'子B').focus();
  await page.keyboard.press('Tab');
  await page.waitForFunction(()=>document.querySelector('[role="treeitem"][aria-level="2"]')?.textContent?.includes('子B'));
  await page.reload();
  await assert.equal(await row(page,'子B').getAttribute('aria-level'),'2','再読込後の字下げ');
  await row(page,'子B').focus();await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(()=>[...document.querySelectorAll('[role="treeitem"][aria-level="1"]')].some(x=>x.textContent.includes('子B')));
  await page.reload();
  assert.equal(await row(page,'子B').getAttribute('aria-level'),'1','再読込後の字上げ');
});
check('P2','追加した項目のUndoはインラインの下書きに文章を戻す',async(page)=>{
  await put(page,'復元する行');
  await page.getByRole('button',{name:/追加した行を戻す/}).click();
  const pending=page.locator('.entry-column--sentence .outline__edit--pending');
  await pending.waitFor({state:'visible'});
  assert.equal(await pending.inputValue(),'復元する行');
  assert.equal(await row(page,'復元する行').count(),0);
});
check('P2','文章の途中でEnterしても元の文章を分割しない',async(page)=>{
  await put(page,'左右');
  await row(page,'左右').locator('.outline__content').click();
  const editing=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await editing.evaluate(el=>el.setSelectionRange(1,1));
  await editing.press('Enter');
  await fillSavedBlank(page,'追加');
  await row(page,'左右').waitFor({state:'visible'});
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['左右','追加']);
});
check('P2','展開した親行のEnterは既存子より前に新しい先頭子を作る',async(page)=>{
  await put(page,'挿入親');await put(page,'挿入子');
  await row(page,'挿入子').focus();await page.keyboard.press('Tab');
  await page.waitForFunction(()=>document.querySelector('[data-outline-parent-id]:not([data-outline-parent-id=""])')?.textContent?.includes('挿入子'));
  await row(page,'挿入親').locator('.outline__content').click();
  const editing=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await editing.press('End');await editing.press('Enter');
  await fillSavedBlank(page,'新しい先頭子');
  await row(page,'新しい先頭子').waitFor({state:'visible'});
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['挿入親','新しい先頭子','挿入子']);
  assert.equal(await row(page,'新しい先頭子').getAttribute('aria-level'),'2');
  await page.reload();
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['挿入親','新しい先頭子','挿入子']);
});
check('P2','選択行のEnterはF2編集と異なり、新しい兄弟の空行を作る',async(page)=>{
  await put(page,'選択行A');await put(page,'選択行B');
  await row(page,'選択行A').focus();await page.keyboard.press('Enter');
  await fillSavedBlank(page,'間に追加');
  await row(page,'間に追加').waitFor({state:'visible'});
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['選択行A','間に追加','選択行B']);
  await row(page,'選択行A').focus();await page.keyboard.press('F2');
  assert.equal(await page.getByRole('textbox',{name:'アウトラインの本文を編集'}).inputValue(),'選択行A');
});
check('P2','完了行を隠しても新規行は保存順の正しい位置へ入る',async(page)=>{
  await put(page,'手前の行');await put(page,'完了行');await put(page,'後ろの行');
  await row(page,'完了行').focus();await page.keyboard.press('Control+Enter');
  await row(page,'完了行').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.querySelector('.outline__completed-toggle')?.textContent?.includes('1件'));
  await row(page,'手前の行').focus();await page.keyboard.press('Enter');
  await fillSavedBlank(page,'非表示でも中間');
  await row(page,'非表示でも中間').waitFor({state:'visible'});
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['手前の行','非表示でも中間','後ろの行']);
  await outlineCompletedMenu(page,{toggle:true});
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['手前の行','非表示でも中間','完了行','後ろの行']);
});
check('P2','複数行ペーストは空白行と記号を除いて兄弟項目になる',async(page)=>{
  await selectKind(page,'sentence');
  await page.evaluate(() => {
    const el=document.querySelector('.entry-column--sentence .outline__edit--pending');
    const data=new DataTransfer();
    data.setData('text/plain','先頭A\n\n• 中央B\n- 末尾C');
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  const expected=['先頭A','中央B','末尾C'];
  // 連続DB保存の途中でReactが一時的に一覧を再描画するため、3行の安定を待つ。
  const hasAll = items => JSON.stringify(items) === JSON.stringify(expected);
  await page.waitForFunction((items) =>
    JSON.stringify([...document.querySelectorAll('.outline__content')].map(el=>el.textContent))===JSON.stringify(items),
    expected);
  assert.ok(hasAll(await outline(page).locator('.outline__content').allTextContents()));
  await page.reload();
  await page.waitForFunction((items) =>
    JSON.stringify([...document.querySelectorAll('.outline__content')].map(el=>el.textContent))===JSON.stringify(items),
    expected);
  assert.ok(hasAll(await outline(page).locator('.outline__content').allTextContents()));
});
check('P2','Tab付き複数行ペーストを親子孫の階層として保存し再読込できる',async(page)=>{
  await selectKind(page,'sentence');
  await page.evaluate(()=>{
    const el=document.querySelector('.entry-column--sentence .outline__edit--pending');
    const data=new DataTransfer();
    data.setData('text/plain','市場分析\n\t国内\n\t\t市場規模\n\t海外\n競合分析');
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  await row(page,'競合分析').waitFor({state:'visible'});
  const parent=await row(page,'市場分析').getAttribute('data-outline-id');
  const child=await row(page,'国内').getAttribute('data-outline-id');
  const checkTree=async()=>{
    assert.equal(await row(page,'国内').getAttribute('data-outline-parent-id'),parent);
    assert.equal(await row(page,'市場規模').getAttribute('data-outline-parent-id'),child);
    assert.equal(await row(page,'海外').getAttribute('data-outline-parent-id'),parent);
    assert.equal(await row(page,'競合分析').getAttribute('data-outline-parent-id'),'');
    assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['市場分析','国内','市場規模','海外','競合分析']);
  };
  await checkTree();
  await page.reload();await row(page,'競合分析').waitFor({state:'visible'});
  await checkTree();
});
check('P2','既存行の本文へTab付きテキストを貼っても子孫と兄弟を再現する',async(page)=>{
  await put(page,'元の行');await put(page,'次の行');
  await row(page,'元の行').locator('.outline__content').click();
  await page.evaluate(()=>{
    const el=document.querySelector('.outline__edit:not(.outline__edit--pending)');
    const data=new DataTransfer();
    data.setData('text/plain','新しい親\n\t子A\n\t\t孫A\n次の兄弟');
    el.setSelectionRange(0,el.value.length);
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  await row(page,'次の兄弟').waitFor({state:'visible'});
  const parent=await row(page,'新しい親').getAttribute('data-outline-id');
  const child=await row(page,'子A').getAttribute('data-outline-id');
  assert.equal(await row(page,'子A').getAttribute('data-outline-parent-id'),parent);
  assert.equal(await row(page,'孫A').getAttribute('data-outline-parent-id'),child);
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['新しい親','子A','孫A','次の兄弟','次の行']);
  await page.reload();await row(page,'次の兄弟').waitFor({state:'visible'});
  assert.equal(await row(page,'孫A').getAttribute('data-outline-parent-id'),child);
});
check('P2','Markdownのスペース字下げが階層になり、一括Undo・Redoできる',async(page)=>{
  await selectKind(page,'sentence');
  await page.evaluate(()=>{
    const el=document.querySelector('.entry-column--sentence .outline__edit--pending');
    const data=new DataTransfer();
    data.setData('text/plain','- 地域戦略\n  - 国内\n    - 市場規模\n- 競合');
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  await row(page,'競合').waitFor({state:'visible'});
  const parent=await row(page,'地域戦略').getAttribute('data-outline-id');
  const child=await row(page,'国内').getAttribute('data-outline-id');
  assert.equal(await row(page,'国内').getAttribute('data-outline-parent-id'),parent);
  assert.equal(await row(page,'市場規模').getAttribute('data-outline-parent-id'),child);
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['地域戦略','国内','市場規模','競合']);
  // 一括操作はCtrl+Z一度で全て戻る。通常の行単位Undoでは子のある親は消せない。
  await row(page,'地域戦略').focus();
  await page.keyboard.press('Control+z');
  await row(page,'地域戦略').waitFor({state:'detached'});
  assert.equal(await entries(page).count(),0);
  await page.getByRole('button',{name:'やり直す（Redo）'}).click();
  await row(page,'競合').waitFor({state:'visible'});
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),['地域戦略','国内','市場規模','競合']);
  await page.reload();
  assert.equal(await row(page,'市場規模').getAttribute('data-outline-parent-id'),child);
});
check('P2','普通の文章のスペース字下げは確認してから2スペースを選べる',async(page)=>{
  await selectKind(page,'sentence');
  await page.evaluate(()=>{
    const el=document.querySelector('.entry-column--sentence .outline__edit--pending');
    const data=new DataTransfer();
    data.setData('text/plain','本題\n  原因\n    背景');
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  const dialog=page.getByRole('dialog',{name:'階層の取り込みを確認'});
  await dialog.waitFor({state:'visible'});
  assert.equal(await entries(page).count(),0,'確認前に保存しない');
  await dialog.getByLabel('階層の解釈').selectOption('two');
  await dialog.getByRole('button',{name:'この階層で取り込む'}).click();
  await row(page,'背景').waitFor({state:'visible'});
  const parent=await row(page,'本題').getAttribute('data-outline-id');
  const child=await row(page,'原因').getAttribute('data-outline-id');
  assert.equal(await row(page,'原因').getAttribute('data-outline-parent-id'),parent);
  assert.equal(await row(page,'背景').getAttribute('data-outline-parent-id'),child);
});
check('P2','兄弟行は密着し、子グループを抜けるところだけ5px空く',async(page)=>{
  for(const content of ['大項目A','子項目A1','子項目A2','大項目B'])await put(page,content);
  for(const content of ['子項目A1','子項目A2']){
    await row(page,content).focus();
    await page.keyboard.press('Tab');
    await page.waitForFunction(value => [...document.querySelectorAll('[role="treeitem"][aria-level="2"]')]
      .some(node=>node.textContent?.includes(value)),content);
  }
  const groupStart=row(page,'大項目B').locator('..');
  assert.ok((await groupStart.getAttribute('class'))?.includes('outline__item-wrap--group-start'));
  assert.equal(await groupStart.evaluate(el=>getComputedStyle(el).marginTop),'5px');
  const sibling=row(page,'子項目A2').locator('..');
  assert.equal(await sibling.evaluate(el=>getComputedStyle(el).marginTop),'0px');
});
check('P2','折り返す長文は編集時に本文が隠れない',async(page)=>{
  await put(page,'長文の編集対象');
  await row(page,'長文の編集対象').locator('.outline__content').click();
  const input=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await input.fill('文章を途中で隠さず編集するための長文。'.repeat(12));
  const size=await input.evaluate(el=>({client:el.clientHeight,scroll:el.scrollHeight}));
  assert.ok(size.scroll>33,'長文は複数行に折り返される '+JSON.stringify(size));
  assert.ok(size.client>=size.scroll-2,'入力欄が全体を表示する '+JSON.stringify(size));
});
check('P2','上下キーで項目間の編集カーソルが移動し、書き続けられる',async(page)=>{
  for(const content of ['カーソルA','カーソルB','カーソルC']) await put(page,content);
  const order=await outline(page).locator('.outline__content').allTextContents();
  const firstId=await row(page,order[0]).getAttribute('data-outline-id');
  const targetId=await row(page,order[1]).getAttribute('data-outline-id');
  await row(page,order[0]).locator('.outline__content').click();
  const edit=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await edit.press('ArrowDown');
  assert.equal(await edit.evaluate(el=>el.closest('[data-outline-id]')?.getAttribute('data-outline-id')),targetId,'下の行へ編集カーソル移動');
  assert.equal(await edit.evaluate(el=>document.activeElement===el),true,'移動先ですぐに入力できる');
  await page.keyboard.type('追記');
  await edit.press('Home');
  await edit.press('ArrowUp');
  assert.equal(await edit.evaluate(el=>el.closest('[data-outline-id]')?.getAttribute('data-outline-id')),firstId,'上の行へ編集カーソル移動');
  await page.waitForFunction(()=>[...document.querySelectorAll('.outline__content')].some(el=>el.textContent?.includes('追記')));
});
check('P2','Shift+Alt+上下で親子のまとまりごと兄弟順を入れ替える',async(page)=>{
  for(const content of ['移動親','移動子','移動先']) await put(page,content);
  const order=await outline(page).locator('.outline__content').allTextContents();
  await row(page,order[1]).focus();await page.keyboard.press('Tab');
  const parentId=await row(page,order[0]).getAttribute('data-outline-id');
  await page.waitForFunction(([id,txt])=>[...document.querySelectorAll('[data-outline-id]')].some(el=>el.getAttribute('data-outline-parent-id')===id&&el.textContent?.includes(txt)),[parentId,order[1]]);
  await row(page,order[0]).locator('.outline__content').click();
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await page.waitForFunction(([last,head])=>[...document.querySelectorAll('.outline__tree [data-outline-id]')].filter(el=>!el.getAttribute('data-outline-parent-id')).map(el=>el.textContent).join('|').indexOf(last)<[...document.querySelectorAll('.outline__tree [data-outline-id]')].filter(el=>!el.getAttribute('data-outline-parent-id')).map(el=>el.textContent).join('|').indexOf(head),[order[2],order[0]]);
  await page.keyboard.press('Escape');
  assert.equal(await row(page,order[1]).getAttribute('data-outline-parent-id'),parentId,'子項目の所属は維持');
  await page.reload();
  assert.equal(await row(page,order[1]).getAttribute('data-outline-parent-id'),parentId,'保存後も親子関係を維持');
  const rootLabels=await outline(page).locator('[data-outline-id][data-outline-parent-id=""] .outline__content').allTextContents();
  assert.deepEqual(rootLabels,[order[2],order[0]],'入れ替えた兄弟順を保存');
});
check('P2','折り返した項目内では上下キーを通常の文字カーソルに使う',async(page)=>{
  await put(page,'折り返し検証');
  await put(page,'隣の項目');
  const order=await outline(page).locator('.outline__content').allTextContents();
  await row(page,order[0]).locator('.outline__content').click();
  const edit=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  const multiline='テスト文章'.repeat(100);
  await edit.fill(multiline);
  await edit.evaluate(el=>el.setSelectionRange(Math.floor(el.value.length/2),Math.floor(el.value.length/2)));
  const before=await edit.evaluate(el=>el.closest('[data-outline-id]').getAttribute('data-outline-id'));
  await edit.press('ArrowDown');
  assert.equal(await edit.evaluate(el=>el.closest('[data-outline-id]').getAttribute('data-outline-id')),before,'途中の表示行は同一項目内に留まる');
});
check('P2','行間・末尾の追加ボタンを撤去し、Enterで階層付き項目を追加する',async(page)=>{
  await put(page,'追加階層親');await put(page,'追加階層子');
  assert.equal(await outline(page).locator('.outline__insert-between, .outline__add-last').count(),0);
  await row(page,'追加階層子').focus();await page.keyboard.press('Tab');
  await page.waitForFunction(()=>!![...document.querySelectorAll('[data-outline-id][aria-level="2"]')].find(el=>el.textContent?.includes('追加階層子')));
  await row(page,'追加階層子').locator('.outline__content').click();
  const field=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await field.press('End');await field.press('Enter');
  await fillSavedBlank(page,'子の追加項目');
  await row(page,'子の追加項目').waitFor({state:'visible'});
  assert.equal(await row(page,'子の追加項目').getAttribute('aria-level'),'2');
  assert.equal(await outline(page).locator('.outline__insert-between, .outline__add-last').count(),0);
});
check('P2','兄弟を移動し、直前の移動を取り消せる',async(page)=>{
  await put(page,'上A');await put(page,'下B');
  const initial=await outline(page).locator('.outline__content').allTextContents();
  await row(page,initial[1]).focus();await page.keyboard.press('Control+Shift+ArrowUp');
  await page.waitForFunction(text=>document.querySelector('.outline__content')?.textContent===text,initial[1]);
  await page.getByRole('button',{name:/移動を戻す/}).click();
  await page.waitForFunction(text=>document.querySelector('.outline__content')?.textContent===text,initial[0]);
  assert.deepEqual(await outline(page).locator('.outline__content').allTextContents(),initial);
});
check('P2','作成・位置指定・再読込で重複しない',async(page)=>{
  await put(page,'先頭');await put(page,'末尾');
  // 選択行のEnterは兄弟追加、F2は既存本文の編集。
  await row(page,'先頭').focus();await page.keyboard.press('F2');
  const edit=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await edit.fill('先頭改訂');await edit.press('Enter');
  await page.keyboard.type('途中');await page.keyboard.press('Enter');
  await row(page,'途中').waitFor();
  await page.reload();
  const persisted=await outline(page).locator('.outline__content').allTextContents();
  assert.equal(persisted.filter(x=>x==='途中').length,1,'重複作成なし');
  assert.equal(persisted.indexOf('途中'),persisted.indexOf('先頭改訂')+1,'選択行の直後に挿入');
});
check('P3','折りたたみを解除でき、集中表示は段落紐づけに置き換わる',async(page)=>{
  await put(page,'節A');await put(page,'節B');
  // 利用者の「先頭／末尾へ追加」設定に依存させない。先頭表示を親、次を子にする。
  const before=await outline(page).locator('.outline__content').allTextContents();
  assert.equal(before.length,2);
  const [parentText,childText]=before;
  await row(page,childText).focus();
  await page.keyboard.press('Tab');
  await page.waitForFunction(text=>[...document.querySelectorAll('[role="treeitem"][aria-level="2"]')].some(x=>x.textContent.includes(text)),childText);
  // sort_orderが同じでもparent_idだけ変わる移動をDBへ必ず保存する。
  const parentId=await row(page,parentText).getAttribute('data-outline-id');
  assert.equal(await row(page,childText).getAttribute('data-outline-parent-id'),parentId);
  await page.reload();
  await row(page,childText).waitFor({state:'visible'});
  assert.equal(await row(page,childText).getAttribute('aria-level'),'2','リロード後に親子関係が保たれる');
  await row(page,parentText).getByRole('button',{name:/子項目を折りたたむ/}).click();
  assert.equal(await row(page,childText).count(),0);
  await row(page,parentText).getByRole('button',{name:/子項目を展開/}).click();
  assert.equal(await row(page,childText).count(),1);
  assert.equal(await row(page,parentText).getByRole('button',{name:'この枝に集中'}).count(),0);
  await row(page,parentText).getByRole('button',{name:'段落と紐づける'}).click();
  await page.getByRole('dialog',{name:'段落と紐づける'}).waitFor();
  await page.getByRole('dialog',{name:'段落と紐づける'}).getByRole('button',{name:'閉じる'}).click();
  assert.equal(await row(page,parentText).count(),1);
});
check('P3','スマホでもアウトライン項目が表示される',async(page)=>{
  await put(page,'モバイル入力');
  const item=row(page,'モバイル入力');
  assert.equal(await item.isVisible(),true);
  const bb=await item.boundingBox();
  assert.ok(bb.height>=44 && bb.height<=50,'スマホの行高はタップ領域を残して約44px '+bb.height);
});
check('P2','アウトライン全体をTab階層と階層番号の2形式でコピーできる',async(page)=>{
  await put(page,'コピー親');
  await put(page,'コピー子');
  const order=await outline(page).locator('.outline__content').allTextContents();
  await row(page,order[1]).focus();
  await page.keyboard.press('Tab');
  await page.waitForFunction(text => [...document.querySelectorAll('[data-outline-id][aria-level="2"]')].some(el=>el.textContent?.includes(text)),order[1]);
  await page.evaluate(()=>{
    window.__outlineCopied=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async text=>{window.__outlineCopied.push(text);}
    }});
  });
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  await page.getByRole('menuitem',{name:/全体をコピー：アウトライナー用/}).click();
  await page.waitForFunction(()=>window.__outlineCopied?.length===1);
  const first=await page.evaluate(()=>window.__outlineCopied[0]);
  assert.equal(first,order[0]+'\n\t'+order[1]);
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  await page.getByRole('menuitem',{name:/全体をコピー：テキストメモ用/}).click();
  await page.waitForFunction(()=>window.__outlineCopied?.length===2);
  assert.equal(await page.evaluate(()=>window.__outlineCopied[1]),'1. '+order[0]+'\n  1.1 '+order[1]);
});
check('P2','枝コピーは選択項目と子孫だけを含む',async(page)=>{
  for(const content of ['枝の親','枝の子','独立した項目'])await put(page,content);
  const order=await outline(page).locator('.outline__content').allTextContents();
  await row(page,order[1]).focus();await page.keyboard.press('Tab');
  await page.waitForFunction(text=>[...document.querySelectorAll('[data-outline-id][aria-level="2"]')].some(el=>el.textContent?.includes(text)),order[1]);
  await page.evaluate(()=>{
    window.__outlineCopied=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__outlineCopied.push(text)}}});
  });
  await row(page,order[0]).getByRole('button',{name:'項目の詳細'}).click();
  await page.getByRole('dialog',{name:'項目の詳細'}).getByRole('button',{name:/アウトライナー用/}).click();
  await page.waitForFunction(()=>window.__outlineCopied?.length===1);
  assert.equal(await page.evaluate(()=>window.__outlineCopied[0]),order[0]+'\n\t'+order[1]);
});
check('P2','本文を編集中のCtrl+Enterは文字を保存して完了し次の行へ移動する',async(page)=>{
  await put(page,'編集完了対象');await put(page,'次の編集先');
  const originalId=await row(page,'編集完了対象').getAttribute('data-outline-id');
  const nextId=await row(page,'次の編集先').getAttribute('data-outline-id');
  await row(page,'編集完了対象').locator('.outline__content').click();
  const field=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await field.fill('編集後の内容');await field.press('Control+Enter');
  await page.waitForFunction(id=>document.querySelector(`[data-outline-id="${id}"]`)===null,originalId);
  const focused=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await focused.waitFor({state:'visible'});
  assert.equal(await focused.evaluate(el=>el.closest('[data-outline-id]')?.getAttribute('data-outline-id')),nextId,'次の項目をそのまま編集できる');
  assert.equal(await focused.evaluate(el=>document.activeElement===el),true);
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  await page.getByRole('menuitemcheckbox',{name:'完了済みを表示'}).click();
  await row(page,'編集後の内容').waitFor({state:'visible'});
  assert.ok((await row(page,'編集後の内容').getAttribute('class')).includes('outline__item--completed'));
});
check('P2','新規入力中のCtrl+Enterは作成直後に完了し、空欄は追加しない',async(page)=>{
  await selectKind(page,'sentence');
  const pending=page.getByRole('textbox',{name:'新しいアウトライン項目'});
  await pending.waitFor({state:'visible'});
  await pending.press('Control+Enter');
  assert.equal(await outline(page).locator('[data-outline-id]').count(),0,'空の行は作成しない');
  await pending.fill('新規から完了');await pending.press('Control+Enter');
  // 新規行の保存→完了更新を待つ。処理前も0件なので「0件」だけでは同期条件にならない。
  await page.waitForFunction(()=>document.querySelector('.outline__completed-toggle')?.textContent?.includes('1件'));
  await outline(page).locator('[data-outline-id]').first().waitFor({state:'detached'}); // 完了済み非表示なので行が消える
  assert.equal(await outline(page).locator('[data-outline-id]').count(),0);
  await page.getByRole('button',{name:'アウトラインの操作'}).click();
  await page.getByRole('menuitemcheckbox',{name:'完了済みを表示'}).click();
  await row(page,'新規から完了').waitFor({state:'visible'});
  assert.equal(await row(page,'新規から完了').count(),1,'作成・完了が一度だけ実行された');
});
check('P2','行選択のCtrl+Enterで完了後も次の項目へ移り、Ctrl+Zで完了を元に戻せる',async(page)=>{
  await put(page,'完了して戻す');await put(page,'作業を続ける');
  const id=await row(page,'完了して戻す').getAttribute('data-outline-id');
  await row(page,'完了して戻す').focus();
  await page.keyboard.press('Control+Enter');
  await page.waitForFunction(rowId=>!document.querySelector(`[data-outline-id="${rowId}"]`),id);
  const focused=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  assert.equal(await focused.evaluate(el=>document.activeElement===el),true);
  await focused.press('Escape');
  await row(page,'作業を続ける').focus();
  await page.keyboard.press('Control+z');
  await row(page,'完了して戻す').waitFor({state:'visible'});
  assert.equal(await row(page,'完了して戻す').count(),1);
});
check('P3','スマホでも追加ボタンに依存せず新規項目を保存・完了できる',async(page)=>{
  await selectKind(page,'sentence');
  assert.equal(await outline(page).locator('.outline__insert-between, .outline__add-last').count(),0);
  const pending=page.getByRole('textbox',{name:'新しいアウトライン項目'});
  await pending.fill('モバイル完了');
  await pending.press('Control+Enter');
  await page.waitForFunction(()=>!!document.querySelector('.outline__edit--pending'));
  assert.equal(await outline(page).locator('.outline__insert-between, .outline__add-last').count(),0);
});
check('P2','Ctrl+Bで選択した文字を赤太字にし、再読込しても残る',async(page)=>{
  await put(page,'重要な観察');
  await row(page,'重要な観察').locator('.outline__content').click();
  const input=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  await input.evaluate(el=>{el.focus();el.setSelectionRange(0,2);});
  await input.press('Control+b');
  assert.equal(await input.inputValue(),'**重要**な観察');
  // Tabは字下げなので、欄を離れて確定する
  await page.getByRole('textbox',{name:'メモのタイトル'}).focus();
  await page.waitForFunction(()=>!!document.querySelector('.outline__red-bold'));
  assert.equal(await page.locator('.outline__red-bold').first().textContent(),'重要');
  await page.reload();
  assert.equal(await page.locator('.outline__red-bold').first().textContent(),'重要');
});
check('P2','長文は高密度・通常表示のどちらでも省略せず折り返す',async(page)=>{
  const content='競技分析市場のプレイヤーごとの提供機能と差別化の背景を調査する。'.repeat(9);
  await put(page,content);
  const label=row(page,content).locator('.outline__content');
  for(const dense of [true,false]){
    const result=await label.evaluate(el=>{
      const style=getComputedStyle(el);
      return {text:el.textContent,height:el.getBoundingClientRect().height,lineHeight:parseFloat(style.lineHeight),
        whiteSpace:style.whiteSpace,overflow:style.overflow,clamp:style.webkitLineClamp};
    });
    assert.equal(result.text,content,'長文の全文を保持');
    assert.ok(result.whiteSpace!=='nowrap','折り返しを禁止しない: '+JSON.stringify(result));
    assert.ok(result.height>=result.lineHeight*3,'3行以上でも表示を切らない: '+JSON.stringify(result));
    if(dense){
      await page.getByRole('button',{name:'アウトラインの操作'}).click();
      await page.getByRole('menuitemcheckbox',{name:'高密度で表示'}).click();
    }
  }
  await label.click();
  const edit=page.getByRole('textbox',{name:'アウトラインの本文を編集'});
  assert.equal(await edit.inputValue(),content,'編集中も本文を保持');
  const initial=await edit.evaluate(el=>({height:el.clientHeight,scroll:el.scrollHeight}));
  assert.ok(initial.height>=initial.scroll-4,'編集中も最終行が見える: '+JSON.stringify(initial));
  await page.setViewportSize({width:950,height:633});
  await page.waitForFunction(()=> {
    const el=document.querySelector('.outline__edit:not(.outline__edit--pending)');
    return el&&el.clientHeight>=el.scrollHeight-4;
  });
});
check('P3','スマホでは長文・空白のない英数字も右端で折り返す',async(page)=>{
  const content='VeryLongUnbrokenWord'.repeat(18);
  await put(page,content);
  const label=row(page,content).locator('.outline__content');
  const stats=await label.evaluate(el=>{
    const cs=getComputedStyle(el),rect=el.getBoundingClientRect(),outer=el.closest('.outline__item').getBoundingClientRect();
    return {height:rect.height,lineHeight:parseFloat(cs.lineHeight),right:rect.right,outerRight:outer.right,
      whiteSpace:cs.whiteSpace,wrap:cs.overflowWrap,clamp:cs.webkitLineClamp};
  });
  assert.ok(stats.height>stats.lineHeight*2,'スマホでも行高が伸びる: '+JSON.stringify(stats));
  assert.ok(stats.right<=stats.outerRight+1,'横方向にはみ出さない: '+JSON.stringify(stats));
  assert.equal(stats.wrap,'anywhere','英数字も途中で折り返す');
});
check('P2','未記入の段落だけ非フォーカス時に控えめになり、フォーカス中は従来のまま',async(page)=>{
  await page.keyboard.press('Control+Shift+2');
  const composer=page.locator('.desk-host .entry-composer--desk[data-slot="paragraph"]');
  const field=composer.getByRole('textbox',{name:'書く',exact:true});
  await composer.waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('.desk-host .entry-composer--desk[data-slot="paragraph"]')?.getAttribute('data-draft')==='false');
  await field.focus();
  await page.waitForTimeout(220); // CSSの140msトランジションが終了してから色を比較
  const style=()=>composer.evaluate(el=>({
    background:getComputedStyle(el).backgroundColor,
    border:getComputedStyle(el).borderLeftColor,
    shadow:getComputedStyle(el).boxShadow,
    height:el.getBoundingClientRect().height,
  }));
  const focused=await style();
  assert.notEqual(focused.shadow,'none','既存のフォーカス強調を維持');
  await field.evaluate(el=>el.blur());
  await page.mouse.move(0,0);
  await page.waitForTimeout(220);
  const rest=await style();
  assert.equal(rest.shadow,'none','空の非フォーカス状態は影なし');
  assert.notEqual(rest.background,focused.background,'空の非フォーカス状態は背景が静かになる');
  assert.notEqual(rest.border,focused.border,'空の非フォーカス状態は左線も弱める');
  assert.ok(Math.abs(rest.height-focused.height)<=1,'フォーカスで段落の高さが跳ねない');
  await field.focus();
  await page.waitForTimeout(220);
  const refocused=await style();
  assert.equal(refocused.background,focused.background,'フォーカスすると元の背景に戻る');
  assert.equal(refocused.border,focused.border,'フォーカスすると元の左アクセントに戻る');
  await field.fill('途中まで書いた段落');
  await page.waitForFunction(()=>document.querySelector('.desk-host .entry-composer--desk[data-slot="paragraph"]')?.getAttribute('data-draft')==='true');
  await field.evaluate(el=>el.blur());
  await page.mouse.move(0,0);
  await page.waitForTimeout(220);
  const hasDraft=await style();
  assert.equal(hasDraft.background,focused.background,'書きかけがあれば非フォーカスでも本文の面を保護');
  assert.notEqual(hasDraft.shadow,'none','書きかけの強調は維持');
});
check('P3','スマホでも空の段落は静か、タップ後のフォーカスは従来どおり',async(page)=>{
  await page.keyboard.press('Control+Shift+2');
  const composer=page.locator('.desk-host .entry-composer--desk[data-slot="paragraph"]');
  const field=composer.getByRole('textbox',{name:'書く',exact:true});
  await composer.waitFor({state:'visible'});
  await field.focus();
  await page.waitForTimeout(220);
  const focused=await composer.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,shadow:getComputedStyle(el).boxShadow}));
  await field.evaluate(el=>el.blur());
  await page.mouse.move(0,0);
  await page.waitForTimeout(220);
  const rest=await composer.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,shadow:getComputedStyle(el).boxShadow}));
  assert.notEqual(rest.bg,focused.bg,'スマホも空の非フォーカス時だけトーンを落とす');
  assert.equal(rest.shadow,'none');
  await field.focus();
  await page.waitForTimeout(220);
  assert.equal(await composer.evaluate(el=>getComputedStyle(el).backgroundColor),focused.bg,'スマホでフォーカスが元に戻る');
});
const browser=await chromium.launch({headless:true});
let failed=0, passed=0;
try {
 for(const phase of ['P1','P2','P3']) {
  if(!phases.has(phase))continue;
  for(const item of checks.filter(x=>x.phase===phase)) {
   const s=await fresh(browser,phase==='P3'&&item.name.includes('スマホ')?375:1366);
   try {await item.fn(s.page);console.log('OK',phase,item.name);passed++;}
   catch(e){failed++;console.error('NG',phase,item.name,String(e.stack||e));}
   finally {await s.context.close();}
  }
 }
} finally {await browser.close();}
console.log('アウトラインQA:',passed,'合格',failed,'不合格');
if(failed)process.exitCode=1;

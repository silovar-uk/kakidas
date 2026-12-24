// Isolated context: verifies display-only paragraph spacing on desktop and narrow screens.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { selectKind } from "../amu/kinds.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
try {
  const context = await browser.newContext({viewport:{width:1366,height:768},locale:"ja-JP"});
  const page = await context.newPage();
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await page.getByRole("button",{name:/新しいメモ/}).first().click();
  await page.waitForURL(/\/memos\//);
  const column = page.locator(".entry-column--paragraph");
  const editor = page.locator(".editor-page[data-paragraph-spacing]");
  await editor.waitFor();
  assert.equal(await editor.getAttribute("data-paragraph-spacing"), "6");
  const outline = page.locator(".entry-column--sentence");
  const field = (pane, name) => pane.getByRole("spinbutton",{name,exact:true});
  // 文字サイズと絞りは、見出しの「Aa」を押したときだけ出る。
  const openDisplay = async pane => {
    const panel = pane.locator(".display-popover__panel");
    if (!await panel.isVisible()) await pane.locator(".display-popover__trigger").click();
    await panel.waitFor({state:"visible"});
    return panel;
  };
  const closeDisplay = async pane => {
    await page.keyboard.press("Escape");
    await pane.locator(".display-popover__panel").waitFor({state:"hidden"});
  };
  const readNumber = async (pane, name) => {
    await openDisplay(pane);
    const value = await field(pane,name).inputValue();
    await closeDisplay(pane);
    return value;
  };
  const setNumber = async (pane, name, value, attr) => {
    await openDisplay(pane);
    const input = field(pane,name);
    await input.fill(String(value));
    await input.press("Enter");
    await page.waitForFunction(({attr,value})=>document.querySelector(".editor-page")?.getAttribute(attr)===String(value),{attr,value});
    assert.equal(await input.inputValue(),String(value));
    await closeDisplay(pane);
  };
  for (const [pane,label] of [[column,"段落"],[outline,"アウトライン"]]) {
    assert.equal(await pane.getByRole("spinbutton").count(),0,"display controls stay folded");
    await openDisplay(pane);
    for (const name of ["絞り","文字サイズ"]) await field(pane,`${label}の${name}（px）`).waitFor({state:"visible"});
    await closeDisplay(pane);
    assert.ok(await pane.locator(".display-popover__trigger").evaluate(el=>el===document.activeElement),"focus returns to trigger");
  }
  for (const source of ["絞りテストA\n\n\n\n次の段落", "絞りテストB"]) {
    await selectKind(page,"paragraph");
    const desk = column.getByRole("textbox",{name:"書く",exact:true}).first();
    await desk.fill(source);
    await desk.press("Control+Enter");
    await column.locator(".entry-item .paragraph-markdown-card__body").filter({hasText:source.split("\n")[0]}).waitFor();
  }
  const cards = column.locator(".entry-item:not(.entry-item--editing)");
  assert.equal(await cards.count(),2);
  const snapshot = () => cards.evaluateAll(els => els.map(el => ({
    id:el.getAttribute("data-entry-id"),
    text:el.querySelector(".paragraph-markdown-card__body")?.textContent,
  })));
  const before = await snapshot();
  const metrics = () => cards.evaluateAll(els => {
    const el=els.find(e=>e.querySelector(".paragraph-markdown > p:nth-of-type(2)"));
    const p=el?.querySelector(".paragraph-markdown > p");
    if (!el || !p) throw Error("Markdown paragraphs not found");
    const card=getComputedStyle(el), text=getComputedStyle(p);
    const blank = el.querySelector(".paragraph-markdown__blank-lines");
    if (!blank) throw Error("Explicit blank row not found");
    const next=blank.nextElementSibling;
    return {padding:parseFloat(card.paddingTop)+parseFloat(card.paddingBottom),height:el.getBoundingClientRect().height,
      gap:blank.getBoundingClientRect().height,
      actualGap:next.getBoundingClientRect().top-p.getBoundingClientRect().bottom,
      font:text.fontSize,lineHeight:text.lineHeight};
  });
  const globalMore = page.getByRole("button",{name:"メモの操作",exact:true});
  const columnMore = column.getByRole("button",{name:"段落の操作",exact:true});
  const choose = async (trigger, name, value) => {
    await trigger.click();
    const menu = page.getByRole("group",{name:"段落間の絞り"});
    await menu.getByRole("menuitemradio",{name:`絞り：${name}`,exact:true}).click();
    await page.waitForFunction(v=>document.querySelector(".editor-page")?.getAttribute("data-paragraph-spacing")===v,value);
    await menu.waitFor({state:"hidden"});
  };
  const assertActionsFit = async (pane, selector) => {
    const actions = pane.locator(selector);
    const results = await actions.evaluateAll(buttons => buttons.filter(b => b.offsetWidth).map(b => {
      const box = b.getBoundingClientRect();
      const row = b.closest(".entry-item,.outline__item").getBoundingClientRect();
      const icon = (b.querySelector("svg") || b).getBoundingClientRect();
      return box.left >= row.left-1 && box.right <= row.right+1 &&
        box.top >= row.top-1 && box.bottom <= row.bottom+1 &&
        icon.top >= box.top-1 && icon.bottom <= box.bottom+1 &&
        icon.left >= box.left-1 && icon.right <= box.right+1;
    }));
    assert.ok(results.length && results.every(Boolean), selector);
  };
  const tight=await metrics();
  await choose(globalMore,"標準","12");
  const normal=await metrics();
  await choose(columnMore,"余白なし","0");
  const dense=await metrics();
  for(const key of ["padding","height"]) {
    assert.ok(normal[key]>tight[key]&&tight[key]>dense[key],JSON.stringify({key,normal,tight,dense}));
  }
  for(const key of ["font","lineHeight","gap"]) assert.equal(normal[key],dense[key]);
  assert.ok(Math.abs(dense.gap-3*parseFloat(dense.lineHeight))<1 && Math.abs(dense.actualGap-dense.gap)<1);
  await setNumber(column,"段落の絞り（px）",-12,"data-paragraph-spacing");
  const compressed=await metrics();
  assert.ok(compressed.height<dense.height,JSON.stringify({compressed,dense}));
  assert.equal(compressed.font,dense.font);
  assert.equal(compressed.padding,0);
  assert.ok(Math.abs(compressed.gap-3*parseFloat(compressed.lineHeight))<1 && Math.abs(compressed.actualGap-compressed.gap)<1);
  await assertActionsFit(column,".paragraph-markdown-card__actions button");
  assert.deepEqual(await snapshot(),before);
  await setNumber(column,"段落の絞り（px）",7,"data-paragraph-spacing");
  const custom=await metrics();
  assert.equal(custom.padding,14);
  assert.equal(custom.font,normal.font);
  await setNumber(column,"段落の文字サイズ（px）",20,"data-paragraph-font-size");
  assert.equal((await metrics()).font,"20px");
  // Numeric inputs are independent for the outline and preserve its hierarchy.
  for(const content of ["アウトラインの絞りA","アウトラインの絞りB"]) {
    await page.keyboard.press("Control+Shift+1");
    const pending=outline.locator(".outline__edit--pending");
    await pending.fill(content); await pending.press("Enter");
    await outline.locator(".outline__content").filter({hasText:content}).waitFor();
  }
  const rowB=outline.locator(".outline__item[data-outline-id]").filter({hasText:"アウトラインの絞りB"}).first();
  await rowB.focus(); await page.keyboard.press("Tab");
  await page.waitForFunction(()=>[...document.querySelectorAll(".outline__item[data-outline-id]")].some(el=>el.getAttribute("aria-level")==="2" && el.querySelector(".outline__content")?.textContent==="アウトラインの絞りB"));
  assert.equal(await outline.locator(".outline__placement-label, .outline__insertion-context, .outline__placement-indicator").count(),0);
  const outlineRows=outline.locator(".outline__item[data-outline-id]");
  const outlineSnapshot=()=>outlineRows.evaluateAll(els=>els.map(el=>({id:el.getAttribute("data-outline-id"),parent:el.getAttribute("data-outline-parent-id"),depth:el.getAttribute("aria-level"),text:el.querySelector(".outline__content")?.textContent})));
  const outlineBefore=await outlineSnapshot();
  const outlineMetrics=()=>rowB.evaluate(el=>({height:el.getBoundingClientRect().height,font:getComputedStyle(el.querySelector(".outline__content")).fontSize}));
  await setNumber(outline,"アウトラインの絞り（px）",9,"data-outline-spacing");
  const roomy=await outlineMetrics();
  await setNumber(outline,"アウトラインの絞り（px）",0,"data-outline-spacing");
  const outlineZero=await outlineMetrics();
  assert.ok(outlineZero.height<roomy.height);
  await setNumber(outline,"アウトラインの絞り（px）",-12,"data-outline-spacing");
  assert.ok((await outlineMetrics()).height<outlineZero.height);
  assert.equal((await outlineMetrics()).font,outlineZero.font);
  await setNumber(outline,"アウトラインの文字サイズ（px）",21,"data-outline-font-size");
  assert.equal((await outlineMetrics()).font,"21px");
  assert.equal((await metrics()).font,"20px");
  assert.deepEqual(await outlineSnapshot(),outlineBefore);
  await page.reload();
  await column.locator(".entry-item").filter({hasText:"絞りテストA"}).waitFor();
  assert.equal(await editor.getAttribute("data-paragraph-spacing"),"7");
  assert.equal(await readNumber(column,"段落の文字サイズ（px）"),"20");
  assert.equal(await readNumber(outline,"アウトラインの絞り（px）"),"-12");
  assert.equal(await readNumber(outline,"アウトラインの文字サイズ（px）"),"21");
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await outlineSnapshot(),outlineBefore);

  await page.setViewportSize({width:390,height:844});
  await page.getByRole("tab",{name:/^段落/}).first().click();
  await column.locator(".entry-item").filter({hasText:"絞りテストA"}).waitFor();
  await choose(globalMore,"標準","12");
  const mobileNormal=await metrics();
  await choose(globalMore,"余白なし","0");
  const mobileDense=await metrics();
  assert.ok(mobileNormal.height>mobileDense.height);
  assert.equal(mobileNormal.font,mobileDense.font);
  assert.equal(mobileNormal.lineHeight,mobileDense.lineHeight);
  assert.ok(Math.abs(mobileDense.actualGap-3*parseFloat(mobileDense.lineHeight))<1);
  await setNumber(column,"段落の絞り（px）",-12,"data-paragraph-spacing");
  assert.ok((await metrics()).height<mobileDense.height);
  assert.equal((await metrics()).font,mobileDense.font);
  assert.deepEqual(await snapshot(),before);
  await setNumber(column,"段落の絞り（px）",3,"data-paragraph-spacing");
  assert.equal((await metrics()).padding,6);
  await setNumber(column,"段落の文字サイズ（px）",18,"data-paragraph-font-size");
  assert.equal((await metrics()).font,"18px");
  await page.getByRole("tab",{name:/^アウトライン/}).first().click();
  await outline.locator(".display-popover__trigger").waitFor({state:"visible"});
  await setNumber(outline,"アウトラインの絞り（px）",8,"data-outline-spacing");
  const mobileRoomy=await outlineMetrics();
  await setNumber(outline,"アウトラインの絞り（px）",1,"data-outline-spacing");
  assert.ok((await outlineMetrics()).height<mobileRoomy.height);
  await setNumber(outline,"アウトラインの文字サイズ（px）",17,"data-outline-font-size");
  assert.equal((await outlineMetrics()).font,"17px");
  await setNumber(outline,"アウトラインの絞り（px）",0,"data-outline-spacing");
  const mobileZero=await outlineMetrics();
  await setNumber(outline,"アウトラインの絞り（px）",-12,"data-outline-spacing");
  assert.ok((await outlineMetrics()).height<mobileZero.height);
  assert.equal((await outlineMetrics()).font,mobileZero.font);

  assert.deepEqual(await outlineSnapshot(),outlineBefore);
  await page.setViewportSize({width:320,height:844});
  const controls = await openDisplay(outline);
  assert.ok(await controls.evaluate(el=>{const r=el.getBoundingClientRect();return el.scrollWidth<=el.clientWidth+1&&r.left>=0&&r.right<=innerWidth}),"display popover fits 320px");
  await outline.getByRole("button",{name:"アウトラインの文字サイズ（px）を1上げる",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector(".editor-page")?.getAttribute("data-outline-font-size")==="18");
  await outline.getByRole("button",{name:"標準に戻す",exact:true}).click();
  await page.waitForFunction(()=>{const e=document.querySelector(".editor-page");return e?.getAttribute("data-outline-font-size")==="15"&&e.getAttribute("data-outline-spacing")==="0"});
  await closeDisplay(outline);
  await setNumber(outline,"アウトラインの絞り（px）",-12,"data-outline-spacing");
  await assertActionsFit(outline,".outline__actions button");
  // 表示範囲：見出しのない段落は5行（見出しの1行＋本文4行）を超えたときだけ続きを示す。操作は本文の下の1段に収まる。
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("tab",{name:/^段落/}).first().click();
  const long=column.locator(".entry-item").filter({hasText:"絞りテストA"}).first();
  const short=column.locator(".entry-item").filter({hasText:"絞りテストB"}).first();
  const body=long.locator(".paragraph-markdown-card__body");
  // 5行ちょうどは切らない。上限を4行に下げると、続きの表示が出る。
  assert.equal(await long.locator("[data-clipped]").count(),0);
  await body.evaluate(el=>{el.style.setProperty("--paragraph-fold-lines","4")});
  await long.locator(".paragraph-markdown-card__body[data-clipped]").waitFor();
  assert.equal(await short.locator("[data-clipped]").count(),0);
  assert.ok(await long.locator(".paragraph-markdown-card__actions").evaluate(el=>{
    const mids=[...el.children].map(c=>c.getBoundingClientRect()).filter(r=>r.width).map(r=>r.top+r.height/2);
    return Math.max(...mids)-Math.min(...mids)<4;
  }),"view switch and actions share one row at 390px");
  const partialHeight=(await body.boundingBox()).height;
  await long.getByRole("button",{name:"全文表示",exact:true}).click();
  await long.locator("[data-clipped]").waitFor({state:"detached"});
  assert.ok((await body.boundingBox()).height>partialHeight);
  await long.getByRole("button",{name:"見出しだけ",exact:true}).click();
  await long.locator(".paragraph-view-first-line").waitFor();
  // 選択中の面は、押したボタンの位置まで滑る。
  const markerOffset=()=>long.locator(".paragraph-view").evaluate(el=>{
    const box=el.getBoundingClientRect(),style=getComputedStyle(el,"::before");
    const center=box.left+parseFloat(style.left)+new DOMMatrix(style.transform).m41+parseFloat(style.width)/2;
    const button=el.querySelector('[aria-pressed="true"]').getBoundingClientRect();
    return Math.abs(center-(button.left+button.width/2));
  });
  for (const name of ["全文表示","一部表示","見出しだけ"]) {
    await long.getByRole("button",{name,exact:true}).click();
    await page.waitForTimeout(350);
    assert.ok(await markerOffset()<1,name);
  }
  await long.getByRole("button",{name:"一部表示",exact:true}).click();
  await long.locator("[data-clipped]").waitFor();

  // Explicit relationships: attach already-written paragraphs, render in outline order,
  // rename by ID and unlink without losing body.
  await page.setViewportSize({width:1366,height:768});
  const rowId=await rowB.getAttribute("data-outline-id");
  assert.ok(rowId);
  const target = outline.locator(`[data-outline-id="${rowId}"]`);
  const first=column.locator(".entry-item").filter({hasText:"絞りテストA"}).first();
  const second=column.locator(".entry-item").filter({hasText:"絞りテストB"}).first();
  const firstId=await first.getAttribute("data-entry-id");
  const secondId=await second.getAttribute("data-entry-id");
  const attach=async card=>{
    await card.getByRole("button",{name:"アウトラインに紐づける",exact:true}).click();
    const dialog=page.getByRole("dialog",{name:"アウトラインに紐づける"});
    await dialog.locator(`input[value="${rowId}"]`).check();
    await dialog.getByRole("button",{name:"紐づける",exact:true}).click();
    await dialog.waitFor({state:"hidden"});
    await card.getByRole("button",{name:"段落の紐づけを変更",exact:true}).waitFor();
  };
  await attach(first); await attach(second);
  assert.equal(await target.getAttribute("data-paragraph-linked"),"true");
  assert.equal(await target.locator(".outline__mark--para, .outline__grow-action").count(),0);
  for (const name of ["段落の紐づけを変更","編集","原文"]) {
    const action=first.getByRole("button",{name,exact:true});
    assert.equal(await action.textContent(),"");
    assert.equal(await action.locator("svg").count(),1);
  }
  assert.equal(await first.locator("button.entry-item__bind").count(),0);
  await column.getByRole("button",{name:"アウトライン順",exact:true}).click();
  assert.equal(await column.locator(".paragraph-linked-section__add").count(),0);
  const group=column.locator(`[data-linked-outline-id="${rowId}"]`);
  await group.locator(`[data-entry-id="${firstId}"]`).waitFor();
  await group.locator(`[data-entry-id="${secondId}"]`).waitFor();
  await target.locator(".outline__content").click();
  const editorInput=target.locator(".outline__edit");
  await editorInput.fill("改名したアウトライン");
  await column.locator(".entry-column__header h2").click();
  await group.locator(".paragraph-linked-section__title").filter({hasText:"改名したアウトライン"}).waitFor();
  await second.getByRole("button",{name:"段落の紐づけを変更",exact:true}).click();
  await page.getByRole("dialog",{name:"アウトラインに紐づける"}).getByRole("button",{name:"紐づけ解除",exact:true}).click();
  const independent=column.getByRole("region",{name:"独立した段落"});
  await independent.locator(`[data-entry-id="${secondId}"]`).waitFor();
  assert.ok((await second.textContent()).includes("絞りテストB"));
  await page.reload();
  await group.locator(`[data-entry-id="${firstId}"]`).waitFor();
  await independent.locator(`[data-entry-id="${secondId}"]`).waitFor();
  await column.getByRole("button",{name:"アウトライン順",exact:true}).click();
  await column.locator(`[data-linked-outline-id="${rowId}"]`).waitFor({state:"hidden"});
  assert.ok((await first.textContent()).includes("改名したアウトライン"));
  console.log("OK explicit paragraph binding, rename, unlink, persistence, linked view");
  console.log("OK display controls: folded numeric spacing/font for both panes, legacy presets, persistence, data/hierarchy, mobile layout");
  await context.close();
} finally { await browser.close(); }

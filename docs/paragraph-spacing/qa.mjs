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
  assert.equal(await editor.getAttribute("data-paragraph-spacing"), "tight");
  for (const source of ["絞りテストA\n\n次の段落", "絞りテストB"]) {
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
    const el=els.find(e=>e.querySelector(".paragraph-markdown > p:nth-child(2)"));
    const p=el?.querySelector(".paragraph-markdown > p");
    if (!el || !p) throw Error("Markdown paragraphs not found");
    const card=getComputedStyle(el), text=getComputedStyle(p);
    return {padding:parseFloat(card.paddingTop)+parseFloat(card.paddingBottom),height:el.getBoundingClientRect().height,
      margin:parseFloat(text.marginBottom),font:text.fontSize,lineHeight:text.lineHeight};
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
  const tight=await metrics();
  await choose(globalMore,"標準","normal");
  const normal=await metrics();
  await choose(columnMore,"最小","dense");
  const dense=await metrics();
  for(const key of ["padding","height","margin"]) {
    assert.ok(normal[key]>tight[key]&&tight[key]>dense[key],JSON.stringify({key,normal,tight,dense}));
  }
  for(const key of ["font","lineHeight"]) assert.equal(normal[key],dense[key]);
  assert.deepEqual(await snapshot(),before);
  await page.reload();
  await column.locator(".entry-item").filter({hasText:"絞りテストA"}).waitFor();
  assert.equal(await editor.getAttribute("data-paragraph-spacing"),"dense");
  assert.deepEqual(await snapshot(),before);

  await page.setViewportSize({width:390,height:844});
  await page.getByRole("tab",{name:/^段落/}).first().click();
  await column.locator(".entry-item").filter({hasText:"絞りテストA"}).waitFor();
  await choose(globalMore,"標準","normal");
  const mobileNormal=await metrics();
  await choose(globalMore,"最小","dense");
  const mobileDense=await metrics();
  assert.ok(mobileNormal.height>mobileDense.height);
  assert.equal(mobileNormal.font,mobileDense.font);
  assert.equal(mobileNormal.lineHeight,mobileDense.lineHeight);
  assert.deepEqual(await snapshot(),before);
  console.log("OK paragraph spacing: 3 levels, editor/column menus, persistence, unchanged data and typography, mobile layout");
  await context.close();
} finally { await browser.close(); }

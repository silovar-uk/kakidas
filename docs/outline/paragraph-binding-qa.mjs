// Reverse outline binding: browser-local memo only, no real account data.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const base = process.env.PW_FROM ? pathToFileURL(resolve(process.env.PW_FROM) + "/").href : import.meta.url;
const { chromium } = createRequire(base)("playwright");
const browser = await chromium.launch();
try {
  const context = await browser.newContext({viewport:{width:1366,height:768},locale:"ja-JP",timezoneId:"Asia/Tokyo"});
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await page.getByRole("button",{name:/新しいメモ/}).first().click();
  await page.waitForURL(/\/memos\//);
  await page.keyboard.press("Control+Shift+1");
  const pending = page.locator(".entry-column--sentence .outline__edit--pending");
  const rows = page.locator(".outline__item[data-outline-id]");
  const row = title => rows.filter({has:page.locator(".outline__content").getByText(title,{exact:true})}).first();
  for (const title of ["紐づけ先A","紐づけ先B"]) {
    await pending.waitFor({state:"visible"});
    await pending.fill(title);
    await pending.press("Enter");
    await row(title).waitFor({state:"visible"});
  }
  const a = row("紐づけ先A"), b = row("紐づけ先B");
  const aId = await a.getAttribute("data-outline-id"), bId = await b.getAttribute("data-outline-id");
  const dialog = page.getByRole("dialog",{name:"段落と紐づける"});
  const bodyText = "リンクしても変更しない本文";
  const paragraph = page.locator(".entry-column--paragraph .entry-item[data-entry-id]").filter({hasText:bodyText}).first();
  const waitBound = (id, linked) => page.waitForFunction(({id,linked}) =>
    (document.querySelector('[data-outline-id="'+id+'"]')?.getAttribute("data-paragraph-linked")==="true") === linked,{id,linked});
  await a.hover();
  assert.equal(await a.getByRole("button",{name:"この枝に集中"}).count(),0);
  await a.locator(".outline__link-action").click();
  await dialog.waitFor();
  await dialog.getByRole("button",{name:"新しい段落を書く"}).click();
  const heading = page.locator(".entry-column--paragraph").getByRole("textbox",{name:"段落の見出し"});
  const body = page.locator(".entry-column--paragraph").getByRole("textbox",{name:"書く",exact:true});
  await heading.waitFor({state:"visible"});
  assert.equal(await heading.inputValue(),"紐づけ先A");
  assert.equal(await heading.getAttribute("readonly"),"");
  await body.fill(bodyText);
  await body.press("Control+Enter");
  await paragraph.waitFor({state:"visible"});
  await waitBound(aId,true);
  assert.equal(await paragraph.locator(".paragraph-markdown-card__body").innerText(),bodyText);
  const band = paragraph.locator(".entry-item__heading-row");
  const badge = paragraph.locator(".entry-item__outline-number");
  await badge.waitFor();
  const checkBand = async () => {
    const geometry = await band.evaluate(el => {
      const heading = el.querySelector(".entry-item__heading");
      const number = el.querySelector(".entry-item__outline-number");
      const colorPicker = el.querySelector(".heading-color-picker");
      const rect = el.getBoundingClientRect();
      return {
        background: getComputedStyle(el).backgroundColor,
        numberBackground: number ? getComputedStyle(number).backgroundColor : null,
        headingLine: getComputedStyle(heading,"::before").content,
        cardLeftBorder: getComputedStyle(el.closest(".entry-item")).borderLeftWidth,
        fits: [heading,number,colorPicker].filter(Boolean).every(child => {
          const box=child.getBoundingClientRect();
          return box.left >= rect.left-1 && box.right <= rect.right+1;
        })
      };
    });
    // 見出しの帯はやめ、見出しのない段落と同じ地に置く。
    assert.equal(geometry.background,"rgba(0, 0, 0, 0)");
    if (geometry.numberBackground) assert.notEqual(geometry.numberBackground,geometry.background);
    assert.equal(geometry.headingLine,"none");
    assert.equal(geometry.cardLeftBorder,"0px");
    assert.ok(geometry.fits,JSON.stringify(geometry));
  };
  await checkBand();
  const firstNumber = (await badge.innerText()).trim();
  assert.match(firstNumber,/^\d+(?:\.\d+)*\.?$/);

  // Rebind an existing paragraph from the other outline row.
  await b.hover();
  await b.locator(".outline__link-action").click();
  await dialog.getByRole("searchbox",{name:"段落を検索"}).fill(bodyText);
  await dialog.getByRole("radio").check();
  await dialog.getByRole("button",{name:"紐づけ先を変更"}).click();
  await waitBound(bId,true);
  await waitBound(aId,false);
  await page.waitForFunction(first => {
    const number=document.querySelector('[data-entry-id] .entry-item__outline-number[title="紐づけ先B"]');
    return number && number.textContent.trim() !== first;
  },firstNumber);
  const secondNumber = (await badge.innerText()).trim();
  assert.match(secondNumber,/^\d+(?:\.\d+)*\.?$/);
  await checkBand();
  await page.reload();
  await b.waitFor({state:"visible"});
  await waitBound(bId,true);
  await paragraph.waitFor({state:"visible"});
  assert.equal(await paragraph.locator(".paragraph-markdown-card__body").innerText(),bodyText);
  assert.equal((await badge.innerText()).trim(),secondNumber);
  const column = page.locator(".entry-column--paragraph");
  await column.getByRole("button",{name:"アウトライン順",exact:true}).click();
  const group = column.locator(`[data-linked-outline-id="${bId}"]`);
  await group.locator(".paragraph-linked-section__heading").waitFor();
  assert.equal((await group.locator(".paragraph-linked-section__number").innerText()).trim(),secondNumber);
  assert.equal(await group.locator(".entry-item__outline-number").count(),0);
  await column.getByRole("button",{name:"アウトライン順",exact:true}).click();
  await group.waitFor({state:"hidden"});

  // Unlink from the outline side; the original paragraph and its body survive.
  await b.hover();
  await b.locator(".outline__link-action").click();
  await dialog.getByRole("radio").check();
  await dialog.getByRole("button",{name:"紐づけ解除"}).click();
  await waitBound(bId,false);
  assert.equal(await paragraph.locator(".paragraph-markdown-card__body").innerText(),bodyText);
  assert.equal(await badge.count(),0);
  await checkBand();

  // Link the independent paragraph through the mobile contextual menu.
  await page.setViewportSize({width:390,height:844});
  await page.keyboard.press("Control+Shift+1");
  await a.locator(".outline__mobile-actions").click();
  await page.getByRole("toolbar",{name:/の構造を編集/}).getByRole("button",{name:"この項目のその他の操作"}).click();
  const sheet = page.locator(".mobile-action-sheet__panel");
  await sheet.getByRole("button",{name:"段落と紐づける"}).click();
  await dialog.waitFor();
  await dialog.getByRole("radio").check();
  await dialog.getByRole("button",{name:"紐づける",exact:true}).click();
  await waitBound(aId,true);
  await page.reload();
  await waitBound(aId,true);
  await page.getByRole("tab",{name:/^段落/}).first().click();
  await badge.waitFor();
  assert.equal((await badge.innerText()).trim(),firstNumber);
  await checkBand();
  console.log("PASS paragraph heading bands and real outline numbers: rebind, unlink, grouped view, reload, mobile");
  console.log("PASS reverse outline binding: new paragraph, existing rebind, unlink, body retention, reload, mobile");
  await context.close();
} finally {
  await browser.close();
}

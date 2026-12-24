// First-child Enter, explicit fold shortcuts and top-aligned numbering in one browser QA.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const base = process.env.PW_FROM ? pathToFileURL(resolve(process.env.PW_FROM) + "/").href : import.meta.url;
const { chromium } = createRequire(base)("playwright");
const url = process.env.BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  context.setDefaultTimeout(9000);
  const page = await context.newPage();
  await page.goto(url);
  await page.getByRole("button", { name: /新しいメモ/ }).first().click();
  await page.waitForURL(/\/memos\//);
  await page.keyboard.press("Control+Shift+1");
  const saved = page.locator(".entry-column--sentence .outline__item[data-outline-id]");
  const pending = page.locator(".entry-column--sentence .outline__edit--pending");
  const editor = page.locator(".entry-column--sentence .outline__edit:not(.outline__edit--pending)");
  const item = text => saved.filter({ has: page.locator(".outline__content", { hasText: text }) }).first();
  const contents = () => saved.evaluateAll(items => items.map(el =>
    el.querySelector("textarea")?.value ?? el.querySelector(".outline__content")?.textContent ?? ""));
  const add = async text => { await pending.fill(text); await pending.press("Enter"); await item(text).waitFor({ state: "visible" }); };
  await add("親");
  await add("既存の子");
  const parentId = await item("親").getAttribute("data-outline-id");
  await item("既存の子").focus();
  await page.keyboard.press("Tab");
  await page.waitForFunction(id => !!document.querySelector(`[data-outline-parent-id="${id}"]`), parentId);
  assert.equal(await item("既存の子").getAttribute("data-outline-parent-id"), parentId);
  await item("親").focus();

  // Ctrl+Alt+Up closes; Ctrl+Alt+Down opens. Repeating either direction is idempotent.
  await page.keyboard.press("Control+Alt+ArrowUp");
  await item("親").waitFor();
  assert.equal(await item("親").getAttribute("aria-expanded"), "false", "Up collapses");
  assert.equal(await item("既存の子").count(), 0, "collapsed child is hidden");
  await page.keyboard.press("Control+Alt+ArrowUp");
  assert.equal(await item("親").getAttribute("aria-expanded"), "false", "Up is not a toggle");
  await page.keyboard.press("Control+Alt+ArrowDown");
  await item("既存の子").waitFor();
  assert.equal(await item("親").getAttribute("aria-expanded"), "true", "Down expands");
  await page.keyboard.press("Control+Alt+ArrowDown");
  assert.equal(await item("親").getAttribute("aria-expanded"), "true", "Down is not a toggle");

  // Selected parent Enter inserts a first CHILD, preserving existing child ID.
  const originalChildId = await item("既存の子").getAttribute("data-outline-id");
  await item("親").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll(".entry-column--sentence .outline__item[data-outline-id]").length === 3);
  await editor.waitFor();
  assert.equal(await editor.inputValue(), "");
  await editor.fill("新3.1");
  await item("親").focus();
  await item("新3.1").waitFor({ state: "visible" });
  assert.deepEqual(await contents(), ["親", "新3.1", "既存の子"]);
  assert.equal(await item("新3.1").getAttribute("data-outline-parent-id"), parentId);
  assert.equal(await item("既存の子").getAttribute("data-outline-id"), originalChildId);

  // The numbering itself is derived from sibling order; no IDs or row content are rewritten.
  await page.getByRole("button", { name: "階層番号で表示" }).click();
  await page.waitForFunction(() => [...document.querySelectorAll(".entry-column--sentence .outline__marker")]
    .some(el => el.textContent.trim() === "1.1"));
  assert.equal((await item("新3.1").locator(".outline__marker").first().textContent())?.trim(), "1.1");
  assert.equal((await item("既存の子").locator(".outline__marker").first().textContent())?.trim(), "1.2");

  // Marker spacing comes from its own row's text anchor; no global width.
  const spacing = row => row.evaluate(el => {
    const label = el.querySelector(".outline__marker").getBoundingClientRect();
    const body = (el.querySelector(".outline__content") ?? el.querySelector(".outline__edit")).getBoundingClientRect();
    return { gap: body.left - label.right, textLeft: body.left, markerLeft: label.left,
      markerWidth: label.width, bodyWidth: body.width };
  });
  const nearFour = (value, message) => assert.ok(Math.abs(value - 4) <= 1, message + ": " + value);
  const rootDesktop = await spacing(item("親"));
  const childDesktop = await spacing(item("既存の子"));
  nearFour(rootDesktop.gap, "root gap stays 4px");
  nearFour(childDesktop.gap, "child gap stays 4px");
  assert.ok(childDesktop.textLeft > rootDesktop.textLeft, "hierarchy still indents text");

  // Switching bullets and numbers must not shift the text starting point.
  await page.getByRole("button", { name: "ビュレットで表示" }).click();
  const bulletDesktop = await spacing(item("既存の子"));
  assert.ok(Math.abs(childDesktop.textLeft - bulletDesktop.textLeft) <= 1,
    "number / bullet switch cannot shift the content");
  await page.getByRole("button", { name: "階層番号で表示" }).click();

  // A collapsed parent Enter opens its children and inserts ahead of 1.1.
  await item("親").focus();
  await page.keyboard.press("Control+Alt+ArrowUp");
  assert.equal(await item("親").getAttribute("aria-expanded"), "false");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll(".entry-column--sentence .outline__item[data-outline-id]").length === 4);
  assert.equal(await item("親").getAttribute("aria-expanded"), "true", "Enter auto-expands");
  await editor.waitFor();
  assert.equal(await editor.evaluate(el => document.activeElement === el), true, "focus moves to first child");
  await editor.fill("折り畳みから作成");
  await item("親").focus();
  await item("折り畳みから作成").waitFor();
  assert.deepEqual(await contents(), ["親", "折り畳みから作成", "新3.1", "既存の子"]);

  // Arrow folding from inside the actual editor preserves its focus and text.
  const activeParent = page.locator(`[data-outline-id="${parentId}"]`);
  await item("親").locator(".outline__content").click();
  await editor.waitFor();
  const beforeValue = await editor.inputValue();
  await editor.press("Control+Alt+ArrowUp");
  assert.equal(await activeParent.getAttribute("aria-expanded"), "false");
  assert.equal(await editor.evaluate(el => document.activeElement === el), true);
  await editor.press("Control+Alt+ArrowDown");
  assert.equal(await activeParent.getAttribute("aria-expanded"), "true");
  assert.equal(await editor.inputValue(), beforeValue);
  await editor.press("Escape");

  // Leading Enter retains the preexisting rule even for a parent with children.
  await item("親").locator(".outline__content").click();
  await editor.waitFor();
  await editor.press("Home");
  await editor.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll(".entry-column--sentence .outline__item[data-outline-id]").length === 5);
  const first = saved.first();
  assert.equal(await first.getAttribute("data-outline-parent-id"), "", "leading Enter makes a root sibling above");
  assert.equal(await item("親").getAttribute("data-outline-id"), parentId, "parent ID remains stable");

  // Number/bullet baseline stays at the first text line across long wrapped content.
  await item("既存の子").locator(".outline__content").click();
  await editor.waitFor();
  const long = "非常に長い文章の折り返しでも番号が最初の行に揃うことを確認する。".repeat(7);
  await editor.fill(long);
  await item("親").focus();
  await item("非常に長い文章").waitFor();
  const geometry = async () => item("非常に長い文章").evaluate(el => {
    const marker = el.querySelector(".outline__marker");
    const text = el.querySelector(".outline__content");
    const a = marker.getBoundingClientRect();
    const b = text.getBoundingClientRect();
    // 2026-12-21から、番号は1行目の文字のベースラインにそろえる(文字サイズが違うので上端はそろわない)
    const line = document.createRange(); line.selectNodeContents(text);
    const firstLine = line.getClientRects()[0];
    return { lineTop:firstLine.top, lineBottom:firstLine.bottom, markerBottom:a.bottom, markerTop:a.top, textTop:b.top, markerHeight:a.height, textHeight:b.height,
      markerLeft:a.left, markerRight:a.right, textLeft:b.left, textWidth:b.width,
      rowWidth:el.getBoundingClientRect().width, rowScrollWidth:el.scrollWidth,
      viewportWidth:window.innerWidth, textWhiteSpace:getComputedStyle(text).whiteSpace,
      textFlex:getComputedStyle(text).flex,
      markerSelf:getComputedStyle(marker).alignSelf, textSelf:getComputedStyle(text).alignSelf };
  });
  const onFirstLine = (g, label) => {
    assert.ok(g.markerTop >= g.lineTop - 1 && g.markerBottom <= g.lineBottom + 1, `${label} marker sits on the first line ${JSON.stringify(g)}`);
    assert.deepEqual([g.markerSelf, g.textSelf].map(v => v.replace("first ", "")), ["baseline", "baseline"], `${label} shares the first baseline`);
  };
  const desktop = await geometry();
  assert.ok(desktop.textHeight > 45, "long text must actually wrap on desktop");
  onFirstLine(desktop, "desktop");

  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await geometry();
  console.log("NUMBER_GEOMETRY", JSON.stringify({ desktop, mobile }));
  assert.ok(mobile.textHeight > 70, "long text wraps on mobile");
  onFirstLine(mobile, "mobile");
  // 押せる範囲は番号の箱でなく、折りたたみボタンの::beforeが受け持つ。
  const target = await item("親").locator(".outline__marker--toggle").first().evaluate(el => {
    const s = getComputedStyle(el, "::before"); return { width:parseFloat(s.width), height:parseFloat(s.height) };
  });
  assert.ok(target.width >= 44 && target.height >= 44, "mobile fold target retains 44px " + JSON.stringify(target));
  const rootMobile = await spacing(item("親"));
  const childMobile = await spacing(item("非常に長い文章"));
  nearFour(rootMobile.gap, "mobile parent gap stays 4px");
  nearFour(childMobile.gap, "mobile child gap stays 4px");
  assert.ok(childMobile.textLeft > rootMobile.textLeft, "mobile hierarchy still indents text");

  await page.reload();
  await item("親").waitFor();
  assert.deepEqual((await contents()).filter(Boolean), ["親", "折り畳みから作成", "新3.1", long],
    "nested order and content persist after reload");

  // A third-level item must retain exactly the same marker-to-text distance.
  await page.setViewportSize({width:1366,height:768});
  const beforeDepth = await spacing(item("非常に長い文章"));
  await item("非常に長い文章").focus();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => [...document.querySelectorAll(".entry-column--sentence .outline__item[data-outline-id]")]
    .some(row => row.getAttribute("aria-level") === "3"));
  const grandchild = await spacing(item("非常に長い文章"));
  nearFour(grandchild.gap, "grandchild gap stays 4px");
  const step = await page.locator(".entry-column--sentence .outline").evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue("--outline-indent-step")));
  assert.ok(step >= 12, "one indent is clearly visible " + step);
  assert.ok(Math.abs(grandchild.textLeft - beforeDepth.textLeft - step) <= 1,
    "deepening one level moves text by just one indent, never a label width");
  await page.setViewportSize({width:320,height:640});
  nearFour((await spacing(item("非常に長い文章"))).gap,"320px grandchild gap stays 4px");
  const mobileToggle = await item("親").locator(".outline__marker--toggle").first().boundingBox();
  assert.ok(mobileToggle && mobileToggle.width >= 44, "mobile fold target stays 44px or wider");
  console.log("OK first child Enter, folding, hierarchy numbers and measured constant 4px marker-to-text gap (desktop/320px mobile)");
  await context.close();
} finally {
  await browser.close();
}

// Browser acceptance for the Markdown reference, using a fresh isolated context.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: "ja-JP" });
  const page = await context.newPage();
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");

  const guide = page.getByRole("dialog", { name: "Markdown記法", exact: true });
  const help = page.getByRole("dialog", { name: "キーボード操作", exact: true });
  const palette = page.getByRole("dialog", { name: "何をする？", exact: true });
  await page.keyboard.press("Control+Alt+m");
  await guide.waitFor({ state: "visible" });
  assert.equal(await guide.locator(".markdown-reference__row").count(), 14);
  assert.equal(await guide.locator(".markdown-reference__source").filter({ hasText: "**重要**" }).count(), 1);
  assert.equal(await guide.locator(".markdown-reference__preview strong").textContent(), "重要");
  assert.equal(await guide.locator(".markdown-reference__preview table").count(), 1);
  assert.equal(await guide.locator(".markdown-reference__preview blockquote").count(), 1);
  assert.equal(await guide.locator(".markdown-reference__preview input[type=checkbox]:disabled").count(), 2);
  await page.keyboard.press("Control+Alt+m");
  await guide.waitFor({ state: "hidden" });

  // The normal shortcut help also exposes the reference, and existing shortcuts still work.
  await page.keyboard.press("Control+Slash");
  await help.waitFor({ state: "visible" });
  await help.getByRole("button", { name: "Markdown記法", exact: true }).click();
  await guide.waitFor({ state: "visible" });
  await guide.getByRole("button", { name: "キーボード操作", exact: true }).click();
  await help.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await help.waitFor({ state: "hidden" });

  // Searchable from the existing command palette, using the abbreviation "MD".
  await page.keyboard.press("Control+k");
  await palette.getByRole("searchbox", { name: "操作を検索" }).fill("MD");
  await palette.getByRole("button", { name: /Markdown記法を見る/ }).click();
  await guide.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });

  // The editor retains the caller's focus and data when switching help views.
  await page.getByRole("button", { name: /新しいメモ/ }).first().click();
  await page.waitForURL(/\/memos\//);
  const title = page.locator(".memo-title-input");
  await title.fill("Markdownの確認");
  await title.focus();
  await page.keyboard.press("Control+Alt+m");
  await guide.waitFor({ state: "visible" });
  await guide.getByRole("button", { name: "キーボード操作", exact: true }).click();
  await help.waitFor({ state: "visible" });
  await help.getByRole("button", { name: "Markdown記法", exact: true }).click();
  await guide.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("memo-title-input"));
  assert.equal(await title.inputValue(), "Markdownの確認");

  // Narrow viewport: touch-accessible through the existing ellipsis menu.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "メモの操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "ショートカット", exact: true }).click();
  await help.getByRole("button", { name: "Markdown記法", exact: true }).click();
  await guide.waitFor({ state: "visible" });
  const layout = await guide.locator(".markdown-reference").evaluate(el => ({
    width: el.clientWidth, scrollWidth: el.scrollWidth,
    height: el.clientHeight, scrollHeight: el.scrollHeight,
  }));
  assert.ok(layout.scrollWidth <= layout.width + 2, JSON.stringify(layout));
  assert.ok(layout.scrollHeight > layout.height, JSON.stringify(layout));
  await guide.locator(".markdown-reference__row").last().scrollIntoViewIfNeeded();
  await guide.getByRole("button", { name: "閉じる", exact: true }).click();
  await guide.waitFor({ state: "hidden" });
  await context.close();
  console.log("OK Markdown: shortcut, help, palette, rendering, focus, and mobile layout");
} finally {
  await browser.close();
}

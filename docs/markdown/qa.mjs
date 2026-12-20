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
  // Wait for the React UI and its global shortcut listener before sending key events.
  await page.getByRole("button", { name: /操作を検索する/ }).first().click();
  await palette.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await palette.waitFor({ state: "hidden" });
  await page.keyboard.press("Control+Alt+m");
  await guide.waitFor({ state: "visible" });
  assert.equal(await guide.locator(".markdown-reference__row").count(), 14);
  assert.equal(await guide.locator(".markdown-reference__source").filter({ hasText: "**重要**" }).count(), 1);
  assert.equal(await guide.locator(".markdown-reference__preview strong").textContent(), "重要");
  assert.equal(await guide.locator(".markdown-reference__outline-preview .outline__markdown-heading").count(), 3);
  assert.equal(await guide.locator(".markdown-reference__preview table").count(), 1);
  assert.equal(await guide.locator(".markdown-reference__preview blockquote").count(), 1);
  assert.equal(await guide.locator(".markdown-reference__preview input[type=checkbox]:disabled").count(), 2);
  await page.keyboard.press("Control+Alt+m");
  await guide.waitFor({ state: "hidden" });

  // The list header menu opens Markdown directly and closes itself.
  await page.getByLabel("一覧のツールを開く").click();
  await page.locator(".memo-tools-menu").getByRole("button", { name: "Markdown記法", exact: true }).click();
  await guide.waitFor({ state: "visible" });
  assert.equal(await page.locator(".memo-tools-menu[open]").count(), 0);
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("memo-tools-menu__trigger"));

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

  // The editor header menu opens Markdown directly and closes itself.
  await page.getByRole("button", { name: "メモの操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "Markdown記法", exact: true }).click();
  await guide.waitFor({ state: "visible" });
  await page.getByRole("menu", { name: "メモの操作", exact: true }).waitFor({ state: "hidden" });
  await guide.getByRole("button", { name: "閉じる", exact: true }).click();
  await guide.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("memo-actions__trigger"));

  // New outline heading marks are purely visual; existing row IDs, hierarchy and numbering must not change.
  const rows = page.locator(".outline__tree [data-outline-id]");
  const rowFor = text => rows.filter({ has: page.locator(".outline__content", { hasText: text }) }).first();
  const pending = page.locator(".entry-column--sentence .outline__edit--pending");
  for (const text of ["大見出しテスト", "中見出しテスト", "小見出しテスト", "#タグテスト"]) {
    await page.keyboard.press("Control+Shift+1");
    await pending.waitFor({ state: "visible" });
    await pending.fill(text);
    await pending.press("Enter");
    await rowFor(text).waitFor({ state: "visible" });
  }
  await rowFor("中見出しテスト").focus();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => [...document.querySelectorAll(".outline__tree [data-outline-id]")].some(el =>
    el.getAttribute("aria-level") === "2" && el.querySelector(".outline__content")?.textContent === "中見出しテスト"));
  const hierarchy = () => rows.evaluateAll(elements => elements.map(el => ({
    id: el.getAttribute("data-outline-id"), parent: el.getAttribute("data-outline-parent-id"),
    depth: el.getAttribute("aria-level"), order: el.getAttribute("data-outline-sort-order"),
    number: el.querySelector(".outline__marker")?.textContent.trim(),
  })));
  const before = await hierarchy();
  const sizes = [];
  for (const [level, text] of [[1, "大見出しテスト"], [2, "中見出しテスト"], [3, "小見出しテスト"]]) {
    const row = rowFor(text);
    const id = await row.getAttribute("data-outline-id");
    await row.focus();
    await page.keyboard.press("F2");
    const edit = page.getByRole("textbox", { name: "アウトラインの本文を編集", exact: true });
    await edit.fill("#".repeat(level) + " " + text);
    await title.focus();
    const heading = page.locator(`[data-outline-id="${id}"] .outline__markdown-heading[data-level="${level}"]`);
    await heading.waitFor({ state: "visible" });
    assert.equal(await heading.textContent(), text);
    sizes.push(await heading.evaluate(el => parseFloat(getComputedStyle(el).fontSize)));
  }
  assert.ok(sizes[0] > sizes[1] && sizes[1] > sizes[2], JSON.stringify(sizes));
  assert.ok(sizes[2] > await rowFor("#タグテスト").locator(".outline__content").evaluate(el => parseFloat(getComputedStyle(el).fontSize)));
  assert.equal(await rowFor("#タグテスト").locator(".outline__markdown-heading").count(), 0);
  assert.deepEqual(await hierarchy(), before);
  await page.reload();
  await rowFor("大見出しテスト").waitFor({ state: "visible" });
  assert.deepEqual(await hierarchy(), before);
  assert.equal(await rows.locator(".outline__markdown-heading").count(), 3);
  await rowFor("大見出しテスト").focus();
  await page.keyboard.press("F2");
  const sourceEditor = page.getByRole("textbox", { name: "アウトラインの本文を編集", exact: true });
  assert.equal(await sourceEditor.inputValue(), "# 大見出しテスト");
  await title.focus();
  await rowFor("大見出しテスト").waitFor({ state: "visible" });

  // The clean/read-only outline uses the same heading styling.
  await page.getByRole("button", { name: "清書にする", exact: true }).click();
  await page.locator(".seisho-paper .outline__markdown-heading[data-level='1']").waitFor({ state: "visible" });
  assert.equal(await page.locator(".seisho-paper .outline__markdown-heading").count(), 3);
  await page.getByRole("button", { name: "書き口へ戻る", exact: true }).click();
  await rowFor("大見出しテスト").waitFor({ state: "visible" });

  // Narrow viewport: touch-accessible through the existing ellipsis menu.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "メモの操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "Markdown記法", exact: true }).click();
  await guide.waitFor({ state: "visible" });
  await page.getByRole("menu", { name: "メモの操作", exact: true }).waitFor({ state: "hidden" });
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
  console.log("OK Markdown: shortcut, direct header menus, help, palette, rendering, focus, outline headings, hierarchy, and mobile layout");
} finally {
  await browser.close();
}

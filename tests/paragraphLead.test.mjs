import test from "node:test";
import assert from "node:assert/strict";
import { splitParagraphLead, paragraphFirstLine } from "../src/lib/paragraphLead.js";

test("最初の一文と続きを、文字を落とさずに分ける", () => {
  const source = "題は後で決める。先に書く。\n\n次の段落。";
  const split = splitParagraphLead(source);
  assert.deepEqual(split, { lead: "題は後で決める。", rest: "先に書く。\n\n次の段落。" });
  assert.equal(split.lead + split.rest, source);
});
test("かぎ括弧の中の句点では切らず、閉じ括弧や重なった記号は一文に含める", () => {
  assert.equal(splitParagraphLead("「書く。直す。」と決めた。次へ。").lead, "「書く。直す。」と決めた。");
  assert.equal(splitParagraphLead("本当に！？次へ。").lead, "本当に！？");
});
test("1行目が一文だけなら分けない", () => {
  for (const source of ["", "短い段落。", "句点がない", "一文だけ。\n次の行。", "一文だけ。\n\n次の段落。"]) assert.equal(splitParagraphLead(source), null, source);
});
test("Markdownの意味が変わりうる段落は分けない", () => {
  for (const source of ["# 題。続き。", "- 項目。続き。", "1. 項目。続き。", "> 引用。続き。", "**強い。続き。**", "[題。続き](https://example.com)",
    "題。続き。\n---", "題。続き。\n===", "列。|値。\n--|--", "前。# 後", "前。- 後", "    コード。続き。"]) assert.equal(splitParagraphLead(source), null, source);
});
test("折りたたみの1行はMarkdownの記号を外す", () => {
  assert.equal(paragraphFirstLine("\n## 題 **強調**\n本文"), "題 強調");
  assert.equal(paragraphFirstLine("- [ ] [資料](https://example.com)を読む"), "資料を読む");
  assert.equal(paragraphFirstLine("---"), "---");
  assert.equal(paragraphFirstLine("2 * 3 * 4"), "2 * 3 * 4");
});

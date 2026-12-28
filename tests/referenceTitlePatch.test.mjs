import test from "node:test";
import assert from "node:assert/strict";
import { acceptsAutoTitle, resolveReferenceTitlePatch } from "../src/lib/referenceTitlePatch.js";

const auto = { kind: "word", content: "自動の題名", heading: "", link_url: "https://example.com/a" };
const manual = { ...auto, content: "自分の題名", heading: "自分の題名" };

test("自分で付けた題名を見せ、自動では取りに行かない", () => {
  assert.deepEqual(resolveReferenceTitlePatch(auto, { heading: " 自分の題名 " }), { content: "自分の題名" });
  assert.deepEqual(resolveReferenceTitlePatch(auto, { heading: "題", link_url: "https://example.org/" }), { content: "題" });
});

test("URLを変えても、自分で付けた題名は残す。自動の題名は取り直す", () => {
  assert.deepEqual(resolveReferenceTitlePatch(manual, { link_url: "https://example.org/b" }), {});
  assert.deepEqual(resolveReferenceTitlePatch(auto, { link_url: "https://example.org/b" }), { content: "example.org", fetchUrl: "https://example.org/b" });
});

test("題名を消すと自動に戻る。もともと自動なら、いまの題名を残して取り直す", () => {
  assert.deepEqual(resolveReferenceTitlePatch(manual, { heading: "" }), { content: "example.com", fetchUrl: "https://example.com/a" });
  assert.deepEqual(resolveReferenceTitlePatch(auto, { heading: "" }), { fetchUrl: "https://example.com/a" });
});

test("備考やタグだけの変更では、題名に触れない", () => {
  assert.deepEqual(resolveReferenceTitlePatch(manual, { note: "備考", tag: "タグ" }), {});
});

test("遅れて届いた自動の題名は、自分の題名とURLを変えた行には書かない", () => {
  assert.equal(acceptsAutoTitle(auto, "https://example.com/a"), true);
  assert.equal(acceptsAutoTitle(manual, "https://example.com/a"), false);
  assert.equal(acceptsAutoTitle({ ...auto, link_url: "https://example.com/b" }, "https://example.com/a"), false);
  assert.equal(acceptsAutoTitle({ ...auto, kind: "sentence" }, "https://example.com/a"), false);
});

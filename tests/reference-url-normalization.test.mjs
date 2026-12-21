import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLinkUrlForSave, getReferenceUrlKey } from "../src/types/memo.ts";

test("ChatGPTのutm_sourceだけ除去する", () => {
  assert.equal(normalizeLinkUrlForSave("https://example.com/article?utm_source=chatgpt.com"), "https://example.com/article");
  assert.equal(normalizeLinkUrlForSave("example.com/article?utm_source=chatgpt.com#section"), "https://example.com/article#section");
  assert.equal(normalizeLinkUrlForSave("https://example.com/article?id=123&utm_source=chatgpt.com&lang=ja#part"), "https://example.com/article?id=123&lang=ja#part");
  assert.equal(normalizeLinkUrlForSave("https://example.com/article?utm_source=chatgpt.com&utm_source=partner&utm_source=chatgpt.com"), "https://example.com/article?utm_source=partner");
});

test("ほかのパラメータとエンコード、順序、hashを維持する", () => {
  const clean = "https://example.com/article?q=a%20b&sig=~%2f&x=1&x=2&utm_source=partner&utm_medium=social#part";
  assert.equal(normalizeLinkUrlForSave(clean), clean);
  assert.equal(normalizeLinkUrlForSave(clean.replace("&sig=", "&utm_source=chatgpt.com&sig=")), clean);
  assert.equal(normalizeLinkUrlForSave("https://example.com/?next=utm_source%3Dchatgpt.com"), "https://example.com/?next=utm_source%3Dchatgpt.com");
  assert.equal(normalizeLinkUrlForSave("https://example.com/?utm_source=chatgpt.com.example"), "https://example.com/?utm_source=chatgpt.com.example");
  assert.equal(normalizeLinkUrlForSave("https://example.com/#utm_source=chatgpt.com"), "https://example.com/#utm_source=chatgpt.com");
});

test("既存の重複判定は維持する", () => {
  assert.equal(getReferenceUrlKey("https://example.com/article?utm_source=chatgpt.com&id=123"), getReferenceUrlKey("https://example.com/article?id=123"));
  assert.equal(getReferenceUrlKey("https://example.com/article?utm_source=partner&id=123#part"), getReferenceUrlKey("https://example.com/article?id=123"));
});

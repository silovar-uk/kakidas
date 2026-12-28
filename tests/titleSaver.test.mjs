import test from "node:test";
import assert from "node:assert/strict";
import { createTitleSaver } from "../src/lib/titleSaver.js";

function store() {
  const writes = [];
  return { writes, write: (title) => new Promise((resolve, reject) => writes.push({ title, resolve, reject })) };
}

test("保存中に元の題名へ戻しても、戻した題名を保存する", async () => {
  const saver = createTitleSaver("元"), { writes, write } = store();
  const first = saver.save("元X", write), second = saver.save("元", write);
  assert.deepEqual(writes.map((w) => w.title), ["元X", "元"]);
  writes[0].resolve(); await first;
  assert.equal(saver.accept("元X"), false, "途中の題名は画面に出さない");
  writes[1].resolve(); await second;
  assert.equal(saver.accept("元"), true);
});

test("同じ題名は二度書かず、先の保存が済むのを待つ", async () => {
  const saver = createTitleSaver("A"), { writes, write } = store();
  await saver.save("A", write);
  assert.equal(writes.length, 0);
  void saver.save("B", write);
  let done = false;
  const waiting = saver.save("B", write).then(() => { done = true; });
  await Promise.resolve();
  assert.equal(writes.length, 1); assert.equal(done, false);
  writes[0].resolve(); await waiting;
});

test("失敗した題名は、もう一度保存できる", async () => {
  const saver = createTitleSaver("A"), { writes, write } = store();
  const failed = saver.save("B", write);
  writes[0].reject(new Error("x"));
  await assert.rejects(failed);
  void saver.save("B", write);
  assert.equal(writes.length, 2);
  writes[1].resolve();
});

test("ほかの場所で変わった題名は受け取る", () => {
  const saver = createTitleSaver("A");
  assert.equal(saver.accept("クラウドの題名"), true);
});

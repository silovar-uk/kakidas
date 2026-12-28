import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/link-preview.js";
import { cleanYouTubePageTitle, fetchYouTubeTitle, getYouTubeCanonicalUrl } from "../api/_youtube.js";

const WATCH = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

function mockFetch(t, reply) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(String(url));
    return reply();
  });
  return calls;
}

test("YouTubeの動画URLは、形が違っても同じ動画として扱う", () => {
  for (const url of [
    WATCH,
    "https://youtu.be/jNQXAC9IVRw?si=abc&t=12",
    "https://m.youtube.com/watch?app=desktop&v=jNQXAC9IVRw&t=3s",
    "https://music.youtube.com/watch?v=jNQXAC9IVRw&list=RDAMVMjNQXAC9IVRw",
    "https://www.youtube.com/shorts/jNQXAC9IVRw?feature=share",
    "https://www.youtube.com/live/jNQXAC9IVRw",
    "https://www.youtube-nocookie.com/embed/jNQXAC9IVRw",
  ]) assert.equal(getYouTubeCanonicalUrl(url), WATCH, url);
  assert.equal(
    getYouTubeCanonicalUrl("https://www.youtube.com/playlist?list=PL1234567890abc"),
    "https://www.youtube.com/playlist?list=PL1234567890abc",
  );
});

test("動画でないページと、似た名前の別サイトは対象にしない", () => {
  for (const url of [
    "https://www.youtube.com/@urawareds",
    "https://www.youtube.com/results?search_query=a",
    "https://youtube.com.example.jp/watch?v=jNQXAC9IVRw",
    "https://notyoutube.com/watch?v=jNQXAC9IVRw",
    "https://youtu.be/",
    "ftp://youtu.be/jNQXAC9IVRw",
    "not a url",
  ]) assert.equal(getYouTubeCanonicalUrl(url), null, url);
});

test("サイト名だけの題名は捨て、動画名の後ろのサイト名は外す", () => {
  assert.equal(cleanYouTubePageTitle("- YouTube"), "");
  assert.equal(cleanYouTubePageTitle("YouTube"), "");
  assert.equal(cleanYouTubePageTitle("試合ハイライト - YouTube"), "試合ハイライト");
  assert.equal(cleanYouTubePageTitle("YouTube運用の基本"), "YouTube運用の基本");
});

test("oEmbedの失敗・不正な応答は空文字にする", async (t) => {
  mockFetch(t, () => new Response("Unauthorized", { status: 401 }));
  assert.equal(await fetchYouTubeTitle(WATCH), "");
  t.mock.restoreAll();
  mockFetch(t, () => { throw new Error("network"); });
  assert.equal(await fetchYouTubeTitle(WATCH), "");
  t.mock.restoreAll();
  mockFetch(t, () => new Response("<html>"));
  assert.equal(await fetchYouTubeTitle(WATCH), "");
});

test("動画を置くと、oEmbedの題名を返す", async (t) => {
  const calls = mockFetch(t, () => Response.json({ title: " Don't  Stop｜浦和 " }));
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await handler({ method: "GET", query: { url: "https://youtu.be/jNQXAC9IVRw?si=x" } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.title, "Don't Stop｜浦和");
  assert.deepEqual(calls, [`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(WATCH)}`]);
  assert.match(res.headers["Cache-Control"], /s-maxage/);
});

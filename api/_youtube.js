// YouTubeは、サーバーからの取得には題名のないページ(「- YouTube」)を返すことがある。
// 動画と再生リストの題名は、公式のoEmbedから取る。
const VIDEO_ID = /^[\w-]{11}$/;
const LIST_ID = /^[\w-]{10,}$/;
const VIDEO_PATH = /^\/(?:shorts|live|embed|v)\/([^/]+)/;

/** 動画・再生リストなら共有用の正規URL、それ以外(チャンネル・検索・他サイト)は null。 */
export function getYouTubeCanonicalUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase().replace(/^(?:www|m|music)\./, "");
  let videoId = "";
  if (host === "youtu.be") {
    videoId = url.pathname.split("/")[1] || "";
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    videoId = url.pathname.replace(/\/+$/, "") === "/watch"
      ? url.searchParams.get("v") || ""
      : url.pathname.match(VIDEO_PATH)?.[1] || "";
  } else {
    return null;
  }

  if (VIDEO_ID.test(videoId)) return `https://www.youtube.com/watch?v=${videoId}`;

  const listId = url.searchParams.get("list") || "";
  if (LIST_ID.test(listId)) return `https://www.youtube.com/playlist?list=${listId}`;
  return null;
}

/** 題名を取れなければ空文字。非公開・削除済みの動画もここに入る。 */
export async function fetchYouTubeTitle(canonicalUrl, { timeoutMs = 4_000 } = {}) {
  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl)}`,
      { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } },
    );
    if (!response.ok) return "";
    const payload = await response.json();
    return typeof payload?.title === "string" ? payload.title.replace(/\s+/g, " ").trim() : "";
  } catch {
    return "";
  }
}

/** YouTubeのページの題名から、サイト名だけのものを捨て、末尾の「 - YouTube」を外す。 */
export function cleanYouTubePageTitle(title) {
  return title.replace(/(?:^|\s+)-\s*YouTube$/i, "").replace(/^YouTube$/i, "").trim();
}

export function isYouTubeUrl(rawUrl) {
  try {
    return /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

import { getLinkHostname, normalizeLinkUrlForSave } from "../types/memo.ts";

/**
 * 参考URLの題名の決まり。
 * content はいま見せる題名、heading は「自分で付けた題名」。heading があるあいだ、自動の題名では上書きしない。
 */

/** 取りに行っていた題名を、いまの行に書いてよいか。 */
export function acceptsAutoTitle(row, fetchedUrl) {
  if (row.kind !== "word" || row.heading.trim()) return false;
  try {
    return normalizeLinkUrlForSave(row.link_url) === normalizeLinkUrlForSave(fetchedUrl);
  } catch {
    return false;
  }
}

/** 題名・URLの変更に合わせて、見せる題名と、題名を取りに行くURLを決める。 */
export function resolveReferenceTitlePatch(row, patch) {
  const heading = (patch.heading ?? row?.heading ?? "").trim();
  if (patch.heading !== undefined && heading) return { content: heading };

  const nextUrl = patch.link_url?.trim() ?? "";
  if (nextUrl) {
    return heading ? {} : { content: getLinkHostname(nextUrl) || nextUrl, fetchUrl: nextUrl };
  }
  if (patch.heading === undefined || !row?.link_url.trim()) return {};

  // 自分で付けた題名を消したら、取れるまでドメインを出す。もともと自動なら、いまの題名を残して取り直す。
  return row.heading.trim()
    ? { content: getLinkHostname(row.link_url) || row.link_url, fetchUrl: row.link_url }
    : { fetchUrl: row.link_url };
}

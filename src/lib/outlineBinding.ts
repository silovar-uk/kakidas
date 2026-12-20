import type { EntryRow } from "../types/memo";
import { splitOutlineHeading, stripOutlineEmphasis } from "./outlineEmphasis.js";

/** 見出しに使う表示文。アウトライン内のMarkdown記号は表示に出さない。 */
export function outlineHeadingText(content: string): string {
  const { heading, rest } = splitOutlineHeading(content);
  return stripOutlineEmphasis(heading + rest).trim();
}

/** 明示IDを最優先。旧レコードだけ、同じメモで一意の見出し一致を維持する。 */
export function getOutlineBindings(entries: EntryRow[]) {
  const live = entries.filter(entry => entry.deleted_at === null);
  const rowById = new Map<string, EntryRow>();
  const rowByText = new Map<string, EntryRow | null>();
  const keyOf = (memoId: string, text: string) => JSON.stringify([memoId,text.trim()]);
  for (const entry of live) {
    if (entry.kind !== "sentence") continue;
    rowById.set(entry.id, entry);
    const key = keyOf(entry.memo_id,entry.content);
    rowByText.set(key, rowByText.has(key) ? null : entry);
  }
  const rowByParagraphId = new Map<string, EntryRow>();
  const paragraphsByRowId = new Map<string, EntryRow[]>();
  for (const paragraph of live) {
    if (paragraph.kind !== "paragraph") continue;
    // 空文字は明示的な解除。削除済み/異メモのIDを文章一致で別の行へ結び直さない。
    const row = paragraph.outline_row_id != null
      ? rowById.get(paragraph.outline_row_id)
      : paragraph.heading.trim() ? rowByText.get(keyOf(paragraph.memo_id,paragraph.heading)) : null;
    if (!row || row.memo_id !== paragraph.memo_id) continue;
    rowByParagraphId.set(paragraph.id,row);
    paragraphsByRowId.set(row.id,[...(paragraphsByRowId.get(row.id) ?? []),paragraph]);
  }
  return { rowByParagraphId, paragraphsByRowId };
}

export type OutlineBindings = ReturnType<typeof getOutlineBindings>;

import { useEffect, useRef, useState } from "react";
import type { EntryRow, EntryTreeNode } from "../types/memo";
import { outlineHeadingText } from "../lib/outlineBinding";

type Props = {
  paragraph: EntryRow; rows: EntryTreeNode[]; currentRowId?: string;
  onClose: () => void; onSave: (rowId: string) => Promise<void>;
};

/** 既存段落を、番号ではなくIDによって選んだアウトラインへ結ぶ。 */
export function ParagraphLinkDialog({ paragraph, rows, currentRowId, onClose, onSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query,setQuery] = useState("");
  const [selected,setSelected] = useState(currentRowId ?? "");
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);
  const candidates = rows.filter(row => row.content.trim());
  const visible = candidates.filter(row => !query.trim() || (row.outline_number+" "+outlineHeadingText(row.content)).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const chosen = candidates.find(row => row.id === selected);
  const submit = async (rowId: string) => {
    if (saving) return;
    setSaving(true); setError("");
    try { await onSave(rowId); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : "紐づけを保存できませんでした。"); setSaving(false); }
  };
  return <dialog className="paragraph-link-dialog" ref={dialogRef} aria-labelledby="paragraph-link-title"
    onCancel={event => { event.preventDefault(); if(!saving)onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <div className="paragraph-link-dialog__body">
      <header><h2 id="paragraph-link-title">アウトラインに紐づける</h2><button type="button" aria-label="閉じる" disabled={saving} onClick={onClose}>×</button></header>
      <p className="paragraph-link-dialog__preview">本文：{paragraph.content.slice(0,80)}</p>
      <p className="paragraph-link-dialog__preview">選んだ項目が段落の見出しになります。項目を編集すると見出しも変わります。本文はそのままです。</p>
      <input type="search" aria-label="アウトラインを検索" placeholder="アウトラインを検索" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="paragraph-link-dialog__options" role="radiogroup" aria-label="紐づけ先">
        {visible.map(row => <label key={row.id} className="paragraph-link-dialog__option" data-selected={selected===row.id}
          style={{paddingInlineStart: 8 + Math.min(row.depth,4)*10}}>
          <input type="radio" name="outline-paragraph-binding" value={row.id} checked={selected===row.id} onChange={() => setSelected(row.id)} disabled={saving}/>
          <span className="paragraph-link-dialog__number">{row.outline_number || "•"}</span><span>{outlineHeadingText(row.content)}</span>
        </label>)}
        {visible.length === 0 ? <p>{candidates.length ? "一致する項目はありません。" : "アウトラインに文章を追加すると紐づけられます。"}</p> : null}
      </div>
      {chosen ? <p className="paragraph-link-dialog__preview">新しい見出し：{outlineHeadingText(chosen.content)}</p> : null}
      {error ? <p role="alert" className="error-message">{error}</p> : null}
      <footer>
        {currentRowId || paragraph.outline_row_id ? <button type="button" disabled={saving} onClick={() => void submit("")}>紐づけ解除</button> : null}
        <button type="button" disabled={saving} onClick={onClose}>キャンセル</button>
        <button type="button" className="paragraph-link-dialog__submit" disabled={!chosen || saving} onClick={() => void submit(selected)}>紐づける</button>
      </footer>
    </div>
  </dialog>;
}

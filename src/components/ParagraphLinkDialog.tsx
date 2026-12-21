import { useEffect, useRef, useState } from "react";
import type { EntryRow, EntryTreeNode } from "../types/memo";
import { outlineHeadingText, type OutlineBindings } from "../lib/outlineBinding";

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


type OutlineParagraphLinkProps = {
  row: EntryTreeNode;
  paragraphs: EntryRow[];
  bindings: OutlineBindings;
  onClose: () => void;
  onSave: (paragraphId: string, rowId: string) => Promise<void>;
  onWrite: () => void;
};

/** アウトライン側から既存段落を選ぶ。段落本文は維持し、見出しは既存の紐づけルールに従う。 */
export function OutlineParagraphLinkDialog({ row, paragraphs, bindings, onClose, onSave, onWrite }: OutlineParagraphLinkProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);
  const chosen = paragraphs.find(paragraph => paragraph.id === selected);
  const chosenRow = chosen ? bindings.rowByParagraphId.get(chosen.id) : undefined;
  const alreadyBound = chosenRow?.id === row.id;
  const candidates = [...paragraphs].sort((a, b) => {
    const boundHere = (p: EntryRow) => Number(bindings.rowByParagraphId.get(p.id)?.id === row.id);
    return boundHere(b) - boundHere(a) || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
  });
  const term = query.trim().toLocaleLowerCase();
  const visible = candidates.filter(paragraph => {
    const bound = bindings.rowByParagraphId.get(paragraph.id);
    return !term || [paragraph.heading, paragraph.content, bound?.content ?? ""].join(" ").toLocaleLowerCase().includes(term);
  });
  const submit = async (unlink = false) => {
    if (!chosen || saving || (unlink && !alreadyBound) || (!unlink && alreadyBound)) return;
    setSaving(true); setError("");
    try { await onSave(chosen.id, unlink ? "" : row.id); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : "紐づけを保存できませんでした。"); setSaving(false); }
  };
  const write = () => {
    if (saving) return;
    setError("");
    try { onWrite(); }
    catch (err) { setError(err instanceof Error ? err.message : "段落を書き始められませんでした。"); }
  };
  return <dialog className="paragraph-link-dialog" ref={dialogRef} aria-labelledby="outline-paragraph-link-title"
    onCancel={event => {event.preventDefault(); if (!saving) onClose();}}
    onClick={event => {if (event.target === event.currentTarget && !saving) onClose();}}>
    <div className="paragraph-link-dialog__body">
      <header><h2 id="outline-paragraph-link-title">段落と紐づける</h2><button type="button" aria-label="閉じる" disabled={saving} onClick={onClose}>×</button></header>
      <p className="paragraph-link-dialog__preview">見出し：{row.outline_number ? row.outline_number + " " : ""}{outlineHeadingText(row.content)}</p>
      <input type="search" aria-label="段落を検索" placeholder="段落を検索" value={query} onChange={event => setQuery(event.target.value)} disabled={saving}/>
      <div className="paragraph-link-dialog__options" role="radiogroup" aria-label="紐づける段落">
        {visible.map(paragraph => {
          const bound = bindings.rowByParagraphId.get(paragraph.id);
          const heading = bound ? outlineHeadingText(bound.content) : paragraph.heading.trim();
          const linkedHere = bound?.id === row.id;
          return <label key={paragraph.id} className="paragraph-link-dialog__option" data-selected={selected === paragraph.id}>
            <input type="radio" name="outline-to-paragraph-binding" checked={selected === paragraph.id} onChange={() => setSelected(paragraph.id)} disabled={saving}/>
            <span className="paragraph-link-dialog__paragraph-label">
              {heading ? <strong>{heading}</strong> : null}
              <span>{paragraph.content.trim().slice(0, 120) || "（本文なし）"}</span>
              {bound ? <small>{linkedHere ? "この項目に紐づけ済み" : "別の項目に紐づけ済み"}</small> : null}
            </span>
          </label>;
        })}
        {visible.length === 0 ? <p>{candidates.length ? "一致する段落はありません。" : "まだ段落がありません。"}</p> : null}
      </div>
      {chosen && !alreadyBound ? <p className="paragraph-link-dialog__preview">{chosenRow ? "紐づけ先を変更します。" : ""}この項目が段落の見出しになります。本文はそのままです。</p> : null}
      {error ? <p role="alert" className="error-message">{error}</p> : null}
      <footer>
        <button type="button" disabled={saving} onClick={write}>新しい段落を書く</button>
        {alreadyBound ? <button type="button" className="paragraph-link-dialog__submit" disabled={saving} onClick={() => void submit(true)}>紐づけ解除</button>
          : <button type="button" className="paragraph-link-dialog__submit" disabled={!chosen || saving} onClick={() => void submit()}>{chosenRow ? "紐づけ先を変更" : "紐づける"}</button>}
      </footer>
    </div>
  </dialog>;
}

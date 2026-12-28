import { type KeyboardEvent, useEffect, useRef, useState } from "react";

type EntryInlineFieldProps = {
  label: string;
  value: string;
  placeholder: string;
  multiline?: boolean;
  onSave: (value: string) => Promise<unknown>;
};

/**
 * 項目の詳細に、いつも出しておく欄。「決定」を置かず、欄を離れたとき・閉じたときに保存する。
 * 1行の欄はEnter、複数行の欄はCtrl+Enterでも保存できる。
 */
export function EntryInlineField({ label, value, placeholder, multiline = false, onSave }: EntryInlineFieldProps) {
  const [draft, setDraft] = useState(value);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const draftRef = useRef(value);
  /** 最後に保存した(または外から届いた)値。これと違うときだけ保存する。 */
  const savedRef = useRef(value);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const change = (next: string) => {
    draftRef.current = next;
    setDraft(next);
  };

  // 外で値が変わったら追いかける。書きかけは上書きしない。
  useEffect(() => {
    const isDirty = draftRef.current.trim() !== savedRef.current.trim();
    savedRef.current = value;
    if (!isDirty) change(value);
  }, [value]);

  const commit = async () => {
    const next = draftRef.current.trim();
    const previous = savedRef.current;
    if (next === previous.trim()) return;
    savedRef.current = next;
    try {
      await onSaveRef.current(next);
      setStatus({ text: "保存しました" });
    } catch (error) {
      savedRef.current = previous;
      setStatus({ text: error instanceof Error ? error.message : "保存できませんでした。", error: true });
    }
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  // Escや背景のタップで閉じても、書いた文字を失わない。
  useEffect(() => () => { void commitRef.current(); }, []);

  const shared = {
    value: draft,
    placeholder,
    "aria-label": label,
    className: "entry-inline-field__control",
    onBlur: () => void commit(),
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === "Enter" && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void commit();
    }
  };

  return (
    <div className="entry-inline-field">
      <div className="entry-inline-field__head">
        <span className="entry-inline-field__label" aria-hidden="true">{label}</span>
        <span className="entry-inline-field__status" data-error={status?.error || undefined} role="status">{status?.text}</span>
      </div>
      {multiline
        ? <textarea {...shared} rows={2} onKeyDown={onKeyDown} onChange={(event) => { change(event.target.value); setStatus(null); }} />
        : <input {...shared} type="text" autoComplete="off" onKeyDown={onKeyDown} onChange={(event) => { change(event.target.value); setStatus(null); }} />}
    </div>
  );
}

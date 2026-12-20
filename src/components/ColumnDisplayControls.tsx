import { useEffect, useState } from "react";
import { clampInteger, FONT_MIN, FONT_MAX, SPACING_MIN, SPACING_MAX } from "../lib/editorDisplayPreferences";

type NumberProps = {
  label: string; accessibleLabel: string; value: number; min: number; max: number;
  onChange: (value: number) => void;
};

/** 空欄・途中の入力も許し、確定時だけ範囲内へ補正する。 */
function NumberControl({ label, accessibleLabel, value, min, max, onChange }: NumberProps) {
  const [draft,setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const finish = () => {
    const parsed = draft.trim() === "" ? value : Number(draft);
    const next = Number.isFinite(parsed) ? clampInteger(parsed,min,max) : value;
    setDraft(String(next));
    if (next !== value) onChange(next);
  };
  return (
    <label className="column-display-controls__field">
      <span>{label}</span>
      <input type="number" inputMode={min < 0 ? "text" : "numeric"} aria-label={accessibleLabel}
        min={min} max={max} step={1} value={draft}
        title={min < 0 ? "−12〜24px（マイナスは操作領域と行間も圧縮）" : undefined}
        onChange={event => {
          const next = event.currentTarget.value;
          setDraft(next);
          const parsed = Number(next);
          if (next !== "" && Number.isInteger(parsed) && parsed >= min && parsed <= max) onChange(parsed);
        }}
        onBlur={finish}
        onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        }}
      />
      <span className="column-display-controls__unit">px</span>
    </label>
  );
}

type Props = {
  kind: "sentence" | "paragraph";
  spacing: number; fontSize: number;
  onSpacing: (value:number) => void; onFontSize: (value:number) => void;
  outlineLinkedView?: boolean; onToggleOutlineLinkedView?: () => void;
};

export function ColumnDisplayControls({ kind, spacing, fontSize, onSpacing, onFontSize, outlineLinkedView, onToggleOutlineLinkedView }: Props) {
  const name = kind === "sentence" ? "アウトライン" : "段落";
  return <div className="column-display-controls" role="group" aria-label={`${name}の表示調整`}>
    <NumberControl label="絞り" accessibleLabel={`${name}の絞り（px）`}
      value={spacing} min={SPACING_MIN} max={SPACING_MAX} onChange={onSpacing} />
    <NumberControl label="文字サイズ" accessibleLabel={`${name}の文字サイズ（px）`}
      value={fontSize} min={FONT_MIN} max={FONT_MAX} onChange={onFontSize} />
    {onToggleOutlineLinkedView ? <button className="paragraph-linked-view-toggle" type="button" aria-pressed={Boolean(outlineLinkedView)} onClick={onToggleOutlineLinkedView} title="段落をアウトラインの項目ごとにまとめて表示">アウトライン順</button> : null}
  </div>;
}

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  clampInteger, defaultEditorDisplay, FONT_MAX, FONT_MIN, SPACING_MAX, SPACING_MIN,
} from "../lib/editorDisplayPreferences";

type StepperProps = {
  label: string; accessibleLabel: string; value: number; min: number; max: number;
  onChange: (value: number) => void;
};

/** 空欄・途中の入力も許し、確定時だけ範囲内へ補正する。 */
function Stepper({ label, accessibleLabel, value, min, max, onChange }: StepperProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const finish = () => {
    const parsed = draft.trim() === "" ? value : Number(draft);
    const next = Number.isFinite(parsed) ? clampInteger(parsed, min, max) : value;
    setDraft(String(next));
    if (next !== value) onChange(next);
  };
  const step = (delta: number) => onChange(clampInteger(value + delta, min, max));
  return (
    <div className="display-stepper">
      <span className="display-stepper__label" aria-hidden="true">{label}</span>
      <div className="display-stepper__control">
        <button type="button" aria-label={`${accessibleLabel}を1下げる`} disabled={value <= min} onClick={() => step(-1)}>−</button>
        <input type="number" inputMode={min < 0 ? "text" : "numeric"} aria-label={accessibleLabel}
          min={min} max={max} step={1} value={draft}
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
        <button type="button" aria-label={`${accessibleLabel}を1上げる`} disabled={value >= max} onClick={() => step(1)}>＋</button>
      </div>
    </div>
  );
}

type Props = {
  kind: "sentence" | "paragraph";
  spacing: number; fontSize: number;
  onSpacing: (value: number) => void; onFontSize: (value: number) => void;
};

/**
 * 文字サイズと絞り。使う頻度が低いので、欄の見出しの「Aa」1つに畳む。
 * Popover APIのtop layerに出すため、欄のoverflowやz-indexに影響されない。
 * 外側クリック・Escで閉じる動作とフォーカスの復帰は、ブラウザーに任せる。
 */
export function ColumnDisplayControls({ kind, spacing, fontSize, onSpacing, onFontSize }: Props) {
  const name = kind === "sentence" ? "アウトライン" : "段落";
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const place = useCallback(() => {
    const box = triggerRef.current?.getBoundingClientRect();
    if (!box) return;
    // ページ座標で置くので、スマホの画面スクロールにも追従する。
    // 画面端への収まりはCSSのclampが受け持ち、ここではパネルを測らない。
    panelRef.current?.style.setProperty("--anchor-right", `${box.right + window.scrollX}px`);
    panelRef.current?.style.setProperty("--anchor-bottom", `${box.bottom + window.scrollY}px`);
  }, []);

  useEffect(() => {
    if (!open) return;
    // ソフトキーボードや回転では閉じず、位置だけ合わせ直す。
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, place]);

  const defaults = defaultEditorDisplay();
  const defaultSpacing = kind === "sentence" ? defaults.outlineSpacing : defaults.paragraphSpacing;
  const defaultFontSize = kind === "sentence" ? defaults.outlineFontSize : defaults.paragraphFontSize;
  const isDefault = spacing === defaultSpacing && fontSize === defaultFontSize;

  return (
    <div className="display-popover">
      <button ref={triggerRef} type="button" className="display-popover__trigger" popoverTarget={id}
        aria-label={`${name}の文字サイズと絞り`} title="文字サイズと絞り">
        <span aria-hidden="true">A<small>a</small></span>
      </button>
      <div ref={panelRef} id={id} popover="auto" className="display-popover__panel" role="group" aria-label={`${name}の表示調整`}
        // toggleは描画後に届くので、位置は最初の描画より前のbeforetoggleで決める。
        onBeforeToggle={event => { if (event.newState === "open") place(); }}
        onToggle={event => setOpen(event.newState === "open")}>
        <Stepper label="文字サイズ" accessibleLabel={`${name}の文字サイズ（px）`}
          value={fontSize} min={FONT_MIN} max={FONT_MAX} onChange={onFontSize} />
        <Stepper label="絞り" accessibleLabel={`${name}の絞り（px）`}
          value={spacing} min={SPACING_MIN} max={SPACING_MAX} onChange={onSpacing} />
        <button type="button" className="display-popover__reset" disabled={isDefault}
          onClick={() => { onSpacing(defaultSpacing); onFontSize(defaultFontSize); }}>標準に戻す</button>
      </div>
    </div>
  );
}

export type ParagraphView = "heading" | "partial" | "full";

const VIEWS = [
  { mode: "heading", label: "見出し", name: "見出しだけ", title: "折りたたむ（見出しがない場合は1行目）" },
  { mode: "partial", label: "一部", name: "一部表示", title: "本文を最大4行分表示" },
  { mode: "full", label: "全文", name: "全文表示", title: "全文を表示" },
] as const;

type Props = { value: ParagraphView; controls: string; onChange: (value: ParagraphView) => void };

/** 段落ごとに繰り返し並ぶため、小さな文字を縦線で区切り、選択中の面だけを滑らせる。 */
export function ParagraphViewSwitch({ value, controls, onChange }: Props) {
  return (
    <div className="paragraph-view" role="group" data-value={value} aria-label="段落の表示範囲" onClick={event => event.stopPropagation()}>
      {VIEWS.map(view => (
        <button key={view.mode} type="button" aria-label={view.name} title={view.title}
          aria-pressed={value === view.mode} aria-controls={controls} onClick={() => onChange(view.mode)}>
          <span>{view.label}</span>
        </button>
      ))}
    </div>
  );
}

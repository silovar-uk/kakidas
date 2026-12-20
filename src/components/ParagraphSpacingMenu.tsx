export const PARAGRAPH_SPACING_OPTIONS = [
  { value: 12, label: "標準" },
  { value: 6, label: "狭め" },
  { value: 0, label: "余白なし" },
  { value: -12, label: "最小" },
] as const;

export type ParagraphSpacing = number;

type Props = {
  value: ParagraphSpacing;
  onChange: (value: ParagraphSpacing) => void;
};

export function ParagraphSpacingMenu({ value, onChange }: Props) {
  return (
    <div className="paragraph-spacing-menu" role="group" aria-label="段落間の絞り">
      <span className="paragraph-spacing-menu__label">段落間の絞り</span>
      <div className="paragraph-spacing-menu__options">
        {PARAGRAPH_SPACING_OPTIONS.map(option => (
          <button type="button" key={option.value} role="menuitemradio"
            aria-label={`絞り：${option.label}`} aria-checked={value === option.value}
            onClick={() => onChange(option.value)}>{option.label}</button>
        ))}
      </div>
    </div>
  );
}

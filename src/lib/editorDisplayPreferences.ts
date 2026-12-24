export type EditorDisplay = {
  paragraphSpacing: number;
  outlineSpacing: number;
  paragraphFontSize: number;
  outlineFontSize: number;
};

const KEY = "kakidas.editor-display.v1";
export const SPACING_MIN = -12;
export const SPACING_MAX = 24;
export const FONT_MIN = 10;
export const FONT_MAX = 32;
export const clampInteger = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)));
const validNumber = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? clampInteger(value,min,max) : fallback;

/** 画面幅に応じた標準値。「標準に戻す」と初回の読み込みで共用する。 */
export function defaultEditorDisplay(): EditorDisplay {
  const mobile = typeof window !== "undefined" && window.matchMedia("(max-width: 920px)").matches;
  return {
    paragraphSpacing: 6, outlineSpacing: mobile ? 0 : 1,
    paragraphFontSize: mobile ? 16 : 15, outlineFontSize: mobile ? 15 : 14,
  };
}

export function readEditorDisplay(): EditorDisplay {
  const defaults = defaultEditorDisplay();
  try {
    const legacyParagraph = window.localStorage.getItem("kakidas.paragraph-spacing.v1");
    if (legacyParagraph === "normal") defaults.paragraphSpacing = 12;
    else if (legacyParagraph === "dense") defaults.paragraphSpacing = 2;
    else if (legacyParagraph === "tight") defaults.paragraphSpacing = 6;
    const legacyOutline = window.localStorage.getItem("kakidas.outline-density.v1");
    if (legacyOutline === "normal") defaults.outlineSpacing = 3;
    const saved = JSON.parse(window.localStorage.getItem(KEY) || "{}") ?? {};
    return {
      paragraphSpacing: validNumber(saved.paragraphSpacing, defaults.paragraphSpacing, SPACING_MIN, SPACING_MAX),
      outlineSpacing: validNumber(saved.outlineSpacing, defaults.outlineSpacing, SPACING_MIN, SPACING_MAX),
      paragraphFontSize: validNumber(saved.paragraphFontSize, defaults.paragraphFontSize, FONT_MIN, FONT_MAX),
      outlineFontSize: validNumber(saved.outlineFontSize, defaults.outlineFontSize, FONT_MIN, FONT_MAX),
    };
  } catch { return defaults; }
}

export function writeEditorDisplay(display: EditorDisplay) {
  try { window.localStorage.setItem(KEY, JSON.stringify(display)); } catch { /* 設定の保存が不可でも画面には反映する */ }
}

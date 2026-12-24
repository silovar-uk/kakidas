const CLOSERS = "」』）)】〕］]〉》”’\"'";
const PAIRS = { "「": "」", "『": "』", "（": "）", "(": ")", "【": "】", "〔": "〕", "［": "］", "〈": "〉", "《": "》", "“": "”" };
// 途中で分けると、書式や表・リストの解釈が変わりうる行。
const INLINE_MARKUP = /[*_~`[\]<>\\|&]|https?:|www\./i;
const BLOCK_START = /^(?:\s{4}|\t|\s*(?:#{1,6}\s|[-+*]\s|\d{1,9}[.)]\s|>|```|~~~|(?:-\s*){3,}$|=+\s*$))/;
const SETEXT_UNDERLINE = /^\s{0,3}(?:-+|=+)\s*$/;

function firstSentenceEnd(line) {
  const open = [];
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (PAIRS[char]) open.push(PAIRS[char]);
    else if (open.length && char === open.at(-1)) open.pop();
    else if (!open.length && "。！？".includes(char)) {
      let end = i + 1;
      while (end < line.length && ("。！？".includes(line[end]) || CLOSERS.includes(line[end]))) end += 1;
      return end;
    }
  }
  return -1;
}

/**
 * 見出しのない段落の最初の一文を、見出しと同じ位置の1行に分ける。表示だけに使い、本文は変えない。
 * 1行目が一文だけのとき、または分けるとMarkdownの意味が変わりうるときは null。
 */
export function splitParagraphLead(source) {
  const newline = source.search(/\r?\n/);
  const line = newline < 0 ? source : source.slice(0, newline);
  if (!line.trim() || BLOCK_START.test(line) || INLINE_MARKUP.test(line)) return null;
  const nextLine = newline < 0 ? "" : source.slice(newline).replace(/^\r?\n/, "").split(/\r?\n/, 1)[0];
  if (SETEXT_UNDERLINE.test(nextLine)) return null;
  const end = firstSentenceEnd(line);
  if (end < 0) return null;
  const after = line.slice(end).trimStart();
  if (!after || BLOCK_START.test(after)) return null;
  return { lead: line.slice(0, end), rest: after + source.slice(line.length) };
}

/** 折りたたみ時の1行。行頭と文字装飾の記号を外した最初の行を返す。 */
export function paragraphFirstLine(source) {
  const line = source.trimStart().split(/\r?\n/, 1)[0];
  const plain = line
    .replace(/^(?:#{1,6}\s+|>\s?|[-+*]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|~~|`)(.+?)\1/g, "$2")
    .trim();
  return plain || line;
}

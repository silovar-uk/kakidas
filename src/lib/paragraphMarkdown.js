import { Marked } from "marked";

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);

// Only explicit web/mail links are activated. No relative, file, data or script URLs.
export function safeMarkdownHref(value) {
  if (typeof value !== "string" || !/^(https?:\/\/|mailto:)/i.test(value)) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

const parser = new Marked({
  gfm: true,
  breaks: true,
  async: false,
  renderer: {
    // Only generated space tokens become inert layout spacers.
    space(token) {
      return token.blankLines > 0 ? `<div class="paragraph-markdown__blank-lines" data-lines="${token.blankLines}"></div>\n` : "";
    },
    // Raw HTML is text, not markup; images are labels, never external requests.
    html(token) { return escapeHtml(token.text); },
    image(token) { return escapeHtml(token.text || token.href); },
  },
});

// Marked collapses consecutive empty lines and sometimes absorbs their newlines into
// the preceding block (headings, tables, indented code, etc.). Count both sources
// before rendering. A boundary between two blocks uses one newline on its own.
const newlineCount = (value) => (value.match(/\n/g) || []).length;
const trailingNewlines = (value) => newlineCount(value.match(/(?:\n[\t ]*)+$/)?.[0] || "");
function isUnclosedFence(token) {
  if (token.type !== "code" || token.codeBlockStyle === "indented") return false;
  const opening = token.raw.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
  if (!opening) return false;
  const lastLine = token.raw.trimEnd().split("\n").at(-1);
  const closing = lastLine?.match(/^ {0,3}(`{3,}|~{3,})$/)?.[1];
  return !token.raw.includes("\n") || !closing ||
    opening[0] !== closing[0] || closing.length < opening.length;
}

function withExplicitBlankLines(tokens) {
  const output = [];
  let pending = 0;
  let hasBlock = false;
  const addSpace = (count) => {
    if (count > 0) output.push({ type: "space", raw: "", blankLines: count });
  };

  for (const token of tokens) {
    if (token.type === "space") {
      pending += newlineCount(token.raw);
      continue;
    }
    addSpace(pending - (hasBlock ? 1 : 0));
    // Preserve gaps within Markdown quotes and loose list items, too. Code is
    // left alone so its literal newlines are not counted a second time.
    if (token.type === "blockquote") token.tokens = withExplicitBlankLines(token.tokens);
    if (token.type === "list") {
      for (const item of token.items) item.tokens = withExplicitBlankLines(item.tokens);
    }
    output.push(token);
    hasBlock = true;
    pending = isUnclosedFence(token) ? 0 : trailingNewlines(token.raw);
  }
  addSpace(pending);
  return output;
}

export function renderParagraphMarkdown(source) {
  return parser.parser(withExplicitBlankLines(parser.lexer(source)));
}

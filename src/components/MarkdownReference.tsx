import { ParagraphMarkdown } from "./ParagraphMarkdown";
import { OutlineFormattedText } from "./OutlineFormattedText";

type Example = { label: string; source: string; note?: string };
type Group = { label: string; examples: Example[] };

// The preview uses the same renderer as an actual paragraph in Kakidas.
const GROUPS: Group[] = [
  { label: "文字", examples: [
    { label: "見出し", source: "# 大見出し\n## 中見出し\n### 小見出し", note: "段落は # 1〜6個、アウトラインは #・##・### の3段階。記号の後に半角スペース。" },
    { label: "太字", source: "**重要**" },
    { label: "斜体", source: "*強調*" },
    { label: "取り消し線", source: "~~不要~~" },
    { label: "インラインコード", source: "`npm run build`" },
    { label: "リンク", source: "[公式サイト](https://example.com)" },
  ] },
  { label: "リスト", examples: [
    { label: "箇条書き・入れ子", source: "- 親項目\n  - 子項目\n- 次の項目", note: "子項目は半角スペースでインデント。" },
    { label: "番号付きリスト", source: "1. 準備\n2. 実行" },
    { label: "チェックリスト", source: "- [ ] 未完了\n- [x] 完了", note: "表示専用。状態は原文の記号を編集。" },
  ] },
  { label: "文章・構造", examples: [
    { label: "引用", source: "> 参考にした文章" },
    { label: "改行・段落", source: "1行目\n2行目\n\n別の段落", note: "1回の改行で改行、空行で別の段落。" },
    { label: "区切り線", source: "前の話\n\n---\n\n次の話" },
    { label: "コードブロック", source: "```js\nconst x = 1;\n```" },
    { label: "表", source: "| 項目 | 数値 |\n| --- | ---: |\n| 売上 | 100 |", note: ":--- は左寄せ、:---: は中央、---: は右寄せ。" },
  ] },
];

export function MarkdownReference() {
  return (
    <div className="markdown-reference">
      <p className="markdown-reference__intro">
        <strong>段落</strong>で使えるMarkdown記法。入力例と実際の表示を見比べられます。
        <br />アウトラインでは <code>#</code>・<code>##</code>・<code>###</code> で大・中・小見出し、<code>**太字**</code> で赤い太字になります。見出しは表示だけを変更し、アウトラインの階層は変えません。
      </p>
      <p className="markdown-reference__shortcut"><kbd>Ctrl/⌘ + Alt/⌥ + M</kbd> で開く・閉じる</p>
      <div className="markdown-reference__columns" aria-hidden="true">
        <span>入力する文字</span><span>表示結果</span>
      </div>
      {GROUPS.map(group => (
        <section className="markdown-reference__group" key={group.label}>
          <h3>{group.label}</h3>
          {group.examples.map(example => (
            <article className="markdown-reference__row" key={example.label}>
              <h4>{example.label}</h4>
              <div className="markdown-reference__pair">
                <pre className="markdown-reference__source" aria-label={example.label + "の入力例"}><code>{example.source}</code></pre>
                <div className="markdown-reference__preview" aria-label={example.label + "の表示例"}><ParagraphMarkdown source={example.source} /></div>
              </div>
              {example.label === "見出し" ? (
                <div className="markdown-reference__preview markdown-reference__outline-preview">
                  <p className="markdown-reference__note">アウトラインでの表示</p>
                  {example.source.split("\n").map(line => <div key={line}><OutlineFormattedText source={line} /></div>)}
                </div>
              ) : null}
              {example.note ? <p className="markdown-reference__note">{example.note}</p> : null}
            </article>
          ))}
        </section>
      ))}
      <p className="markdown-reference__note markdown-reference__notice">画像の埋め込みは表示せず、HTMLも文字として扱います。</p>
    </div>
  );
}

import { TEMPLATES } from "./outlineTemplates.js";
export const COMMANDS = [
  { id: "new-memo", label: "新しいメモを作成", detail: "新しいメモを開いて、タイトルから書く", keys: "Ctrl/⌘ + Alt/⌥ + N", keywords: "作成 追加 new memo" },
  { id: "outline", label: "アウトラインへ移動", detail: "書き口をアウトラインに移して入力を始める", keys: "Ctrl/⌘ + Shift + 1", keywords: "箇条書き リスト outline" },
  { id: "paragraph", label: "段落へ移動", detail: "書き口を段落に移して入力を始める", keys: "Ctrl/⌘ + Shift + 2", keywords: "文章 paragraph" },
  { id: "reference", label: "参考URLへ移動", detail: "書き口を参考URLに移して入力を始める", keys: "Ctrl/⌘ + Shift + 3", keywords: "リンク URL 調査 reference" },
  { id: "insert-time", label: "現在時刻を挿入", detail: "本文のカーソル位置へ現在時刻（例：16:49）を入力", keys: "Alt + ;", keywords: "時刻 時間 タイムスタンプ timestamp clock time" },
  { id: "numbering", label: "階層番号・ビュレットを切り替え", detail: "アウトラインの「1.1」と「•」を切り替える", keys: "Ctrl/⌘ + Shift + 4", keywords: "数字 見出し 番号 ナンバリング bullet numbered" },
  { id: "fold-branch", label: "選択した枝を開閉", detail: "番号・ビュレットのクリックと同じ。子階層を表示／非表示", keys: "Ctrl/⌘ + .", keywords: "折りたたみ 折り畳み 展開 開閉 collapse expand" },
  { id: "fold-level", label: "同じ階層の枝を一括開閉", detail: "選択行と同じ深さの親項目をまとめて開閉", keys: "Ctrl/⌘ + Shift + .", keywords: "階層ごと まとめて 一括 折りたたみ collapse all expand all" },
  { id: "jump", label: "メモ・論点へ移動", detail: "一覧へ戻らず目的のメモや論点を開く", keys: "Ctrl/⌘ + Alt + G", keywords: "検索 ジャンプ 移動 ノート 論点 jump switcher search" },
  { id: "help", label: "ショートカット一覧を見る", detail: "行の移動・完了・階層変更なども確認", keys: "Ctrl/⌘ + /", keywords: "ヘルプ help 操作 説明" },
  { id: "color", label: "色分けルールを追加", detail: "選択した言葉または現在の欄を色分け", keys: "Ctrl/⌘ + Alt + F", keywords: "色 カラー 書式 条件 palette highlight" },
  { id: "margin", label: "余白・一時メモを開く", detail: "考えの途中に浮かんだことを書く", keys: "Alt + Q", keywords: "余白 一時メモ メモ scratch capture" },
  { id: "seisho", label: "清書・編集を切り替え", detail: "編み上げた文章と作業台を行き来する", keys: "", keywords: "清書 プレビュー 出力 preview" },
  { id: "grow", label: "選択行を段落にする", detail: "行を見出しにして書き進める（保存済みの行）", keys: "Ctrl/⌘ + Alt + P", keywords: "段落 展開 育てる paragraph grow" },
  ...TEMPLATES.map(t=>({id:"template-"+t.id,label:t.name+"を展開",detail:t.items.length+"行の骨格をアウトラインに挿入（まとめてUndo可能）",keys:"",keywords:"テンプレート template "+t.aliases.join(" ")+" /"+t.name})),
  { id: "bookmark-save", label: "思考のしおりを挟む", detail: "現在のメモ・論点・入力位置を記憶", keys: "Ctrl/⌘ + Alt + B", keywords: "中断 保存 しおり bookmark pin" },
  { id: "bookmark-resume", label: "思考の続きを開く", detail: "最後に挟んだしおりへ戻る", keys: "Ctrl/⌘ + Alt + J", keywords: "再開 復元 しおり resume bookmark" },
  { id: "thought-branch", label: "思考を分岐する", detail: "選択した枝を別案として比較・複製する", keys: "", keywords: "分岐 別案 比較 仮説 branch compare fork" },
  { id: "logic-check", label: "論証の記入チェック", detail: "主張・根拠・論拠の見出しと本文を確認", keys: "", keywords: "論証 チェック 欠落 主張 根拠 論拠 logic argument" },
  { id: "thought-lens", label: "思考のレンズを開く", detail: "選択した論点の親子・段落・参考URLを見る", keys: "Ctrl/⌘ + Alt + L", keywords: "レンズ 関連 根拠 子論点 lens context evidence" },
  { id: "zoom", label: "選択した枝に集中", detail: "選択行以下に視野を絞る", keys: "", keywords: "集中 ズーム 論点 focus zoom" },
];


export const HISTORY_KEY = "kakidas.command-history.v1";
export function normalizeQuery(value) {
  return value.normalize("NFKC").toLocaleLowerCase().trim();
}
export function rankCommands(commands, query, recent = [], preferred = []) {
  const terms = normalizeQuery(query).split(/\s+/).filter(Boolean);
  return commands.map((command,index) => {
    const label = normalizeQuery(command.label);
    const haystack = normalizeQuery([command.label,command.detail,command.keywords].join(" "));
    if (!terms.every(term => haystack.includes(term))) return null;
    const recentIndex = recent.indexOf(command.id);
    const score = terms.length
      ? terms.reduce((sum,term) => sum + (label.startsWith(term) ? 30 : label.includes(term) ? 15 : 1),0)
      : (preferred.includes(command.id) ? 100 : 0) + (recentIndex < 0 ? 0 : 20 - recentIndex);
    return {command,score,index};
  }).filter(Boolean).sort((a,b)=>b.score-a.score || a.index-b.index).map(item=>item.command);
}
export function rememberCommand(recent, id) {
  return [id,...recent.filter(item=>item!==id)].slice(0,8);
}
export function readCommandHistory(storage) {
  try {
    const raw=JSON.parse(storage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(raw) ? [...new Set(raw.filter(id=>COMMANDS.some(command=>command.id===id)))].slice(0,8) : [];
  } catch { return []; }
}

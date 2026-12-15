import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { lockBodyScroll } from "../lib/bodyScrollLock";
import { formatLocalClockTime, insertTimeIntoField, isTimeInsertField, matchesInsertTimeShortcut } from "../lib/timeShortcut.js";
import { memoRepository } from "../repositories/memoRepository";

import { COMMANDS, HISTORY_KEY, rankCommands, readCommandHistory, rememberCommand, type CommandId } from "../lib/commandRegistry.js";

type PaletteContext = { row: HTMLElement | null; editingRow: boolean; color: boolean; seisho: boolean; field: HTMLElement | null; range: Range | null };
function captureContext(): PaletteContext {
  const field = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selectedRow = field?.closest<HTMLElement>("[data-outline-id]") ?? document.querySelector<HTMLElement>('.outline__item[aria-selected="true"]');
  const selection = window.getSelection();
  const range = selection && !selection.isCollapsed && selection.rangeCount === 1 ? selection.getRangeAt(0).cloneRange() : null;
  return {row:selectedRow,editingRow:!!selectedRow?.querySelector(".outline__edit"),color:!!document.querySelector("[data-cf-memo]"),seisho:!!document.querySelector(".editor-page--seisho"),field,range};
}
function canRun(id:CommandId, context:PaletteContext|null, isEditor:boolean) {
  if (id==="new-memo" || id==="help") return true;
  if (!isEditor || !context) return false;
  if (id==="seisho" || id==="margin") return true;
  if (context.seisho) return false;
  if (id==="color") return context.color;
  if (id==="grow" || id==="zoom") return !!context.row && !context.editingRow && !!context.row.querySelector(id==="grow"?".outline__grow-action":".outline__zoom-action");
  if (id==="insert-time") return isTimeInsertField(context.field);
  return true;
}

export function KeyboardShortcuts() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isEditor = pathname.startsWith("/memos/");
  const [panel, setPanel] = useState<"commands" | "help" | null>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [error, setError] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [recent,setRecent]=useState<CommandId[]>(()=>readCommandHistory(localStorage));
  const [context,setContext]=useState<PaletteContext|null>(null);
  const skipRestoreRef=useRef(false);
  const openingFocusRef=useRef<HTMLElement|null>(null);
  const creatingRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  // コマンド検索を開く前の本文と選択位置を覚え、パレットからも正しい場所に挿入する。
  const timeTargetRef = useRef<{ field: HTMLTextAreaElement; start: number; end: number } | null>(null);

  const commands = useMemo(() => COMMANDS.filter(command => canRun(command.id,context,isEditor)),[context,isEditor]);
  const preferred:CommandId[] = context?.row && !context.editingRow ? ["grow","zoom","fold-branch"] : context?.field?.closest("[data-cf-memo]") ? ["color","insert-time"] : [];
  const matching = useMemo(() => rankCommands(commands,query,recent,preferred),[commands,query,recent,context]);
  const activeIndex = Math.min(selectedIndex, Math.max(0, matching.length - 1));
  const record = (id:CommandId) => {
    if(id==="help")return;
    setRecent(previous=>{const next=rememberCommand(previous,id);try{localStorage.setItem(HISTORY_KEY,JSON.stringify(next));}catch{/* preferences are optional */}return next;});
  };
  const restoreContext = (target:PaletteContext|null) => {
    if(target?.field?.isConnected)target.field.focus({preventScroll:true});
    const selection=window.getSelection();
    if(target?.range?.startContainer.isConnected && target.range.endContainer.isConnected && selection){
      selection.removeAllRanges();selection.addRange(target.range);
    }
  };

  const openCommands = () => {
    const focused = document.activeElement;
    if (!panel) { openingFocusRef.current=focused instanceof HTMLElement?focused:null; setContext(captureContext()); }
    skipRestoreRef.current=false;
    if(!panel)timeTargetRef.current = isEditor && isTimeInsertField(focused)
      ? { field: focused, start: focused.selectionStart, end: focused.selectionEnd }
      : null;
    setQuery("");
    setSelectedIndex(0);
    setError("");
    setPanel("commands");
  };

  const runCommand = async (id: CommandId) => {
    if (id === "help") { setPanel("help"); return; }
    if (id === "color" || id === "margin" || id === "seisho" || id === "grow" || id === "zoom") {
      const target=panel?context:captureContext();
      if(!canRun(id,target,isEditor)) { if(panel)setError("この操作は保存済みの対象を選んでから実行してください。"); return; }
      skipRestoreRef.current=true;
      setPanel(null);
      const execute=()=>{
        restoreContext(target);
        if(id==="color")window.dispatchEvent(new Event("kakidas:open-quick-format"));
        else if(id==="margin")window.dispatchEvent(new Event("kakidas:open-margin"));
        else if(id==="seisho")document.querySelector<HTMLButtonElement>(".editor-header__seisho")?.click();
        else {
          const button=target?.row?.querySelector<HTMLButtonElement>(id==="grow"?".outline__grow-action":".outline__zoom-action");
          if(!button?.isConnected || button.disabled)return;
          button.click();
        }
        record(id);
      };
      if(panel)window.requestAnimationFrame(execute);else execute();
      return;
    }
    if (id === "insert-time") {
      const target = timeTargetRef.current;
      if (!isEditor || !target?.field.isConnected || !isTimeInsertField(target.field)) {
        setError("本文にカーソルを置き、Ctrl / ⌘ + K から選んでください。");
        return;
      }
      const time = formatLocalClockTime();
      record(id); skipRestoreRef.current=true;
      setPanel(null);
      window.requestAnimationFrame(() => {
        if (!target.field.isConnected || !isTimeInsertField(target.field)) return;
        target.field.focus({ preventScroll: true });
        target.field.setSelectionRange(target.start, target.end);
        insertTimeIntoField(target.field, time);
      });
      return;
    }
    if (id === "new-memo") {
      if (creatingRef.current) return;
      creatingRef.current = true;
      setIsCreating(true);
      setError("");
      try {
        // 画面遷移前に編集中のタイトルなどを確定する。保存失敗なら作成も止める。
        const pendingSaves: Promise<unknown>[] = [];
        window.dispatchEvent(new CustomEvent("kakidas:before-create-memo", {
          detail: { waitUntil: (pending: Promise<unknown>) => pendingSaves.push(pending) },
        }));
        await Promise.all(pendingSaves);
        const memo = await memoRepository.createMemo();
        record(id); skipRestoreRef.current=true;
        setPanel(null);
        navigate("/memos/" + memo.id, {
          state: { focusTitle: true, discardUntitledEmptyDraft: true },
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "メモを作成できませんでした。");
        setPanel("commands");
      } finally {
        creatingRef.current = false;
        setIsCreating(false);
      }
      return;
    }
    if (!isEditor) return;
    record(id);
    skipRestoreRef.current=true;
    setPanel(null);
    if (id === "fold-branch" || id === "fold-level") {
      if(panel)restoreContext(context);
      window.dispatchEvent(new Event(id === "fold-branch" ? "kakidas:outline-fold-branch" : "kakidas:outline-fold-level"));
    } else if (id === "numbering") {
      window.dispatchEvent(new Event("kakidas:toggle-outline-numbering"));
    } else {
      const kind = ({ outline: "sentence", paragraph: "paragraph", reference: "word" } as const)[id];
      window.dispatchEvent(new CustomEvent("kakidas:choose-entry-kind", { detail: kind }));
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.key === "Process" || event.keyCode === 229 || event.getModifierState("AltGraph")) return;
      if (isEditor && !panel && matchesInsertTimeShortcut(event) && isTimeInsertField(event.target)) {
        const modal = document.querySelector('[aria-modal="true"]');
        if (modal && !modal.contains(event.target as Node)) return;
        event.preventDefault();
        insertTimeIntoField(event.target, formatLocalClockTime());
        return;
      }
      const commandKey = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const isPaletteKey = commandKey && !event.altKey && !event.shiftKey && key === "k";
      const isHelpKey = commandKey && !event.altKey && !event.shiftKey && (event.code === "Slash" || event.key === "/");

      if (isPaletteKey) {
        if (document.querySelector('[aria-modal="true"]') && !panel) return;
        event.preventDefault();
        if (panel === "commands") setPanel(null);
        else openCommands();
        return;
      }
      if (isHelpKey) {
        if (document.querySelector('[aria-modal="true"]') && !panel) return;
        event.preventDefault();
        if(!panel){openingFocusRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setContext(captureContext());skipRestoreRef.current=false;}
        setPanel(previous => previous === "help" ? null : "help");
        return;
      }
      if (panel) {
        if (event.key === "Escape") { event.preventDefault(); setPanel(null); }
        return;
      }
      // 他のダイアログの入力操作やIME変換を横取りしない。
      if (document.querySelector('[aria-modal="true"]') || event.repeat) return;
      if (commandKey && event.altKey && !event.shiftKey && key === "n") {
        event.preventDefault();
        void runCommand("new-memo");
        return;
      }
      if (isEditor && commandKey && event.altKey && !event.shiftKey && event.code==="KeyP" && canRun("grow",captureContext(),isEditor)) {
        event.preventDefault(); void runCommand("grow"); return;
      }
      const digit = /^Digit[1-4]$/.test(event.code) ? event.code.slice(-1) : event.key;
      if (isEditor && commandKey && event.shiftKey && !event.altKey && ["1", "2", "3", "4"].includes(digit)) {
        event.preventDefault();
        void runCommand(({ "1": "outline", "2": "paragraph", "3": "reference", "4": "numbering" } as const)[digit as "1" | "2" | "3" | "4"]);
      }
    };
    const showHelp = () => {if(!panel){openingFocusRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setContext(captureContext());skipRestoreRef.current=false;}setPanel("help");};
    const showCommands = () => openCommands();
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("kakidas:show-shortcuts", showHelp);
    window.addEventListener("kakidas:open-command-palette", showCommands);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("kakidas:show-shortcuts", showHelp);
      window.removeEventListener("kakidas:open-command-palette", showCommands);
    };
  });

  useEffect(() => {
    if (!panel) return;
    const previousFocus = openingFocusRef.current;
    const unlock = lockBodyScroll();
    const frame = window.requestAnimationFrame(() => {
      if (panel === "commands") searchRef.current?.focus({ preventScroll: true });
      else helpRef.current?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      unlock();
      if (!skipRestoreRef.current && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [panel]);

  useEffect(()=>{
    if(panel==="commands")dialogRef.current?.querySelector(".command-palette__item--active")?.scrollIntoView({block:"nearest"});
  },[activeIndex,panel,query]);

  const handleDialogKeys = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab") return;
    const elements = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ) ?? []).filter(el => el.getClientRects().length > 0);
    if (!elements.length) return;
    const first = elements[0], last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return panel ? (
    <div className="command-palette-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setPanel(null);
    }}>
      <section ref={dialogRef} className="command-palette" role="dialog" aria-modal="true"
        aria-labelledby="command-palette-title" onKeyDown={handleDialogKeys}>
        <header className="command-palette__header">
          <div>
            <span className="command-palette__eyebrow">KAKIDAS / COMMANDS</span>
            <h2 id="command-palette-title">{panel === "commands" ? "何をする？" : "キーボード操作"}</h2>
          </div>
          <button ref={helpRef} className="command-palette__close" type="button" onClick={() => setPanel(null)} aria-label="閉じる">Esc ×</button>
        </header>
        {panel === "commands" ? (
          <>
            <input ref={searchRef} type="search" aria-label="操作を検索"
              className="command-palette__search" placeholder="操作を検索（例：色、段落、清書）"
              value={query} onChange={event => { setQuery(event.target.value); setSelectedIndex(0); }}
              onKeyDown={event => {
                if(event.nativeEvent.isComposing || event.nativeEvent.keyCode===229 || event.key==="Process")return;
                if (event.key === "ArrowDown") { event.preventDefault(); setSelectedIndex((activeIndex + 1) % Math.max(1, matching.length)); }
                if (event.key === "ArrowUp") { event.preventDefault(); setSelectedIndex((activeIndex + matching.length - 1) % Math.max(1, matching.length)); }
                if (event.key === "Enter" && matching[activeIndex] && !event.nativeEvent.isComposing) {
                  event.preventDefault(); void runCommand(matching[activeIndex].id);
                }
              }}/>
            {!query.trim() && <p className="command-palette__context">{preferred.length ? "今の作業に合う操作を先に表示" : recent.length ? "最近使った操作を先に表示" : "できることを探す"}</p>}
            <div className="command-palette__results" role="group" aria-label="実行できる操作">
              {matching.length ? matching.map((command, index) =>
                <button key={command.id} type="button"
                  disabled={isCreating} className={"command-palette__item" + (activeIndex === index ? " command-palette__item--active" : "")}
                  onMouseEnter={() => setSelectedIndex(index)} onClick={() => void runCommand(command.id)}>
                  <span><strong>{command.label}</strong><small>{command.detail}</small></span>
                  {command.keys && <kbd>{command.keys}</kbd>}
                </button>
              ) : <p className="command-palette__empty">該当する操作がありません。別の言葉で検索してください。</p>}
            </div>
            {error && <p className="command-palette__error" role="alert">{error}</p>}
            <footer className="command-palette__footer">↑ ↓ 選ぶ <span>Enter 実行</span><span>Esc 閉じる</span></footer>
          </>
        ) : (
          <div className="command-palette__help">
            <p>まずは <strong>Ctrl/⌘ + K</strong> だけ覚えればOK。操作名を検索して実行できます。</p>
            {COMMANDS.filter(command => command.id !== "help" && command.keys && (isEditor || command.id==="new-memo")).map(command =>
              <div className="command-palette__help-row" key={command.id}>
                <span>{command.label}</span><kbd>{command.keys}</kbd>
              </div>
            )}
            <p>アウトライン内：文字の行頭Enterは同階層の上へ、子がある親のEnterは新しい先頭子（例：3→3.1）へ、それ以外は次の兄弟へ空行を保存。空行のBackspaceで削除、Ctrl/⌘+Zで復元。Tab / Shift+Tabで階層変更、行末Deleteで次の同階層行と結合（空行は削除）、Ctrl/⌘+Zで結合前に復元。F2で編集、Ctrl/⌘+Enterで完了、Alt+Shift+↑↓で並び替え。</p>
            <p>親項目で Ctrl + Alt + ↑ は折りたたみ、Ctrl + Alt + ↓ は展開（編集途中でも可）。番号・•のクリックや Ctrl/⌘ + . でも開閉できます。Ctrl/⌘ + Shift + . は同階層を一括開閉。開閉状態はメモごとに記憶します。</p>
            <p>参考URL：備考は任意で、最初から書けます。URL欄・備考欄のどちらでも Ctrl/⌘ + Enter で置く。備考欄のEnterは改行です。</p>
            <p>色分け：Ctrl/⌘ + Alt + F でクイック色分け。入力欄で Alt + 1〜7 を押すと色を選んで保存できます。</p>
            <p>編集中：Alt + ; でカーソル位置に現在時刻（24時間表記）を挿入。Ctrl/⌘+Bで強調、Shift+Enterで行内改行。余白はAlt+Q。</p>
            <button type="button" className="command-palette__help-action"
              onClick={openCommands}>操作を検索する <span>Ctrl/⌘ + K</span></button>
          </div>
        )}
      </section>
    </div>
  ) : null;
}

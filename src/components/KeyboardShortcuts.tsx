import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { lockBodyScroll } from "../lib/bodyScrollLock";
import { formatLocalClockTime, insertTimeIntoField, isTimeInsertField, matchesInsertTimeShortcut } from "../lib/timeShortcut.js";
import {captureBookmark} from "../lib/bookmarkCapture";
import {BOOKMARK_KEY,readBookmarks,putBookmark,normalizeBookmark,type ThoughtBookmark} from "../lib/thoughtBookmark.js";
import { templateFromCommand } from "../lib/outlineTemplates.js";
import { getEntryTree } from "../types/memo";
import { buildJumpRows, rankJumpTargets, type JumpTarget } from "../lib/quickJump.js";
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
  if (id==="new-memo" || id==="help" || id==="jump" || id==="bookmark-resume") return true;
  if (!isEditor || !context) return false;
  if (id==="seisho" || id==="margin") return true;
  if (context.seisho) return false;
  if (templateFromCommand(id)) return true;
  if(id==="thought-lens")return !!context.row?.dataset.outlineId;
  if(id==="thought-branch")return !!context.row?.dataset.outlineId&&!context.editingRow;
  if(id==="logic-check")return true;
  if (id==="color") return context.color;
  if (id==="grow" || id==="zoom") return !!context.row && !context.editingRow && !!context.row.querySelector(id==="grow"?".outline__grow-action":".outline__zoom-action");
  if (id==="insert-time") return isTimeInsertField(context.field);
  return true;
}

export function KeyboardShortcuts() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isEditor = pathname.startsWith("/memos/");
  const [panel, setPanel] = useState<"commands" | "help" | "jump" | null>(null);
  const [query, setQuery] = useState("");
  const [jumpScope,setJumpScope]=useState<"memos"|"rows">("memos");
  const [jumpTargets,setJumpTargets]=useState<JumpTarget[]>([]);
  const [jumpLoading,setJumpLoading]=useState(false);
  const [jumpLoadError,setJumpLoadError]=useState("");
  const currentMemoId=isEditor?decodeURIComponent(pathname.split("/")[2]??""):"";
  const jumpBusyRef=useRef(false);
  const bookmarkSnapshotRef=useRef<ThoughtBookmark|null>(null);
  const [bookmarkNotice,setBookmarkNotice]=useState("");
  const bookmarkTimer=useRef<number|null>(null);
  useEffect(()=>()=>{if(bookmarkTimer.current!==null)window.clearTimeout(bookmarkTimer.current);},[]);
  const notifyBookmark=(message:string)=>{setBookmarkNotice(message);if(bookmarkTimer.current!==null)window.clearTimeout(bookmarkTimer.current);bookmarkTimer.current=window.setTimeout(()=>setBookmarkNotice(""),5000);};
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
  const preferred:CommandId[] = context?.row && !context.editingRow ? ["thought-lens","grow","zoom","fold-branch"] : context?.field?.closest("[data-cf-memo]") ? ["color","insert-time"] : [];
  const matching = useMemo(() => rankCommands(commands,query,recent,preferred),[commands,query,recent,context]);
  const jumpResults=useMemo(()=>rankJumpTargets(jumpTargets.filter(t=>t.kind===(jumpScope==="memos"?"memo":"row")),query).slice(0,80),[jumpTargets,jumpScope,query]);
  const resultCount=panel==="jump"?jumpResults.length:matching.length;
  const activeIndex = Math.min(selectedIndex, Math.max(0, resultCount - 1));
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
    if (!panel) { openingFocusRef.current=focused instanceof HTMLElement?focused:null; const captured=captureContext();setContext(captured);bookmarkSnapshotRef.current=isEditor?captureBookmark(currentMemoId,captured.field,captured.row):null; }
    skipRestoreRef.current=false;
    if(!panel)timeTargetRef.current = isEditor && isTimeInsertField(focused)
      ? { field: focused, start: focused.selectionStart, end: focused.selectionEnd }
      : null;
    setQuery("");
    setSelectedIndex(0);
    setError("");
    setPanel("commands");
  };

  const openJump=()=>{
    if(!panel){openingFocusRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;const captured=captureContext();setContext(captured);bookmarkSnapshotRef.current=isEditor?captureBookmark(currentMemoId,captured.field,captured.row):null;}
    skipRestoreRef.current=false;
    setQuery("");setError("");setSelectedIndex(0);setJumpScope("memos");setPanel("jump");
  };
  useEffect(()=>{
    if(panel!=="jump")return;
    let cancelled=false;
    setJumpTargets([]);setJumpLoadError("");setJumpLoading(true);
    void Promise.all([memoRepository.listMemos(),currentMemoId?memoRepository.getMemo(currentMemoId):Promise.resolve(null)]).then(([memos,memo])=>{
      if(cancelled)return;
      const targets:JumpTarget[]=memos.filter(m=>m.deleted_at===null).map(m=>({id:m.id,kind:"memo",label:m.title||"無題",detail:m.tag?"#"+m.tag:"メモ",updatedAt:m.updated_at}));
      if(memo)targets.push(...buildJumpRows(getEntryTree(memo.entries,"sentence","manual")));
      setJumpTargets(targets);
    }).catch(()=>{if(!cancelled)setJumpLoadError("メモを読み込めませんでした。閉じてもう一度お試しください。");}).finally(()=>{if(!cancelled)setJumpLoading(false);});
    return()=>{cancelled=true;};
  },[panel,currentMemoId]);
  const changeJumpScope=(scope:"memos"|"rows")=>{
    setJumpScope(scope);setQuery("");setSelectedIndex(0);setError("");
    window.requestAnimationFrame(()=>searchRef.current?.focus({preventScroll:true}));
  };
  const runJump=async(target:JumpTarget)=>{
    if(jumpBusyRef.current)return;
    if(target.kind==="memo"&&target.id===currentMemoId){setPanel(null);return;}
    // Inline edits deliberately stay open when the palette gets focus. Do not discard them.
    if(document.querySelector(".outline__edit:not(.outline__edit--pending), .entry-item--editing, .entry-item--mobile-paragraph-editing")){
      setError("編集中の項目があります。Escで戻り、保存してから移動してください。");return;
    }
    const pending=document.querySelector<HTMLTextAreaElement>(".outline__edit--pending");
    if(pending?.value.trim()){
      setError("書きかけのアウトラインがあります。先に置いてから移動してください。");return;
    }
    jumpBusyRef.current=true;setIsCreating(true);setError("");
    try{
      if(isEditor){
        const saves:Promise<unknown>[]=[];
        window.dispatchEvent(new CustomEvent("kakidas:before-jump",{detail:{memoId:currentMemoId,kind:target.kind,waitUntil:(p:Promise<unknown>)=>saves.push(p)}}));
        await Promise.all(saves);
      }
      if(target.kind==="memo"){
        const memo=await memoRepository.getMemo(target.id);
        if(!memo)throw new Error("このメモは見つかりません。");
        skipRestoreRef.current=true;setPanel(null);record("jump");
        navigate("/memos/"+encodeURIComponent(target.id));
      }else{
        skipRestoreRef.current=true;setPanel(null);record("jump");
        window.requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent("kakidas:jump-to-row",{detail:{memoId:currentMemoId,rowId:target.id}})));
      }
    }catch(cause){setError(cause instanceof Error?cause.message:"移動できませんでした。");}
    finally{jumpBusyRef.current=false;setIsCreating(false);}
  };

  const saveBookmark=async()=>{
    if(jumpBusyRef.current||!isEditor)return;
    const contextNow=captureContext();
    const bookmark=panel?bookmarkSnapshotRef.current:captureBookmark(currentMemoId,contextNow.field,contextNow.row);
    if(!bookmark||bookmark.memoId!==currentMemoId){notifyBookmark("編集画面でしおりを挟んでください。");return;}
    jumpBusyRef.current=true;setIsCreating(true);
    try{
      const saves:Promise<unknown>[]=[];
      window.dispatchEvent(new CustomEvent("kakidas:before-jump",{detail:{memoId:currentMemoId,kind:"memo",waitUntil:(p:Promise<unknown>)=>saves.push(p)}}));
      await Promise.all(saves);
      localStorage.setItem(BOOKMARK_KEY,JSON.stringify(putBookmark(readBookmarks(localStorage),bookmark)));
      window.dispatchEvent(new Event("kakidas:bookmarks-changed"));
      record("bookmark-save");setPanel(null);notifyBookmark("しおりを挟みました。Ctrl/⌘ + Alt + J で再開できます。");
    }catch(cause){const message=cause instanceof Error?cause.message:"しおりを保存できませんでした。";if(panel)setError(message);else notifyBookmark(message);}
    finally{jumpBusyRef.current=false;setIsCreating(false);}
  };
  const resumeBookmark=async(requested?:unknown)=>{
    if(jumpBusyRef.current)return;
    if(document.querySelector('dialog[open], [aria-modal="true"]')&&!panel)return;
    let bookmark:ThoughtBookmark|null=null;
    try{bookmark=requested?normalizeBookmark(requested):readBookmarks(localStorage)[0]??null;}catch{/* storage inaccessible */}
    if(!bookmark){notifyBookmark("しおりはまだありません。編集画面で挟んでください。");return;}
    if(document.querySelector(".outline__edit:not(.outline__edit--pending), .entry-item--editing, .entry-item--mobile-paragraph-editing")||document.querySelector<HTMLTextAreaElement>(".outline__edit--pending")?.value.trim()){
      const message="編集中の項目を保存してから、しおりへ移動してください。";if(panel)setError(message);else notifyBookmark(message);return;
    }
    jumpBusyRef.current=true;setIsCreating(true);
    try{
      if(isEditor){
        const saves:Promise<unknown>[]=[];
        window.dispatchEvent(new CustomEvent("kakidas:before-jump",{detail:{memoId:currentMemoId,kind:"memo",waitUntil:(p:Promise<unknown>)=>saves.push(p)}}));
        await Promise.all(saves);
      }
      const memo=await memoRepository.getMemo(bookmark.memoId);
      if(!memo)throw new Error("しおりのメモが見つかりません。削除されている可能性があります。");
      skipRestoreRef.current=true;setPanel(null);record("bookmark-resume");
      navigate("/memos/"+encodeURIComponent(bookmark.memoId),{state:{thoughtBookmark:bookmark,activeKind:bookmark.kind}});
    }catch(cause){const message=cause instanceof Error?cause.message:"しおりを開けませんでした。";if(panel)setError(message);else notifyBookmark(message);}
    finally{jumpBusyRef.current=false;setIsCreating(false);}
  };
  const runCommand = async (id: CommandId) => {
    if(id==="bookmark-save"){await saveBookmark();return;}
    if(id==="bookmark-resume"){await resumeBookmark();return;}
    if(id==="jump"){openJump();return;}
    if(id==="thought-branch"||id==="logic-check"){
      const target=panel?context:captureContext();const rowId=target?.row?.dataset.outlineId??null;
      if(!canRun(id,target,isEditor))return;
      skipRestoreRef.current=true;setPanel(null);record(id);
      window.requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent("kakidas:open-thought-branch",{detail:{memoId:currentMemoId,rowId,mode:id==="thought-branch"?"branch":"check"}})));return;
    }
    if(id==="thought-lens"){
      const target=panel?context:captureContext();const rowId=target?.row?.dataset.outlineId;
      if(!rowId||!canRun(id,target,isEditor))return;
      skipRestoreRef.current=true;setPanel(null);record(id);
      const show=()=>window.dispatchEvent(new CustomEvent("kakidas:open-thought-lens",{detail:{memoId:currentMemoId,rowId}}));
      if(panel)window.requestAnimationFrame(show);else show();return;
    }
    const template=templateFromCommand(id);
    if(template){
      if(!isEditor||!context||context.seisho)return;
      if(document.querySelector(".outline__edit:not(.outline__edit--pending), .entry-item--editing, .entry-item--mobile-paragraph-editing")||document.querySelector<HTMLTextAreaElement>(".outline__edit--pending")?.value.trim()||document.querySelector('[data-slot="sentence"][data-draft="true"]')){setError("書きかけを先に保存してからテンプレートを展開してください。");return;}
      skipRestoreRef.current=true;setPanel(null);
      window.requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent("kakidas:insert-template",{detail:{memoId:currentMemoId,templateId:template.id}})));
      record(id);return;
    }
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
    } else if(id==="outline"||id==="paragraph"||id==="reference") {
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

      if (commandKey && event.altKey && !event.shiftKey && event.code==="KeyG" && !event.repeat) {
        if(document.querySelector('[aria-modal="true"]')&&!panel)return;
        if(jumpBusyRef.current)return;
        event.preventDefault();if(panel==="jump")setPanel(null);else openJump();return;
      }
      if(jumpBusyRef.current)return;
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
        if(!panel){openingFocusRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;const captured=captureContext();setContext(captured);bookmarkSnapshotRef.current=isEditor?captureBookmark(currentMemoId,captured.field,captured.row):null;skipRestoreRef.current=false;}
        setPanel(previous => previous === "help" ? null : "help");
        return;
      }
      if (panel) {
        if(jumpBusyRef.current)return;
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
      if(commandKey&&event.altKey&&!event.shiftKey&&event.code==="KeyB"&&isEditor&&!document.querySelector(".editor-page--seisho")){event.preventDefault();void saveBookmark();return;}
      if(commandKey&&event.altKey&&!event.shiftKey&&event.code==="KeyJ"){event.preventDefault();void resumeBookmark();return;}
      if(isEditor&&commandKey&&event.altKey&&!event.shiftKey&&event.code==="KeyL"&&canRun("thought-lens",captureContext(),isEditor)){
        event.preventDefault();void runCommand("thought-lens");return;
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
    const showHelp = () => {if(!panel){openingFocusRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;const captured=captureContext();setContext(captured);bookmarkSnapshotRef.current=isEditor?captureBookmark(currentMemoId,captured.field,captured.row):null;skipRestoreRef.current=false;}setPanel("help");};
    const showCommands = () => openCommands();
    const resumeFromHome=(event:Event)=>{void resumeBookmark((event as CustomEvent<unknown>).detail);};
    window.addEventListener("kakidas:resume-bookmark",resumeFromHome);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("kakidas:show-shortcuts", showHelp);
    window.addEventListener("kakidas:open-command-palette", showCommands);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("kakidas:show-shortcuts", showHelp);
      window.removeEventListener("kakidas:open-command-palette", showCommands);
      window.removeEventListener("kakidas:resume-bookmark",resumeFromHome);
    };
  });

  useEffect(() => {
    if (!panel) return;
    const previousFocus = openingFocusRef.current;
    const unlock = lockBodyScroll();
    const frame = window.requestAnimationFrame(() => {
      if (panel === "commands" || panel==="jump") searchRef.current?.focus({ preventScroll: true });
      else helpRef.current?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      unlock();
      if (!skipRestoreRef.current && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [panel]);

  useEffect(()=>{
    if(panel==="commands"||panel==="jump")dialogRef.current?.querySelector(".command-palette__item--active")?.scrollIntoView({block:"nearest"});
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

  return <>{bookmarkNotice&&<div className="thought-bookmark-notice" role="status">{bookmarkNotice}<button type="button" onClick={()=>setBookmarkNotice("")} aria-label="通知を閉じる">×</button></div>}{panel ? (
    <div className="command-palette-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget && !jumpBusyRef.current) setPanel(null);
    }}>
      <section ref={dialogRef} className="command-palette" role="dialog" aria-modal="true"
        aria-labelledby="command-palette-title" onKeyDown={handleDialogKeys}>
        <header className="command-palette__header">
          <div>
            <span className="command-palette__eyebrow">KAKIDAS / COMMANDS</span>
            <h2 id="command-palette-title">{panel === "jump" ? "どこへ行く？" : panel === "commands" ? "何をする？" : "キーボード操作"}</h2>
          </div>
          <button ref={helpRef} className="command-palette__close" type="button" disabled={isCreating} onClick={() => setPanel(null)} aria-label="閉じる">Esc ×</button>
        </header>
        {panel === "jump" ? (
          <>
            <div className="command-palette__jump-tabs" role="group" aria-label="検索範囲">
              <button type="button" aria-pressed={jumpScope==="memos"} disabled={isCreating} onClick={()=>changeJumpScope("memos")}>メモ</button>
              {isEditor && <button type="button" aria-pressed={jumpScope==="rows"} disabled={isCreating} onClick={()=>changeJumpScope("rows")}>このメモの論点</button>}
            </div>
            <input ref={searchRef} type="search" aria-label="移動先を検索" className="command-palette__search"
              placeholder={jumpScope==="memos"?"メモのタイトル・タグ":"論点の言葉・親の見出し"}
              value={query} onChange={e=>{setQuery(e.target.value);setSelectedIndex(0);setError("");}}
              onKeyDown={e=>{
                if(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||e.key==="Process"||jumpBusyRef.current)return;
                if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setSelectedIndex((activeIndex+(e.key==="ArrowDown"?1:Math.max(1,resultCount)-1))%Math.max(1,resultCount));}
                if(e.key==="Enter"&&jumpResults[activeIndex]){e.preventDefault();void runJump(jumpResults[activeIndex]);}
              }}/>
            <p className="command-palette__context">{jumpLoading?"読み込み中…":jumpScope==="memos"?"端末に保存されたメモ · 更新が新しい順":"現在のメモ · 折りたたまれた論点も検索"}</p>
            <div className="command-palette__results" role="group" aria-label="移動先">
              {jumpResults.map((target,index)=><button key={target.kind+":"+target.id} type="button" disabled={isCreating}
                className={"command-palette__item"+(index===activeIndex?" command-palette__item--active":"")}
                onMouseEnter={()=>setSelectedIndex(index)} onClick={()=>void runJump(target)}>
                <span><strong>{target.label}</strong><small>{target.detail}</small></span>
                {target.id===currentMemoId&&target.kind==="memo"?<kbd>現在</kbd>:<span aria-hidden="true">↵</span>}
              </button>)}
              {!jumpLoading&&!jumpLoadError&&!jumpResults.length&&<p className="command-palette__empty">一致する移動先がありません。</p>}
            </div>
            {(error||jumpLoadError)&&<p className="command-palette__error" role="alert">{error||jumpLoadError}</p>}
            <footer className="command-palette__footer">↑ ↓ 選ぶ <span>Enter 移動</span><span>Esc 戻る</span></footer>
          </>
        ) : panel === "commands" ? (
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
            {COMMANDS.filter(command => command.id !== "help" && command.keys && (isEditor || command.id==="new-memo" || command.id==="jump" || command.id==="bookmark-resume")).map(command =>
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
  ) : null}</>;
}

import { useEffect, useRef, useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { memoRepository } from "./repositories/memoRepository";
import { AuthProvider } from "./auth/AuthProvider";
import { CanonicalHostNotice } from "./components/CanonicalHostNotice";
import { EntryTagGroupDragOrder } from "./components/EntryTagGroupDragOrder";
import { KeyboardShortcuts } from "./components/KeyboardShortcuts";
import { MobileInteractionMotion } from "./components/MobileInteractionMotion";
import { TemporaryMemoDock } from "./components/TemporaryMemoDock";
import { MemoEditorPage } from "./pages/MemoEditorPage";
import { MemoListPage } from "./pages/MemoListPage";
import { TagManagerPage } from "./pages/TagManagerPage";

// A direct URL should behave like the existing New Memo button.
function NewMemoPage() {
  const navigate = useNavigate();
  const creationRef = useRef<ReturnType<typeof memoRepository.createMemo> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // StrictMode replays effects in development; reuse the same pending creation.
    const creation = creationRef.current ?? (creationRef.current = memoRepository.createMemo());
    void creation.then(
      (memo) => {
        if (!active) return;
        navigate(`/memos/${memo.id}`, {
          replace: true,
          state: { focusTitle: true, discardUntitledEmptyDraft: true },
        });
      },
      (cause: unknown) => {
        if (!active) return;
        creationRef.current = null;
        setError(cause instanceof Error ? cause.message : "新しいメモを作れませんでした。");
      },
    );
    return () => { active = false; };
  }, [navigate, attempt]);

  return (
    <main style={{ padding: "2rem", textAlign: "center" }}>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" className="primary-button" onClick={() => {
            setError(null);
            setAttempt((value) => value + 1);
          }}>再試行</button>
          {" "}
          <Link to="/" replace>メモ一覧へ</Link>
        </>
      ) : (
        <p role="status">新しいメモを作成中…</p>
      )}
    </main>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CanonicalHostNotice />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<MemoListPage />} />
          <Route path="/new" element={<NewMemoPage />} />
          <Route path="/tags" element={<TagManagerPage />} />
          <Route path="/memos/:memoId" element={<MemoEditorPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <KeyboardShortcuts />
        <EntryTagGroupDragOrder />
        <TemporaryMemoDock />
        <MobileInteractionMotion />
      </BrowserRouter>
    </AuthProvider>
  );
}

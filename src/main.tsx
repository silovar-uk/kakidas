import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ConditionalFormatProvider } from "./components/ConditionalFormat";
import "./styles-index.css";
import "./styles-outline-binding.css";
import { resetBodyScrollLock } from "./lib/bodyScrollLock";
import { closeDatabaseConnection } from "./lib/db";

// 以前のオーバーレイが残したスクロール停止を、起動時に必ず初期化する。
resetBodyScrollLock();

// iPhone Safariでは、タブを切り替えただけでは pagehide が発火しない。
// 一時メモなどのvisibilitychange保存処理が同じイベント内でトランザクションを
// 開けるよう、DB接続の解放は次のタスクへ譲る。
const releaseDatabaseConnection = () => {
  window.setTimeout(() => closeDatabaseConnection(), 0);
};

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    releaseDatabaseConnection();
  }
});

// Safariの戻る／進むやタブ破棄でも、古い画面がメモDBを握り続けないようにする。
window.addEventListener("pagehide", releaseDatabaseConnection);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConditionalFormatProvider><App /></ConditionalFormatProvider>
  </StrictMode>,
);

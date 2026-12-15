# Kakidas UX｜STEP 0–1 / Command palette 2.0

## Scope
- Preserve existing data, canonical origin, all original shortcuts, colors and storage.
- Registry: shared metadata/search ranking, local-only recent command IDs (no memo content).
- Context: selected saved outline row → grow/zoom; editor → color, margin, clean view. Unsaved inline text blocks grow/zoom. Ctrl/⌘+Alt+P is a candidate shortcut for saved rows.
- Existing color, margin, outline actions are reused. No new database schema.

## Baseline from source (not measured)
- Existing 9 palette commands; color, margin and row actions outside palette.
- Existing shortcuts: Ctrl/⌘+K, /, Alt+N with Ctrl/⌘, Shift+1–4 with Ctrl/⌘, Alt+;, Ctrl/⌘+., Ctrl/⌘+Shift+., Alt+Q, Ctrl/⌘+Alt+F, Alt+1–7 in color dialog, Tab/Shift+Tab in outline, Enter, F2, Ctrl/⌘+Enter, Alt+Shift+↑↓, Ctrl+Alt+↑↓, Ctrl/⌘+B, Undo/Redo.
- Timing baseline: not measured; collect on real desktop and iPhone before claiming UX gains.

## Acceptance
1. Ctrl+K opens and Escape restores origin; arrows scroll active choice into view.
2. Japanese IME confirmation does not execute a result. Existing color shortcut works; palette color retains selected keyword and target.
3. Saved outline row can grow or zoom using existing actions; unsaved text must not be overwritten.
4. Recent commands persist only in this browser and are ranked below context actions.
5. Existing build/tests and physical-device smoke checks. No production merge before review.
6. Future: full shortcut dispatcher migration, jump/search, bookmarks, templates, lens. These are not included in this change.

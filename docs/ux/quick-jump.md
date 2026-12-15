# Quick Jump / 破 1
- Ctrl/⌘+Alt+G or Ctrl/⌘+K → メモ・論点へ移動. Same palette, two scopes.
- Local memo title/tag; current memo saved outline rows with ancestor path. Search is NFKC normalized AND matching, label first, recent updates for memos. Up to 80 results; type to narrow.
- Row jump expands ancestors, exits branch zoom, opens outline column/tab and highlights/focuses saved row. Completed targets reveal completed rows if necessary.
- Before navigating, flush drafts and title; block if editing existing item, pending inline row, or active save. Row jump blocks sentence drafts. No database schema change.
- Unit tests cover search order, hierarchy and cycles. Browser/physical-device QA remains required. Existing PR52 quality gate and Vercel passed but old responsive/outline acceptance failed; main responsive also failed, no production merge until diagnosed.
- Future: global body search, recent jump history, previous position restoration, keyboard remapping. Not included.

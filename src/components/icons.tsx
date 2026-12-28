import type { ReactNode } from "react";
function Icon({ children }: { children: ReactNode }) { return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>; }
export function MoreIcon(){return <Icon><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></Icon>}
export function NoteIcon(){return <Icon><path d="M5 4h14v15H9l-4 3z"/><path d="M8 9h8m-8 4h6"/></Icon>}
export function LinkIcon(){return <Icon><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 3a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/></Icon>}
export function TagIcon(){return <Icon><path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8" cy="8" r="1"/></Icon>}
export function CopyIcon(){return <Icon><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></Icon>}
export function ChevronIcon(){return <Icon><path d="m9 6 6 6-6 6"/></Icon>}
export function CloudIcon(){return <Icon><path d="M7 18h11a5 5 0 0 0 .4-10A7 7 0 0 0 5 10a4 4 0 0 0 2 8"/></Icon>}
export function KeyboardIcon(){return <Icon><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01m4 0h.01m4 0h.01m4 0h.01M6 13h.01m4 0h.01m4 0h.01m4 0h.01M7 16h10"/></Icon>}
export function BackIcon(){return <Icon><path d="m14 5-7 7 7 7"/></Icon>}
export function UpIcon(){return <Icon><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></Icon>}
export function DownIcon(){return <Icon><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></Icon>}
export function PullIcon(){return <Icon><path d="M19 5 8 16"/><path d="M8 8v8h8"/></Icon>}

/** アウトライン専用：字下げと並べ替えを文字の矢印ではなく図形で区別する。 */
export function OutdentIcon(){return <Icon><path d="M10 5h11M10 12h11M3 19h18"/><path d="m7 9-4 3 4 3"/></Icon>}
export function IndentIcon(){return <Icon><path d="M3 5h18M12 12h9M3 19h18"/><path d="m4 9 4 3-4 3"/></Icon>}
export function CloseIcon(){return <Icon><path d="M5 5l14 14M19 5 5 19"/></Icon>}
export function CompleteIcon(){return <Icon><circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16 9"/></Icon>}

export function PencilIcon(){return <Icon><path d="M4 20l4.5-1L20 7.5a2.47 2.47 0 0 0-3.5-3.5L5 15.5 4 20Zm10-13 3.5 3.5"/></Icon>}
export function SourceIcon(){return <Icon><path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/></Icon>}
export function PreviewIcon(){return <Icon><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></Icon>}
export function PlusIcon(){return <Icon><path d="M12 5v14M5 12h14"/></Icon>}
export function OpenIcon(){return <Icon><path d="M6 18 18 6M9 6h9v9"/></Icon>}

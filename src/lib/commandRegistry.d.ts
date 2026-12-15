export type CommandId = "new-memo" | "outline" | "paragraph" | "reference" | "insert-time" | "numbering" | "fold-branch" | "fold-level" | "help" | "color" | "margin" | "seisho" | "grow" | "zoom" | "jump" | "template-shuhari" | "template-argument" | "template-sora" | "template-five" | "thought-lens" | "bookmark-save" | "bookmark-resume" | "thought-branch" | "logic-check";
export type Command = { id: CommandId; label: string; detail: string; keys: string; keywords: string };
export const COMMANDS: Command[];
export const HISTORY_KEY: string;
export function normalizeQuery(value:string):string;
export function rankCommands(commands:Command[],query:string,recent?:CommandId[],preferred?:CommandId[]):Command[];
export function rememberCommand(recent:CommandId[],id:CommandId):CommandId[];
export function readCommandHistory(storage:Pick<Storage,"getItem">):CommandId[];

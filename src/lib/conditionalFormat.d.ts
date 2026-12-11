export type FormatTarget = "outline" | "paragraphHeading" | "paragraphBody";
export type FormatOperator = "contains" | "notContains" | "startsWith" | "equals";
export type FormatStyle = {backgroundColor?:string; color?:string; borderColor?:string; fontWeight?:700};
export type FormatRule = {id:string; enabled:boolean; memoId:string|null; target:FormatTarget; operator:FormatOperator; keyword:string; caseSensitive:boolean; style:FormatStyle};
export const FORMAT_STORAGE_KEY: string;
export function isHexColor(value: unknown): value is string;
export function normalizeFormatRules(value: unknown): FormatRule[];
export function matchesFormat(text: string, rule: FormatRule): boolean;
export function resolveFormat(rules: readonly FormatRule[], text:string, target:FormatTarget, memoId:string|null): FormatStyle;

export type QuickFormatProperty = "backgroundColor" | "color" | "borderColor";
export function upsertQuickFormat(rules:readonly FormatRule[], input:{id:string;keyword:string;memoId:string|null;target:FormatTarget;property:QuickFormatProperty;color:string}):FormatRule[];

export type QuickFormatInput = Parameters<typeof upsertQuickFormat>[1];
export function splitQuickKeywords(text:string, bulk?:boolean):string[];
export function applyQuickBatch(rules:readonly FormatRule[], inputs:readonly QuickFormatInput[]):FormatRule[];

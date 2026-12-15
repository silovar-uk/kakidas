import type {QuickFormatProperty,FormatTarget} from "./conditionalFormat.js";
export type Brush={property:QuickFormatProperty;color:string;memoOnly:boolean};
export const BRUSH_KEY:string;
export function normalizeBrush(raw:unknown):Brush|null;
export function readBrush(storage:Pick<Storage,"getItem">):Brush|null;
export function brushInput(brush:Brush|null,selection:{keyword:string;memoId:string;target:FormatTarget}):{keyword:string;memoId:string|null;target:FormatTarget;property:QuickFormatProperty;color:string}|null;

import type {EntryRow,EntryTreeNode} from "../types/memo";
import type {OutlineBindings} from "./outlineBinding";
export type ThoughtLensModel={row:EntryTreeNode;parent:EntryTreeNode|null;children:EntryTreeNode[];descendants:number;openDescendants:number;paragraphs:EntryRow[];references:EntryRow[];duplicateHeading:boolean};
export function buildThoughtLens(rows:EntryTreeNode[],entries:EntryRow[],bindings:OutlineBindings,rowId:string,urlKey:(value:unknown)=>string):ThoughtLensModel|null;

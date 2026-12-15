import type {OutlinePasteItem} from "./outlinePaste.js";
export type OutlineTemplate={id:string;name:string;aliases:string[];items:OutlinePasteItem[]};
export const TEMPLATES:OutlineTemplate[];
export function templateFromSlash(text:string):OutlineTemplate|null;
export function templateFromCommand(id:string):OutlineTemplate|null;

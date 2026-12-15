import type { EntryTreeNode } from "../types/memo";
export type JumpTarget={id:string;kind:"memo"|"row";label:string;detail:string;updatedAt:string};
export function buildJumpRows(rows:EntryTreeNode[]):JumpTarget[];
export function rankJumpTargets(targets:JumpTarget[],query:string):JumpTarget[];

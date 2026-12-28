import type { EntryRow, EntryUpdate } from "../types/memo";

type ReferenceRow = Pick<EntryRow, "kind" | "content" | "heading" | "link_url">;
export function acceptsAutoTitle(row: ReferenceRow, fetchedUrl: string): boolean;
export function resolveReferenceTitlePatch(
  row: ReferenceRow | undefined,
  patch: EntryUpdate,
): { content?: string; fetchUrl?: string };

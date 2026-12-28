import { getOutlineBindings, outlineHeadingText } from "../lib/outlineBinding";
import { acceptsAutoTitle } from "../lib/referenceTitlePatch.js";
import { normalizeHeadingColor, legacyCloudWouldLoseHeadingColor } from "../lib/headingColor.js";
import {
  type BackupPayload,
  type CloudImportMode,
  type CloudImportResult,
  type CompletedEntriesDeletionResult,
  type EntryDeletionResult,
  type EntryInsert,
  type EntryInsertPosition,
  type EntryKind,
  type EntryRow,
  type EntryUpdate,
  type EntryUpdateOptions,
  canMoveEntryToKind,
  type LegacyEntryRow,
  type LegacyMemoSyncMetaRow,
  type MemoCloudSnapshot,
  type MemoEntryCounts,
  type MemoInsert,
  type MemoListItem,
  type MemoRow,
  type LegacyMemoRow,
  type MemoSyncMetaRow,
  type MemoUpdate,
  type MemoWithEntries,
  createId,
  createLocalSyncMeta,
  formatDefaultMemoTitle,
  formatDerivedMemoTitle,
  isCloudLinked,
  getMemoTagKey,
  getEntryTagKey,
  normalizeMemoRow,
  normalizeMemoTag,
  normalizeEntryTag,
  normalizeMemoSyncMeta,
  normalizeEntryRow,
  normalizeLinkUrlForSave,
  normalizeSatisfaction,
  normalizeCompletion,
  nowIso,
} from "../types/memo";
import type { OutlinePasteItem } from "../lib/outlinePaste.js";
import { planOutlineCompletion, type OutlineCompletionChange } from "../lib/outlineCompletion.js";
import {
  STORE_NAMES,
  getDatabase,
  requestToPromise,
  transactionToPromise,
} from "../lib/db";
import {
  buildEntryDraftId,
  hasMeaningfulEntryDraft,
  type EntryDraftRow,
} from "./draftRepository";

/**
 * UIはこのinterfaceだけを見る。
 * IndexedDBの読み書きはここへ閉じ込め、将来の同期実装はCloudRepository側に足す。
 */
export type MemoFromEntryResult = {
  memo: MemoRow;
  entry: EntryRow;
  source_entry_id: string;
};

/** タグ名の一括変更・解除結果。複数メモをまたぐが、処理は1トランザクションで完結する。 */
export type MemoTagBulkUpdateResult = {
  previous_tag: string;
  tag: string | null;
  updated_count: number;
  memo_ids: string[];
};

/** 同じメモ・同じ区分の項目タグをまとめて別名へ置き換えた結果。 */
export type EntryTagBulkUpdateResult = {
  memo_id: string;
  kind: EntryKind;
  previous_tag: string;
  tag: string;
  updated_count: number;
};

export type MemoDeletionUndoSummary = {
  id: "latest";
  count: number;
  titles: string[];
  created_at: string;
};

type MemoDeletionUndoBatch = MemoDeletionUndoSummary & {
  memos: MemoRow[];
  entries: EntryRow[];
  sync_metas: MemoSyncMetaRow[];
  drafts: EntryDraftRow[];
};

export type OutlinePasteBatchResult = {
  memo_id: string;
  created: EntryRow[];
  edited?: { id: string; before: string; after: string };
};

/** Delete at line end joins two sibling bullets in a single IndexedDB transaction. */
export type OutlineJoinResult = {
  memo_id: string;
  current_id: string;
  next_id: string;
  before: string;
  after: string;
  next_content: string;
  merged_at: string;
  updated_paragraph_ids: string[];
};

export interface MemoRepository {
  listMemos(): Promise<MemoListItem[]>;
  getMemo(memoId: string): Promise<MemoWithEntries | null>;
  /** クラウド送信用。削除済みEntryも含める。 */
  getMemoSnapshot(memoId: string): Promise<MemoCloudSnapshot | null>;
  /** クラウドの完全なスナップショットを、IndexedDBへ一括取り込みする。 */
  importCloudSnapshot(
    snapshot: MemoCloudSnapshot,
    cloudUserId: string,
    mode: CloudImportMode,
  ): Promise<CloudImportResult>;

  createMemo(input?: Partial<MemoInsert>): Promise<MemoRow>;
  /** 元の項目を残したまま、同じ区分の新しいメモを作る。 */
  createMemoFromEntry(entryId: string): Promise<MemoFromEntryResult>;
  updateMemo(memoId: string, patch: MemoUpdate): Promise<MemoRow>;
  /** 同じタグのメモをまとめて別名へ置き換える。 */
  renameTag(currentTag: string, nextTag: string): Promise<MemoTagBulkUpdateResult>;
  /** 同じタグのメモから、タグだけをまとめて外す。 */
  clearTag(currentTag: string): Promise<MemoTagBulkUpdateResult>;
  deleteMemo(memoId: string): Promise<void>;
  deleteMemosBatch(memoIds: string[]): Promise<MemoDeletionUndoSummary>;
  getLastMemoDeletion(): Promise<MemoDeletionUndoSummary | null>;
  undoLastMemoDeletion(): Promise<void>;
  /** 新規作成直後の既定タイトル・項目なしメモだけを、安全に破棄する。 */
  discardUntitledEmptyMemo(memoId: string): Promise<boolean>;

  createEntry(
    input: Omit<EntryInsert, "created_at" | "updated_at">,
    position?: EntryInsertPosition,
    draftId?: string,
    outlineIndex?: number,
  ): Promise<EntryRow>;
  updateEntry(entryId: string, patch: EntryUpdate, options?: EntryUpdateOptions): Promise<EntryRow>;
  joinOutlineWithNext(currentId: string, nextId: string, expectedCurrent: string, expectedNext: string, currentDraft: string): Promise<OutlineJoinResult>;
  undoOutlineJoin(join: OutlineJoinResult): Promise<void>;
  setOutlineCompletion(entryId: string, completed: boolean): Promise<OutlineCompletionChange[]>;
  restoreOutlineCompletion(changes: OutlineCompletionChange[]): Promise<void>;
  pasteOutlineBatch(memoId: string, items: OutlinePasteItem[], parentId: string | null, index: number,
    options?: { targetId?: string; expectedContent?: string; draftId?: string; metadata?: { tag?: string | null; note?: string; link_url?: string } }): Promise<OutlinePasteBatchResult>;
  undoOutlinePasteBatch(batch: OutlinePasteBatchResult): Promise<void>;
  redoOutlinePasteBatch(batch: OutlinePasteBatchResult): Promise<OutlinePasteBatchResult>;
  /** アウトラインの移動・階層変更を一括保存。子孫は親IDのまま追随する。 */
  relocateOutlineEntry(entryId: string, parentId: string | null, index: number): Promise<void>;
  /** 同じメモ・同じ区分の項目タグをまとめて別名へ置き換える。 */
  renameEntryTag(
    memoId: string,
    kind: EntryKind,
    currentTag: string,
    nextTag: string,
  ): Promise<EntryTagBulkUpdateResult>;
  /** 個別削除。親の場合は子孫もまとめてソフト削除し、Undo用の情報を返す。 */
  deleteEntry(entryId: string, options?: { requireLeaf?: boolean }): Promise<EntryDeletionResult>;
  /** 直前の個別削除を元に戻す。 */
  restoreEntries(entryIds: string[]): Promise<void>;
  /** 指定したWord / Sentence / Paragraphの内容をまとめてソフト削除する。 */
  deleteEntriesByKind(memoId: string, kind: EntryKind): Promise<number>;
  /** 完了済みだけをまとめてソフト削除する。未完了の子孫は残す。 */
  deleteCompletedEntries(memoId: string): Promise<CompletedEntriesDeletionResult>;

  /** 別の区分へ移す。移動先ではルート項目になる。 */
  moveEntryToKind(entryId: string, targetKind: EntryKind): Promise<void>;

  getSyncMeta(memoId: string): Promise<MemoSyncMetaRow>;
  saveSyncMeta(meta: MemoSyncMetaRow): Promise<MemoSyncMetaRow>;

  exportBackup(): Promise<BackupPayload>;
  importBackup(payload: BackupPayload): Promise<void>;
}

function compareEntries(a: EntryRow, b: EntryRow): number {
  if (a.sort_order !== b.sort_order) {
    return a.sort_order - b.sort_order;
  }

  return a.created_at.localeCompare(b.created_at);
}

function compareEntriesForDisplay(a: EntryRow, b: EntryRow): number {
  if (a.is_completed !== b.is_completed) {
    return Number(a.is_completed) - Number(b.is_completed);
  }

  return compareEntries(a, b);
}

function getEmptyCounts(): MemoEntryCounts {
  return { word: 0, sentence: 0, paragraph: 0 };
}

class IndexedDbMemoRepository implements MemoRepository {
  async listMemos(): Promise<MemoListItem[]> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readonly",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const [rawMemos, entries, syncMetas] = await Promise.all([
      requestToPromise(memoStore.getAll() as IDBRequest<LegacyMemoRow[]>),
      requestToPromise(entryStore.getAll() as IDBRequest<LegacyEntryRow[]>),
      requestToPromise(
        syncMetaStore.getAll() as IDBRequest<LegacyMemoSyncMetaRow[]>,
      ),
    ]);

    const memos = rawMemos.map(normalizeMemoRow);
    const countsByMemoId = new Map<string, MemoEntryCounts>();

    for (const rawEntry of entries) {
      const entry = normalizeEntryRow(rawEntry);
      if (entry.deleted_at !== null) continue;

      const counts = countsByMemoId.get(entry.memo_id) ?? getEmptyCounts();
      counts[entry.kind] += 1;
      countsByMemoId.set(entry.memo_id, counts);
    }

    const syncMetaByMemoId = new Map(
      syncMetas.map((meta) => [
        meta.memo_id,
        normalizeMemoSyncMeta(meta, meta.memo_id),
      ]),
    );

    return memos
      .filter((memo) => memo.deleted_at === null)
      .map((memo) => ({
        ...memo,
        sync_meta: syncMetaByMemoId.get(memo.id) ?? createLocalSyncMeta(memo.id),
        entry_counts: countsByMemoId.get(memo.id) ?? getEmptyCounts(),
      }))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async getMemo(memoId: string): Promise<MemoWithEntries | null> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readonly",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const rawMemo = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<LegacyMemoRow | undefined>,
    );
    const memo = rawMemo ? normalizeMemoRow(rawMemo) : undefined;

    if (!memo || memo.deleted_at !== null) {
      return null;
    }

    const [entries, syncMeta] = await Promise.all([
      this.getEntriesForMemo(entryStore, memoId),
      this.getSyncMetaFromStore(syncMetaStore, memoId),
    ]);

    return {
      ...memo,
      entries: entries.filter((entry) => entry.deleted_at === null),
      sync_meta: syncMeta ?? createLocalSyncMeta(memoId),
    };
  }

  async getMemoSnapshot(memoId: string): Promise<MemoCloudSnapshot | null> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries],
      "readonly",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);

    const rawMemo = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<LegacyMemoRow | undefined>,
    );
    const memo = rawMemo ? normalizeMemoRow(rawMemo) : undefined;

    if (!memo || memo.deleted_at !== null) {
      return null;
    }

    const entries = await this.getEntriesForMemo(entryStore, memoId);

    return { memo, entries };
  }

  async importCloudSnapshot(
    snapshot: MemoCloudSnapshot,
    cloudUserId: string,
    mode: CloudImportMode,
  ): Promise<CloudImportResult> {
    const sourceMemo = normalizeMemoRow(snapshot.memo);

    if (sourceMemo.deleted_at !== null) {
      throw new Error("削除済みのクラウドメモは取り込めません。");
    }

    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const importedAt = nowIso();

    const existingMemo = await requestToPromise(
      memoStore.get(sourceMemo.id) as IDBRequest<MemoRow | undefined>,
    );

    if (mode === "preserve" && existingMemo?.deleted_at === null) {
      transaction.abort();
      throw new Error(
        "このメモはすでにこの端末にあります。クラウド版を複製して取り込んでください。",
      );
    }

    if (mode === "replace" && (!existingMemo || existingMemo.deleted_at !== null)) {
      transaction.abort();
      throw new Error("更新するローカルメモが見つかりません。");
    }

    const existingMeta = await this.getSyncMetaFromStore(
      syncMetaStore,
      sourceMemo.id,
    );

    if (
      mode === "replace" &&
      (existingMeta?.cloud_state === "changed_after_upload" ||
        existingMeta?.cloud_state === "conflict")
    ) {
      transaction.abort();
      throw new Error(
        "この端末でもメモが更新されています。上書きせず、クラウド版を複製して取り込んでください。",
      );
    }

    const sourceEntries = snapshot.entries
      .map(normalizeEntryRow)
      .filter((entry) => entry.memo_id === sourceMemo.id);

    let importedMemo: MemoRow;
    let importedEntries: EntryRow[];

    if (mode === "clone") {
      const copiedMemoId = createId();
      const entryIdMap = new Map(
        sourceEntries.map((entry) => [entry.id, createId()]),
      );

      importedMemo = {
        ...sourceMemo,
        id: copiedMemoId,
        user_id: cloudUserId,
        title: `${sourceMemo.title}（クラウド版）`,
        created_at: importedAt,
        updated_at: importedAt,
        deleted_at: null,
      };

      importedEntries = sourceEntries.map((entry) => ({
        ...entry,
        id: entryIdMap.get(entry.id) ?? createId(),
        memo_id: copiedMemoId,
        user_id: cloudUserId,
        parent_id: entry.parent_id
          ? (entryIdMap.get(entry.parent_id) ?? null)
          : null,
        outline_row_id: entry.outline_row_id ? (entryIdMap.get(entry.outline_row_id) ?? "") : entry.outline_row_id,
        // 複製して取り込んでも、「いつ書いた項目か」は元の記録を残す。
        created_at: entry.created_at,
        updated_at: entry.updated_at,
      }));
    } else {
      importedMemo = {
        ...sourceMemo,
        user_id: cloudUserId,
        deleted_at: null,
      };

      importedEntries = sourceEntries.map((entry) => ({
        ...entry,
        memo_id: importedMemo.id,
        user_id: cloudUserId,
      }));

      // 「更新を取り込む」では、クラウドに存在しないローカルEntryを
      // ソフト削除して、クラウドのスナップショットに完全に揃える。
      const existingEntries = await this.getEntriesForMemo(
        entryStore,
        sourceMemo.id,
      );
      if (legacyCloudWouldLoseHeadingColor(existingEntries, sourceEntries)) {
        transaction.abort();
        throw new Error("この端末に見出し色があります。旧クラウド版で上書きすると色が失われるため中止しました。クラウド版を複製するか、SQL更新後に同期してください。");
      }
      if (existingEntries.some(entry => entry.deleted_at === null && entry.kind === "paragraph" && entry.outline_row_id != null)
        && sourceEntries.every(entry => entry.outline_row_id === undefined)) {
        transaction.abort();
        throw new Error("旧クラウド版で上書きすると段落の紐づけが失われます。クラウド版を複製するか、SQL更新後に同期してください。");
      }
      const sourceEntryIds = new Set(sourceEntries.map((entry) => entry.id));

      for (const entry of existingEntries) {
        if (!sourceEntryIds.has(entry.id)) {
          entryStore.put({
            ...entry,
            updated_at: importedAt,
            deleted_at: importedAt,
          } satisfies EntryRow);
        }
      }
    }

    memoStore.put(importedMemo);

    for (const entry of importedEntries) {
      entryStore.put(entry);
    }

    if (mode === "clone") {
      syncMetaStore.put({
        ...createLocalSyncMeta(importedMemo.id),
        updated_at: importedAt,
      } satisfies MemoSyncMetaRow);
    } else {
      const currentMeta = existingMeta ?? createLocalSyncMeta(importedMemo.id);

      syncMetaStore.put({
        ...currentMeta,
        memo_id: importedMemo.id,
        cloud_state: "uploaded",
        cloud_user_id: cloudUserId,
        last_uploaded_at: currentMeta.last_uploaded_at,
        last_downloaded_at: importedAt,
        last_cloud_updated_at: sourceMemo.updated_at,
        last_uploaded_hash: null,
        last_error: null,
        updated_at: importedAt,
      } satisfies MemoSyncMetaRow);
    }

    await transactionToPromise(transaction);

    return {
      memo: importedMemo,
      source_memo_id: sourceMemo.id,
      mode,
      imported_entry_count: importedEntries.filter(
        (entry) => entry.deleted_at === null,
      ).length,
    };
  }

  async createMemo(input: Partial<MemoInsert> = {}): Promise<MemoRow> {
    const timestamp = input.created_at ?? nowIso();

    const memo: MemoRow = {
      id: input.id ?? createId(),
      user_id: input.user_id ?? null,
      title: input.title?.trim() || formatDefaultMemoTitle(new Date(timestamp)),
      tag: normalizeMemoTag(input.tag),
      created_at: timestamp,
      updated_at: input.updated_at ?? timestamp,
      deleted_at: input.deleted_at ?? null,
    };

    const db = await getDatabase();
    const transaction = db.transaction(STORE_NAMES.memos, "readwrite");
    const store = transaction.objectStore(STORE_NAMES.memos);

    store.put(memo);

    await transactionToPromise(transaction);

    return memo;
  }

  /**
   * 項目を「新しいメモにする」。元の項目は変更せず、本文・タグ・備考・リンク・満足度を
   * 新メモのルート項目へ複製する。メモと項目は同じトランザクションで作るため、
   * 途中で失敗して片方だけ残ることはない。
   */
  async createMemoFromEntry(entryId: string): Promise<MemoFromEntryResult> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const sourceEntry = await this.requireActiveEntry(entryStore, entryId, transaction);
    const sourceMemo = await requestToPromise(
      memoStore.get(sourceEntry.memo_id) as IDBRequest<MemoRow | undefined>,
    );

    if (!sourceMemo || sourceMemo.deleted_at !== null) {
      transaction.abort();
      throw new Error("元のメモが見つかりません。");
    }

    const timestamp = nowIso();
    const memoId = createId();
    const memo: MemoRow = {
      id: memoId,
      user_id: sourceEntry.user_id ?? sourceMemo.user_id,
      title: formatDerivedMemoTitle(
        new Date(timestamp),
        sourceEntry.heading || sourceEntry.content,
      ),
      tag: null,
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
    };
    const entry: EntryRow = {
      id: createId(),
      memo_id: memoId,
      user_id: memo.user_id,
      kind: sourceEntry.kind,
      parent_id: null,
      content: sourceEntry.content,
      heading: sourceEntry.kind === "paragraph" ? sourceEntry.heading : "",
      heading_color: sourceEntry.kind === "paragraph" ? sourceEntry.heading_color : undefined,
      tag: sourceEntry.tag,
      note: sourceEntry.note,
      link_url: sourceEntry.link_url,
      satisfaction: sourceEntry.satisfaction,
      // 別メモで続きを書くための起点なので、完了済みでも新メモ側は未完了に戻す。
      is_completed: false,
      sort_order: 0,
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
    };

    memoStore.put(memo);
    entryStore.put(entry);
    syncMetaStore.put({
      ...createLocalSyncMeta(memoId),
      updated_at: timestamp,
    } satisfies MemoSyncMetaRow);

    await transactionToPromise(transaction);

    return { memo, entry, source_entry_id: sourceEntry.id };
  }

  async updateMemo(memoId: string, patch: MemoUpdate): Promise<MemoRow> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const store = transaction.objectStore(STORE_NAMES.memos);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const rawCurrent = await requestToPromise(
      store.get(memoId) as IDBRequest<LegacyMemoRow | undefined>,
    );
    const current = rawCurrent ? normalizeMemoRow(rawCurrent) : undefined;

    if (!current || current.deleted_at !== null) {
      transaction.abort();
      throw new Error("対象のメモが見つかりません。");
    }

    const timestamp = patch.updated_at ?? nowIso();
    const { title: patchTitle, tag: patchTag, ...restPatch } = patch;

    const next: MemoRow = {
      ...current,
      ...restPatch,
      title:
        patchTitle === undefined
          ? current.title
          : patchTitle.trim(),
      tag: patchTag === undefined ? current.tag : normalizeMemoTag(patchTag),
      updated_at: timestamp,
    };

    store.put(next);
    await this.markMemoChangedWithinTransaction(syncMetaStore, memoId, timestamp);

    await transactionToPromise(transaction);

    return next;
  }

  async renameTag(
    currentTag: string,
    nextTag: string,
  ): Promise<MemoTagBulkUpdateResult> {
    return this.updateTagAcrossMemos(currentTag, normalizeMemoTag(nextTag));
  }

  async clearTag(currentTag: string): Promise<MemoTagBulkUpdateResult> {
    return this.updateTagAcrossMemos(currentTag, null);
  }

  private async updateTagAcrossMemos(
    currentTag: string,
    nextTag: string | null,
  ): Promise<MemoTagBulkUpdateResult> {
    const currentKey = getMemoTagKey(currentTag);
    if (!currentKey) {
      throw new Error("変更するタグを確認してください。");
    }

    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );
    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const rawMemos = await requestToPromise(
      memoStore.getAll() as IDBRequest<LegacyMemoRow[]>,
    );
    const timestamp = nowIso();
    const matchingMemos = rawMemos
      .map(normalizeMemoRow)
      .filter(
        (memo) =>
          memo.deleted_at === null && getMemoTagKey(memo.tag) === currentKey,
      );

    for (const memo of matchingMemos) {
      memoStore.put({
        ...memo,
        tag: nextTag,
        updated_at: timestamp,
      } satisfies MemoRow);
      await this.markMemoChangedWithinTransaction(syncMetaStore, memo.id, timestamp);
    }

    await transactionToPromise(transaction);

    return {
      previous_tag: normalizeMemoTag(currentTag) ?? currentTag,
      tag: nextTag,
      updated_count: matchingMemos.length,
      memo_ids: matchingMemos.map((memo) => memo.id),
    };
  }

  /** 最新の一括削除だけを復元可能にする。再読み込みしても失われない。 */
  async getLastMemoDeletion(): Promise<MemoDeletionUndoSummary | null> {
    const db = await getDatabase();
    const tx = db.transaction(STORE_NAMES.memoDeletionUndo, "readonly");
    const batch = await requestToPromise(
      tx.objectStore(STORE_NAMES.memoDeletionUndo).get("latest") as IDBRequest<MemoDeletionUndoBatch | undefined>,
    );
    return batch
      ? { id: batch.id, count: batch.count, titles: batch.titles, created_at: batch.created_at }
      : null;
  }

  async deleteMemosBatch(memoIds: string[]): Promise<MemoDeletionUndoSummary> {
    const ids = [...new Set(memoIds)].filter(Boolean);
    if (ids.length === 0) throw new Error("削除するメモを選んでください。");

    const db = await getDatabase();
    const tx = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta, STORE_NAMES.drafts, STORE_NAMES.memoDeletionUndo],
      "readwrite",
    );
    const memoStore = tx.objectStore(STORE_NAMES.memos);
    const entryStore = tx.objectStore(STORE_NAMES.entries);
    const syncMetaStore = tx.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = tx.objectStore(STORE_NAMES.drafts);
    const undoStore = tx.objectStore(STORE_NAMES.memoDeletionUndo);

    try {
      // 変更前にすべての対象が存在することを確かめる。
      const rawMemos = await Promise.all(ids.map((id) =>
        requestToPromise(memoStore.get(id) as IDBRequest<LegacyMemoRow | undefined>),
      ));
      if (rawMemos.some((memo) => !memo || normalizeMemoRow(memo).deleted_at !== null)) {
        throw new Error("選択中のメモが変更されました。再読み込みして選び直してください。");
      }
      const [entryGroups, rawSyncMetas, draftGroups] = await Promise.all([
        Promise.all(ids.map((id) => this.getEntriesForMemo(entryStore, id))),
        Promise.all(ids.map((id) =>
          requestToPromise(syncMetaStore.get(id) as IDBRequest<MemoSyncMetaRow | undefined>),
        )),
        Promise.all(ids.map((id) =>
          requestToPromise(draftStore.index("by_memo_id").getAll(id) as IDBRequest<EntryDraftRow[]>),
        )),
      ]);

      const memos = rawMemos.map((memo) => normalizeMemoRow(memo!));
      const entries = entryGroups.flat();
      const drafts = draftGroups.flat();
      const deletedAt = nowIso();
      const batch: MemoDeletionUndoBatch = {
        id: "latest",
        count: memos.length,
        titles: memos.map((memo) => memo.title),
        created_at: deletedAt,
        memos,
        entries,
        sync_metas: rawSyncMetas.filter((meta): meta is MemoSyncMetaRow => Boolean(meta)),
        drafts,
      };

      // 復元用スナップショットと削除操作は同じトランザクションにする。
      undoStore.put(batch);
      for (const memo of memos) {
        memoStore.put({ ...memo, updated_at: deletedAt, deleted_at: deletedAt } satisfies MemoRow);
        syncMetaStore.delete(memo.id);
      }
      for (const entry of entries) {
        if (entry.deleted_at === null) {
          entryStore.put({ ...entry, updated_at: deletedAt, deleted_at: deletedAt } satisfies EntryRow);
        }
      }
      for (const draft of drafts) draftStore.delete(draft.id);

      await transactionToPromise(tx);
      return { id: batch.id, count: batch.count, titles: batch.titles, created_at: batch.created_at };
    } catch (error) {
      try { tx.abort(); } catch { /* already settled */ }
      throw error;
    }
  }

  async undoLastMemoDeletion(): Promise<void> {
    const db = await getDatabase();
    const tx = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta, STORE_NAMES.drafts, STORE_NAMES.memoDeletionUndo],
      "readwrite",
    );
    const memoStore = tx.objectStore(STORE_NAMES.memos);
    const entryStore = tx.objectStore(STORE_NAMES.entries);
    const syncMetaStore = tx.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = tx.objectStore(STORE_NAMES.drafts);
    const undoStore = tx.objectStore(STORE_NAMES.memoDeletionUndo);

    try {
      const batch = await requestToPromise(
        undoStore.get("latest") as IDBRequest<MemoDeletionUndoBatch | undefined>,
      );
      if (!batch) throw new Error("復元できる一括削除がありません。");
      const currentMemos = await Promise.all(batch.memos.map((memo) =>
        requestToPromise(memoStore.get(memo.id) as IDBRequest<LegacyMemoRow | undefined>),
      ));
      if (currentMemos.some((memo) => !memo || normalizeMemoRow(memo).deleted_at === null)) {
        throw new Error("削除後にメモの状態が変更されました。安全のため復元を中止しました。");
      }
      for (const memo of batch.memos) memoStore.put(memo);
      for (const entry of batch.entries) entryStore.put(entry);
      for (const meta of batch.sync_metas) syncMetaStore.put(meta);
      for (const draft of batch.drafts) draftStore.put(draft);
      undoStore.delete("latest");
      await transactionToPromise(tx);
    } catch (error) {
      try { tx.abort(); } catch { /* already settled */ }
      throw error;
    }
  }

  async deleteMemo(memoId: string): Promise<void> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [
        STORE_NAMES.memos,
        STORE_NAMES.entries,
        STORE_NAMES.memoSyncMeta,
        STORE_NAMES.drafts,
      ],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = transaction.objectStore(STORE_NAMES.drafts);

    const current = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<MemoRow | undefined>,
    );

    if (!current || current.deleted_at !== null) {
      transaction.abort();
      throw new Error("対象のメモが見つかりません。");
    }

    const deletedAt = nowIso();

    memoStore.put({
      ...current,
      updated_at: deletedAt,
      deleted_at: deletedAt,
    } satisfies MemoRow);

    const entries = await this.getEntriesForMemo(entryStore, memoId);

    for (const entry of entries) {
      if (entry.deleted_at === null) {
        entryStore.put({
          ...entry,
          updated_at: deletedAt,
          deleted_at: deletedAt,
        } satisfies EntryRow);
      }
    }

    // Phase 2では「ローカルからの削除」をクラウドへ自動反映しない。
    // 後で取り込み機能を作る時に、明示削除のUXを別途設計する。
    syncMetaStore.delete(memoId);

    const draftKeys = await requestToPromise(
      draftStore.index("by_memo_id").getAllKeys(memoId),
    );
    draftKeys.forEach((draftKey) => draftStore.delete(draftKey));

    await transactionToPromise(transaction);
  }

  /**
   * 新規作成しただけで内容を書かなかったメモを片付ける。
   * UI側の表示状態を信用せず、IndexedDB内でも「既定タイトル・有効な項目0件」を
   * 同じトランザクションで確認してから削除するため、入力済みのメモは誤って消えない。
   */
  async discardUntitledEmptyMemo(memoId: string): Promise<boolean> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [
        STORE_NAMES.memos,
        STORE_NAMES.entries,
        STORE_NAMES.memoSyncMeta,
        STORE_NAMES.drafts,
      ],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = transaction.objectStore(STORE_NAMES.drafts);

    const current = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<MemoRow | undefined>,
    );

    if (!current || current.deleted_at !== null) {
      await transactionToPromise(transaction);
      return false;
    }

    const entries = await this.getEntriesForMemo(entryStore, memoId);
    const defaultTitle = formatDefaultMemoTitle(new Date(current.created_at));
    const hasActiveEntry = entries.some((entry) => entry.deleted_at === null);
    const drafts = await requestToPromise(
      draftStore.index("by_memo_id").getAll(memoId) as IDBRequest<EntryDraftRow[]>,
    );
    // 古い期限や未対応バージョンで書きかけのメモを誤破棄しない。
    // 内容を読めないレコードも保護対象とし、下書きが一件でもあれば空メモとは見なさない。
    const hasActiveDraft = drafts.length > 0;

    if (current.title !== defaultTitle || hasActiveEntry || hasActiveDraft) {
      // 入力済みのメモには一切書き込まず、そのまま残す。
      await transactionToPromise(transaction);
      return false;
    }

    const deletedAt = nowIso();

    memoStore.put({
      ...current,
      updated_at: deletedAt,
      deleted_at: deletedAt,
    } satisfies MemoRow);

    // 新規の空メモでも、過去に誤って同期情報だけ作られていた場合を残さない。
    syncMetaStore.delete(memoId);

    drafts.forEach((draft) => draftStore.delete(draft.id));

    await transactionToPromise(transaction);
    return true;
  }

  async createEntry(
    input: Omit<EntryInsert, "created_at" | "updated_at">,
    position: EntryInsertPosition = "bottom",
    draftId?: string,
    outlineIndex?: number,
  ): Promise<EntryRow> {
    const content = input.kind === "paragraph" ? input.content : input.content.trim();

    if (!content.trim() && input.kind !== "sentence") {
      throw new Error("この区分では空の内容を保存できません。");
    }

    const db = await getDatabase();

    const transaction = db.transaction(
      [
        STORE_NAMES.memos,
        STORE_NAMES.entries,
        STORE_NAMES.memoSyncMeta,
        STORE_NAMES.drafts,
      ],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = transaction.objectStore(STORE_NAMES.drafts);

    const memo = await requestToPromise(
      memoStore.get(input.memo_id) as IDBRequest<MemoRow | undefined>,
    );

    if (!memo || memo.deleted_at !== null) {
      transaction.abort();
      throw new Error("保存先のメモが見つかりません。");
    }

    const existingEntries = await this.getEntriesForMemo(entryStore, input.memo_id);
    const parentId = input.parent_id ?? null;
    const linkedRow = input.kind === "paragraph" && input.outline_row_id
      ? existingEntries.find(row => row.id === input.outline_row_id && row.kind === "sentence" && row.deleted_at === null)
      : undefined;
    if (input.kind === "paragraph" && input.outline_row_id && !linkedRow) {
      transaction.abort();
      throw new Error("紐づけ先のアウトラインが見つかりません。解除するか選び直してください。");
    }

    if (parentId !== null) {
      const parent = existingEntries.find(
        (entry) =>
          entry.id === parentId &&
          entry.deleted_at === null &&
          entry.kind === input.kind,
      );

      if (!parent) {
        transaction.abort();
        throw new Error("親にする項目が見つかりません。");
      }
    }

    const siblings = this.getActiveSiblings(existingEntries, input.kind, parentId);
    const timestamp = nowIso();
    // sort_orderは親・種別ごとの表示順。先頭追加では最小値より1つ前、
    // 末尾追加では最大値より1つ後を採用して、既存の順番を崩さない。
    // アウトラインの挿入位置を兄弟の並びと同一トランザクションで確定する。
    // 作成後に別トランザクションで移動すると、失敗時に項目が重複するため避ける。
    // 段落は親なしのときだけ、文書の順で位置を指定できる(書き口が段落の後ろに入るため)。
    const canInsertAt = input.kind === "sentence" || (input.kind === "paragraph" && parentId === null);
    const insertAt = canInsertAt && outlineIndex !== undefined
      ? Math.max(0, Math.min(Math.floor(outlineIndex), siblings.length))
      : null;
    if (insertAt !== null) {
      // 画面の手動順(完了を末尾へ寄せない順)で数え直し、見えている位置と保存する位置を一致させる。
      siblings.sort(compareEntries);
      siblings.forEach((sibling, i) => {
        const next = i >= insertAt ? i + 1 : i;
        if (sibling.sort_order !== next) {
          entryStore.put({ ...sibling, sort_order: next, updated_at: timestamp } satisfies EntryRow);
        }
      });
    }
    const nextSortOrder = insertAt ?? input.sort_order ?? (
      siblings.length === 0
        ? 0
        : position === "top"
          ? Math.min(...siblings.map((sibling) => sibling.sort_order)) - 1
          : Math.max(...siblings.map((sibling) => sibling.sort_order)) + 1
    );

    const entry: EntryRow = {
      id: input.id ?? createId(),
      memo_id: input.memo_id,
      user_id: input.user_id ?? memo.user_id,
      kind: input.kind,
      parent_id: parentId,
      content,
      heading: input.kind === "paragraph" ? linkedRow ? outlineHeadingText(linkedRow.content) : input.heading?.trim() ?? "" : "",
      outline_row_id: input.kind === "paragraph" ? input.outline_row_id : undefined,
      heading_color: input.kind === "paragraph" && input.heading_color !== undefined ? normalizeHeadingColor(input.heading_color) : undefined,
      tag: normalizeEntryTag(input.tag),
      note: input.note?.trim() ?? "",
      link_url: normalizeLinkUrlForSave(input.link_url),
      satisfaction: normalizeSatisfaction(input.satisfaction),
      is_completed: normalizeCompletion(input.is_completed),
      sort_order: nextSortOrder,
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: input.deleted_at ?? null,
    };

    entryStore.put(entry);

    memoStore.put({
      ...memo,
      updated_at: timestamp,
    } satisfies MemoRow);

    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      input.memo_id,
      timestamp,
    );

    if (draftId) {
      draftStore.delete(draftId);
    }

    await transactionToPromise(transaction);

    return entry;
  }

  /**
   * 1回のペーストはIndexedDBの1トランザクション。
   * 1行目が既存行の場合は本文更新も同じトランザクションに含め、
   * 途中失敗時は元本文・下書き・追加予定の行をすべて維持する。
   */
  async pasteOutlineBatch(
    memoId: string, items: OutlinePasteItem[], parentId: string | null, index: number,
    options: { targetId?: string; expectedContent?: string; draftId?: string; metadata?: { tag?: string | null; note?: string; link_url?: string } } = {},
  ): Promise<OutlinePasteBatchResult> {
    if (!items.length || items.some((item, i) =>
        !Number.isInteger(item.depth) || item.depth < 0 || (i === 0 && item.depth !== 0) ||
        (i > 0 && item.depth > items[i - 1].depth + 1))) {
      throw new Error("貼り付ける文章の階層を確認してください。");
    }
    const db = await getDatabase();
    const transaction = db.transaction([STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta, STORE_NAMES.drafts],"readwrite");
    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = transaction.objectStore(STORE_NAMES.drafts);
    try {
      const memo = await requestToPromise(memoStore.get(memoId) as IDBRequest<MemoRow | undefined>);
      if (!memo || memo.deleted_at !== null) throw new Error("貼り付け先のメモが見つかりません。");
      const allEntries = await this.getEntriesForMemo(entryStore, memoId);
      const entries = allEntries.filter(row => row.deleted_at === null && row.kind === "sentence");
      const byId = new Map(entries.map(row => [row.id, row]));
      if (parentId !== null && !byId.has(parentId)) throw new Error("貼り付け先の親項目が見つかりません。");
      const target = options.targetId ? byId.get(options.targetId) : undefined;
      if (options.targetId && (!target || target.parent_id !== parentId || target.content !== options.expectedContent))
        throw new Error("貼り付け先が変更されています。内容を確認してください。");
      const siblings = new Map<string | null, EntryRow[]>();
      const getSiblings = (pid: string | null) => {
        let list = siblings.get(pid);
        if (!list) {
          list = entries.filter(row => row.parent_id === pid).sort(compareEntries);
          siblings.set(pid, list);
        }
        return list;
      };
      const stamp = nowIso();
      const result: OutlinePasteBatchResult = { memo_id: memoId, created: [] };
      const createdAtDepth: string[] = [];
      let rootIndex = Math.max(0, Math.min(Math.floor(index), getSiblings(parentId).length));
      let first = 0;
      if (target) {
        result.edited = { id: target.id, before: target.content, after: items[0].content.trim() };
        if (result.edited.before !== result.edited.after) {
          entryStore.put({ ...target, content: result.edited.after, updated_at: stamp } satisfies EntryRow);
          this.syncLinkedHeadings(entryStore, allEntries, target.id, result.edited.after, stamp);
        }
        createdAtDepth[0] = target.id;
        // targetの直後に後続のルート行を入れる。呼び出しのindexは無視する。
        rootIndex = getSiblings(parentId).findIndex(row => row.id === target.id) + 1;
        first = 1;
      }
      const nextChildIndex = new Map<string, number>();
      for (let i = first; i < items.length; i++) {
        const part = items[i];
        const pid = part.depth === 0 ? parentId : createdAtDepth[part.depth - 1];
        if (pid === undefined) throw new Error("貼り付けた文章の親項目がありません。");
        const list = getSiblings(pid);
        const at = part.depth === 0 ? rootIndex++ : (nextChildIndex.get(pid as string) ?? 0);
        const entry: EntryRow = {
          id: createId(), memo_id: memoId, user_id: memo.user_id, kind: "sentence",
          parent_id: pid, content: part.content.trim(), heading: "",
          tag: i === first ? normalizeEntryTag(options.metadata?.tag) : null,
          note: i === first ? (options.metadata?.note ?? "").trim() : "",
          link_url: i === first ? normalizeLinkUrlForSave(options.metadata?.link_url) : "", satisfaction: 0, is_completed: false, sort_order: at,
          created_at: stamp, updated_at: stamp, deleted_at: null,
        };
        list.splice(at, 0, entry);
        if (part.depth > 0) nextChildIndex.set(pid as string, at + 1);
        createdAtDepth[part.depth] = entry.id;
        createdAtDepth.length = part.depth + 1;
        result.created.push(entry);
      }
      // 各親の兄弟順を1回だけ確定し、インデックス衝突をなくす。
      for (const list of siblings.values()) {
        list.forEach((row, order) => {
          if (row.sort_order !== order || result.created.some(newRow => newRow.id === row.id)) {
            const next = { ...row, sort_order: order,
              updated_at: result.created.some(newRow=>newRow.id===row.id) ? stamp : row.updated_at };
            entryStore.put(next satisfies EntryRow);
            const createdAt = result.created.findIndex(item => item.id === row.id);
            if (createdAt >= 0) result.created[createdAt] = next;
          }
        });
      }
      memoStore.put({ ...memo, updated_at: stamp } satisfies MemoRow);
      await this.markMemoChangedWithinTransaction(syncStore, memoId, stamp);
      if (options.draftId) draftStore.delete(options.draftId);
      await transactionToPromise(transaction);
      return result;
    } catch(error) {
      try { transaction.abort(); } catch { /* transaction is already closed */ }
      throw error;
    }
  }

  /** 作成した行全体だけを戻す。編集・移動・子の追加があれば、削除せず拒否。 */
  async undoOutlinePasteBatch(batch: OutlinePasteBatchResult): Promise<void> {
    const db = await getDatabase();
    const tx = db.transaction([STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],"readwrite");
    const memos = tx.objectStore(STORE_NAMES.memos), store=tx.objectStore(STORE_NAMES.entries), sync=tx.objectStore(STORE_NAMES.memoSyncMeta);
    try {
      const memo = await requestToPromise(memos.get(batch.memo_id) as IDBRequest<MemoRow | undefined>);
      if (!memo || memo.deleted_at !== null) throw new Error("メモが見つかりません。");
      const entries = await this.getEntriesForMemo(store, batch.memo_id);
      const byId = new Map(entries.map(row=>[row.id,row]));
      const created = new Set(batch.created.map(row=>row.id));
      for (const original of batch.created) {
        const current=byId.get(original.id);
        if (!current || current.deleted_at !== null || current.content !== original.content ||
            current.parent_id !== original.parent_id || current.updated_at !== original.updated_at)
          throw new Error("取り込み後に変更された行があります。一括Undoは実行しません。");
      }
      if (entries.some(row => row.deleted_at===null && row.parent_id && created.has(row.parent_id) && !created.has(row.id)))
        throw new Error("取り込み後に追加された子項目があります。一括Undoは実行しません。");
      const edited = batch.edited ? byId.get(batch.edited.id) : null;
      if (batch.edited && (!edited || edited.deleted_at !== null || edited.content !== batch.edited.after))
        throw new Error("貼り付け前の行が変更されているため元に戻せません。");
      const stamp = nowIso();
      batch.created.forEach(row => {
        const current = byId.get(row.id)!;
        store.put({ ...current, deleted_at: stamp, updated_at: stamp } satisfies EntryRow);
      });
      if (edited && batch.edited && batch.edited.before !== batch.edited.after) {
        store.put({ ...edited, content: batch.edited.before, updated_at: stamp } satisfies EntryRow);
        this.syncLinkedHeadings(store, entries, edited.id, batch.edited.before, stamp);
      }
      memos.put({...memo,updated_at:stamp} satisfies MemoRow);
      await this.markMemoChangedWithinTransaction(sync,batch.memo_id,stamp);
      await transactionToPromise(tx);
    } catch(error) { try { tx.abort(); } catch {} throw error; }
  }

  /** Undo直後に限り、元の行ID・階層をそのまま復元する。 */
  async redoOutlinePasteBatch(batch: OutlinePasteBatchResult): Promise<OutlinePasteBatchResult> {
    const db = await getDatabase();
    const tx = db.transaction([STORE_NAMES.memos,STORE_NAMES.entries,STORE_NAMES.memoSyncMeta],"readwrite");
    const memos=tx.objectStore(STORE_NAMES.memos),store=tx.objectStore(STORE_NAMES.entries),sync=tx.objectStore(STORE_NAMES.memoSyncMeta);
    try {
      const memo=await requestToPromise(memos.get(batch.memo_id) as IDBRequest<MemoRow|undefined>);
      if (!memo || memo.deleted_at!==null) throw new Error("メモが見つかりません。");
      const entries=await this.getEntriesForMemo(store,batch.memo_id);
      const byId=new Map(entries.map(row=>[row.id,row]));
      for(const row of batch.created) {
        const current=byId.get(row.id);
        if (!current || current.deleted_at===null || current.content!==row.content || current.parent_id!==row.parent_id)
          throw new Error("取り込んだ行が別の操作で変わりました。Redoは行いません。");
        if(row.parent_id!==null && !batch.created.some(x=>x.id===row.parent_id) &&
          !entries.some(x=>x.id===row.parent_id && x.deleted_at===null))
          throw new Error("元の親項目が見つかりません。");
      }
      const edited=batch.edited?byId.get(batch.edited.id):null;
      if(batch.edited && (!edited || edited.deleted_at!==null || edited.content!==batch.edited.before))
        throw new Error("元の文章が変更されているためRedoできません。");
      const stamp=nowIso();
      const updated=batch.created.map(row=>({...byId.get(row.id)!,deleted_at:null,updated_at:stamp}));
      updated.forEach(row=>store.put(row satisfies EntryRow));
      if(edited && batch.edited && batch.edited.before!==batch.edited.after)
        store.put({...edited,content:batch.edited.after,updated_at:stamp} satisfies EntryRow);
      if (edited && batch.edited && batch.edited.before !== batch.edited.after) this.syncLinkedHeadings(store, entries, edited.id, batch.edited.after, stamp);
      memos.put({...memo,updated_at:stamp} satisfies MemoRow);
      await this.markMemoChangedWithinTransaction(sync,batch.memo_id,stamp);
      await transactionToPromise(tx);
      return {...batch,created:updated};
    } catch(error) {try{tx.abort();}catch{}throw error;}
  }

  async relocateOutlineEntry(entryId: string, targetParentId: string | null, targetIndex: number): Promise<void> {
    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );
    const memos = transaction.objectStore(STORE_NAMES.memos);
    const store = transaction.objectStore(STORE_NAMES.entries);
    const sync = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const current = await this.requireActiveEntry(store, entryId, transaction);
    // アウトライン、または親のない段落(手動の順)だけ動かせる。
    const isRootParagraph = current.kind === "paragraph" && current.parent_id === null && targetParentId === null;
    if (current.kind !== "sentence" && !isRootParagraph) {
      transaction.abort();
      throw new Error("アウトライン、または親のない段落だけ移動できます。");
    }
    const all = (await this.getEntriesForMemo(store, current.memo_id))
      .filter((entry) => entry.deleted_at === null && entry.kind === current.kind);
    const byId = new Map(all.map((entry) => [entry.id, entry]));
    // 自分自身・子孫・不正な親参照へ移動させない。循環した既存データも拒否する。
    const seen = new Set([entryId]);
    let ancestor = targetParentId;
    while (ancestor !== null) {
      if (seen.has(ancestor)) {
        transaction.abort();
        throw new Error("自分自身や子孫の下には移動できません。");
      }
      seen.add(ancestor);
      const parent = byId.get(ancestor);
      if (!parent) {
        transaction.abort();
        throw new Error("移動先の親が見つかりません。");
      }
      ancestor = parent.parent_id;
    }
    const siblings = (parentId: string | null) => all
      .filter((entry) => entry.parent_id === parentId && entry.id !== entryId)
      .sort(compareEntries);
    const oldSiblings = siblings(current.parent_id);
    const nextSiblings = targetParentId === current.parent_id
      ? oldSiblings
      : siblings(targetParentId);
    const index = Math.max(0, Math.min(Math.floor(targetIndex), nextSiblings.length));
    nextSiblings.splice(index, 0, { ...current, parent_id: targetParentId });
    const timestamp = nowIso();
    const updateSiblings = (rows: EntryRow[], parentId: string | null) => {
      rows.forEach((row, position) => {
        // 既に移動先の親IDで複製された一時オブジェクトではなく、DBから読んだ元レコードで差分判定する。
        // sort_order が変わらなくても parent_id だけ変わるケースを必ず保存する。
        const persisted = byId.get(row.id);
        if (persisted?.sort_order === position && persisted.parent_id === parentId) return;
        store.put({ ...row, parent_id: parentId, sort_order: position, updated_at: timestamp } satisfies EntryRow);
      });
    };
    if (current.parent_id !== targetParentId) updateSiblings(oldSiblings, current.parent_id);
    updateSiblings(nextSiblings, targetParentId);
    await this.touchMemoWithinTransaction(memos, current.memo_id, timestamp);
    await this.markMemoChangedWithinTransaction(sync, current.memo_id, timestamp);
    await transactionToPromise(transaction);
  }

  /** Atomic completion of a subtree, or reopening of the item and ancestors. */
  async setOutlineCompletion(id: string, completed: boolean): Promise<OutlineCompletionChange[]> {
    const db=await getDatabase();
    const tx=db.transaction([STORE_NAMES.memos,STORE_NAMES.entries,STORE_NAMES.memoSyncMeta],"readwrite");
    const memos=tx.objectStore(STORE_NAMES.memos);
    const entries=tx.objectStore(STORE_NAMES.entries);
    const sync=tx.objectStore(STORE_NAMES.memoSyncMeta);
    const target=await this.requireActiveEntry(entries,id,tx);
    if(target.kind!=="sentence"){tx.abort();throw new Error("アウトライン項目のみ変更できます。");}
    const rows=await this.getEntriesForMemo(entries,target.memo_id);
    const changes=planOutlineCompletion(rows,id,completed);
    if(changes.length){
      const byId=new Map(rows.map(row=>[row.id,row]));
      const at=nowIso();
      for(const change of changes){
        const row=byId.get(change.id)!;
        entries.put({...row,is_completed:change.next,updated_at:at} satisfies EntryRow);
      }
      await this.touchMemoWithinTransaction(memos,target.memo_id,at);
      await this.markMemoChangedWithinTransaction(sync,target.memo_id,at);
    }
    await transactionToPromise(tx);
    return changes;
  }

  /** Undo exact changed states; pre-completed children remain completed. */
  async restoreOutlineCompletion(changes: OutlineCompletionChange[]): Promise<void> {
    if(!changes.length)return;
    const db=await getDatabase();
    const tx=db.transaction([STORE_NAMES.memos,STORE_NAMES.entries,STORE_NAMES.memoSyncMeta],"readwrite");
    const memos=tx.objectStore(STORE_NAMES.memos);
    const entries=tx.objectStore(STORE_NAMES.entries);
    const sync=tx.objectStore(STORE_NAMES.memoSyncMeta);
    const restored:EntryRow[]=[];
    const seen=new Set<string>();
    for(const change of changes){
      if(seen.has(change.id)){tx.abort();throw new Error("完了履歴が重複しています。");}
      seen.add(change.id);
      const row=await this.requireActiveEntry(entries,change.id,tx);
      if(row.kind!=="sentence"||row.is_completed!==change.next||
          (restored.length>0&&restored[0].memo_id!==row.memo_id)){
        tx.abort();throw new Error("状態が変更されたため、元に戻せません。");
      }
      restored.push(row);
    }
    const at=nowIso();
    restored.forEach((row,i)=>entries.put({...row,is_completed:changes[i].previous,updated_at:at} satisfies EntryRow));
    await this.touchMemoWithinTransaction(memos,restored[0].memo_id,at);
    await this.markMemoChangedWithinTransaction(sync,restored[0].memo_id,at);
    await transactionToPromise(tx);
  }

  private syncLinkedHeadings(store: IDBObjectStore, entries: EntryRow[], rowId: string, content: string, timestamp: string): EntryRow[] {
    const paragraphs = getOutlineBindings(entries).paragraphsByRowId.get(rowId) ?? [];
    for (const paragraph of paragraphs) {
      // 空行に変更された旧一致リンクは従来どおり触らない。
      if (!paragraph.outline_row_id && !content) continue;
      const heading = paragraph.outline_row_id ? outlineHeadingText(content) : content;
      store.put({ ...paragraph, heading, updated_at: timestamp } satisfies EntryRow);
    }
    return paragraphs.filter(paragraph => Boolean(paragraph.outline_row_id || content));
  }

  async updateEntry(entryId: string, patch: EntryUpdate, options: EntryUpdateOptions = {}): Promise<EntryRow> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const current = await this.requireActiveEntry(entryStore, entryId, transaction);
    if (options.autoTitleUrl !== undefined
      && !acceptsAutoTitle(current, options.autoTitleUrl)) return current;
    const content = patch.content === undefined ? current.content : current.kind === "paragraph" ? patch.content : patch.content.trim();
    let heading = patch.heading === undefined
      ? current.heading
      : current.kind === "paragraph" || current.kind === "word"
        ? patch.heading.trim()
        : "";
    let outlineRowId = current.kind === "paragraph"
      ? patch.outline_row_id === undefined ? current.outline_row_id : patch.outline_row_id
      : undefined;
    if (current.kind === "paragraph" && outlineRowId) {
      const linked = (await this.getEntriesForMemo(entryStore, current.memo_id))
        .find(row => row.id === outlineRowId && row.kind === "sentence" && row.deleted_at === null);
      if (!linked && patch.outline_row_id !== undefined) {
        transaction.abort();
        throw new Error("紐づけ先のアウトラインが見つかりません。");
      }
      if (linked) heading = outlineHeadingText(linked.content);
      else if (patch.heading !== undefined) outlineRowId = "";
    }
    const tag = patch.tag === undefined ? current.tag : normalizeEntryTag(patch.tag);
    const note = patch.note === undefined ? current.note : patch.note.trim();
    const linkUrl =
      patch.link_url === undefined
        ? current.link_url
        : normalizeLinkUrlForSave(patch.link_url);
    const satisfaction =
      patch.satisfaction === undefined
        ? current.satisfaction
        : normalizeSatisfaction(patch.satisfaction);
    const isCompleted =
      patch.is_completed === undefined
        ? current.is_completed
        : normalizeCompletion(patch.is_completed);

    if (!content.trim() && current.kind !== "sentence" && patch.deleted_at === undefined) {
      transaction.abort();
      throw new Error("空の内容にはできません。");
    }

    const timestamp = patch.updated_at ?? nowIso();

    const next: EntryRow = {
      ...current,
      ...patch,
      content,
      heading,
      outline_row_id: outlineRowId,
      heading_color: current.kind !== "paragraph" ? undefined : patch.heading_color === undefined ? current.heading_color : normalizeHeadingColor(patch.heading_color),
      tag,
      note,
      link_url: linkUrl,
      satisfaction,
      is_completed: isCompleted,
      updated_at: timestamp,
    };

    entryStore.put(next);

    // IDリンクは同名の行があっても維持。従来の一意の見出し一致も引き継ぐ。
    if (current.kind === "sentence" && content !== current.content) {
      const entries = await this.getEntriesForMemo(entryStore, current.memo_id);
      this.syncLinkedHeadings(entryStore, entries.map(row => row.id === current.id ? current : row), current.id, content, timestamp);
    }

    await this.touchMemoWithinTransaction(memoStore, current.memo_id, timestamp);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      current.memo_id,
      timestamp,
    );

    await transactionToPromise(transaction);

    return next;
  }

  /**
   * 現在のメモ・現在の区分にある同じ項目タグを、完了状態を問わず一度に変更する。
   * タグでまとめる表示の見出しから呼び出すため、ほかの区分や別メモには影響させない。
   */
  async renameEntryTag(
    memoId: string,
    kind: EntryKind,
    currentTag: string,
    nextTag: string,
  ): Promise<EntryTagBulkUpdateResult> {
    const currentKey = getEntryTagKey(currentTag);
    const normalizedNextTag = normalizeEntryTag(nextTag);

    if (!currentKey) {
      throw new Error("変更するタグを確認してください。");
    }

    if (!normalizedNextTag) {
      throw new Error("新しいタグ名を入力してください。");
    }

    const db = await getDatabase();
    const transaction = db.transaction(
      [
        STORE_NAMES.memos,
        STORE_NAMES.entries,
        STORE_NAMES.memoSyncMeta,
        STORE_NAMES.drafts,
      ],
      "readwrite",
    );
    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const draftStore = transaction.objectStore(STORE_NAMES.drafts);

    const rawMemo = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<LegacyMemoRow | undefined>,
    );
    const memo = rawMemo ? normalizeMemoRow(rawMemo) : null;

    if (!memo || memo.deleted_at !== null) {
      transaction.abort();
      throw new Error("対象のメモが見つかりません。");
    }

    const rawEntries = await requestToPromise(
      entryStore.getAll() as IDBRequest<LegacyEntryRow[]>,
    );
    const matchingEntries = rawEntries
      .map(normalizeEntryRow)
      .filter(
        (entry) =>
          entry.memo_id === memoId &&
          entry.kind === kind &&
          entry.deleted_at === null &&
          getEntryTagKey(entry.tag) === currentKey,
      );

    const entriesToUpdate = matchingEntries.filter(
      (entry) => entry.tag !== normalizedNextTag,
    );

    const currentDraftId = buildEntryDraftId(
      memoId,
      kind,
      "tag-group",
      currentTag,
    );
    const nextDraftId = buildEntryDraftId(
      memoId,
      kind,
      "tag-group",
      normalizedNextTag,
    );

    if (currentDraftId !== nextDraftId) {
      const [currentDraft, destinationDraft] = await Promise.all([
        requestToPromise(
          draftStore.get(currentDraftId) as IDBRequest<EntryDraftRow | undefined>,
        ),
        requestToPromise(
          draftStore.get(nextDraftId) as IDBRequest<EntryDraftRow | undefined>,
        ),
      ]);

      if (currentDraft) {
        const draftToKeep = destinationDraft &&
          destinationDraft.updated_at > currentDraft.updated_at
          ? destinationDraft
          : currentDraft;

        draftStore.delete(currentDraftId);
        draftStore.put({
          ...draftToKeep,
          id: nextDraftId,
          fixed_tag: normalizedNextTag,
          tag_key: getEntryTagKey(normalizedNextTag),
          updated_at: nowIso(),
        } satisfies EntryDraftRow);
      }
    }

    if (entriesToUpdate.length === 0) {
      await transactionToPromise(transaction);
      return {
        memo_id: memoId,
        kind,
        previous_tag: normalizeEntryTag(currentTag) ?? currentTag,
        tag: normalizedNextTag,
        updated_count: 0,
      };
    }

    const timestamp = nowIso();

    for (const entry of entriesToUpdate) {
      entryStore.put({
        ...entry,
        tag: normalizedNextTag,
        updated_at: timestamp,
      } satisfies EntryRow);
    }

    await this.touchMemoWithinTransaction(memoStore, memoId, timestamp);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      memoId,
      timestamp,
    );

    await transactionToPromise(transaction);

    return {
      memo_id: memoId,
      kind,
      previous_tag: normalizeEntryTag(currentTag) ?? currentTag,
      tag: normalizedNextTag,
      updated_count: entriesToUpdate.length,
    };
  }

  /**
   * 行末Delete: 表示上だけでなく保存済み兄弟順位で直後かを検証。
   * 本文の連結と次の行のソフト削除は不可分。クラウド同期も一度だけ更新する。
   */
  async joinOutlineWithNext(
    currentId: string, nextId: string, expectedCurrent: string, expectedNext: string, currentDraft: string,
  ): Promise<OutlineJoinResult> {
    const db = await getDatabase();
    const tx = db.transaction([STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta], "readwrite");
    const memos = tx.objectStore(STORE_NAMES.memos);
    const store = tx.objectStore(STORE_NAMES.entries);
    const sync = tx.objectStore(STORE_NAMES.memoSyncMeta);
    const fail = (reason: string): never => { tx.abort(); throw new Error(reason); };
    const current = await this.requireActiveEntry(store, currentId, tx);
    const next = await this.requireActiveEntry(store, nextId, tx);
    if (currentId === nextId || current.memo_id !== next.memo_id ||
        current.kind !== "sentence" || next.kind !== "sentence" ||
        current.parent_id !== next.parent_id)
      return fail("異なる階層の行は自動結合できません。");
    if (current.content !== expectedCurrent || next.content !== expectedNext)
      return fail("編集中に行が更新されました。内容を確認してから再度お試しください。");
    const active = (await this.getEntriesForMemo(store, current.memo_id))
      .filter(row => row.deleted_at === null);
    const siblings = active.filter(row => row.kind === "sentence" && row.parent_id === current.parent_id)
      .sort(compareEntries);
    const index = siblings.findIndex(row => row.id === currentId);
    if (index < 0 || siblings[index + 1]?.id !== nextId)
      return fail("間に別の行があります。行を飛ばす結合はしません。");
    if (active.some(row => row.parent_id === nextId) ||
        next.heading.trim() || next.tag?.trim() || next.note.trim() ||
        next.link_url.trim() || next.satisfaction > 0 || next.is_completed ||
        (getOutlineBindings(active).paragraphsByRowId.get(next.id)?.length ?? 0) > 0 ||
        (next.content.trim().length > 0 && active.some(row => row.kind === "paragraph" && row.outline_row_id == null && row.heading.trim() === next.content.trim())))
      return fail("次の行には子項目や付属情報があります。安全のため結合しません。");

    const before = currentDraft.trim();
    const after = (currentDraft + next.content).trim();
    const at = nowIso();
    const paragraphs = this.syncLinkedHeadings(store, active, current.id, after, at);
    store.put({ ...current, content: after, updated_at: at } satisfies EntryRow);
    store.put({ ...next, deleted_at: at, updated_at: at } satisfies EntryRow);
    await this.touchMemoWithinTransaction(memos, current.memo_id, at);
    await this.markMemoChangedWithinTransaction(sync, current.memo_id, at);
    await transactionToPromise(tx);
    return {
      memo_id: current.memo_id, current_id: currentId, next_id: nextId,
      before, after, next_content: next.content, merged_at: at,
      updated_paragraph_ids: paragraphs.map(row => row.id),
    };
  }

  /** Ctrl+Z: 行と本文・リンク段落見出しを同じトランザクションで復元する。 */
  async undoOutlineJoin(join: OutlineJoinResult): Promise<void> {
    const db = await getDatabase();
    const tx = db.transaction([STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta], "readwrite");
    const memos = tx.objectStore(STORE_NAMES.memos);
    const store = tx.objectStore(STORE_NAMES.entries);
    const sync = tx.objectStore(STORE_NAMES.memoSyncMeta);
    const fail = (reason: string): never => { tx.abort(); throw new Error(reason); };
    const current = await this.requireActiveEntry(store, join.current_id, tx);
    const nextRaw = await requestToPromise(store.get(join.next_id) as IDBRequest<LegacyEntryRow | undefined>);
    const next = nextRaw ? normalizeEntryRow(nextRaw) : null;
    if (current.memo_id !== join.memo_id || current.content !== join.after ||
        !next || next.memo_id !== join.memo_id || next.deleted_at !== join.merged_at ||
        next.content !== join.next_content)
      return fail("行が変更されているため、安全に元に戻せません。");
    const paragraphs: EntryRow[] = [];
    for (const id of join.updated_paragraph_ids) {
      const paragraph = await this.requireActiveEntry(store, id, tx);
      if (paragraph.memo_id !== join.memo_id || paragraph.kind !== "paragraph" || paragraph.heading !== (paragraph.outline_row_id ? outlineHeadingText(join.after) : join.after) || (paragraph.outline_row_id != null && paragraph.outline_row_id !== current.id))
        return fail("関連する段落が変更されているため、Undoできません。");
      paragraphs.push(paragraph);
    }
    const at = nowIso();
    store.put({ ...current, content: join.before, updated_at: at } satisfies EntryRow);
    store.put({ ...next, deleted_at: null, updated_at: at } satisfies EntryRow);
    paragraphs.forEach(row => store.put({ ...row, heading: row.outline_row_id ? outlineHeadingText(join.before) : join.before, updated_at: at } satisfies EntryRow));
    await this.touchMemoWithinTransaction(memos, join.memo_id, at);
    await this.markMemoChangedWithinTransaction(sync, join.memo_id, at);
    await transactionToPromise(tx);
  }

  async deleteEntry(entryId: string, options: { requireLeaf?: boolean } = {}): Promise<EntryDeletionResult> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const current = await this.requireActiveEntry(entryStore, entryId, transaction);
    const allEntries = await this.getEntriesForMemo(entryStore, current.memo_id);
    const deletedAt = nowIso();
    const targetIds = this.getSubtreeIds(allEntries, current.id);
    // 新規追加Undo用: 子孫を巻き込む削除は、DBトランザクション内で拒否する。
    if (options.requireLeaf && targetIds.size !== 1) {
      transaction.abort();
      throw new Error("この行には子項目があります。安全のため取り消しませんでした。");
    }

    for (const entry of allEntries) {
      if (targetIds.has(entry.id) && entry.deleted_at === null) {
        entryStore.put({
          ...entry,
          updated_at: deletedAt,
          deleted_at: deletedAt,
        } satisfies EntryRow);
      }
    }

    await this.touchMemoWithinTransaction(memoStore, current.memo_id, deletedAt);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      current.memo_id,
      deletedAt,
    );

    await transactionToPromise(transaction);

    return {
      memo_id: current.memo_id,
      root_entry_id: current.id,
      entry_ids: [...targetIds],
      deleted_count: targetIds.size,
      child_count: Math.max(0, targetIds.size - 1),
      content: current.content,
      kind: current.kind,
    };
  }

  async restoreEntries(entryIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(entryIds)].filter(Boolean);

    if (uniqueIds.length === 0) return;

    const db = await getDatabase();
    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const entries = await Promise.all(
      uniqueIds.map(async (id) => {
        const raw = await requestToPromise(
          entryStore.get(id) as IDBRequest<LegacyEntryRow | undefined>,
        );
        return raw ? normalizeEntryRow(raw) : null;
      }),
    );

    const targets = entries.filter((entry): entry is EntryRow => entry !== null);

    if (targets.length === 0) {
      transaction.abort();
      throw new Error("元に戻す対象が見つかりません。");
    }

    const memoId = targets[0].memo_id;
    const timestamp = nowIso();

    for (const entry of targets) {
      if (entry.memo_id !== memoId) continue;

      entryStore.put({
        ...entry,
        updated_at: timestamp,
        deleted_at: null,
      } satisfies EntryRow);
    }

    await this.touchMemoWithinTransaction(memoStore, memoId, timestamp);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      memoId,
      timestamp,
    );

    await transactionToPromise(transaction);
  }

  /**
   * 完了済みの項目だけを整理する。
   * 完了した親の下に未完了の項目が残っている場合、未完了の項目を
   * 直近の未完了の親（なければルート）へ戻すため、未完了の内容は消えない。
   */
  async deleteCompletedEntries(
    memoId: string,
  ): Promise<CompletedEntriesDeletionResult> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const memo = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<MemoRow | undefined>,
    );

    if (!memo || memo.deleted_at !== null) {
      transaction.abort();
      throw new Error("対象のメモが見つかりません。");
    }

    const allEntries = await this.getEntriesForMemo(entryStore, memoId);
    const activeEntries = allEntries.filter((entry) => entry.deleted_at === null);
    const completedIds = new Set(
      activeEntries.filter((entry) => entry.is_completed).map((entry) => entry.id),
    );

    if (completedIds.size === 0) {
      await transactionToPromise(transaction);
      return { memo_id: memoId, deleted_count: 0, reparented_count: 0 };
    }

    const activeById = new Map(activeEntries.map((entry) => [entry.id, entry]));
    const timestamp = nowIso();
    // ルート階層は kind ごとに別の並び順を持つため、kind + parent_id で分ける。
    const reparentCandidates = new Map<
      string,
      { kind: EntryKind; parent_id: string | null; entries: EntryRow[] }
    >();

    const findNearestRemainingParent = (entry: EntryRow): string | null => {
      let parentId = entry.parent_id;
      const seen = new Set<string>([entry.id]);

      while (parentId) {
        if (seen.has(parentId)) return null;
        seen.add(parentId);

        const parent = activeById.get(parentId);
        if (!parent || parent.kind !== entry.kind) return null;
        if (!completedIds.has(parent.id)) return parent.id;
        parentId = parent.parent_id;
      }

      return null;
    };

    // 直上の親が消える未完了項目だけを、消えない階層へ移す。
    for (const entry of activeEntries) {
      if (completedIds.has(entry.id) || !entry.parent_id) continue;
      if (!completedIds.has(entry.parent_id)) continue;

      const nextParentId = findNearestRemainingParent(entry);
      const groupKey = `${entry.kind}::${nextParentId ?? "__root__"}`;
      const group = reparentCandidates.get(groupKey) ?? {
        kind: entry.kind,
        parent_id: nextParentId,
        entries: [],
      };
      group.entries.push(entry);
      reparentCandidates.set(groupKey, group);
    }

    let reparentedCount = 0;

    for (const { kind, parent_id: nextParentId, entries: candidates } of reparentCandidates.values()) {
      const candidateIds = new Set(candidates.map((entry) => entry.id));
      const survivingSiblings = activeEntries
        .filter(
          (entry) =>
            !completedIds.has(entry.id) &&
            !candidateIds.has(entry.id) &&
            entry.kind === kind &&
            entry.parent_id === nextParentId,
        )
        .sort(compareEntries);

      const nextSortOrderStart =
        survivingSiblings.length === 0
          ? 0
          : Math.max(...survivingSiblings.map((entry) => entry.sort_order)) + 1;

      candidates
        .sort(compareEntries)
        .forEach((entry, index) => {
          entryStore.put({
            ...entry,
            parent_id: nextParentId,
            sort_order: nextSortOrderStart + index,
            updated_at: timestamp,
          } satisfies EntryRow);
          reparentedCount += 1;
        });
    }

    for (const entry of activeEntries) {
      if (!completedIds.has(entry.id)) continue;

      entryStore.put({
        ...entry,
        updated_at: timestamp,
        deleted_at: timestamp,
      } satisfies EntryRow);
    }

    await this.touchMemoWithinTransaction(memoStore, memoId, timestamp);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      memoId,
      timestamp,
    );

    await transactionToPromise(transaction);

    return {
      memo_id: memoId,
      deleted_count: completedIds.size,
      reparented_count: reparentedCount,
    };
  }

  async deleteEntriesByKind(
    memoId: string,
    kind: EntryKind,
  ): Promise<number> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const memo = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<MemoRow | undefined>,
    );

    if (!memo || memo.deleted_at !== null) {
      transaction.abort();
      throw new Error("対象のメモが見つかりません。");
    }

    const entries = await this.getEntriesForMemo(entryStore, memoId);
    const targets = entries.filter(
      (entry) => entry.kind === kind && entry.deleted_at === null,
    );

    if (targets.length === 0) {
      await transactionToPromise(transaction);
      return 0;
    }

    const deletedAt = nowIso();

    for (const entry of targets) {
      entryStore.put({
        ...entry,
        updated_at: deletedAt,
        deleted_at: deletedAt,
      } satisfies EntryRow);
    }

    await this.touchMemoWithinTransaction(memoStore, memoId, deletedAt);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      memoId,
      deletedAt,
    );

    await transactionToPromise(transaction);

    return targets.length;
  }

  /**
   * 内容を別の粒度へ移す。
   * 種別をまたぐ親子関係は持たないため、移動する項目は移動先のルートへ置く。
   * 下に項目がある場合は、元の種別に残し、元の親と同じ階層へ繰り上げる。
   * UI側では事前に確認を出すため、ここではデータ整合性だけを守る。
   */
  async moveEntryToKind(entryId: string, targetKind: EntryKind): Promise<void> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.memoSyncMeta],
      "readwrite",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const syncMetaStore = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const current = await this.requireActiveEntry(entryStore, entryId, transaction);

    if (!canMoveEntryToKind(current.kind, targetKind)) {
      transaction.abort();
      throw new Error("この項目はその区分へ移動できません。");
    }

    const entries = await this.getEntriesForMemo(entryStore, current.memo_id);
    const timestamp = nowIso();

    // 移動元では、直下の項目を現在の位置へ繰り上げる。
    // その下の階層は直下の項目に紐づいたままなので、構造を壊さない。
    const sourceSiblings = this.getActiveSiblings(
      entries,
      current.kind,
      current.parent_id,
    );
    const currentIndex = sourceSiblings.findIndex((entry) => entry.id === current.id);
    const remainingSourceSiblings = sourceSiblings.filter(
      (entry) => entry.id !== current.id,
    );
    const promotedChildren = this
      .getActiveSiblings(entries, current.kind, current.id)
      .map((entry) => ({
        ...entry,
        parent_id: current.parent_id,
        updated_at: timestamp,
      }));

    const nextSourceSiblings = [...remainingSourceSiblings];
    nextSourceSiblings.splice(
      Math.max(0, currentIndex),
      0,
      ...promotedChildren,
    );
    this.writeOrderedEntries(entryStore, nextSourceSiblings, timestamp);

    // 移動先では先頭に置く。完成済みは既存の表示ルールにより下側へまとまる。
    const targetSiblings = this.getActiveSiblings(entries, targetKind, null);
    const moved: EntryRow = {
      ...current,
      kind: targetKind,
      parent_id: null,
      heading: targetKind === "paragraph" ? current.heading : "",
      outline_row_id: undefined,
      heading_color: targetKind === "paragraph" ? current.heading_color : undefined,
      updated_at: timestamp,
    };
    this.writeOrderedEntries(entryStore, [moved, ...targetSiblings], timestamp);

    await this.touchMemoWithinTransaction(memoStore, current.memo_id, timestamp);
    await this.markMemoChangedWithinTransaction(
      syncMetaStore,
      current.memo_id,
      timestamp,
    );
    await transactionToPromise(transaction);
  }

  async getSyncMeta(memoId: string): Promise<MemoSyncMetaRow> {
    const db = await getDatabase();
    const transaction = db.transaction(STORE_NAMES.memoSyncMeta, "readonly");
    const store = transaction.objectStore(STORE_NAMES.memoSyncMeta);
    const meta = await this.getSyncMetaFromStore(store, memoId);

    return meta ?? createLocalSyncMeta(memoId);
  }

  async saveSyncMeta(meta: MemoSyncMetaRow): Promise<MemoSyncMetaRow> {
    const db = await getDatabase();
    const transaction = db.transaction(STORE_NAMES.memoSyncMeta, "readwrite");
    const store = transaction.objectStore(STORE_NAMES.memoSyncMeta);

    const next: MemoSyncMetaRow = {
      ...normalizeMemoSyncMeta(meta, meta.memo_id),
      updated_at: nowIso(),
    };

    store.put(next);
    await transactionToPromise(transaction);

    return next;
  }

  async exportBackup(): Promise<BackupPayload> {
    const db = await getDatabase();

    const transaction = db.transaction(
      [STORE_NAMES.memos, STORE_NAMES.entries, STORE_NAMES.referenceProgress],
      "readonly",
    );

    const memoStore = transaction.objectStore(STORE_NAMES.memos);
    const entryStore = transaction.objectStore(STORE_NAMES.entries);
    const referenceStore = transaction.objectStore(STORE_NAMES.referenceProgress);

    const memos = await requestToPromise(
      memoStore.getAll() as IDBRequest<LegacyMemoRow[]>,
    );

    const entries = await requestToPromise(
      entryStore.getAll() as IDBRequest<LegacyEntryRow[]>,
    );

    const referenceProgress = await requestToPromise(
      referenceStore.getAll() as IDBRequest<import("../types/memo").ReferenceProgressRow[]>,
    );

    return {
      version: 9,
      exported_at: nowIso(),
      memos: memos.map(normalizeMemoRow),
      entries: entries.map(normalizeEntryRow),
      reference_progress: referenceProgress,
    };
  }

  async importBackup(payload: BackupPayload): Promise<void> {
    if (
      (payload.version !== 1 &&
        payload.version !== 2 &&
        payload.version !== 3 &&
        payload.version !== 4 &&
        payload.version !== 5 &&
        payload.version !== 6 &&
        payload.version !== 7 &&
        payload.version !== 8 &&
        payload.version !== 9) ||
      !Array.isArray(payload.memos) ||
      !Array.isArray(payload.entries)
    ) {
      throw new Error("バックアップファイルの形式が正しくありません。");
    }

    for (const memo of payload.memos) {
      await this.upsertIfNewer(STORE_NAMES.memos, normalizeMemoRow(memo));
    }

    for (const rawEntry of payload.entries) {
      await this.upsertIfNewer(
        STORE_NAMES.entries,
        normalizeEntryRow(rawEntry),
      );
    }

    if (Array.isArray(payload.reference_progress) && payload.reference_progress.length > 0) {
      const db = await getDatabase();
      const transaction = db.transaction(STORE_NAMES.referenceProgress, "readwrite");
      const store = transaction.objectStore(STORE_NAMES.referenceProgress);
      payload.reference_progress.forEach((row) => {
        if (!row || typeof row.entry_id !== "string" || !row.entry_id ||
            typeof row.memo_id !== "string" || !row.memo_id) return;
        const timestamp = (value: unknown) => typeof value === "string" ? value : null;
        store.put({
          entry_id: row.entry_id,
          memo_id: row.memo_id,
          opened_at: timestamp(row.opened_at),
          reviewed_at: timestamp(row.reviewed_at),
          starred_at: timestamp(row.starred_at),
        } satisfies import("../types/memo").ReferenceProgressRow);
      });
      await transactionToPromise(transaction);
    }
  }

  private async requireActiveEntry(
    entryStore: IDBObjectStore,
    entryId: string,
    transaction: IDBTransaction,
  ): Promise<EntryRow> {
    const rawEntry = await requestToPromise(
      entryStore.get(entryId) as IDBRequest<LegacyEntryRow | undefined>,
    );

    const entry = rawEntry ? normalizeEntryRow(rawEntry) : undefined;

    if (!entry || entry.deleted_at !== null) {
      transaction.abort();
      throw new Error("対象の項目が見つかりません。");
    }

    return entry;
  }

  private async getEntriesForMemo(
    entryStore: IDBObjectStore,
    memoId: string,
  ): Promise<EntryRow[]> {
    const entryIndex = entryStore.index("by_memo_id");

    const entries = await requestToPromise(
      entryIndex.getAll(memoId) as IDBRequest<LegacyEntryRow[]>,
    );

    return entries.map(normalizeEntryRow).sort(compareEntries);
  }

  private async getSyncMetaFromStore(
    syncMetaStore: IDBObjectStore,
    memoId: string,
  ): Promise<MemoSyncMetaRow | undefined> {
    const raw = await requestToPromise(
      syncMetaStore.get(memoId) as IDBRequest<LegacyMemoSyncMetaRow | undefined>,
    );

    return raw ? normalizeMemoSyncMeta(raw, memoId) : undefined;
  }

  private async markMemoChangedWithinTransaction(
    syncMetaStore: IDBObjectStore,
    memoId: string,
    timestamp: string,
  ): Promise<void> {
    const meta = await this.getSyncMetaFromStore(syncMetaStore, memoId);

    // クラウド由来の情報がないメモは、引き続きローカルのみ。
    if (!meta || !isCloudLinked(meta)) return;

    const nextState =
      meta.cloud_state === "remote_newer" || meta.cloud_state === "conflict"
        ? "conflict"
        : meta.cloud_state === "error"
          ? "error"
          : "changed_after_upload";

    syncMetaStore.put({
      ...meta,
      cloud_state: nextState,
      // 送信エラーは再送成功まで見えるように残す。
      last_error: nextState === "error" ? meta.last_error : null,
      updated_at: timestamp,
    } satisfies MemoSyncMetaRow);
  }

  private getActiveSiblings(
    entries: EntryRow[],
    kind: EntryKind,
    parentId: string | null,
  ): EntryRow[] {
    return entries
      .filter(
        (entry) =>
          entry.deleted_at === null &&
          entry.kind === kind &&
          entry.parent_id === parentId,
      )
      .sort(compareEntriesForDisplay);
  }

  private getSubtreeIds(entries: EntryRow[], rootId: string): Set<string> {
    const childrenByParent = new Map<string, EntryRow[]>();

    entries.forEach((entry) => {
      if (entry.deleted_at !== null || entry.parent_id === null) return;
      const children = childrenByParent.get(entry.parent_id) ?? [];
      children.push(entry);
      childrenByParent.set(entry.parent_id, children);
    });

    const ids = new Set<string>();
    const stack = [rootId];

    while (stack.length > 0) {
      const currentId = stack.pop();
      if (!currentId || ids.has(currentId)) continue;

      ids.add(currentId);

      const children = childrenByParent.get(currentId) ?? [];
      children.forEach((child) => stack.push(child.id));
    }

    return ids;
  }

  private writeOrderedEntries(
    entryStore: IDBObjectStore,
    entries: EntryRow[],
    timestamp: string,
  ): void {
    entries.forEach((entry, index) => {
      entryStore.put({
        ...entry,
        sort_order: index,
        updated_at: timestamp,
      } satisfies EntryRow);
    });
  }

  private async touchMemoWithinTransaction(
    memoStore: IDBObjectStore,
    memoId: string,
    timestamp: string,
  ): Promise<void> {
    const memo = await requestToPromise(
      memoStore.get(memoId) as IDBRequest<MemoRow | undefined>,
    );

    if (memo && memo.deleted_at === null) {
      memoStore.put({
        ...memo,
        updated_at: timestamp,
      } satisfies MemoRow);
    }
  }

  private async upsertIfNewer<T extends { id: string; updated_at: string }>(
    storeName: typeof STORE_NAMES.memos | typeof STORE_NAMES.entries,
    incoming: T,
  ): Promise<void> {
    const db = await getDatabase();

    const readTransaction = db.transaction(storeName, "readonly");
    const readStore = readTransaction.objectStore(storeName);

    const existing = await requestToPromise(
      readStore.get(incoming.id) as IDBRequest<T | undefined>,
    );

    if (existing && existing.updated_at > incoming.updated_at) {
      return;
    }

    const writeTransaction = db.transaction(storeName, "readwrite");
    const writeStore = writeTransaction.objectStore(storeName);

    writeStore.put(incoming);

    await transactionToPromise(writeTransaction);
  }
}

export const memoRepository: MemoRepository = new IndexedDbMemoRepository();

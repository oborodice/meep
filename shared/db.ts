// 端末の保存(IndexedDB)の、ただ1つの入口。shared/db/ の中の、外から使ってよいものだけを出す。
// 外からは、ここから読み込む(shared/db/ を外から読み込むと、lint が止める)。
// ここに載せないものは、shared/db/ のファイルが分け合うだけのもの
export {
  deleteCategory,
  getAllCategories,
  getCategoriesByIds,
  getCategory,
  putCategory,
} from "./db/categories";
export {
  closeAfterSignOut,
  DB_NAME,
  DELETE_WAIT_MS,
  DeleteHeldUpError,
  deleteDatabase,
  isClosed,
  onYielded,
  reopenAfterYielding,
} from "./db/connection";
export { deleteDraft, getDrafts, putDraft, takeOverDraft } from "./db/drafts";
export { getImage, putImage, putReceivedImage, type AttachedImage } from "./db/images";
export {
  deleteMemo,
  getAllMemos,
  getMemo,
  getMemosByIds,
  putMemo,
  type PutMemoResult,
} from "./db/memos";
export {
  getAllUnsent,
  getOutbox,
  onQueued,
  onWriteFailed,
  removeOutboxEntry,
  requeueImages,
  startSendingMemo,
} from "./db/outbox";
export {
  applyRemoteCategories,
  applyRemoteMemos,
  getSeq,
  hasReceived,
  type AppliedChanges,
} from "./db/received";
export type { OutboxEntry, StoredDraft, SyncedStore, Unsaved } from "./db/schema";
export { forgetLeftEmpty, getUnsaved, keepUnsaved, takeUpUnsaved } from "./db/unsaved";

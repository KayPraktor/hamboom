/**
 * تصویرِ کوچکِ هر بورد برای کارتش در صفحه‌ی اول، در IndexedDBِ **همین دستگاه**.
 *
 * سرور تصویرِ بورد ندارد (`thumbnailUrl` همیشه `null` است)، پس بوردی که روی این دستگاه باز نشده تصویر هم ندارد. تصویر امکانِ اضافه
 * است: هر خطای انبار (حالتِ خصوصی، دیسکِ پر) بی‌صدا به «تصویر ندارد» تبدیل می‌شود، نه به خطای صفحه.
 */
const DB_NAME = "hamboom-board-previews";
const STORE = "previews";
const BY_AGE = "savedAt";
/** هر تصویر چند ده کیلوبایت است؛ قدیمی‌ترها جا باز می‌کنند. */
const MAX_PREVIEWS = 200;

interface StoredPreview {
  /** نشانیِ `data:`، تا نه آدرسِ موقت لازم باشد و نه آزادکردنش. */
  image: string;
  savedAt: number;
}

/** کلیدِ کشِ react-query، مشترکِ کارت و صفحه‌ی بورد. شناسه‌ی کاربر هم هست: یک مرورگر می‌تواند دستِ چند نفر باشد. */
export const boardPreviewKey = (userId: string, boardId: string) =>
  ["board-preview", userId, boardId] as const;

const storeKey = (userId: string, boardId: string): string => `${userId}/${boardId}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE).createIndex(BY_AGE, BY_AGE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** یک تراکنش؛ مقدارش بعد از **ثبت‌شدنِ** تراکنش برمی‌گردد. */
async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function readBoardPreview(userId: string, boardId: string): Promise<string | null> {
  try {
    const found = await transact<StoredPreview | undefined>("readonly", (store) =>
      store.get(storeKey(userId, boardId)),
    );
    return found?.image ?? null;
  } catch {
    return null;
  }
}

/** `null` یعنی بورد خالی شده و دیگر تصویری ندارد. */
export async function saveBoardPreview(
  userId: string,
  boardId: string,
  image: string | null,
): Promise<void> {
  const key = storeKey(userId, boardId);
  try {
    await transact("readwrite", (store) => {
      if (image === null) {
        store.delete(key);
        return undefined;
      }
      store.put({ image, savedAt: Date.now() } satisfies StoredPreview, key);
      const count = store.count();
      count.onsuccess = () => {
        let extra = count.result - MAX_PREVIEWS;
        if (extra <= 0) return;
        const oldest = store.index(BY_AGE).openCursor();
        oldest.onsuccess = () => {
          if (!oldest.result || extra-- <= 0) return;
          oldest.result.delete();
          oldest.result.continue();
        };
      };
      return undefined;
    });
  } catch {
    // کارت تصویرِ قبلی یا یادداشتِ رنگی را نشان می‌دهد.
  }
}

/** با خروجِ کاربر: نفرِ بعدیِ همین دستگاه نباید تصویرِ بوردهای او را پیدا کند. */
export async function clearBoardPreviews(): Promise<void> {
  try {
    await transact("readwrite", (store) => {
      store.clear();
      return undefined;
    });
  } catch {
    // انباری نیست، پس چیزی هم در آن نمانده.
  }
}

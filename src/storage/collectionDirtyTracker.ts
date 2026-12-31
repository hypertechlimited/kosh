/**
 * Tracks per-collection structural fingerprints inside IndexedDB saves so
 * unchanged split-entity collections are NOT re-serialized or re-encrypted
 * on every single voucher save.
 *
 * Uses O(1) reference equality fast-path plus cheap length+tail+head digest
 * fallback when arrays are cloned, eliminating wasted AES-256-GCM work on
 * multi-year retail ledgers.
 */
const collectionRefCache = new Map<string, Map<string, unknown[]>>();
const collectionDigestCache = new Map<string, Map<string, string>>();

function computeFastCollectionDigest(arr: readonly unknown[]): string {
  const len = arr.length;
  if (len === 0) return '0:empty';
  const first = arr[0];
  const last = arr[len - 1];
  const mid = arr[Math.floor(len / 2)];
  const tag = (v: unknown): string => {
    if (v === null || v === undefined) return 'nil';
    if (typeof v !== 'object') return String(v);
    const o = v as Record<string, unknown>;
    const id = o.id ?? o.billNo ?? o.voucherNo ?? o.referenceNo ?? o.sku ?? o.code ?? '';
    const status = o.status ?? o.cbmsStatus ?? o.paymentStatus ?? o.stockQty ?? o.updatedAtIso ?? '';
    return `${String(id)}:${String(status)}`;
  };
  return `${len}|${tag(first)}|${tag(mid)}|${tag(last)}`;
}

/**
 * Returns the subset of collection keys that changed since the last committed
 * save for `workspaceId`. On first write (or forceAll), returns all keys.
 */
export function selectDirtyCollections<K extends string>(
  workspaceId: string,
  collections: Record<K, unknown[]>,
  options?: { forceAll?: boolean }
): K[] {
  const keys = Object.keys(collections) as K[];
  if (options?.forceAll) return keys;

  const refMap = collectionRefCache.get(workspaceId);
  const digestMap = collectionDigestCache.get(workspaceId);
  if (!refMap || !digestMap) return keys;

  const dirty: K[] = [];
  for (const key of keys) {
    const arr = collections[key];
    if (!Array.isArray(arr)) continue;
    const prevRef = refMap.get(key);
    if (prevRef === arr) continue;
    const prevDigest = digestMap.get(key);
    const nextDigest = computeFastCollectionDigest(arr);
    if (prevDigest === nextDigest && prevRef && prevRef.length === arr.length) {
      // Length/head/mid/tail identical — treat as dirty only if shallow reference check differs
      // on small lists to guarantee edits to middle records are never missed.
      if (arr.length <= 200) {
        let same = true;
        for (let i = 0; i < arr.length; i += 1) {
          if (arr[i] !== prevRef[i]) {
            same = false;
            break;
          }
        }
        if (same) continue;
      }
    }
    dirty.push(key);
  }
  return dirty;
}

export function commitCollectionSnapshots<K extends string>(
  workspaceId: string,
  collections: Record<K, unknown[]>
): void {
  const refMap = new Map<string, unknown[]>();
  const digestMap = new Map<string, string>();
  for (const key of Object.keys(collections) as K[]) {
    const arr = collections[key];
    if (!Array.isArray(arr)) continue;
    refMap.set(key, arr);
    digestMap.set(key, computeFastCollectionDigest(arr));
  }
  collectionRefCache.set(workspaceId, refMap);
  collectionDigestCache.set(workspaceId, digestMap);
}

export function clearCollectionTracker(workspaceId?: string): void {
  if (workspaceId === undefined) {
    collectionRefCache.clear();
    collectionDigestCache.clear();
    return;
  }
  collectionRefCache.delete(workspaceId);
  collectionDigestCache.delete(workspaceId);
}

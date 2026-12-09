// Binary assets (custom sounds, images) live in IndexedDB: they're too big for
// localStorage. Wheels reference them by id.

export interface Asset {
  id: string;
  name: string;
  type: string;
  blob: Blob;
}

const DB_NAME = "spinnr";
const STORE = "assets";
let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(d.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export async function putAsset(file: File | Blob, name?: string): Promise<Asset> {
  const asset: Asset = {
    id: crypto.randomUUID(),
    name: name ?? (file instanceof File ? file.name : "asset"),
    type: file.type,
    blob: file,
  };
  await tx("readwrite", (s) => s.put(asset));
  return asset;
}

export function getAsset(id: string): Promise<Asset | undefined> {
  return tx("readonly", (s) => s.get(id) as IDBRequest<Asset | undefined>);
}

export function deleteAsset(id: string): Promise<undefined> {
  return tx("readwrite", (s) => s.delete(id) as IDBRequest<undefined>);
}

export async function listAssets(): Promise<Asset[]> {
  return tx("readonly", (s) => s.getAll() as IDBRequest<Asset[]>);
}

/**
 * Where asset bytes come from. The app reads IndexedDB; the OBS overlay runs
 * on another origin and swaps in assets received over its WebSocket.
 */
export type AssetSource = (id: string) => Promise<Blob | undefined>;
let source: AssetSource = async (id) => (await getAsset(id))?.blob;

export function setAssetSource(s: AssetSource): void {
  source = s;
}

export function loadAssetBlob(id: string): Promise<Blob | undefined> {
  return source(id);
}

const imageCache = new Map<string, HTMLImageElement | "loading" | "missing">();

/**
 * Returns a decoded image if it's ready, otherwise starts loading it and
 * calls onReady when done so the caller can redraw.
 */
export function getImage(id: string, onReady: () => void): HTMLImageElement | undefined {
  const cached = imageCache.get(id);
  if (cached instanceof HTMLImageElement) return cached;
  if (cached) return undefined;
  imageCache.set(id, "loading");
  loadAssetBlob(id).then((blob) => {
    if (!blob) { imageCache.set(id, "missing"); return; }
    const img = new Image();
    img.onload = () => { imageCache.set(id, img); onReady(); };
    img.onerror = () => imageCache.set(id, "missing");
    img.src = URL.createObjectURL(blob);
  });
  return undefined;
}

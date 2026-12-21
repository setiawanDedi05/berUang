const DATABASE_NAME = 'beruang-offline-v1';
const STORE_NAME = 'records';
const DRAFTS_CHANGED_EVENT = 'beruang:offline-drafts-changed';

export function notifyOfflineDraftsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DRAFTS_CHANGED_EVENT));
}

export const offlineDraftsChangedEventName = DRAFTS_CHANGED_EVENT;

export type OfflineRecordKind = 'workspace-list' | 'transaction-options' | 'transaction-draft';

interface EncryptedRecord {
  id: string;
  userId: string;
  workspaceId: string;
  kind: OfflineRecordKind;
  iv: string;
  ciphertext: string;
  updatedAt: number;
}

export interface OfflineRecord<T> {
  id: string;
  value: T;
  updatedAt: number;
}

function encode(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function decode(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function getDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Penyimpanan offline tidak tersedia di browser ini.'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        const store = request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('userId', 'userId', { unique: false });
        store.createIndex('workspaceId', 'workspaceId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Database offline gagal dibuka.'));
    request.onblocked = () => reject(new Error('Database offline sedang dipakai tab lain.'));
  });
}

function recordAad(record: Pick<EncryptedRecord, 'id' | 'userId' | 'workspaceId' | 'kind'>): Uint8Array {
  return new TextEncoder().encode(`${record.userId}|${record.workspaceId}|${record.kind}|${record.id}`);
}

export async function putEncryptedOfflineRecord<T>(
  userId: string,
  workspaceId: string,
  kind: OfflineRecordKind,
  id: string,
  value: T,
  key: CryptoKey,
): Promise<void> {
  const metadata = { id: `${userId}:${workspaceId}:${kind}:${id}`, userId, workspaceId, kind };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aadBuffer = new ArrayBuffer(recordAad(metadata).byteLength);
  new Uint8Array(aadBuffer).set(recordAad(metadata));
  const plainBuffer = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aadBuffer }, key, plainBuffer);
  const record: EncryptedRecord = { ...metadata, iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)), updatedAt: Date.now() };
  const database = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Draf offline gagal disimpan.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Penyimpanan draf offline dibatalkan.'));
  });
  database.close();
}

export async function listEncryptedOfflineRecords<T>(
  userId: string,
  workspaceId: string,
  kind: OfflineRecordKind,
  key: CryptoKey,
): Promise<OfflineRecord<T>[]> {
  const database = await getDatabase();
  const records = await new Promise<EncryptedRecord[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as EncryptedRecord[]).filter((record) => record.userId === userId && record.workspaceId === workspaceId && record.kind === kind));
    request.onerror = () => reject(request.error ?? new Error('Draf offline gagal dibaca.'));
  });
  database.close();
  const values = await Promise.all(records.map(async (record) => {
    const aad = recordAad(record);
    const aadBuffer = new ArrayBuffer(aad.byteLength);
    new Uint8Array(aadBuffer).set(aad);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: asArrayBuffer(decode(record.iv)), additionalData: aadBuffer }, key, asArrayBuffer(decode(record.ciphertext)));
    return { id: record.id.slice(`${userId}:${workspaceId}:${kind}:`.length), value: JSON.parse(new TextDecoder().decode(plain)) as T, updatedAt: record.updatedAt };
  }));
  return values.sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function deleteEncryptedOfflineRecord(userId: string, workspaceId: string, kind: OfflineRecordKind, id: string): Promise<void> {
  const database = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).delete(`${userId}:${workspaceId}:${kind}:${id}`);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Draf offline gagal dihapus.'));
  });
  database.close();
}

export async function clearEncryptedOfflineWorkspace(userId: string, workspaceId: string): Promise<void> {
  const database = await getDatabase();
  const records = await new Promise<EncryptedRecord[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as EncryptedRecord[]).filter((record) => record.userId === userId && record.workspaceId === workspaceId));
    request.onerror = () => reject(request.error ?? new Error('Data offline gagal diperiksa.'));
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    records.forEach((record) => store.delete(record.id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Data offline gagal dibersihkan.'));
  });
  database.close();
}

export async function clearEncryptedOfflineUser(userId: string): Promise<void> {
  const database = await getDatabase();
  const records = await new Promise<EncryptedRecord[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as EncryptedRecord[]).filter((record) => record.userId === userId));
    request.onerror = () => reject(request.error ?? new Error('Data offline gagal diperiksa.'));
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    records.forEach((record) => store.delete(record.id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Data offline gagal dibersihkan.'));
  });
  database.close();
}

export async function deleteOfflineDatabase(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

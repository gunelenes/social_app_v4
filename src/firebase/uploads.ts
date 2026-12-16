// src/firebase/uploads.ts
// İlerleme bildiren Storage yüklemeleri (uploadBytesResumable + state_changed).
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { storage } from "./firebaseConfig";

/** 0–100 arası yükleme yüzdesi. Çoklu yüklemede index/count hangi dosyada olunduğunu söyler. */
export type UploadProgressCallback = (percent: number, index?: number, count?: number) => void;

export type UploadItem = { path: string; blob: Blob; contentType: string };

/** Tek dosyayı yükler, ilerlemeyi bayt üzerinden bildirir ve indirme adresini döndürür. */
export const uploadWithProgress = (
  path: string,
  blob: Blob,
  contentType: string,
  onBytes?: (transferred: number, total: number) => void
): Promise<string> =>
  new Promise((resolve, reject) => {
    const storageRef = ref(storage, path);
    const task = uploadBytesResumable(storageRef, blob, { contentType });
    task.on(
      "state_changed",
      (snap) => onBytes?.(snap.bytesTransferred, snap.totalBytes),
      reject,
      () => {
        getDownloadURL(storageRef).then(resolve, reject);
      }
    );
  });

const toPercent = (done: number, total: number) =>
  total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;

/** Tek dosya yüklemesi için yüzde bildiren kısa yol. */
export const uploadOneWithProgress = (item: UploadItem, onProgress?: UploadProgressCallback) =>
  uploadWithProgress(item.path, item.blob, item.contentType, (done, total) =>
    onProgress?.(toPercent(done, total))
  );

/**
 * Dosyaları sırayla yükler. Birleşik ilerleme dosya sayısına göre değil bayta göre
 * hesaplanır: (tüm dosyalarda yüklenen bayt) / (toplam bayt). Böylece çubuk geri gitmez
 * ve büyük bir dosya küçük birinden daha fazla yer kaplar.
 */
export const uploadManyWithProgress = async (
  items: UploadItem[],
  onProgress?: UploadProgressCallback
): Promise<string[]> => {
  const sizes = items.map((i) => i.blob.size || 0);
  const totalBytes = sizes.reduce((a, b) => a + b, 0);
  const transferred = items.map(() => 0);
  const urls: string[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const url = await uploadWithProgress(item.path, item.blob, item.contentType, (done, total) => {
      // Blob boyutu bilinmiyorsa Storage'ın bildirdiği toplamı kullan
      if (!sizes[i] && total) sizes[i] = total;
      transferred[i] = done;
      const all = totalBytes || sizes.reduce((a, b) => a + b, 0);
      onProgress?.(toPercent(transferred.reduce((a, b) => a + b, 0), all), i + 1, items.length);
    });
    transferred[i] = sizes[i];
    urls.push(url);
  }

  onProgress?.(100, items.length, items.length);
  return urls;
};

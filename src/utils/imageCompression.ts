// src/utils/imageCompression.ts
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

/** Firebase Storage'a yüklenen görsellerin maksimum genişliği (px). */
export const UPLOAD_IMAGE_MAX_WIDTH = 1080;
/** JPEG kalitesi (0–1). */
export const UPLOAD_IMAGE_QUALITY = 0.75;

/**
 * Yüklemeden önce görseli cihaz üzerinde sıkıştırır:
 * - Genişliği UPLOAD_IMAGE_MAX_WIDTH'i aşıyorsa en-boy oranı korunarak küçültülür
 *   (daha küçük görseller büyütülmez). Küçültme decode sırasında yapıldığı için
 *   büyük kamera fotoğrafları belleğe tam boyutta yüklenmez.
 * - %75 kaliteyle JPEG olarak kaydedilir (HEIC/PNG vb. de JPEG'e dönüşür).
 *
 * Sıkıştırma herhangi bir nedenle başarısız olursa yüklemeyi engellememek için
 * orijinal URI döndürülür.
 */
export const compressImageForUpload = async (uri: string): Promise<string> => {
  const context = ImageManipulator.manipulate(uri, {
    maxWidth: UPLOAD_IMAGE_MAX_WIDTH,
  });
  try {
    const image = await context.renderAsync();
    try {
      const result = await image.saveAsync({
        compress: UPLOAD_IMAGE_QUALITY,
        format: SaveFormat.JPEG,
      });
      return result.uri;
    } finally {
      image.release();
    }
  } catch (error) {
    console.warn("Görsel sıkıştırılamadı, orijinal dosya yüklenecek:", error);
    return uri;
  } finally {
    context.release();
  }
};

/** Sıkıştırılmış görseli Storage'a yüklenmeye hazır Blob olarak döndürür. */
export const compressedImageBlob = async (uri: string): Promise<Blob> => {
  const compressedUri = await compressImageForUpload(uri);
  const response = await fetch(compressedUri);
  return response.blob();
};

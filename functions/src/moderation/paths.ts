export type StorageRef = { bucket: string; path: string };

/**
 * Firebase Storage download URL'sinden (veya gs:// adresinden) bucket ve path çıkarır.
 *   https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{encodedPath}?alt=media&token=...
 *   gs://{bucket}/{path}
 * Tanınmayan adreslerde null döner.
 */
export function storageRefFromUrl(url: unknown): StorageRef | null {
  if (typeof url !== "string" || !url) return null;

  if (url.startsWith("gs://")) {
    const rest = url.slice(5);
    const slash = rest.indexOf("/");
    if (slash <= 0) return null;
    const path = rest.slice(slash + 1);
    return path ? { bucket: rest.slice(0, slash), path } : null;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== "firebasestorage.googleapis.com") return null;

  const m = parsed.pathname.match(/^\/v0\/b\/([^/]+)\/o\/(.+)$/);
  if (!m) return null;
  try {
    return { bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

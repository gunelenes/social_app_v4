// src/utils/pickImage.ts
// Tüm fotoğraf ekleme noktaları için ortak seçici: "Kamerayla Çek" / "Galeriden Seç".
// Dönen URI'ler ekranlardaki mevcut sıkıştırma + yükleme + moderasyon hattından geçer.
import { Alert, Linking, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

export type PickImageOptions = {
  /** Kırpma ekranı (galeri ve kamerada aynı). */
  allowsEditing?: boolean;
  /** Kırpma oranı, ör. [1, 1] profil, [4, 3] ilan. */
  aspect?: [number, number];
  /** Galeride çoklu seçim. Kamera her zaman tek fotoğraf döndürür. */
  allowsMultipleSelection?: boolean;
  /** Galeride en fazla kaç fotoğraf seçilebilir (çoklu seçimde). */
  selectionLimit?: number;
};

type Source = "camera" | "library";

const PERMISSION_TEXT: Record<Source, { title: string; message: string; settings: string }> = {
  camera: {
    title: "Kamera İzni",
    message: "Fotoğraf çekip paylaşabilmen için uygulamanın kameraya erişmesi gerekiyor.",
    settings:
      "Kamera izni daha önce reddedildiği için tekrar sorulamıyor. Fotoğraf çekmek için izni Ayarlar'dan açabilirsin.",
  },
  library: {
    title: "Galeri İzni",
    message: "Fotoğraf seçip paylaşabilmen için uygulamanın galerine erişmesi gerekiyor.",
    settings:
      "Galeri izni daha önce reddedildiği için tekrar sorulamıyor. Fotoğraf seçmek için izni Ayarlar'dan açabilirsin.",
  },
};

/** Alert'i Promise olarak açar; dışarı dokunup kapatmak (Android) da "hayır" sayılır. */
const ask = (
  title: string,
  message: string,
  buttons: { text: string; value: boolean; style?: "cancel" | "default" | "destructive" }[]
) =>
  new Promise<boolean>((resolve) => {
    Alert.alert(
      title,
      message,
      buttons.map((b) => ({ text: b.text, style: b.style, onPress: () => resolve(b.value) })),
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });

const getPermission = (source: Source) =>
  source === "camera"
    ? ImagePicker.getCameraPermissionsAsync()
    : ImagePicker.getMediaLibraryPermissionsAsync();

const requestPermission = (source: Source) =>
  source === "camera"
    ? ImagePicker.requestCameraPermissionsAsync()
    : ImagePicker.requestMediaLibraryPermissionsAsync();

/**
 * İzin akışı:
 * 1. İzin zaten varsa doğrudan devam edilir.
 * 2. Yoksa önce uygulamanın kendi Türkçe penceresi açılır: "İzin Ver" / "İzin Verme".
 *    - "İzin Verme": pencere sessizce kapanır, başka uyarı çıkmaz.
 *    - "İzin Ver": sistem izin penceresi açılır.
 * 3. Sistem izni kalıcı olarak reddedilmişse (canAskAgain === false) yalnızca o durumda
 *    "Ayarlara Git" seçeneği gösterilir. Sistem penceresinde normal reddetmede sessizce kapanır.
 */
const ensurePermission = async (source: Source): Promise<boolean> => {
  if (Platform.OS === "web") return true;

  const current = await getPermission(source);
  if (current.granted) return true;

  const text = PERMISSION_TEXT[source];
  const wantsToAllow = await ask(text.title, text.message, [
    { text: "İzin Verme", value: false, style: "cancel" },
    { text: "İzin Ver", value: true },
  ]);
  if (!wantsToAllow) return false;

  const result = await requestPermission(source);
  if (result.granted) return true;

  if (!result.canAskAgain) {
    const openSettings = await ask(text.title, text.settings, [
      { text: "Vazgeç", value: false, style: "cancel" },
      { text: "Ayarlara Git", value: true },
    ]);
    if (openSettings) Linking.openSettings().catch(() => {});
  }
  return false;
};

const chooseSource = () =>
  new Promise<Source | null>((resolve) => {
    Alert.alert(
      "Fotoğraf Ekle",
      undefined,
      [
        { text: "Kamerayla Çek", onPress: () => resolve("camera") },
        { text: "Galeriden Seç", onPress: () => resolve("library") },
        { text: "İptal", style: "cancel", onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });

/**
 * Kullanıcıya "Kamerayla Çek" / "Galeriden Seç" seçeneklerini sunar, izni yönetir
 * ve seçilen/çekilen fotoğrafların URI'lerini döndürür. İptal veya izin yoksa boş dizi.
 */
export const pickImageFromCameraOrLibrary = async (
  options: PickImageOptions = {}
): Promise<string[]> => {
  const source = await chooseSource();
  if (!source) return [];
  if (!(await ensurePermission(source))) return [];

  // Sıkıştırma yüklemeden önce compressImageForUpload ile yapılır; burada kayıpsız alınır.
  const common: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 1,
    allowsEditing: options.allowsEditing ?? false,
    aspect: options.aspect,
  };

  try {
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(common)
        : await ImagePicker.launchImageLibraryAsync({
            ...common,
            // iOS'ta çoklu seçim ile kırpma birlikte çalışmaz
            allowsEditing: options.allowsMultipleSelection ? false : common.allowsEditing,
            allowsMultipleSelection: options.allowsMultipleSelection ?? false,
            selectionLimit: options.selectionLimit,
          });

    if (result.canceled) return [];
    return result.assets.map((a) => a.uri).filter(Boolean);
  } catch (error) {
    console.error("Fotoğraf alınamadı:", error);
    Alert.alert(
      "Hata",
      source === "camera" ? "Kamera açılamadı. Lütfen tekrar dene." : "Galeri açılamadı. Lütfen tekrar dene."
    );
    return [];
  }
};

import appJson from "../../app.json";

/**
 * Ayarlar → Destek ve hakkında bölümünde kullanılan bilgiler.
 * Boş bırakılan bağlantılar için uygulama "yakında" uyarısı gösterir.
 * TODO: Yayından önce gerçek destek e-postası ve gizlilik politikası adresini gir.
 */
export const SUPPORT_EMAIL = "";
export const PRIVACY_POLICY_URL = "";

/** app.json → expo.version (yalnızca okunur) */
export const APP_VERSION: string = (appJson as any)?.expo?.version ?? "1.0.0";

export const COMMUNITY_GUIDELINES = [
  "Herkese saygılı ol; taciz, zorbalık ve nefret söylemine yer yok.",
  "Spam, reklam ve yanıltıcı içerik paylaşma.",
  "Müstehcen, şiddet içeren veya yasa dışı içerik paylaşma.",
  "Başkalarının kişisel bilgilerini izinsiz paylaşma.",
  "Telif hakkı olan materyalleri izinsiz paylaşma.",
  "Kurallara uymayan içerikleri ⋯ menüsünden şikayet edebilir, kullanıcıları engelleyebilirsin.",
];

# CLAUDE.md

Hops: üniversite öğrencileri için `.edu` doğrulamalı sosyal ağ. Repoda iki ayrı uygulama var:

| Klasör | Ne | Teknoloji |
|---|---|---|
| `/` (kök) | Mobil uygulama | Expo SDK 58, React Native 0.88, React 19, TypeScript, Firebase JS SDK |
| `admin-panel/` | Yönetim paneli (web) | Next.js 16 (App Router), Tailwind 4, Firebase Admin SDK |

İkisi aynı Firebase projesini kullanır (`uni-social-4c698`). Kullanıcıya dönük metinler, yorumlar ve commit mesajları **Türkçe** yazılır.

## Mobil uygulama

```powershell
npm install --legacy-peer-deps   # düz npm install peer çakışması verir
npx expo start --tunnel           # telefonda Expo Go ile QR okut
npx tsc --noEmit                  # tip kontrolü (test yok)
```

- Mağazadaki Expo Go yalnızca **en son SDK'yı** çalıştırır. SDK ile Expo Go uyuşmazsa uygulama QR okutunca hemen kapanır. Sürümleri `npx expo install --fix` ile hizala, `npx expo install --check` ile doğrula.
- Kod `src/` altında: `screens/`, `firebase/` (Firestore erişimi), `navigation/` (`RootNavigator` = stack, `TabNavigator` = 5 sekme), `components/`, `context/SafetyContext` (engelleme, sessize alma, gizleme).
- Yeni bir ayar ekranı eklerken `RootNavigator`'a ekranı ekle, `SettingsScreen`'e bir `SettingsRow` koy. Başlık stili mevcut ekranlardaki `navigation.setOptions` bloğuyla aynı olmalı.
- `metro.config.js` ve `tsconfig.json`, `admin-panel/` klasörünü bilerek dışarıda bırakıyor. Bunu kaldırma, yoksa Metro Next.js dosyalarını paketlemeye çalışır.

## Firestore

**Güvenlik kuralları `firestore.rules` dosyasında**, ama yayındaki sürüm Firebase Console'dadır (Firestore → Rules). Dosya otomatik deploy edilmez: kuralı değiştirirsen hem dosyayı güncelle hem yayınla. İstemciden yeni bir koleksiyona yazan bir özellik eklenirse gereken kuralı bu dosyaya ekle.

- Yayınlama, kullanıcı onayıyla, Firebase CLI üzerinden yapılır: kökte `firebase deploy --only firestore:rules` (`firebase.json` → `firestore.rules`). CLI kurulu ve `firebase login` yapılmış olmalı.
- Yayınlamadan önce Console'daki güncel kuralları dosyayla karşılaştır. Console'da elle yapılmış bir değişiklik varsa dosyaya işle; yoksa deploy onu ezer.

Alan adları koleksiyona göre tutarsız. Sorgu yazmadan önce kontrol et:

| Koleksiyon | Sahip alanı | Tarih alanı |
|---|---|---|
| `users/{uid}` | (belge id) | `createdAt` |
| `posts` | `user_id` | `created_date` |
| `faculty_posts` | `user_id` | `created_at` |
| `listings` | `uid` | `createdAt` |
| `chats/{id}/messages` | `senderId` | `createdAt` |
| `reports` | `reporter_id`, `post_owner_id` | `created_at` |
| `blocks` | `blocker_id`, `blocked_id` | — |
| `feedback` (öneri/şikayet) | `user_id` | `created_at` |
| `account_requests` (hesap talepleri) | `user_id` | `created_at` |
| `public_requests` (giriş ekranı talepleri, oturumsuz) | `contact_email` | `created_at` |
| `app_config/access` (erişim ayarı, tek belge) | — | `updated_at` |
| `blocked_contents` (karar bekleyen engel, yalnızca sunucu yazar) | `user_id` | `created_at` |
| `moderation_appeals` ("Bize Bildir" itirazları, yalnızca sunucu/admin yazar; panel sorgusu `type`+`status`+`created_at` indeksini kullanır) | `user_id` | `created_at` |

`posts` ve `faculty_posts` belgelerindeki `comment_count` yalnızca sunucuda tutulur (`functions/src/postCleanup.ts`); kural istemcinin bu alanı yazmasını reddeder. Paylaşım silinince yorumlar, oylar ve sahibinin klasöründeki görsel/dosya `cleanupDeletedPost` ile temizlenir. Yorumu yazan veya gönderinin sahibi silebilir.

`posts` ve `faculty_posts` belgelerindeki `reactions` haritası (`{ uid: "love" | "haha" | "fire" | "clap" | "sad" }`) hızlı emoji tepkilerini tutar. `src/firebase/reactions.ts` yazar, sayılar istemcide hesaplanır. Kural (`isOwnReactionChange`) herkesin yalnızca kendi anahtarını değiştirmesine izin verir.

Anket süresi `poll_end_at` (bitiş) ve `poll_duration_ms` (seçilen süre) alanlarındadır; süresiz ankette ikisi de yoktur. Seçenekler ve yardımcılar `src/utils/poll.ts`, arayüz `src/components/PollDuration.tsx`. Süre dolunca oyu istemci reddeder, Firestore kuralı kontrol etmez. Admin engellenen anketi onaylarsa süre onay anından başlar.

Profil fotoğrafı (`users.photo_url`) boş olan kullanıcı oy veremez: iki oy fonksiyonu da transaction içinde `assertHasProfilePhoto` çağırır, ekranlar hatayı `showVoteError` (`src/utils/voteError.ts`) ile gösterir. Bu da yalnızca istemcide denetlenir.

`feedback`, `account_requests` ve `public_requests` kayıtlarını `src/firebase/support.ts` yazar. Kayıt durumunu (`status`) sadece admin değiştirir.

## Uzantı (e-posta domain) erişim modeli

Kim kayıt olabilir ve kim kimi görür, `app_config/access` belgesinden belirlenir. Belgeyi admin panelindeki **Mail uzantıları** ekranı yönetir. Uygulamadaki karşılığı `src/firebase/access.ts` ve `src/context/AccessContext.tsx`.

- `domains` / `allowed_domains`: kayıt olabilecek uzantılar. Kontrol sadece **kayıtta** yapılır; listeden çıkarılan bir uzantının mevcut kullanıcıları giriş yapabilir. Belge yoksa varsayılan `ogr.deu.edu.tr`.
- `share_groups`: `{ section, domains }`. Bölümler: `feed` (Akış), `faculty` (Fakültem), `market` (İlanlar), `people` (kullanıcı arama/mesajlaşma). Varsayılan olarak herkes sadece kendi uzantısını görür; bir grup görünürlüğü genişletir, grubu silmek sadece daraltır.
- `users`, `posts`, `faculty_posts`, `listings` belgeleri yazanın uzantısını **`email_domain`** alanında taşır. Bu koleksiyonlara yazan her yeni kod `email_domain: emailDomain(user.email)` eklemeli, yoksa kayıt hiçbir akışta görünmez.
- Bölüm sorguları `subscribeScoped()` / `useSectionDomains()` üzerinden yapılır: `email_domain in [görünür uzantılar]` (en fazla 30). Bileşik indeks eksikse sorgu istemci filtresine düşer, indeks bağlantısı konsola yazılır.
- Akış ve Fakültem sayfalıdır (15'er, `startAfter`): `createScopedPager()` (`src/firebase/scopedPager.ts`) + `usePagedFeed()`. Her sayfanın ayrı canlı dinleyicisi vardır. İlanlar hâlâ `subscribeScoped()` ile tamamını dinler.
- Bu izolasyon **istemci sorgularıyla** sağlanıyor, Firestore kurallarıyla değil. API'yi doğrudan kullanan biri başka uzantıların verisini okuyabilir.
- Eski kayıtların `email_domain` alanı, Mail uzantıları ekranındaki "Eksik uzantıları doldur" butonuyla doldurulur.

## Otomatik moderasyon (`functions/`)

Cloud Functions (Node 22, TypeScript). Görseller Cloud Vision SafeSearch, metinler Türkçe kelime listesi + Gemini ile taranır. Özel mesajlar taranmaz.

```powershell
cd functions
npm install
npm run build          # tsc
npm test               # vitest: kelime listesi, eşikler, URL çözme
firebase deploy --only functions
```

- İki katman var:
  - **Callable `moderateContent`:** Uygulama içerik yazmadan önce `src/firebase/moderation.ts` → `assertContentAllowed` ile bunu çağırır. Yüzeyi `surface` parametresiyle iletir (yorumlarda `"comment"`); verilmezse `"post"` kuralları geçerlidir.
  - **Firestore tetikleyicileri (`triggers.ts`):** `posts`, `faculty_posts`, `posts/*/comments`, `listings` ve `users` koleksiyonlarındaki içeriği tekrar denetler. Asıl güvence budur.
- **İstemciden yeni bir içerik yazma yolu eklenirse** hem `assertContentAllowed` çağrısını hem de `triggers.ts`'e bir tetikleyiciyi eklemeyi unutma.
- Kararlar `allow` / `review` / `block` olarak verilir (sırası bu, `stricter()` en serti seçer). Eşiklerin hepsi `functions/src/moderation/policy.ts` içindeki `THRESHOLDS`'ta. **"Hassas içerik" (perdeyle yayınlama) seçeneği yok:** uygunsuz bulunan her şey her yüzeyde `block` olur.
  - `block`: tehdit, nefret söylemi, şiddet, uyuşturucu, silah, cinsel istismar, açık cinsel içerik ve cinsel ima, kişisel bilgi ifşası, her türlü küfür ve argo, hakaret, alkol/tütün, gri alan (Gemini `severe` ve `sensitive` katmanları); görselde adult/violence/racy `LIKELY` ve üstü.
  - `review`: yalnızca teknik belirsizlik (görsel taranamadı, dış URL, Gemini "severe" ama güveni 0.7'nin altında).
- Anketlerde soru ve tüm şıklar birlikte denetlenir (`checkWordlistAll`: ayrı ayrı + birleştirilmiş; Gemini hepsini tek istekte görür).
- Kelime listesi `wordlist-tr.ts`'te: `profanity` ve `threat` isabetleri → block. Yeni bir kalıp ekledikten sonra `npm test` çalıştır: masum kelimeler listesi yanlış pozitifleri yakalar.
- Gemini yanıt şeması (severity/category) değişirse `moderate.ts` → `TEXT_SCHEMA_VERSION` değerini artır, yoksa eski önbellek sonuçları kullanılır.
- Denetlenen dokümana `moderation: { status, reason, reasons, content_hash, checked_at }` alanı yazılır.
  - `status` değerleri: `allowed`, `pending` (gizli, incelemede) veya `approved` (admin onayladı). Eski kayıtlarda `sensitive` olabilir: istemcide `isPendingModeration` bunu da incelemedeki içerik gibi sayar (başkalarından gizlenir, sahibi "İncelemede" şeridini görür).
  - `reason`: kısa Türkçe sebep ("küfür/argo", "alkol/tütün"…), itiraz kaydında ve admin panelinde gösterilir.
  - `pending` olan içerik okuma tarafında `isHiddenByModeration` ile başkalarından gizlenir.
  - `posts` için ayrıca `is_active: false` yapılır.
- `moderation_queue` (inceleme kuyruğu) ve `moderation_cache` koleksiyonlarına yalnızca Admin SDK erişir.
- **Engel itirazı ("Bize Bildir", `functions/src/appeals.ts`):** paylaşım veya yorum engellenince kullanıcıya `BlockedNoticeHost` uyarısı çıkar (uygulama kökünde).
  - Ön kontrolde engellenen taslak yazılmaz; yüklemeler silinmeden `ContentBlockedError.draft/uploads` ile döner. "Bize Bildir" taslağı `resolveBlockedContent` callable'ına gönderir; sunucu içeriği yeniden denetler, yalnızca `block` ise itiraz açar. "Kapat" yüklemeleri hemen siler.
  - Tetikleyicide engellenen belge silinmeden önce `blocked_contents/{collection_postId[_commentId]}`'e kopyalanır, dosyaları silinmez (`cleanupDeletedPost` bu kayıt varken dosyalara dokunmaz). Uygulama bu koleksiyonu dinler; "Kapat" kaydı ve dosyaları hemen siler.
  - Bekleme süresi ve zamanlanmış temizlik yok. Her içerik bir kez bildirilebilir (itiraz kimliği engel kaydına veya kullanıcı + içerik özetine bağlı).
  - Admin "Onayla ve Yayınla" içeriği `moderation: { status: "approved", override: true }` ile yazar; tetikleyici `override` taşıyan belgeyi denetlemez. "Engeli Koru" itirazı siler; dosyaları ve kullanıcıya giden push'u `onAppealWritten` halleder (`data.type = "appeal"`).
- Bölge `functions/src/config.ts` → `REGION` sabitinde, uygulamadaki karşılığı `firebaseConfig.ts` → `FUNCTIONS_REGION`. İkisi aynı olmalı ve Firestore veritabanının konumuyla eşleşmeli.
- Gizli anahtar `GEMINI_API_KEY` ile tanımlanır (`firebase functions:secrets:set`). Model adı `GEMINI_MODEL` parametresiyle verilir; varsayılanı `gemini-flash-lite-latest`.
- `metro.config.js` kökteki `functions/` klasörünü paketleme dışında tutuyor. Engelleme kalıbı köke sabitli; `node_modules/@firebase/functions` etkilenmemeli.

## Push bildirimleri

- Token'lar ve tercihler `users/{uid}/private/push` belgesinde: `expoPushTokens`, `notification_prefs { comments, polls }` (alan yoksa açık). İstemci: `src/notifications/push.ts`.
- DM: `functions/src/notifications.ts` → `onDirectMessageCreated` (Android kanalı `messages`).
- Yorum / anket: `functions/src/socialNotifications.ts` (Android kanalı `social`). Kendi gönderisi, iki yönlü engel, sahibinin sessize aldığı kişi, incelemedeki gönderi ve kapalı tercih bildirim üretmez.
  - Yorum bildirimi moderasyon yorumu görünür yaptığında gider (`allowed` / `approved`).
  - `posts` anketinde oy `voted_user_ids` dizisinde: yalnızca yazan kişinin (`authId`) kendi eklenmesi sayılır. `faculty_posts` anketinde oy `votes/{uid}` belgesi (`voteFacultyPollOnce`, tek oy, değiştirilemez).
  - Spam sınırları `notification_throttle` koleksiyonunda (yalnızca Admin SDK): aynı kişinin aynı gönderiye yorumu 10 dakikada bir, anket gönderi başına saatte bir özet, alıcı başına saatte en fazla 20. Belgelerdeki `expires_at` için Console'da TTL politikası açılabilir.
- Bildirime dokununca `data.type`'a göre `Chat` veya `PostDetail` (`{ collection, postId }`) açılır. Yeni bir bildirim türü eklenirse `openFromResponse`'u da güncelle.
- Fakülte yorumları için uygulamada henüz yazma yolu ve moderasyon tetikleyicisi yok; eklenirse `moderateComment` o yolu da kapsamalı, yoksa bildirim hiç gitmez.

## Admin paneli (`admin-panel/`)

**Önce `admin-panel/AGENTS.md`'yi oku.** Next.js 16 eğitim verisindeki sürümden farklı. Kod yazmadan önce `admin-panel/node_modules/next/dist/docs/` altındaki ilgili rehbere bak.

```powershell
cd admin-panel
npm install
$env:FIREBASE_SERVICE_ACCOUNT = 'C:\yol\anahtar.json'; npm run dev
node scripts/set-admin.mjs <eposta> <anahtar.json> [--remove]   # admin yetkisi ver/kaldır
```

- Sayfalar: Genel bakış (KPI), Kullanıcılar (liste + detay), Öneri ve şikayetler, Engellenen İçerikler (Gönderiler / Yorumlar sekmeleri, `moderation_appeals`), Talepler (giriş ekranı + hesap talepleri), Mail uzantıları. Mail gönderme bilerek yok.
- Giriş: Firebase e-posta/şifre girişi yapılır, `/api/session` token'daki `admin: true` yetkisini kontrol eder ve `__session` çerezini verir.
- **Her veri fonksiyonu (`src/lib/data.ts`) ve Server Action önce `requireAdmin()` çağırmalı.** Next.js layout ile sayfayı paralel render eder, layout'taki kontrol tek başına veriyi korumaz.
- `cacheComponents` kapalı; panelin tamamı dinamik.
- `FIREBASE_SERVICE_ACCOUNT` şu üç biçimden birinde olabilir: hizmet hesabı JSON içeriği, base64, ya da (sadece yerelde) dosya yolu. Anahtar dosyasını asla repoya koyma.
- `@google-cloud/firestore` doğrudan bağımlılık olarak kalmalı. `firebase-admin` onu opsiyonel kurar, Railway opsiyonel paketleri kurmaz. Paket eksik olursa build tip hatasıyla düşer, çalışma anında da Firestore bulunamaz.

### Railway

- `master`'a push edince otomatik deploy olur. Servisin Root Directory değeri `admin-panel`.
- Değişken olarak sadece `FIREBASE_SERVICE_ACCOUNT` gerekli: hizmet hesabı JSON dosyasının tamamı, `{` … `}` dahil.
- Domainin hedef portu **8080** olmalı. Port yanlışsa sayfada "Application failed to respond" görünür.
- Adres: `socialappv4-production.up.railway.app`

## Çalışma ortamı

- Windows. Python kurulu değil; betikler için Node kullan.
- Commit'ler doğrudan `master`'a atılır. Push için GitHub kimlik doğrulaması kullanıcının terminalinde yapılır, ajan kabuğu giriş penceresi açamaz.

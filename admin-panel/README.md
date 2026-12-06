# Admin paneli

Mobil uygulamanın (Firebase) yönetim paneli. Next.js 16 ile yazıldı, Railway'de çalışacak şekilde hazırlandı.

**Sayfalar**
- **Genel bakış**: KPI'lar. Kullanıcı, aktif kullanıcı, paylaşım, ilan, mesaj ve açık şikayet sayıları; son 30 günün kayıt ve paylaşım grafikleri; fakültelere göre dağılım.
- **Kullanıcılar**: arama ve sayfalama. Her kullanıcının detayında hesap bilgileri, son giriş, paylaşımları, ilanları, öneri/şikayetleri ve hesap talepleri var.
- **Öneri ve şikayetler**: mobil uygulamadaki *Ayarlar → Öneri ve şikayet* kayıtları. Her kaydı kimin gönderdiği görünür. Kayıtlar türe ve duruma göre filtrelenir, çözüldü olarak işaretlenebilir.

Panel verileri Firebase **Admin SDK** ile sunucuda okur. Tarayıcıya hiçbir anahtar gönderilmez.

## 1. Hizmet hesabı anahtarı

Firebase Console → ⚙️ Proje ayarları → **Hizmet hesapları** → **Yeni özel anahtar oluştur**. İnen JSON dosyası veritabanına tam erişim verir. Repoya ekleme, kimseyle paylaşma.

## 2. Bir hesaba admin yetkisi ver

Hesap önce mobil uygulamadan (ya da Firebase Console → Authentication) oluşturulmuş olmalı.

```bash
cd admin-panel
npm install
node scripts/set-admin.mjs ornek@universite.edu.tr C:\yol\hizmet-hesabi.json
# geri almak için: ... --remove
```

## 3. Yerelde çalıştır

```bash
cp .env.example .env.local   # FIREBASE_SERVICE_ACCOUNT'a JSON içeriğini yapıştır
npm run dev                  # http://localhost:3000
```

## 4. Railway'e kur

1. Railway → **New Project → Deploy from GitHub repo** ile bu repoyu seç.
2. Servisin **Settings → Root Directory** alanına `admin-panel` yaz.
3. **Variables** sekmesinde `FIREBASE_SERVICE_ACCOUNT` ekle. Değeri JSON dosyasının tüm içeriği.
4. **Settings → Networking → Generate Domain** ile bir adres al.

Railway `npm run build` ve `npm start` komutlarını kendisi çalıştırır, `PORT` değişkenini de kendisi verir.

## Giriş nasıl çalışıyor?

Tarayıcı Firebase ile e-posta/şifre girişi yapar ve sunucuya bir ID token gönderir. Sunucu token'da `admin: true` yetkisi olup olmadığına bakar. Yetki varsa 5 gün geçerli, `httpOnly` bir oturum çerezi verir. Her sayfa ve her veri fonksiyonu bu çerezi yeniden doğrular. Yetki kaldırılırsa ya da şifre değişirse oturum hemen düşer.

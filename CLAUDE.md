# E-Ticaret Sitesi (Tişört & Çorap)

Tişört ve çorap satan, orta büyüklükte bir e-ticaret sitesi. Vitrin (müşteri tarafı) ve yönetim paneli aynı Next.js uygulamasında yaşar.

@AGENTS.md

## Teknoloji

- **Next.js 16** (App Router, Turbopack, Cache Components açık) + **React 19** + **TypeScript** (`strict`)
- **MongoDB 8** + **Mongoose 9**
- **Tailwind CSS 4**
- **Zod 4** — form, Server Action ve API girdilerinin doğrulaması
- **Vitest** — birim testleri
- Paket yöneticisi: **pnpm**
- Arayüz dili Türkçe, para birimi TRY. Kod, değişken adları ve commit mesajları İngilizce.
- Vitrin adresleri de Türkçedir (`/urun/[slug]`); `app/(store)` altındaki klasör adları adresi izler.

### Verilen kararlar

- **Deploy ortamı:** DigitalOcean App Platform (Web Service). `main` dalından yayınlanır; build `pnpm install --frozen-lockfile && pnpm build`, çalıştırma `pnpm start`. `MONGODB_URI` ve `BETTER_AUTH_SECRET` çalışma zamanında şifreli değişken olarak, `NEXT_PUBLIC_SITE_URL` build sırasında da verilir. Veritabanı MongoDB Atlas'tadır; Atlas ağ erişimi yalnızca uygulamanın sabit çıkış IP'lerine açılır.
- **Kimlik doğrulama:** Better Auth 1.7.31. Bütün kullanıcılar e-posta + parola, ardından e-postaya gönderilen tek kullanımlık kodla girer; oturum yalnızca kod doğrulanınca açılır. Parola hash'i Argon2id (`@node-rs/argon2`, m=19456, t=2, p=1). `app/api/auth` altında route handler yok: akışlar Server Action'lardan `auth.api.*` ile çağrılır, oturum sunucuda `getSession()` / `requireUser()` ile okunur. Oturum cookie'si production'da `__Host-auth.session_token` (`HttpOnly`, `Secure`, `SameSite=Lax`). Boşta kalma sınırı 7 gün ve yenileme yalnızca Server Action'da yapılır, sayfa render'ı yazmaz; mutlak sınır müşteride 30 gün, admin'de 12 saat. Kod başına 5 deneme; hesap başına art arda 10 yanlış kod kod adımını 15 dakika kilitler. E-posta servisi olmadığı için kod gönderimi şimdilik hata fırlatır.

### Henüz karar verilmeyenler

Ödeme sağlayıcısı, görsel depolama, kargo entegrasyonu, e-posta servisi, rate limit altyapısı. Bunlardan birine ihtiyaç duyan bir iş geldiğinde kendin seçme; kullanıcıya sor, kararı buraya yaz.

## Komutlar

```bash
pnpm dev          # geliştirme sunucusu (http://localhost:3000)
pnpm build        # production build
pnpm lint         # ESLint
pnpm typecheck    # next typegen && tsc --noEmit
pnpm test         # Vitest (src/**/*.test.ts); tek dosya için: pnpm test src/lib/money.test.ts

pnpm db:up        # yerel MongoDB'yi Docker ile başlatır (tek node'lu replica set)
pnpm db:down      # durdurur; veri volume'da kalır
pnpm db:seed      # örnek ürünleri yükler, tekrar çalıştırmak güvenli
```

Bir iş, aşağıdaki "İş akışı" bölümündeki dört aşamadan geçmeden bitmiş sayılmaz.

`pnpm-workspace.yaml` içindeki `allowBuilds` listesi hangi paketlerin kurulum script'i çalıştırabileceğini belirler. Kurulum script'i olan yeni bir bağımlılık eklenirse listede yer alana kadar bütün `pnpm` komutları `ERR_PNPM_IGNORED_BUILDS` ile durur; paketi listeye `true` ya da `false` olarak ekle.

`lib/db`, `lib/services` ve `next/headers` ya da `next/server` kullanan `lib` modülleri `import "server-only"` ile başlar. Bu paket `react-server` koşulu dışında yüklenince hata fırlatır: `scripts/` altındaki bir betik bu modülleri kullanıyorsa `tsx --conditions=react-server` ile çalışır (`db:seed` gibi); Vitest paketi `vitest.config.mts` içinde boş girişe yönlendirir.

## İş akışı

Kod değiştiren her iş sırayla dört aşamadan geçer: **geliştirme → test → code review → belgeler**. Commit ve PR, dördü de tamamlandıktan sonra gelir.

1. **Geliştirme.** Issue'dan gelen işte issue'nun model etiketindeki modelle yürütülür (bkz. [Issue'lar, model ve efor etiketi](#issuelar-model-ve-efor-etiketi)). Kodu bu dosyadaki ve `.claude/rules/security.md` içindeki kurallara göre yaz. Yalnızca işin kapsamını yap. Mantığı test edilebileceği yere koy (bkz. [Test](#test)). Yeni sayfa, yeni bileşen ya da görünüm değişikliği içeren işte arayüz kısmını `ui-builder` ajanına yazdır (`.claude/agents/ui-builder.md`); servis, action ve doğrulama sende kalır.
2. **Test.** `test-writer` ajanını çalıştır (`.claude/agents/test-writer.md`). Ajan değişen davranışın birim testlerini yazar ve `pnpm lint`, `pnpm typecheck`, `pnpm test` komutlarını çalıştırır; yalnızca `*.test.ts` dosyalarına dokunur. Üçü de temiz geçene kadar düzelt. Bir sayfa ya da bileşen değiştiyse uygulamayı çalıştırıp ayrıca dene.
3. **Code review.** `code-reviewer` ajanını çalıştır (`.claude/agents/code-reviewer.md`). Ajan salt okunurdur: bulur ve raporlar, düzeltmeyi kodu yazan yapar.
4. **Belgeler.** Review bulguları kapandıktan sonra `docs-writer` ajanını çalıştır (`.claude/agents/docs-writer.md`). Ajan `README.md`, `.env.example` ve bu dosyanın betimleyici bölümlerini kodla eşitler; koda ve kurallara dokunmaz.

Geliştirme aşamasında `ui-builder` kuralları:

- Ajan konuşmayı görmez. Görev metninde ne çizileceğini, hangi sayfada duracağını, kullanacağı servis fonksiyonlarını ya da action'ları ve varsa issue numarasını ver.
- Ajanın ihtiyaç duyacağı servis ve action'ı ondan önce yaz; ajan eksik veriyi uydurmaz, raporlar.
- Ajan test yazmaz. Raporundaki "Test gerektiren mantık" listesini 2. aşamada `test-writer` ajanına beklenen davranış olarak aktar.
- Ajan görünümü doğrulayamaz. Raporundaki "Tarayıcıda bakılacaklar" listesini kendin dene ya da kullanıcıya bildir.
- Ajanın bildirdiği kararları (bağımlılık, görsel kaynağı, token değeri) kendin verme; kullanıcıya sor.

Test aşamasının kuralları:

- Ajan konuşmayı görmez. Görev metninde kapsamı, varsa issue numarasını ve beklenen davranışı ver (ne olması gerektiğini; kodun bunu nasıl yaptığını değil). Ajan beklentiyi koddan değil bu bilgiden ve kurallardan çıkarır.
- Ajan sınadığı koda dokunmaz. Kodda hata bulursa testi başarısız bırakıp raporlar; kodu sen düzeltirsin. Testi geçsin diye gevşetme, atlama ya da silme.
- Ajan sayfa, bileşen ya da action içinde kalmış mantığı raporlarsa onu `lib/` altına çıkar ve ajanı yeniden çalıştır.
- Ajanın yazdığı testleri oku. Değiştirdiği eski beklentiler bilerek değişen davranışa mı karşılık geliyor, kontrol et.
- Ajan "test gerekmedi" diyebilir (yapılandırma, salt görünüm değişikliği); bu geçerli bir sonuçtur. Üç komut yine de temiz geçmelidir.
- Küçük bir düzeltmenin testini (ör. review bulgusu sonrası tek bir durum) kendin ekleyebilirsin; yeni davranış ekleyen her değişiklikte ajanı yeniden çalıştır.
- Tarayıcıda deneme ajanın işi değildir; onu sen yaparsın.

Code review aşamasının kuralları:

- Ajan konuşmayı görmez. Görev metninde incelenecek kapsamı (çalışma ağacı, dal ya da PR numarası) ve varsa issue numarasını ver. Ne bulmasını beklediğini ya da kodun doğru olduğunu düşündüğünü yazma; kendi kanaatini verdiğin ajan onu sana geri onaylar.
- "Engelleyici" ve "Önemli" bulgular commit'ten önce düzeltilir. "Küçük" bulgular ya düzeltilir ya da kullanıcıya raporlanır.
- Düzeltme kodu değiştirdiyse 2. aşamaya dön: testi güncelle, üç komutu yeniden çalıştır. Düzeltme birkaç satırı aşıyorsa ajanı yeniden çalıştır.
- Katılmadığın bir bulguyu sessizce atlama; gerekçenle birlikte kullanıcıya bırak.
- Kullanıcıya verdiğin sonuç raporunda review'da ne çıktığını, neyin düzeltildiğini ve neyin bırakıldığını yaz.

Belgeler aşamasının kuralları:

- Ajan konuşmayı görmez. Görev metninde kapsamı ve bu iş sırasında kullanıcının verdiği kararları (ör. seçilen ödeme sağlayıcısı) ver; ajan "Henüz karar verilmeyenler" listesini yalnızca bu bilgiyle günceller.
- Ajan review'dan sonra çalışır ki son hâli belgelesin. Belgelerden sonra kod yeniden değişirse ajanı yeniden çalıştır.
- Ajanın belge diff'ini commit'ten önce oku. Yalnızca belge değiştiyse 2. ve 3. aşamaya dönmek gerekmez.
- Ajan "değişiklik gerekmedi" diyebilir; bu geçerli bir sonuçtur.
- Ajanın raporladığı kural çelişkilerini kendin çözme; kullanıcıya ilet.

## Issue'lar, model ve efor etiketi

Bir issue oluştururken ona işin zorluğuna göre tek bir model etiketi ver. `/solve-issue` geliştirme aşamasını bu etiketteki modelle yürütür.

| Etiket | Model | Ne zaman |
| --- | --- | --- |
| `model:sonnet` | Sonnet | Tek katmana dokunan, kalıbı depoda hazır olan, karar gerektirmeyen iş: metin ve stil, basit bileşen, saf yardımcı fonksiyon, belge, var olan şemaya alan ekleme. |
| `model:opus` | Opus 5.5 | Birden çok katmana yayılan ama kuralları belli olan iş: yeni servis, yeni Server Action, yeni sayfa, model + servis + arayüz zinciri, cache ve tazeleme davranışı. |
| `model:fable` | Fable 5.2 | Hatası pahalı ya da belirsizliği yüksek iş: eşzamanlılık, atomik güncelleme ve transaction; ödeme ve webhook; kimlik doğrulama ve yetki; sipariş ve stok tutarlılığı; mimari karar; geniş refactor. |

Model etiketinin yanına tek bir efor etiketi ver. Efor, modelin iş üzerinde ne kadar düşüneceğini belirler; `/solve-issue` geliştirme aşamasını, GitHub'daki `active` koşusu ise bütün koşuyu bu eforla yürütür.

| Etiket | Ne zaman |
| --- | --- |
| `effort:low` | Mekanik iş: metin, stil, yeniden adlandırma, tek satırlık düzeltme. |
| `effort:medium` | Sıradan iş; etiket yoksa varsayılan. |
| `effort:high` | Birkaç katmanın birlikte düşünülmesi gereken ya da sınır durumu çok olan iş. |
| `effort:xhigh` | Hatası pahalı iş: eşzamanlılık, para, stok ve sipariş tutarlılığı, kimlik doğrulama, mimari karar. |

- Para, stok, sipariş durumu, yetki ya da kişisel veriye dokunan iş en az `model:opus` alır.
- İki etiket arasında kaldığında üsttekini seç ve issue'da kısaca nedenini yaz.
- Issue metni bu depodaki başlıkları taşır: Sorun, Kapsam ya da Görevler, Kapsam dışı, Uyulacak kurallar, Karar bekleyenler ve Alınan kararlar, Kabul ölçütleri. Görev issue'ları `.github/ISSUE_TEMPLATE/task.yml`, hata bildirimleri `bug.yml` şablonuyla açılır.
- **Görevler** listesi kapsamın kendisidir: her madde yapılır, listede olmayan iş yapılmaz.
- Efor etiketi olmayan issue `medium` eforla çözülür.
- Etiketi olmayan bir issue çözülürken modeli bu tabloya göre seç ve seçimini kullanıcıya söyle; issue'nun etiketini kendiliğinden değiştirme.

### GitHub'da otomasyon

`.github/workflows/` altındaki üç workflow issue'dan merge'e kadar olan yolu yürütür. Hepsini yalnızca yazma yetkisi olanlar başlatabilir.

| Ne yaparsın | Ne olur | Workflow |
| --- | --- | --- |
| Issue'ya `active` etiketi eklersin | Claude issue'yu `/solve-issue` akışıyla çözer ve PR açar; PR açılınca issue `ready to test` etiketi alır | `solve-issue.yml` |
| PR açılır (ya da PR'a `/incele` yazarsın) | `code-reviewer` ve `security-reviewer` ajanları PR'ı inceler; her birinin raporu numaralı bulgularla (`K1`, `K2`; `G1`, `G2`) tek bir yorum olarak yazılır | `review-pr.yml` |
| PR'a `/uygula` ya da `/uygula K1 G2` yazarsın | Claude istenen bulguları aynı PR'ın dalında düzeltip commit eder; workflow üç kontrolü çalıştırır, temizse push eder ve sonucu yorumla bildirir | `apply-review.yml` |

Yazmadığın bulgular olduğu gibi kalır; görmezden gelmek için bir şey yapmak gerekmez. `/uygula` yalnızca workflow'un kendi yazdığı (`github-actions[bot]`) inceleme yorumlarını bulgu sayar; başkasının yazdığı, incelemeye benzeyen yorum uygulanmaz. Bu, bulgunun içeriğini doğrulamaz: inceleme herkese açık metni okuyan bir modelin çıktısıdır, `/uygula` yazmadan önce bulguları oku. Düzeltmeden sonra inceleme kendiliğinden yeniden çalışmaz; `/incele` ile istenir.

## Klasör yapısı

```
scripts/seed.ts     # örnek veri
src/
  app/
    (store)/        # vitrin; ana sayfa (carousel ve ürün listesi), urun/[slug] (ürün detayı), kategori/[slug] (kategori listesi ve sıralama), ara (ürün adında arama; formu üst menüde de durur), sepet (misafir sepetinin satırları, uyarıları ve ara toplamı; adet değiştirme yok) ve iletisim (gönderilmeyen, yalnızca tasarım olan iletişim formu)
      actions/      # vitrin Server Action'ları; şu an cart (yalnızca misafir sepetine ekleme)
      error.tsx     # vitrin hata sınırı: genel Türkçe mesaj ve "Tekrar dene"; hata ayrıntısı çizilmez
    ui-kit/         # UI setinin önizleme sayfası (/ui-kit); production'da 404 döner
    global-error.tsx  # kök layout çökerse devreye giren hata sayfası; kendi html/body'sini taşır
    globals.css     # tasarım token'ları: anlam adlı renkler ve Tailwind tema eşlemesi
    layout.tsx      # kök layout (lang="tr", fontlar)
    not-found.tsx   # 404 sayfası: ana sayfa ve kategori bağlantıları
  components/
    store/          # vitrin bileşenleri
    ui/             # UI seti: alan bilgisi taşımayan yapı taşları (buton, form alanı, rozet, ikon vb.)
  lib/
    add-to-cart.ts  # ürün sayfasındaki "Sepete ekle" formunun mantığı: adet alanı, buton durumu, sonuç mesajı
    auth.ts         # getAuth: Better Auth örneği (ilk çağrıda kurulur; e-posta + parola, e-postayla kod adımı, cookie ayarları); route handler'a bağlı değil
    auth-cookies.ts # oturum cookie'sinin adı ve öznitelikleri; proxy.ts de kullandığı için saf
    auth-email.ts   # tek kullanımlık giriş kodunun gönderimi; e-posta servisi olmadığı için her çağrıda hata fırlatır
    auth-env.ts     # BETTER_AUTH_SECRET ve NEXT_PUBLIC_SITE_URL okuması; eksik ya da geçersizse hata fırlatır
    auth-log.ts     # kimlik doğrulama log kayıtları; e-posta maskelenir, hata adı ve koduna indirgenir
    auth-policy.ts  # kullanıcı, hesap ve oturum oluşturulurken yazılan alanlar (rol, kod adımı işareti), kayıtlı adres için sahte kullanıcı
    auth-redirect.ts  # korunan yollar (/hesabim, /admin), giriş sayfası adresi (/giris) ve returnTo doğrulaması
    password-hash.ts  # Argon2id ile parola hash'leme ve doğrulama
    session.ts      # getSession ve requireUser: oturumu sunucuda okur; next/headers kullanır
    session-policy.ts # oturum süre sınırları (boşta kalma, role göre mutlak) ve okunan oturumun kabul/ret kararı
    user-roles.ts   # USER_ROLES ve varsayılan rol
    cart.ts         # sepet sınırları (satır başına adet, satır sayısı, misafir sepeti ömrü), ekleme kararı ve toplam adet
    cart-feedback.ts  # sepete ekleme reddinin Türkçe mesajı; ekleme, adet okuma ve sepet okuma hatalarının log kayıtları
    cart-indicator.ts # üst menüdeki sepet göstergesinin mantığı: rozet metni (99 üstü "99+") ve ekran okuyucu etiketi
    cart-page.ts    # sepet sayfasının metinleri: satır rozeti, adı/bağlantısı/varyant metni, uyarı notu; CART_PATH
    cart-session.ts   # misafir sepet kimliği cookie'si (guestId): üretme, okuma, yazma; next/headers kullanır
    cart-view.ts    # toCartView: sepet satırlarını veritabanındaki ürünlerden fiyatlar; satır durumu (stokta yok, satışta değil vb.), satır toplamı, ara toplam
    catalog.ts      # kategoriler ve kategoriye göre bedenler
    category-page.ts  # kategori sayfasının mantığı: adres kelimesi -> kategori eşlemesi, menü bağlantıları, sirala parametresinin izin listesi
    home-carousel.ts  # ana sayfa carousel'i: kodda sabit slayt listesi (görselsiz, bağlantısız), slayt geçişi, otomatik ilerleme kararı
    home-carousel-view.ts  # carousel'in nokta grubu etiketi ve aria-live kipi
    money.ts        # formatPrice (kuruş -> "₺199,90")
    slug.ts         # slugify (Türkçe karakter dönüşümü)
    seo.ts          # toMetaDescription
    search-page.ts  # arama sayfasının mantığı: q parametresinin okunması, reddedilen aramanın Türkçe uyarısı, kutuya geri yazılan metin
    search-pattern.ts  # arama metninden ürün adı regex'i: özel karakterleri kaçırır, Türkçe i/İ ve ı/I eşlemesini ekler
    security-headers.ts  # next.config.ts'in tüm yollara verdiği güvenlik header'ları ve statik CSP (HSTS yalnızca production'da); config yüklediği için server-only, next/* ve @/ alias import etmez
    ui.ts           # cn (sınıf adlarını birleştirir, çakışanı çözmez) ve fieldAria (form alanının ipucu/hata ARIA bağı)
    variant-selection.ts  # ürün sayfasındaki renk/beden seçiminin mantığı
    visitor-cart.ts  # sepet sayfası için ziyaretçinin sepetini cookie'den okur; hata loglanıp yeniden fırlatılır; next/server kullanır
    db/
      connect.ts    # connectDB
      models/       # product, user, cart, order
    services/       # iş mantığı; şu an product ve cart (yalnızca misafir sepetine ekleme, toplam adet ve satırlarıyla sepet okuma)
    validators/     # Zod şemaları; şu an product ve cart
  proxy.ts          # /hesabim ve /admin için iyimser yönlendirme: oturum cookie'si yoksa /giris?returnTo=…; cookie'yi doğrulamaz
```

Testler, sınadıkları dosyanın yanında aynı adla `*.test.ts` olarak durur.

Henüz yazılmadı, eklenince şu konumlara gelecek: `app/(store)` altında checkout; `app/(account)` altında giriş ve siparişlerim; `app/admin` altında yönetim paneli; `app/api` altında yalnızca webhook'lar; `components/admin`; `services` altında order, inventory.

## Mimari kurallar

- Varsayılan Server Component. `"use client"` yalnızca etkileşim gereken yaprak bileşenlerde.
- Veri okuma Server Component içinden `lib/services` üzerinden yapılır. Yazma işlemleri Server Action ile. `app/api` altına yalnızca dışarıdan çağrılan uçlar (ödeme webhook'u gibi) konur.
- Sayfalar ve action'lar Mongoose modellerine doğrudan dokunmaz; her şey `lib/services` üzerinden geçer. Servisler düz, serileştirilebilir nesneler döndürür (`id` string, `ObjectId` ve Mongoose belgesi yok).
- Servisler `next/*` import etmez; `scripts/` ve testler de onları kullanır.
- Her Server Action ve route handler girdisini Zod ile doğrular ve yetkiyi kendi içinde kontrol eder. Arayüzde butonu gizlemek yetki kontrolü değildir.
- Fiyat, stok ve indirim her zaman sunucuda veritabanından hesaplanır. İstemciden gelen fiyata asla güvenme.

### Arayüz

Görünüm tek bir setten gelir; `/ui-kit` sayfası (yalnızca geliştirmede açılır) setin tamamını gösterir.

- Renk yalnızca `globals.css` içindeki token sınıflarıyla verilir (`bg-primary`, `text-muted`, `border-border`). Yeni kodda ham palet sınıfı (`bg-zinc-900`), hex ya da keyfi renk değeri yazma; gerekiyorsa yeni bir anlam token'ı ekle. Var olan bir token'ın değerini değiştirmek bütün siteyi değiştirir; kullanıcıya sor.
- Buton, form alanı, seçim çipi, rozet, bildirim, fiyat, iskelet, boş durum ve ikon `components/ui` setinden kullanılır; elle yeniden yazılmaz. Eksik bir yapı taşı sete eklenir ve `/ui-kit` sayfasına örneği konur.
- `components/ui` alan bilgisi taşımaz: servis tipi import etmez, veri okumaz. Ürüne ya da sepete özgü birleşik bileşen `components/store` ya da `components/admin` altında durur.
- Set bileşenlerinin `className` prop'u yerleşim içindir; renk ve boyut varyantla seçilir. Çakışan sınıfları çözen bir araç yok.
- Bileşen kütüphanesi, ikon paketi ve sınıf birleştirme paketi kurulu değil; eklemek kullanıcının kararıdır.
- Set gelmeden önce yazılmış vitrin bileşenleri `zinc-*` sınıfları taşır; değiştirilen öğeler token'a çevrilir, dokunulmayan dosya taşınmaz.
- Koyu tema yok; `dark:` sınıfı ekleme.

### Next.js 16 ve Cache Components

`next.config.ts` içinde `cacheComponents` ve `partialPrefetching` açık. Eski Next.js alışkanlıkları burada yanlış sonuç verir; emin değilsen `node_modules/next/dist/docs/` altındaki ilgili sayfayı oku.

- Veritabanından okuyan her bileşen ya `<Suspense>` içinde istek anında çalışır ya da `"use cache"` ile önbelleğe alınır. İkisi de yoksa Next.js "blocking route" hatası verir.
- İstek anında okuma: bileşen sorgudan önce `await connection()` çağırır (örnek: `components/store/product-grid.tsx`). Böylece `pnpm build` veritabanına ihtiyaç duymaz.
- Önbellekli okuma: fonksiyonun başına `"use cache"`, yanına `cacheLife` ve `cacheTag`. Bu fonksiyonlar build sırasında da çalışır, yani build veritabanına erişebilmelidir. İçlerinde `cookies()` ve `headers()` okunamaz; değerleri dışarıda oku, argüman olarak geçir.
- Yazma sonrası tazeleme: Server Action içinde `updateTag`, route handler içinde `revalidateTag`.
- Middleware'in yeni adı Proxy'dir: dosya `src/proxy.ts`. Veritabanı sorgusu ve gerçek yetki kontrolü buraya konmaz.
- Hiçbir dosyada `export const runtime` kullanma; Cache Components bunu desteklemez.
- `params` ve `searchParams` Promise'tir; `PageProps<"/yol">` ve `LayoutProps<"/yol">` global tipleriyle tiplenir (route group klasörü yola dahil edilmez).

## Test

Geliştirme birim testiyle yürür. Davranış ekleyen ya da değiştiren her iş, o davranışı sınayan testle birlikte gelir; testi olmayan iş code review'a gitmez.

- **Test, geliştirmenin hemen ardından yazılır**; ayrı bir işe ya da sonraki PR'a bırakılmaz.
- **Hata düzeltmesinin testi hatayı yeniden üretir:** düzeltme olmadan başarısız, düzeltmeyle başarılı olmalıdır. Düzeltme olmadan da geçen test hatayı sınamıyordur.
- **Mantık `lib/` altında yaşar.** Vitest `node` ortamında çalışır; bileşen render testi altyapısı (jsdom, Testing Library) kurulu değil. Bu yüzden sayfa ve bileşenlerde hesap, seçim ya da metin işleme tutma: saf bir fonksiyona çıkar, `lib/` altına koy, orada test et. Bileşen yalnızca sonucu çizer (örnek: `components/store/variant-picker.tsx` ile `lib/variant-selection.ts`). Bileşen testi gerektiren bir iş gelirse altyapıyı kendin ekleme; kullanıcıya sor.
- **Veritabanı ve ağ yok.** Testler MongoDB olmadan çalışır. Servis testinde `connectDB` ve model `vi.mock` ile taklit edilir (örnek: `lib/services/product.test.ts`). Sorgunun sonucunu işleyen mantık sorgudan ayrı, saf bir fonksiyonda durur ve mock olmadan test edilir (`toProductDetail` ile `getActiveProductBySlug` ayrımı).
- **Mock'u değil davranışı sına.** Servis testi, sorguya giden filtreyi ve dönen DTO'yu doğrular. Yalnızca mock'un döndürdüğünü geri okuyan test, hatalı bir uygulamada da geçer.
- **Sınır durumlarını yaz:** boş liste, varyantı olmayan ürün, stoğu sıfır olan varyant, fiyatı `0` ya da `null` olan varyant, geçersiz ve kötü niyetli girdi (ör. filtreye sızmaya çalışan `{ $ne: null }`).
- Test adları İngilizcedir ve davranışı anlatır: `"keeps the chosen size when the new color also comes in it"`.
- Birim testi görünümü ve tarayıcıdaki etkileşimi kanıtlamaz. Bir sayfa ya da bileşen değiştiyse uygulamayı çalıştırıp ayrıca dene.

## MongoDB kuralları

- Her servis fonksiyonu sorgudan önce `await connectDB()` çağırır. Bağlantı `globalThis` üzerinde cache'lenir; dev'de hot reload yeni bağlantı açmaz.
- Yeni model eklerken `models/product.ts` içindeki `models.X ?? createModel()` kalıbını kopyala; hot reload'da "model already compiled" hatasını bu önler ve tipler şemadan çıkarılır.
- Okumalarda `.lean()` kullan.
- Sorguda kullanılan her alan için şemada index tanımla.
- `variants.sku` unique index'i yalnızca ürünler arasında tekilliği sağlar; aynı ürün içindeki tekrar eden SKU'yu Zod şeması yakalar. Ürünü Zod'dan geçirmeden yazma.
- Çok belgeli tutarlılık gereken işlemlerde (sipariş oluşturma + stok düşme) transaction kullan. Transaction replica set ister; `pnpm db:up` bunu sağlar.

## Alan modeli

- **Product**: `name`, `slug`, `category` (`tshirt` | `socks`), `description`, `images`, `basePrice`, `variants[]`, `isActive`.
- **Variant** (Product içinde gömülü): `sku`, `color`, `size`, `stock`, isteğe bağlı `price` (yoksa `basePrice` geçerli). Stok ürün düzeyinde değil varyant düzeyinde tutulur. Sepete ve siparişe giren şey ürün değil varyanttır; varyant `sku` ile gösterilir.
- **Beden**: tişörtte harf bedeni (`XS`–`XXL`), çorapta numara aralığı (`36-40`, `41-45`). Liste `lib/catalog.ts` içinde kategoriye göre tutulur; tek bir sabit enum'a sıkıştırma.
- **Cart**: misafir sepeti cookie'deki `guestId` ile, üye sepeti `userId` ile tutulur; girişte ikisi birleştirilir. Sepette fiyat saklanmaz.
- **Order**: satır kalemleri sipariş anındaki ürün adı, varyant ve birim fiyatın **kopyasını** taşır. Ürün sonradan değişse de eski sipariş değişmez. Durumlar: `pending` → `paid` → `shipped` → `delivered`, ayrıca `cancelled` ve `refunded`. `userId` misafir siparişinde boştur.
- **User**: `email`, `name`, `role` (`customer` | `admin`). `users` koleksiyonunu Better Auth MongoDB sürücüsüyle yazar, Mongoose doğrulaması bu yazmalarda çalışmaz; şema okumaları tiplemek için kütüphanenin alanlarını da taşır. Parola User'da değil, Argon2id hash'i olarak `accounts` koleksiyonunda durur. Oturumlar `sessions`, bekleyen giriş adımları ve kodlar `verifications`, kod adımının sayaçları `twoFactors` koleksiyonundadır; bunların Mongoose modeli yok.

### Kritik iş kuralları

- **Para** her yerde kuruş cinsinden tam sayı olarak saklanır ve hesaplanır (`19990` = 199,90 TL). Float kullanma. Biçimlendirme yalnızca gösterim katmanında, `formatPrice` ile.
- **Stok düşme** atomik olmalı: `stock >= adet` koşullu tek bir `updateOne` ile. Önce oku sonra yaz yapma; eşzamanlı siparişlerde stok eksiye düşer.
- **Ödeme onayı** yalnızca sağlayıcının webhook'undan gelir; tarayıcının döndüğü başarı sayfasına bakarak siparişi `paid` yapma. Webhook işleyicisi idempotent olmalı (`paymentReference` unique).
- **Slug** `slugify` ile üretilir.

## Ortam değişkenleri

`.env.local` içinde tutulur, repoya girmez. Yeni bir değişken eklediğinde `.env.example` dosyasını da güncelle.

```
MONGODB_URI=            # yerelde: mongodb://localhost:27017/ecommerce?replicaSet=rs0
NEXT_PUBLIC_SITE_URL=   # Better Auth'un taban adresi de budur
BETTER_AUTH_SECRET=     # gizli, en az 32 karakter; ortam başına: openssl rand -base64 32
```

`NEXT_PUBLIC_` öneki olan her şey tarayıcıya gider; gizli anahtarlara bu öneki verme.

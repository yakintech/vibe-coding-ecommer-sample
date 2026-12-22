# Güvenlik kuralları (OWASP)

Bu dosya, projede yazılan her kodun uyması gereken güvenlik kurallarını tanımlar. Başlıklar **OWASP Top 10:2025** sırasını izler; ayrıntı gereken yerde **OWASP ASVS 5.0** ve **OWASP Cheat Sheet Series** esas alınır.

- `CLAUDE.md` içindeki mimari ve iş kuralları (Zod doğrulaması, sunucuda fiyat hesabı, atomik stok düşme, webhook ile ödeme onayı) burada tekrar edilmez, yalnızca genişletilir. İkisi çelişirse daha sıkı olan geçerlidir.
- Kimlik doğrulama, ödeme, görsel depolama, e-posta ve rate limit altyapısı henüz seçilmedi. Deploy ortamı DigitalOcean App Platform'dur. Aşağıdaki kurallar seçilecek aracın **karşılaması gereken şartlardır**; aracı kendin seçme, kullanıcıya sor.
- Güvenlikle ilgili bir Next.js API'sine dokunmadan önce `node_modules/next/dist/docs/app/guides/` altındaki `data-security.md`, `authentication.md`, `authentication-with-cache-components.md` ve `content-security-policy.md` dosyalarını oku. Bu sürümde middleware'in adı `proxy.ts`.

## Güven sınırı

İstemciden gelen her şey güvenilmezdir: form verisi, Server Action argümanları (`.bind` ile bağlananlar ve gizli alanlar dahil), `params`, `searchParams`, cookie'ler, header'lar, webhook gövdesi. Tarayıcıya gidip geri dönen hiçbir değer sunucunun daha önce ürettiği değer sayılmaz.

- `lib/db`, `lib/services` ve gizli anahtar okuyan her modül `import "server-only"` ile başlar.
- Servisler ham Mongoose belgesi değil, yalnızca arayüzün ihtiyaç duyduğu alanları içeren düz DTO döndürür (`ProductSummary` kalıbı). Server Action dönüş değerleri de aynı kurala uyar.
- Client Component prop tipleri dar tutulur; `User`, `Order` gibi tam model tipleri prop olarak geçmez.

## A01 — Broken Access Control

- Her Server Action ve route handler oturumu ve yetkiyi **kendi içinde** yeniden doğrular. Sayfa veya layout'taki kontrol action'ı korumaz; kullanılan her Server Action dışarıdan doğrudan POST ile çağrılabilir.
- `proxy.ts` yalnızca iyimser yönlendirme içindir. Yetki kararı burada verilmez, veritabanına buradan dokunulmaz.
- **IDOR:** Kullanıcıya ait kaynak (sipariş, sepet, adres) sorgularında sahiplik filtrenin parçasıdır: `findOne({ _id: orderId, userId: session.userId })`. Önce `findById`, sonra karşılaştırma yapma. Başkasına ait kaynak için 403 değil 404 dön.
- **Admin:** `admin/` altındaki her sayfa ve her admin action'ı, rolü sunucuda oturumdan veya veritabanından okuyan tek bir `requireAdmin()` yardımcısından geçer. Rol hiçbir zaman istemci girdisinden okunmaz.
- **Mass assignment:** Zod şemaları yalnızca kullanıcının değiştirmesine izin verilen alanları içerir. `role`, `userId`, `status`, `unitPrice`, `subtotal`, `total`, `paymentReference` hiçbir müşteri şemasında yer almaz. Ayrıştırılmamış nesneyi `Model.create()` veya `updateOne()` çağrısına verme.
- **Misafir siparişi:** Erişim, tahmin edilemez bir token (en az 128 bit rastgele) ile sağlanır; sipariş numarası ve e-posta ikilisi tek başına yeterli değildir.
- **Cache (`cacheComponents` açık):** Kullanıcıya özel veri (sepet, sipariş, adres) paylaşımlı `"use cache"` kapsamına girmez. Cache'lenecekse kullanıcı kimliği dışa açılan fonksiyonun içinde oturumdan çözülür, kimliği argüman alan cache'li fonksiyon export edilmez. Cache anahtarı ve `cacheTag` değerleri düz metin saklanır; token, e-posta gibi değerleri buralara koyma.
- **SSRF:** Kullanıcının verdiği URL'ye sunucudan istek atılmaz. Uzak görseller yalnızca `next.config.ts` içindeki `images.remotePatterns` izin listesinden yüklenir; joker karakterli host ekleme.
- **Open redirect:** `returnTo`, `next` gibi parametrelerden gelen yönlendirme hedefi yalnızca site içi göreli yol olabilir (`/` ile başlar, `//` veya `/\` ile başlamaz).
- **CSRF:** Durum değiştiren hiçbir işlem GET ile yapılmaz ve render sırasında yan etki olarak çalışmaz. Server Action'ların Origin/Host kontrolü route handler'ları kapsamaz; `app/api` altındaki uçlar cookie ile değil imza ile doğrulanır. `serverActions.allowedOrigins` listesine joker karakterli veya üçüncü taraf host ekleme.

## A02 — Security Misconfiguration

- Güvenlik header'ları `next.config.ts` içindeki `headers()` ile tüm yollara verilir: `Content-Security-Policy`, `Strict-Transport-Security` (yalnızca production, `max-age` en az 1 yıl, `includeSubDomains`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (kullanılmayan özellikler kapalı) ve `frame-ancestors 'none'`. Ayrıca `poweredByHeader: false`.
- **CSP:** `cacheComponents` açık olduğu için nonce tabanlı CSP kullanılamaz (statik kabukla uyumsuz). CSP statik olarak `next.config.ts` içinde tanımlanır. Zorunlu yönergeler: `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. Production'da `'unsafe-eval'` yoktur. Ödeme sağlayıcısı gibi üçüncü taraf alan adları tek tek eklenir; `https:` veya `*` ile toptan izin verilmez.
- Route handler'larda `Access-Control-Allow-Origin: *` kullanılmaz.
- **Ortam değişkenleri:** Gizli anahtarlar `NEXT_PUBLIC_` öneki almaz, Client Component'e prop olarak geçmez, loglanmaz. `.env.local` içeriğini okuma, yazdırma, commit etme. Eksik bir zorunlu değişken uygulamayı varsayılan değerle devam ettirmez, hata fırlatır (`connect.ts` kalıbı).
- **MongoDB:** Production bağlantısı kimlik doğrulamalı ve TLS'lidir; uygulama kullanıcısı yalnızca kendi veritabanında `readWrite` yetkisine sahiptir; ağ erişimi `0.0.0.0/0` olmaz. `docker-compose.yml` içindeki kimlik doğrulamasız Mongo yalnızca yerel geliştirme içindir; `127.0.0.1` port bağlamasını değiştirme.
- Production'da hata ayıklama çıktısı, stack trace ve tarayıcı source map'i yayınlanmaz (`productionBrowserSourceMaps` kapalı kalır).

## A03 — Software Supply Chain Failures

- `pnpm-lock.yaml` commit edilir; CI ve deploy `pnpm install --frozen-lockfile` kullanır.
- Yeni bağımlılık eklemeden önce gerçekten gerekli olduğunu, bakımının sürdüğünü ve paket adının doğru yazıldığını (typosquatting) kontrol et. Platformun veya mevcut bir bağımlılığın çözdüğü iş için paket ekleme.
- `pnpm-workspace.yaml` içindeki `allowBuilds` listesine yalnızca kurulum betiğine gerçekten ihtiyaç duyan paketler eklenir; toptan izin verilmez.
- Yayın öncesi `pnpm audit --prod` çalıştırılır. `next`, `react`, `react-dom` ve `mongoose` güvenlik yamaları bekletilmez.
- Üçüncü taraf script'ler yalnızca sağlayıcının resmi alan adından yüklenir ve CSP izin listesine eklenir. Ödeme sayfasında analitik veya pazarlama script'i çalıştırılmaz.

## A04 — Cryptographic Failures

- Parola saklama, oturum imzalama ve token üretimi için kendi kripto kodunu yazma; seçilen kütüphanenin sağladığını kullan.
- Parola saklanacaksa **Argon2id** kullanılır (OWASP Password Storage Cheat Sheet parametreleriyle). MD5, SHA-1 veya tek geçişli SHA-256 parola için asla kullanılmaz.
- Güvenlik amaçlı her rastgele değer (oturum kimliği, misafir sepet kimliği, parola sıfırlama ve e-posta doğrulama token'ı, misafir sipariş token'ı) `node:crypto` ile üretilir (`randomBytes(32)`, `randomUUID()`). `Math.random()` kullanılmaz.
- Sıfırlama ve doğrulama token'ları veritabanında hash'lenmiş saklanır, tek kullanımlıktır ve kısa ömürlüdür (en fazla 1 saat).
- İmza, token ve hash karşılaştırmaları `crypto.timingSafeEqual` ile yapılır; `===` ile değil.
- **Kart verisi:** Kart numarası, son kullanma tarihi ve CVV sunucumuza, veritabanımıza veya loglarımıza hiçbir biçimde girmez. Ödeme, sağlayıcının barındırdığı form, iframe veya tokenizasyon ile alınır (PCI DSS kapsamını en dar düzeyde tut).
- **Kişisel veri (KVKK):** Ad, adres, telefon ve e-posta yalnızca gerektiği kadar toplanır; URL'ye, loglara, cache anahtarlarına ve analitik olaylarına yazılmaz.

## A05 — Injection

- **NoSQL injection:** Mongoose filtresine giren her değer önce Zod ile ilkel tipe (`string`, `number`, `enum`) ayrıştırılır. `searchParams`, `FormData` veya JSON gövdesini filtreye doğrudan verme ya da spread etme; `{ email: { $ne: null } }` gibi operatör nesneleri böyle içeri sızar. Servis fonksiyonları `Record<string, unknown>` türünde filtre kabul etmez.
- Kimlikler `z.string().regex(/^[0-9a-f]{24}$/i)` ile doğrulanır.
- `$where`, `$function`, `$accumulator` ve `mapReduce` kullanılmaz. Şemalarda `strict: false` kullanılmaz.
- Kullanıcı metni `$regex` içine konacaksa özel karakterleri kaçırılır ve uzunluğu sınırlanır (ReDoS). Arama için mümkünse text index tercih edilir.
- Sıralama alanı, projeksiyon ve sayfa boyutu kullanıcı girdisinden serbest metin olarak alınmaz; `z.enum` izin listesinden seçilir.
- **XSS:** `dangerouslySetInnerHTML` kullanılmaz. Ürün açıklaması düz metin olarak render edilir; zengin metin gerekirse kullanıcıya sor ve HTML'i sunucuda temizle. Veriden gelen `href` ve `src` değerleri yalnızca `https:` veya site içi göreli yol olabilir (`javascript:` ve `data:` engellenir). JSON-LD `<script>` içine yazılırken `<` karakteri `\u003c` olarak kaçırılır.
- E-posta konu ve başlıklarına giren kullanıcı değerlerinden CR/LF temizlenir.
- **Dosya yükleme:** Tür, uzantıya veya `Content-Type` başlığına göre değil dosya içeriğine (magic bytes) göre doğrulanır. Boyut sınırlanır, dosya adı sunucuda rastgele üretilir, SVG kabul edilmez, yüklenen dosya uygulamanın kendi origin'inden çalıştırılabilir içerik olarak sunulmaz.

## A06 — Insecure Design

- Checkout action'ının girdisi yalnızca `{ sku, quantity }` listesi, adres ve varsa kupon kodudur. Fiyat, indirim, kargo ücreti ve toplam sunucuda veritabanından hesaplanır.
- Adet tam sayıdır ve `1..üst sınır` aralığındadır (`z.number().int().min(1).max(N)`); negatif veya sıfır adet toplamı bozar.
- Sipariş durumu istemciden belirlenmez. Geçişler serviste tanımlı bir haritayla sınırlıdır ve koşullu güncelleme ile atomik yapılır: `updateOne({ _id, status: "pending" }, { $set: { status: "paid" } })`.
- Kupon ve indirim eklendiğinde: kullanım sınırı atomik uygulanır, toplam sıfırın altına düşmez, kuponlar sunucuda doğrulanır.
- Misafir sepet kimliği yalnızca cookie'den okunur; girişte sepet birleştirme hiçbir zaman girdi olarak gelen bir sepet kimliğiyle yapılmaz.
- **Rate limit:** Giriş, kayıt, parola sıfırlama, kupon doğrulama, checkout ve misafir sipariş sorgulama uçları IP ve hesap bazında sınırlandırılır. Kalıcı hesap kilitleme yerine artan gecikme kullanılır.
- **Kullanıcı sayımı (enumeration):** Giriş, kayıt ve parola sıfırlama yanıtları hesabın var olup olmadığını belli etmez; aynı mesaj ve benzer yanıt süresi kullanılır.
- Her Zod şemasında metinler için `.max()`, diziler için eleman üst sınırı bulunur. Listeleme sorgularında `limit` üst sınırı sunucuda uygulanır.

## A07 — Authentication Failures

- Oturum yönetimi, parola akışları ve JWT doğrulaması elle yazılmaz; seçilen kimlik doğrulama kütüphanesi kullanılır.
- **Oturum cookie'si:** `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`; production'da `__Host-` öneki. Oturum token'ı `localStorage` veya `sessionStorage` içinde tutulmaz, URL'de taşınmaz.
- Giriş ve yetki değişiminde oturum kimliği yenilenir. Çıkış oturumu sunucu tarafında geçersiz kılar. Parola değişimi ve sıfırlama diğer tüm oturumları sonlandırır.
- Oturumların boşta kalma ve mutlak süre sınırı vardır; admin oturumları daha kısa tutulur.
- **Parola politikası (ASVS 5.0):** En az 8 karakter, en az 64 karaktere kadar izin, karakter türü zorunluluğu ve periyodik değişim zorunluluğu yok, sızdırılmış ve yaygın parolalar reddedilir.
- Admin hesapları için çok faktörlü doğrulama zorunludur. Admin rolü yalnızca veritabanı veya betik üzerinden atanır; kayıt akışı rol belirleyemez.

## A08 — Software or Data Integrity Failures

- **Webhook:** İmza, ayrıştırılmamış ham gövde üzerinden doğrulanır (`await request.text()`, `JSON.parse` sonra). İmza geçersizse hiçbir işlem yapılmadan 4xx dönülür. Sağlayıcı zaman damgası veriyorsa tekrar saldırısına karşı tolerans penceresi uygulanır.
- Webhook işleyicisi idempotenttir: aynı olay ikinci kez gelirse durum değişmez (`paymentReference` üzerindeki unique index bunun dayanağıdır).
- Sipariş `paid` yapılmadan önce webhook'taki tutar ve para birimi, veritabanındaki `order.total` ve `TRY` ile karşılaştırılır; uyuşmazsa sipariş ödenmiş sayılmaz ve olay loglanır.
- Server Action closure'larındaki değişkenler Next.js tarafından şifrelenir, ancak yalnızca buna güvenme: gizli veriyi closure'a veya `.bind` argümanına koyma, action içinde sunucudan yeniden oku.
- `eval`, `new Function` ve güvenilmeyen veriyle dinamik `import()` kullanılmaz.

## A09 — Security Logging and Alerting Failures

- **Loglanacak olaylar:** başarılı ve başarısız giriş, parola sıfırlama, rol değişikliği, tüm admin yazma işlemleri (kim, neyi, ne zaman), sipariş durum geçişleri, webhook olayları (olay kimliği ve sonuç), reddedilen yetki kontrolleri, rate limit aşımları.
- **Asla loglanmayacaklar:** parola, oturum token'ı, cookie, `Authorization` başlığı, kart verisi, `MONGODB_URI`, tam adres ve telefon. E-posta maskelenir.
- Loglar yapılandırılmış (JSON) yazılır ve istek kimliği ile `userId` taşır; kullanıcı girdisi log satırına ham metin olarak eklenmez (log injection).
- Loglar yalnızca sunucuda tutulur; istemciye hata ayrıntısı olarak dönmez.
- Deploy ortamı seçildiğinde şu durumlar için uyarı kurulur: tekrarlayan webhook imza hatası, başarısız giriş artışı, tutar uyuşmazlığı.

## A10 — Mishandling of Exceptional Conditions

- **Fail closed:** Oturum okuma, yetki kontrolü, imza doğrulama veya veritabanı çağrısı hata verirse sonuç rettir. Hata yutup devam eden boş `catch` bloğu yazma; hiçbir hata yolu "yetkili" ya da "ödendi" sonucuna varmaz.
- Kullanıcıya genel bir Türkçe hata mesajı döner; ayrıntı yalnızca sunucu loguna yazılır. `error.message`, stack trace ve Mongo hata metni (ör. duplicate key ayrıntısı) istemciye gönderilmez. Zod'un alan bazlı hataları form için döndürülebilir.
- Çok belgeli işlemler `session.withTransaction()` içinde yapılır; herhangi bir hata tüm işlemi geri alır. Stok düşmüş ama sipariş oluşmamış bir durum mümkün olmamalıdır.
- Webhook işlenirken beklenmeyen hata olursa 5xx dönülür ki sağlayıcı yeniden denesin; geçersiz imza ve geçersiz gövde için 4xx dönülür.
- Dış servis çağrıları (ödeme, kargo, e-posta) zaman aşımıyla yapılır (`AbortSignal.timeout()`). Zaman aşımı veya belirsiz yanıt siparişi `pending` durumunda bırakır; başarılı sayılmaz.
- Server Action gövde sınırı (varsayılan 1 MB) genel olarak yükseltilmez.

## Yeni Server Action veya route handler için kontrol listesi

1. Girdi Zod ile ayrıştırıldı mı; metin ve dizi üst sınırları var mı?
2. Oturum ve rol fonksiyonun içinde doğrulandı mı?
3. Kaynak sahipliği sorgu filtresinin parçası mı?
4. Fiyat, stok, durum gibi değerler istemciden değil veritabanından mı geliyor?
5. Veritabanı erişimi `lib/services` üzerinden mi; filtreye yalnızca ilkel değerler mi giriyor?
6. Dönüş değeri yalnızca arayüzün ihtiyacı olan alanları mı içeriyor?
7. Hata yolu reddediyor ve ayrıntı sızdırmıyor mu?
8. Güvenlik açısından anlamlı olay, hassas veri içermeden loglanıyor mu?
9. Kötüye kullanılabilecek bir uçsa rate limit var mı?

## Kaynaklar

- OWASP Top 10:2025 — https://owasp.org/Top10/2025/
- OWASP ASVS 5.0 — https://owasp.org/www-project-application-security-verification-standard/
- OWASP Cheat Sheet Series — https://cheatsheetseries.owasp.org/

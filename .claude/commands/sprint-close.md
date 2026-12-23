---
description: Sprinti kapatır. sprint-reporter ajanıyla sprint sonu notunu yazdırıp sprinti değerlendirir; aynı anda secret-scanner ajanıyla git geçmişini ve sprintin GitHub metinlerini sızmış gizli değer için taratır. Sonuçları birleştirip raporlar.
argument-hint: "[başlangıç bitiş | milestone adı] [hedef: ...]"
---

# Sprint kapanışı: $ARGUMENTS

Bu sprinti kapat. İki ajanı aynı anda çalıştır:

- `sprint-reporter` sprint sonu notunu `docs/sprints/` altına yazar ve sprinti değerlendirir.
- `secret-scanner` depoda sızmış gizli değer arar.

İkisinin sonucunu doğrula ve kullanıcıya tek bir rapor ver.

`CLAUDE.md` ve `.claude/rules/security.md` bu oturumda zaten yüklü; kuralları geçerli. Bu dosya yalnızca kapanış akışını tarif eder.

## 1. Argümanları çöz

`$ARGUMENTS` şunlardan birini ya da birkaçını içerebilir:

- **Tarih aralığı:** `2026-12-09 2026-12-22` ya da `2026-12-09..2026-12-22`.
- **Milestone adı:** örneğin `Sprint 3`.
- **Sprint hedefi:** `hedef:` ile başlayan serbest metin.

Kurallar:

- Argüman yoksa aralığı `sprint-reporter` kendisi belirler: son sprint notunun bitiş tarihinden bugüne, hiç not yoksa son 14 gün. Bunu kullanıcıya sorma; raporda söyle.
- Tarih biçimi anlaşılmıyorsa ya da başlangıç bitişten sonraysa dur ve kullanıcıya sor.
- Milestone adı verildiyse `gh api 'repos/{owner}/{repo}/milestones?state=all' --jq '.[].title'` ile var olup olmadığına bak. Yoksa dur ve var olan milestone'ları göstererek sor.

## 2. Ön kontrol

```bash
git status --short
git branch --show-current
git fetch --quiet origin
ls docs/sprints 2>/dev/null
```

- Çalışma ağacı temiz değilse dur. Hiçbir şeyi stash'leme, silme ya da commit etme. Kullanıcıya iki seçenek sun:
  - önce kendi işini commit etsin ya da kenara alsın,
  - ya da kapanış, sağlık komutları (`pnpm lint`, `pnpm typecheck`, `pnpm test`) atlanarak devam etsin.
- `main` dalında değilsen dal değiştirme. Kullanıcıya söyle; kapanış devam eder, ama `sprint-reporter` sağlık komutlarını çalıştırmaz ve bunu not eder.
- Aynı bitiş tarihiyle bir not zaten varsa bunu kullanıcıya söyle; `sprint-reporter` yeni dosyayı `-2` ekiyle yazar.

## 3. İki ajanı aynı anda çalıştır

Tek mesajda iki `Agent` çağrısı yap. Ajanlar konuşmayı görmez; her şeyi görev metnine yaz. Ne bulmalarını beklediğini yazma.

**`sprint-reporter`** (`subagent_type: "sprint-reporter"`). Görev metnine şunları yaz:

- 1. adımda çözdüğün aralık ya da milestone; yoksa "aralığı kendin belirle",
- varsa sprint hedefi,
- çalışma ağacı temiz değilse ya da `main` üzerinde değilsen "sağlık komutlarını çalıştırma",
- "Notun içine gizli değer taraması hakkında hiçbir şey yazma; o bölümü kapanış komutu ekleyecek."

**`secret-scanner`** (`subagent_type: "secret-scanner"`). Görev metnine şunları yaz:

- kapsam: "Tüm geçmiş: bütün dallar, etiketler, stash ve erişilemeyen nesneler",
- "Ayrıca sprint aralığında açılan ya da güncellenen issue ve PR gövdelerini ve yorumlarını tara". Aralık 1. adımda belirlenmediyse "son 14 gün" yaz.

İki ajan çalışırken aynı işi kendin yapma; raporlarını bekle.

## 4. Gizli değer sonucunu ele al

`secret-scanner` raporu yalnızca kullanıcıya gider. Raporun ayrıntısı (değer türü, commit, dosya yolu) hiçbir zaman sprint notuna, commit mesajına, issue'ya ya da PR'a yazılmaz. Depo herkese açık; "şu commit'te bir anahtar var" demek, saldırgana nereye bakacağını söylemektir.

- **Bulgu yoksa:** sprint notunun sonuna, "Veri boşlukları" başlığından önce şu bölümü ekle:
  ```markdown
  ## Gizli değer taraması
  Tüm git geçmişi ve sprintin GitHub metinleri tarandı; sızmış gizli değer bulunmadı.
  ```
  Tarayıcı bir kapsamı tarayamadıysa (örneğin GitHub metinleri okunamadı) bunu bölüme tek cümleyle ekle.
- **Engelleyici ya da Önemli bulgu varsa:**
  - Nota bu konuda **hiçbir şey ekleme**; "bulgu var" bile yazma.
  - Bulguları maskeli hâliyle kullanıcıya raporun en üstünde ver.
  - İlk adımın anahtarı servis tarafında iptal edip yenilemek olduğunu söyle.
  - Geçmişi yeniden yazmayı (`git filter-repo` ve force push) önerme ve yapma. Kullanıcı isterse ayrı bir iş olarak konuşulur.
  - Kullanıcı anahtarı yenilediğini söyleyene kadar notu commit etme.
- **Yalnızca Küçük bulgu varsa** (örneğin seed verisinde gerçeğe benzeyen bir e-posta): nota "Gizli değer bulunmadı" bölümünü ekle. Küçük bulguları yalnızca kullanıcıya raporla.

Tarayıcının raporunda maskesiz bir değer görürsen onu hiçbir yere kopyalama. Kullanıcıya yalnızca maskeli hâlini ver ve tarayıcının maskeleme kuralını çiğnediğini belirt.

## 5. Notu doğrula

`sprint-reporter` raporunu olduğu gibi kabul etme. Yazdığı dosyayı baştan sona oku.

- **Sayılar:** "Sayılarla" tablosundan en az üç sayıyı kendin kontrol et; örneğin kapanan issue ve merge edilen PR sayısı ile test bekleyen işler. Tutmayan varsa notu kendin düzelt ve raporda söyle.
- **Gizli ve kişisel veri:** notta gizli değer, e-posta adresi, telefon, adres ya da `.env*` içeriği olmamalı. Varsa çıkar.
- **Dayanak:** değerlendirmedeki yargılar bir veriye dayanıyor olmalı. Dayanaksız ya da kişileri suçlayan cümle varsa düzelt.
- **Kapsam:** ajan `docs/sprints/` dışında bir dosyaya dokunduysa `git status --short` ile bul ve kullanıcıya söyle. Kendin geri alma; kararı kullanıcı versin.

## 6. Commit

Notu kendiliğinden commit etme ve push etme. Raporun sonunda kullanıcıya sor: "Notu commit edip `main`'e push edeyim mi?" Gizli değer bulgusu varsa bu soruyu, anahtar yenilendikten sonra sor.

Kullanıcı onaylarsa:
- yalnızca not dosyasını commit et,
- commit mesajı İngilizce: `Add sprint notes for <başlangıç>..<bitiş>`.

## 7. Raporla

Kullanıcıya kısa bir rapor ver. Sıra:

1. **Gizli değer taraması:** varsa Engelleyici ya da Önemli bulgular, maskeli ve en üstte. Yoksa tek satır: "temiz".
2. **Not dosyası:** yolu, seçilen sprint aralığı ve nasıl belirlendiği.
3. **Özet:** notun "Özet" bölümü.
4. **Dikkat:** en önemli 3 nokta. Örnekler: test bekleyen işler, bloke olan kararlar, etiket isabetsizlikleri.
5. **Düzeltmeler:** notta neyi düzelttiğin ve iki ajanın bildirdiği veri boşlukları.
6. **Commit sorusu.**

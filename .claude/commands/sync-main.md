---
description: main'i branch'e al ve çakışmaları çöz
---

1. `git fetch origin && git merge origin/main` çalıştır.
2. Çakışma varsa her dosya için:
   - `git log origin/main -3 -- <dosya>` ile main'deki değişikliğin amacını oku.
   - Bu branch'in issue'sunu oku, bizim değişikliğin amacını hatırla.
   - İki amacı da koruyacak şekilde birleştir. Bir tarafı toptan seçme.
3. Şu durumlarda çözme, dur ve bana sor:
   - İki taraf aynı mantığı farklı şekilde değiştirmişse
   - Çakışma ödeme, auth ya da migration dosyasındaysa
   - Hangi davranışın doğru olduğu koddan anlaşılmıyorsa
4. Çözdükten sonra lint, tip kontrolü ve testleri çalıştır.
5. Her çakışma için ne yaptığını tek satırla özetle.
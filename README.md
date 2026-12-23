# E-Ticaret Sitesi (Tişört & Çorap)

Next.js 16 ve MongoDB ile yazılmış e-ticaret sitesi.

## Gereksinimler

- Node.js 22+
- pnpm
- Docker (yerel MongoDB için) ya da bir MongoDB Atlas bağlantısı

## Kurulum

```bash
pnpm install
cp .env.example .env.local
pnpm db:up      # yerel MongoDB'yi başlatır
pnpm db:seed    # örnek ürünleri yükler
pnpm dev        # http://localhost:3000
```

`.env.local` içindeki boş `BETTER_AUTH_SECRET` değerini `openssl rand -base64 32` çıktısıyla doldurun.

Atlas kullanacaksanız `pnpm db:up` adımını atlayın ve `.env.local` içindeki `MONGODB_URI` değerini değiştirin.

## Komutlar

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev` | Geliştirme sunucusu |
| `pnpm build` | Production build |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Tip kontrolü |
| `pnpm test` | Birim testleri |
| `pnpm db:up` / `pnpm db:down` | Yerel MongoDB'yi başlatır / durdurur |
| `pnpm db:seed` | Örnek ürünleri yükler |

Mimari kurallar ve alan modeli için [CLAUDE.md](CLAUDE.md) dosyasına bakın.

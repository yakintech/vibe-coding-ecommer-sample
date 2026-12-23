import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { ChoiceChip } from "@/components/ui/choice-chip";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import {
  CartIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  MenuIcon,
  SearchIcon,
  TrashIcon,
  UserIcon,
} from "@/components/ui/icons";
import { Price } from "@/components/ui/price";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TextAreaField } from "@/components/ui/text-area-field";
import { TextField } from "@/components/ui/text-field";

export const metadata: Metadata = {
  title: "UI seti",
  robots: { index: false, follow: false },
};

const swatches = [
  ["background", "bg-background"],
  ["surface", "bg-surface"],
  ["foreground", "bg-foreground"],
  ["muted", "bg-muted"],
  ["border", "bg-border"],
  ["border-strong", "bg-border-strong"],
  ["primary", "bg-primary"],
  ["primary-hover", "bg-primary-hover"],
  ["accent", "bg-accent"],
  ["accent-surface", "bg-accent-surface"],
  ["success", "bg-success"],
  ["success-surface", "bg-success-surface"],
  ["danger", "bg-danger"],
  ["danger-surface", "bg-danger-surface"],
  ["danger-hover", "bg-danger-hover"],
  ["warning", "bg-warning"],
  ["warning-surface", "bg-warning-surface"],
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-border py-10">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** Every UI component in one place, for development. Not served in production. */
export default function UiKitPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <Container className="py-10">
      <h1 className="text-2xl font-semibold tracking-tight">UI seti</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Renkler src/app/globals.css içindeki token&apos;lardan, bileşenler src/components/ui
        klasöründen gelir. Bu sayfa yalnızca geliştirme ortamında açılır.
      </p>

      <div className="mt-10">
        <Section title="Renkler">
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {swatches.map(([name, className]) => (
              <li key={name}>
                <div className={`h-16 rounded-md border border-border ${className}`} />
                <p className="mt-2 font-mono text-xs">{name}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Tipografi">
          <div className="space-y-3">
            <p className="text-3xl font-semibold tracking-tight">Vitrin başlığı (text-3xl)</p>
            <p className="text-2xl font-semibold tracking-tight">Sayfa başlığı (text-2xl)</p>
            <p className="text-lg font-semibold tracking-tight">Bölüm başlığı (text-lg)</p>
            <p className="font-medium">Ürün adı (text-base, medium)</p>
            <p className="text-sm leading-6">
              Gövde metni (text-sm). %100 pamuklu, bisiklet yaka, günlük kullanım için tişört.
            </p>
            <p className="text-sm text-muted">İkincil metin (text-muted)</p>
            <p className="text-xs text-muted">Etiket (text-xs)</p>
          </div>
        </Section>

        <Section title="Butonlar">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Sepete ekle</Button>
            <Button variant="secondary">Alışverişe devam et</Button>
            <Button variant="ghost">Vazgeç</Button>
            <Button variant="danger">Sil</Button>
            <Button disabled>Tükendi</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="sm">Küçük</Button>
            <Button size="md">Orta</Button>
            <Button size="lg">Büyük</Button>
            <Button variant="secondary">
              <CartIcon />
              İkonlu
            </Button>
            <Button variant="ghost" size="sm" aria-label="Kapat">
              <CloseIcon />
            </Button>
            <Link href="/" className={buttonClass({ variant: "secondary" })}>
              Buton görünümlü bağlantı
            </Link>
          </div>
          <div className="mt-4 max-w-sm">
            <Button fullWidth size="lg">
              Tam genişlik
            </Button>
          </div>
        </Section>

        <Section title="Form alanları">
          <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
            <TextField id="kit-name" label="Ad Soyad" placeholder="Ayşe Yılmaz" autoComplete="off" />
            <TextField
              id="kit-email"
              label="E-posta"
              type="email"
              hint="Sipariş bilgisi bu adrese gönderilir."
              autoComplete="off"
            />
            <TextField
              id="kit-phone"
              label="Telefon"
              type="tel"
              defaultValue="0555"
              error="Telefon numarası eksik."
              autoComplete="off"
            />
            <TextField id="kit-disabled" label="Kupon kodu" defaultValue="YAZ10" disabled />
            <TextAreaField
              id="kit-message"
              label="Mesaj"
              rows={4}
              maxLength={2000}
              hint="En fazla 2000 karakter."
              className="sm:col-span-2"
            />
            <TextAreaField
              id="kit-note"
              label="Sipariş notu"
              rows={3}
              defaultValue="Kapıya"
              error="Not en az 10 karakter olmalı."
            />
            <TextAreaField id="kit-note-disabled" label="Teslimat notu" rows={3} disabled />
            <div>
              <label htmlFor="kit-quantity" className="text-sm font-medium">
                Adet
              </label>
              <Select id="kit-quantity" defaultValue={2} className="mt-2 w-20 tabular-nums">
                {[1, 2, 3, 4, 5].map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="kit-sort" className="text-sm font-medium">
                Sıralama (devre dışı)
              </label>
              <Select id="kit-sort" defaultValue="new" disabled className="mt-2">
                <option value="new">En yeni</option>
                <option value="price-asc">Fiyat (artan)</option>
              </Select>
            </div>
          </div>
        </Section>

        <Section title="Seçim çipleri">
          <fieldset>
            <legend className="text-sm font-medium">Beden</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              <ChoiceChip name="kit-size" value="S">
                S
              </ChoiceChip>
              <ChoiceChip name="kit-size" value="M" defaultChecked>
                M
              </ChoiceChip>
              <ChoiceChip name="kit-size" value="L">
                L
              </ChoiceChip>
              <ChoiceChip name="kit-size" value="XL" disabled>
                XL
              </ChoiceChip>
            </div>
          </fieldset>
          <fieldset className="mt-6">
            <legend className="text-sm font-medium">Kategori</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              <ChoiceChip type="checkbox" name="kit-category" value="tshirt" defaultChecked>
                Tişört
              </ChoiceChip>
              <ChoiceChip type="checkbox" name="kit-category" value="socks">
                Çorap
              </ChoiceChip>
            </div>
          </fieldset>
        </Section>

        <Section title="Rozetler">
          <div className="flex flex-wrap gap-2">
            <Badge>Tişört</Badge>
            <Badge tone="accent">Yeni</Badge>
            <Badge tone="success">Stokta</Badge>
            <Badge tone="danger">Tükendi</Badge>
            <Badge tone="warning">Son 3 ürün</Badge>
          </div>
        </Section>

        <Section title="Fiyat">
          <div className="flex flex-wrap items-baseline gap-6">
            <Price amount={19990} size="sm" />
            <Price amount={19990} />
            <Price amount={124900} size="lg" />
          </div>
        </Section>

        <Section title="Bildirimler">
          <div className="max-w-2xl space-y-3">
            <Alert>Siparişler 2 iş günü içinde kargoya verilir.</Alert>
            <Alert tone="success" title="Sepete eklendi">
              Ürün sepetinize eklendi.
            </Alert>
            <Alert tone="warning">Seçtiğiniz bedenden son 2 ürün kaldı.</Alert>
            <Alert tone="danger" title="İşlem tamamlanamadı">
              Lütfen biraz sonra yeniden deneyin.
            </Alert>
            {/* live={false}: the always-rendered role="status" around it announces the text. */}
            <div role="status">
              <Alert tone="danger" live={false}>
                İstediğiniz adet için yeterli stok yok.
              </Alert>
            </div>
          </div>
        </Section>

        <Section title="Yükleniyor iskeleti">
          <div className="w-48">
            <Skeleton className="aspect-square rounded-lg" />
            <Skeleton className="mt-3 h-4 w-2/3 rounded" />
            <Skeleton className="mt-2 h-4 w-1/3 rounded" />
          </div>
        </Section>

        <Section title="Boş durum">
          <EmptyState
            title="Sepetiniz boş"
            description="Beğendiğiniz ürünleri sepete eklediğinizde burada görünür."
            action={
              <Link href="/" className={buttonClass()}>
                Ürünlere göz at
              </Link>
            }
          />
        </Section>

        <Section title="İkonlar">
          <div className="flex flex-wrap gap-4">
            <CartIcon />
            <SearchIcon />
            <UserIcon />
            <MenuIcon />
            <CloseIcon />
            <ChevronLeftIcon />
            <ChevronRightIcon />
            <CheckIcon />
            <TrashIcon />
          </div>
        </Section>
      </div>
    </Container>
  );
}

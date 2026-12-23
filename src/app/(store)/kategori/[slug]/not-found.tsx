import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function CategoryNotFound() {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Kategori bulunamadı</h1>
      <p className="mt-2 text-sm text-muted">
        Aradığınız kategori yok ya da adresi değişmiş olabilir. Menüdeki kategorilerden birini
        seçebilirsiniz.
      </p>
      <Link href="/" className={buttonClass({ variant: "secondary", className: "mt-6" })}>
        Tüm ürünlere dön
      </Link>
    </div>
  );
}

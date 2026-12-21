import Link from "next/link";

export default function ProductNotFound() {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Ürün bulunamadı</h1>
      <p className="mt-2 text-zinc-500">Aradığınız ürün kaldırılmış ya da adresi değişmiş olabilir.</p>
      <Link href="/" className="mt-6 inline-block text-sm font-medium underline underline-offset-4">
        Tüm ürünlere dön
      </Link>
    </div>
  );
}

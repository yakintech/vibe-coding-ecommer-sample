import Link from "next/link";

export default function StoreLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b border-zinc-200">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            Mağaza
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-zinc-200 py-6 text-center text-sm text-zinc-500">
        Tişört & Çorap Mağazası
      </footer>
    </>
  );
}

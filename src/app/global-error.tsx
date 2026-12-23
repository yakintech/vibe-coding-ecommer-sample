"use client";

import "./globals.css";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

// Replaces the root layout when it fails, so it brings its own document and styles.
// The error itself is never rendered (security.md A10).
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="tr" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <title>Bir sorun oluştu</title>
        <main className="flex flex-1 items-center">
          <Container className="py-16">
            <div className="flex flex-col items-center text-center">
              <h1 className="text-2xl font-semibold tracking-tight">Bir sorun oluştu</h1>
              <p className="mt-2 max-w-md text-sm text-muted">
                Site şu anda yüklenemedi. Lütfen tekrar deneyin; sorun sürerse biraz sonra yeniden
                gelin.
              </p>
              <Button className="mt-6" onClick={() => retry()}>
                Tekrar dene
              </Button>
            </div>
          </Container>
        </main>
      </body>
    </html>
  );
}

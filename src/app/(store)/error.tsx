"use client";

import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

// The error itself is never rendered: message, stack and digest stay on the server (security.md A10).
export default function StoreError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Container className="py-16">
      <div className="flex flex-col items-center text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Bir sorun oluştu</h1>
        <p className="mt-2 max-w-md text-sm text-muted">
          Sayfa şu anda yüklenemedi. Lütfen tekrar deneyin; sorun sürerse biraz sonra yeniden gelin.
        </p>
        <Button className="mt-6" onClick={() => retry()}>
          Tekrar dene
        </Button>
      </div>
    </Container>
  );
}

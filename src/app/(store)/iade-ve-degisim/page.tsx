import type { Metadata } from "next";
import { LegalPage } from "@/components/store/legal-page";
import { RETURNS_PATH } from "@/lib/legal-content";
import { requireLegalPage } from "@/lib/legal-page";

const page = requireLegalPage(RETURNS_PATH);

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
};

/** Static page: the text comes from code, nothing is read per request. */
export default function ReturnsPage() {
  return <LegalPage page={page} />;
}

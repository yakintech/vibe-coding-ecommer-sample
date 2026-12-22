import type { Metadata } from "next";
import { ContactForm } from "@/components/store/contact-form";

export const metadata: Metadata = {
  title: "İletişim",
  description: "Sorularınız, siparişleriniz ve önerileriniz için bize yazın.",
};

export default function ContactPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold tracking-tight">İletişim</h1>
      <p className="mt-2 text-sm text-muted">
        Sorularınızı, siparişinizle ilgili isteklerinizi ya da önerilerinizi bize yazın.
      </p>
      <div className="mt-8">
        <ContactForm />
      </div>
    </div>
  );
}

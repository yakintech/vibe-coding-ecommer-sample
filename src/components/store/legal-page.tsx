import { Alert } from "@/components/ui/alert";
import type { LegalPage as LegalPageContent } from "@/lib/legal-content";
import { LEGAL_DEMO_NOTICE } from "@/lib/legal-content";
import { legalSectionHeadingId } from "@/lib/legal-page";

type LegalPageProps = {
  page: LegalPageContent;
};

/** Shared layout of the legal pages: title, demo notice, then plain-text sections. */
export function LegalPage({ page }: LegalPageProps) {
  return (
    <article className="max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">{page.title}</h1>
      <Alert tone="warning" className="mt-4">
        {LEGAL_DEMO_NOTICE}
      </Alert>

      {page.sections.map((section) => {
        const headingId = legalSectionHeadingId(section.id);
        return (
          <section key={section.id} aria-labelledby={headingId} className="mt-8">
            <h2 id={headingId} className="text-lg font-semibold tracking-tight">
              {section.title}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="mt-3 text-sm leading-6 text-foreground">
                {paragraph}
              </p>
            ))}
          </section>
        );
      })}
    </article>
  );
}

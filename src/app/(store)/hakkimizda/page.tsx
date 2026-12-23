import type { Metadata } from "next";
import Image from "next/image";
import {
  ABOUT_DESCRIPTION,
  ABOUT_FIGURES,
  ABOUT_IMAGE,
  ABOUT_INTRO,
  ABOUT_SECTIONS,
  ABOUT_TITLE,
} from "@/lib/about-content";

export const metadata: Metadata = {
  title: ABOUT_TITLE,
  description: ABOUT_DESCRIPTION,
};

/** Static page: text and image come from code, nothing is read per request. */
export default function AboutPage() {
  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{ABOUT_TITLE}</h1>
        <p className="mt-2 text-sm text-muted">{ABOUT_INTRO}</p>

        {ABOUT_SECTIONS.map((section) => (
          <section key={section.id} aria-labelledby={`about-${section.id}`} className="mt-8">
            <h2 id={`about-${section.id}`} className="text-lg font-semibold tracking-tight">
              {section.title}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="mt-3 text-sm leading-6 text-foreground">
                {paragraph}
              </p>
            ))}
          </section>
        ))}

        <dl className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ABOUT_FIGURES.map((figure) => (
            <div key={figure.id} className="flex flex-col rounded-lg border border-border bg-surface p-4">
              <dt className="text-sm text-muted">{figure.label}</dt>
              <dd className="order-first text-2xl font-semibold tracking-tight tabular-nums">
                {figure.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <Image
        src={ABOUT_IMAGE.src}
        alt={ABOUT_IMAGE.alt}
        width={ABOUT_IMAGE.width}
        height={ABOUT_IMAGE.height}
        sizes="(min-width: 1152px) 540px, (min-width: 1024px) 50vw, 100vw"
        className="h-auto w-full rounded-lg bg-surface"
      />
    </div>
  );
}

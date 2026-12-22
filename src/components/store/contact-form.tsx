"use client";

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextAreaField } from "@/components/ui/text-area-field";
import { TextField } from "@/components/ui/text-field";

const EMAIL_MAX_LENGTH = 254;
const SUBJECT_MAX_LENGTH = 120;
const MESSAGE_MAX_LENGTH = 2000;

/**
 * The contact form, design only: it is not sent anywhere yet.
 *
 * The fields deliberately have no `name`, so even a submit before hydration
 * (a GET to the same page) puts no e-mail or message into the URL. Once the
 * page is hydrated, submitting is cancelled.
 */
export function ContactForm() {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <TextField
        id="contact-email"
        label="E-posta"
        type="email"
        autoComplete="email"
        required
        maxLength={EMAIL_MAX_LENGTH}
      />
      <TextField
        id="contact-subject"
        label="Başlık"
        autoComplete="off"
        required
        maxLength={SUBJECT_MAX_LENGTH}
      />
      <TextAreaField
        id="contact-message"
        label="Mesaj"
        rows={6}
        required
        maxLength={MESSAGE_MAX_LENGTH}
        hint={`En fazla ${MESSAGE_MAX_LENGTH} karakter.`}
      />
      <Button type="submit" size="lg" className="w-full sm:w-auto">
        Gönder
      </Button>
    </form>
  );
}

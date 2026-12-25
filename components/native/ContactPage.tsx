"use client";

import { useState, type FormEvent } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";
import { renderCopy } from "@/components/native/renderCopy";
import raw from "@/content/contact.json";

type Section = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly items?: readonly { readonly title: string; readonly body: string }[];
};
type ContactContent = {
  readonly h1: string;
  readonly heroText: string;
  readonly ctas: readonly { readonly label: string; readonly href: string; readonly primary?: boolean }[];
  readonly sections: readonly Section[];
};

const content = raw as unknown as ContactContent;
type Status = "idle" | "sending" | "sent" | "failed";

export default function ContactPage() {
  const ui = uiStringsFor("en");
  const [status, setStatus] = useState<Status>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setStatus("sending");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "X-Requested-With": "fetch" },
        body: JSON.stringify({
          message: String(data.get("message") ?? ""),
          email: String(data.get("email") ?? ""),
          name: String(data.get("name") ?? "").slice(0, 200),
        }),
      });
      if (response.ok) {
        setStatus("sent");
        form.reset();
      } else {
        setStatus("failed");
      }
    } catch {
      setStatus("failed");
    }
  }

  const writeCta = content.ctas[0];
  const writeSections = content.sections.filter((section) => section.id === "write-about");
  const otherSections = content.sections.filter((section) => section.id !== "write-about");

  const sectionNode = (section: Section) => (
    <section key={section.id} id={section.id}>
      <h2>{section.title}</h2>
      <p>{renderCopy(section.body)}</p>
      {section.items ? (
        <div className="mv-legal-items">
          {section.items.map((item) => (
            <div key={item.title} className="mv-legal-item">
              <h3>{item.title}</h3>
              <p>{renderCopy(item.body)}</p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="mv-page">
        <h1>{content.h1}</h1>
        <p className="mv-page-lede">{renderCopy(content.heroText)}</p>
        {writeCta ? (
          <p className="mv-contact-cta">
            <a className="mv-quiet-link" href="#contact-form">
              {writeCta.label}
            </a>
          </p>
        ) : null}

        <div className="mv-contact-grid">
          <form id="contact-form" className="mv-form" data-shipsite-contact onSubmit={onSubmit}>
            <div className="mv-form-field">
              <label htmlFor="contact-email">{ui.contactEmail}</label>
              <input id="contact-email" name="email" type="email" required autoComplete="email" />
              <p className="mv-form-hint">{ui.contactEmailHint}</p>
            </div>
            <div className="mv-form-field">
              <label htmlFor="contact-name">{ui.contactName}</label>
              <input id="contact-name" name="name" type="text" autoComplete="name" maxLength={200} />
              <p className="mv-form-hint">{ui.contactNameHint}</p>
            </div>
            <div className="mv-form-field">
              <label htmlFor="contact-message">{ui.contactMessage}</label>
              <textarea id="contact-message" name="message" rows={6} required />
              <p className="mv-form-hint">{ui.contactMessageHint}</p>
            </div>
            <button
              type="submit"
              className="mv-primary mv-form-send"
              aria-busy={status === "sending"}
              disabled={status === "sending"}
            >
              {status === "sending" ? ui.contactSending : ui.contactSend}
            </button>
            <p
              className={`mv-form-status${status === "sent" ? " is-ok" : status === "failed" ? " is-bad" : ""}`}
              data-shipsite-status
              role="status"
              aria-live="polite"
            >
              {status === "sent" ? ui.contactSent : status === "failed" ? ui.contactFailed : ""}
            </p>
          </form>

          {writeSections.map(sectionNode)}
        </div>

        {otherSections.map(sectionNode)}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

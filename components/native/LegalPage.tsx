import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";
import { renderCopy } from "@/components/native/renderCopy";

export type LegalItem = { readonly title: string; readonly body: string; readonly id?: string };
export type LegalSection = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly items?: readonly LegalItem[];
};
export type LegalContent = {
  readonly title: string;
  readonly description: string;
  readonly h1: string;
  readonly heroText: string;
  readonly sections: readonly LegalSection[];
  readonly schema?: { readonly dateModified?: string; readonly [key: string]: unknown };
};

/** Legal pages are not composed pages: one renderer, the home's system, the copy as approved. */
export default function LegalPage({ content }: { readonly content: LegalContent }) {
  const ui = uiStringsFor("en");
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="mv-legal">
        <h1>{content.h1}</h1>
        <p className="mv-legal-lede">{renderCopy(content.heroText)}</p>
        {content.schema?.dateModified ? (
          <p className="mv-legal-updated">
            {ui.updatedLabel}{" "}
            <time dateTime={content.schema.dateModified}>{content.schema.dateModified}</time>
          </p>
        ) : null}
        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="mv-legal-section">
            <h2>{section.title}</h2>
            <p>{renderCopy(section.body)}</p>
            {section.items ? (
              <div className="mv-legal-items">
                {section.items.map((item) => (
                  <div key={item.title} id={item.id} className="mv-legal-item">
                    <h3>{item.title}</h3>
                    <p>{renderCopy(item.body)}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ))}
        <p className="mv-legal-close">
          <a href="/#tool" className="mv-closing-cta">
            {ui.backToTool}
          </a>
        </p>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

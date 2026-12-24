import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";
import { renderCopy } from "@/components/native/renderCopy";
import raw from "@/content/pricing.json";

type TableRow = { readonly cells: readonly string[]; readonly sourceUrl?: string };
type Table = {
  readonly caption: string;
  readonly columns: readonly string[];
  readonly rows: readonly TableRow[];
  readonly lastCheckedAt?: string;
};
type Section = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly items?: readonly { readonly title: string; readonly body: string }[];
  readonly table?: Table;
};
type PricingContent = {
  readonly h1: string;
  readonly heroText: string;
  readonly ctas: readonly { readonly label: string; readonly href: string; readonly primary?: boolean }[];
  readonly sections: readonly Section[];
  readonly faq: readonly { readonly question: string; readonly answer: string }[];
};

const content = raw as unknown as PricingContent;

/** The one plan most visitors should pick gets the accent border — no badge text, the numbers carry it. */
const FEATURED_ID = "creator";

function planKey(title: string): string {
  const head = title.split("—")[0]?.trim().toLowerCase() ?? "";
  return head.startsWith("free") ? "free" : head.startsWith("creator yearly") ? "creator-yearly" : FEATURED_ID;
}

export default function PricingPage() {
  const ui = uiStringsFor("en");
  const freeCta = content.ctas.find((cta) => cta.href === "/");
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="mv-page">
        <h1>{content.h1}</h1>
        <p className="mv-page-lede">{renderCopy(content.heroText)}</p>
        {content.sections.map((section) => {
          if (section.id === "plans" && section.items) {
            return (
              <section key={section.id} id={section.id} aria-label={section.title}>
                <h2>{section.title}</h2>
                <p>{renderCopy(section.body)}</p>
                <div className="mv-plans">
                  {section.items.map((item) => {
                    const key = planKey(item.title);
                    return (
                      <article key={item.title} className={`mv-plan${key === FEATURED_ID ? " mv-plan-featured" : ""}`}>
                        <h3>{item.title}</h3>
                        <p>{renderCopy(item.body)}</p>
                        {key === "free" && freeCta ? (
                          <a className="mv-btn mv-plan-cta" href={freeCta.href}>
                            {freeCta.label}
                          </a>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
                <p className="mv-notonsale">{ui.notOnSale}</p>
              </section>
            );
          }
          if (section.id === "comparison" && section.table) {
            const table = section.table;
            const columns = table.columns;
            return (
              <section key={section.id} id={section.id}>
                <h2>{section.title}</h2>
                <p>{renderCopy(section.body)}</p>
                <div className="mv-table-wrap ss-scroll">
                  <table className="mv-table">
                    <caption>
                      {table.caption}
                      {table.lastCheckedAt ? (
                        <>
                          {" · "}
                          {ui.updatedLabel}{" "}
                          <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
                        </>
                      ) : null}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="mv-table-blank" aria-label="Feature" />
                        {columns.map((column, i) => (
                          <th key={column} scope="col">
                            {column}
                            {i === columns.length - 1 && table.rows.some((r) => r.sourceUrl) ? (
                              <>
                                {" "}
                                <a className="mv-table-source" href="https://seemusicapp.com/pricing" rel="noopener">
                                  seemusicapp.com
                                </a>
                              </>
                            ) : null}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row) => (
                        <tr key={row.cells[0]}>
                          <th scope="row">{row.cells[0]}</th>
                          {row.cells.slice(1).map((cell, i) => (
                            <td key={`${row.cells[0]}-${i}`}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          }
          if (section.id === "faq") {
            return (
              <section key={section.id} id={section.id}>
                <h2>{section.title}</h2>
                <p>{renderCopy(section.body)}</p>
                <div className="mv-faq">
                  {content.faq.map((entry) => (
                    <details key={entry.question}>
                      <summary>{entry.question}</summary>
                      <p>{renderCopy(entry.answer)}</p>
                    </details>
                  ))}
                </div>
              </section>
            );
          }
          return (
            <section key={section.id} id={section.id}>
              <h2>{section.title}</h2>
              <p>{renderCopy(section.body)}</p>
            </section>
          );
        })}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

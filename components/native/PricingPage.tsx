"use client";

import { useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";
import { renderCopy } from "@/components/native/renderCopy";
import { Faq } from "@/components/Layout";
import raw from "@/content/pricing.json";

type Table = {
  readonly caption: string;
  readonly columns: readonly string[];
  readonly rows: readonly { readonly cells: readonly string[] }[];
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

type Billing = "monthly" | "yearly";
type PlanId = "free" | "creator-monthly" | "creator-yearly" | "export-pack";

function planId(title: string): PlanId | null {
  const head = (title.split(/[—–,]/)[0] ?? "").trim().toLowerCase();
  if (head.startsWith("free")) return "free";
  if (head.startsWith("creator yearly")) return "creator-yearly";
  if (head.startsWith("creator")) return "creator-monthly";
  if (head.startsWith("export pack")) return "export-pack";
  return null;
}

/** "Creator yearly, $7.50 a month" → { name: "Creator yearly", figure: "$7.50", unit: "a month" }. */
function planParts(title: string): { name: string; figure: string; unit: string } {
  const m = title.match(/^(.+?)[—–,]\s*(\$[\d.]+)\s*(.*)$/);
  if (!m) return { name: title, figure: "", unit: "" };
  return { name: m[1].trim(), figure: m[2], unit: m[3].trim() };
}

function periodOf(id: PlanId): Billing | "both" {
  if (id === "creator-monthly") return "monthly";
  if (id === "creator-yearly") return "yearly";
  return "both";
}

export default function PricingPage() {
  const ui = uiStringsFor("en");
  const [billing, setBilling] = useState<Billing>("monthly");
  const featured: PlanId = billing === "monthly" ? "creator-monthly" : "creator-yearly";

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="mv-page mv-pricing">
        <h1>{content.h1}</h1>
        <p className="mv-page-lede">{renderCopy(content.heroText)}</p>

        {content.sections.map((section) => {
          if (section.id === "plans" && section.items) {
            return (
              <section key={section.id} id={section.id} aria-label={section.title}>
                <div className="mv-plans-head">
                  <h2>{section.title}</h2>
                  <div className="mv-billing" role="group" aria-label={ui.billingLabel}>
                    <button
                      type="button"
                      className={`mv-billing-btn${billing === "monthly" ? " is-on" : ""}`}
                      aria-pressed={billing === "monthly"}
                      onClick={() => setBilling("monthly")}
                    >
                      {ui.billingMonthly}
                    </button>
                    <button
                      type="button"
                      className={`mv-billing-btn${billing === "yearly" ? " is-on" : ""}`}
                      aria-pressed={billing === "yearly"}
                      onClick={() => setBilling("yearly")}
                    >
                      {ui.billingYearly}
                    </button>
                  </div>
                </div>
                <p>{renderCopy(section.body)}</p>
                <div className="mv-plans" data-billing={billing}>
                  {section.items.map((item) => {
                    const id = planId(item.title);
                    if (!id) return null;
                    const { name, figure, unit } = planParts(item.title);
                    const period = periodOf(id);
                    const shown = period === "both" || period === billing;
                    return (
                      <article
                        key={item.title}
                        className={`mv-plan${id === featured ? " mv-plan-featured" : ""}`}
                        data-period={period === "both" ? undefined : period}
                        aria-hidden={shown ? undefined : true}
                      >
                        <h3>{name}</h3>
                        <p className="mv-plan-price">
                          <strong>{figure}</strong>
                          {unit ? <span> {unit}</span> : null}
                        </p>
                        <p>{renderCopy(item.body)}</p>
                        {id === "free" ? (
                          <a className="mv-primary mv-plan-cta" href="/">
                            {ui.openVisualizer}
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
                        {table.columns.map((column) => (
                          <th key={column} scope="col">
                            {column}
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
          return (
            <section key={section.id} id={section.id}>
              <h2>{section.title}</h2>
              <p>{renderCopy(section.body)}</p>
            </section>
          );
        })}

        <section id="faq" aria-label={ui.pricingFaqHeading}>
          <h2>{ui.pricingFaqHeading}</h2>
          <Faq
            items={content.faq.map((entry) => ({
              question: entry.question,
              answer: renderCopy(entry.answer),
            }))}
          />
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

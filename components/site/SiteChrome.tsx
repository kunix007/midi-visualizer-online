"use client";

// The site's shared chrome: header (brand mark, nav with aria-current, phone
// drawer) and footer (config groups + small print). Both export plain
// components every page renders. Words come from lib/ui-strings; structure
// data (nav, groups, note, logo) from lib/site-config.json.

import { useState } from "react";
import { usePathname } from "next/navigation";
import siteConfig from "@/lib/site-config.json";
import { uiStringsFor } from "@/lib/ui-strings";
import { AccountArea } from "@/components/AccountArea";

type NavLink = { label: string; href: string };

function headerLinks(pathname: string): NavLink[] {
  const ui = uiStringsFor(siteConfig.language);
  const links: NavLink[] = siteConfig.nav.map((l) => ({ label: l.label, href: l.href }));
  if (!links.some((l) => l.href === "/contact/")) links.push({ label: ui.navContact, href: "/contact/" });
  return links;
}

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href);
}

export function SiteHeader() {
  const pathname = usePathname();
  const ui = uiStringsFor(siteConfig.language);
  const [open, setOpen] = useState(false);
  const links = headerLinks(pathname);
  return (
    <>
      <a className="ss-skip" href="#main">
        {ui.skipToContent}
      </a>
      <header className="mv-header" data-chrome="site">
        <div className="mv-header-row">
          <a className="mv-brand" href="/" aria-current={pathname === "/" ? "page" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={siteConfig.brandLogo} alt="" width={32} height={32} />
            <span className="mv-brand-name">{siteConfig.brandName}</span>
          </a>
          <nav className="mv-nav" aria-label={ui.navMainLabel}>
            {links.map((l) => (
              <a key={l.href} href={l.href} aria-current={isCurrent(pathname, l.href) ? "page" : undefined}>
                {l.label}
              </a>
            ))}
          </nav>
          <div className="mv-account">
            <AccountArea />
          </div>
          <button
            type="button"
            className="mv-menu-btn"
            aria-expanded={open}
            aria-controls="mv-drawer"
            onClick={() => setOpen((v) => !v)}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
            </svg>
            <span>{open ? ui.menuClose : ui.menuOpen}</span>
          </button>
        </div>
        {open ? (
          <nav id="mv-drawer" className="mv-drawer" aria-label={ui.navMainLabel}>
            {links.map((l) => (
              <a key={l.href} href={l.href} aria-current={isCurrent(pathname, l.href) ? "page" : undefined} onClick={() => setOpen(false)}>
                {l.label}
              </a>
            ))}
            <AccountArea layout="list" />
          </nav>
        ) : null}
      </header>
    </>
  );
}

export function SiteFooter() {
  const ui = uiStringsFor(siteConfig.language);
  return (
    <footer className="mv-footer" data-chrome="site">
      <div className="mv-footer-inner">
        <div className="mv-footer-cols">
          {siteConfig.footerGroups.map((g) => (
            <nav key={g.title} className="mv-footer-col" aria-label={g.title}>
              <h2 className="mv-footer-title">{g.title}</h2>
              {g.links.map((l) => (
                <a key={l.href} href={l.href}>
                  {l.label}
                </a>
              ))}
            </nav>
          ))}
        </div>
        <div className="mv-footer-small">
          <p>{siteConfig.footerNote}</p>
          <p className="mv-footer-meta">
            Free hosting by{" "}
            <a href="https://shipsite.ai" rel="noopener">
              ShipSite
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

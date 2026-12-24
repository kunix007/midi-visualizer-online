"use client";

// The site's shared chrome: header (brand mark, nav with aria-current, phone
// drawer) and footer (config groups + small print). Both take the site config
// as a prop; every page passes it. Words come from lib/ui-strings; structure
// data (nav, groups, note, logo) from the config. The site launches free
// first: no sign-in and no checkout control render anywhere in the chrome.

import { useState } from "react";
import { usePathname } from "next/navigation";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";

type SiteHeaderProps = { config: SiteConfig; currentPath?: string };

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href);
}

export function SiteHeader({ config, currentPath }: SiteHeaderProps) {
  const pathname = usePathname();
  const here = currentPath ?? pathname ?? "/";
  const ui = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);

  return (
    <>
      <a className="ss-skip" href="#main">
        {ui.skipToContent}
      </a>
      <header className="mv-header" data-chrome="site">
        <div className="mv-header-row">
          <a className="mv-brand" href="/" aria-current={here === "/" ? "page" : undefined}>
            {config.brandLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={config.brandLogo} alt="" width={32} height={32} className="brand-logo" />
            ) : null}
            <span className="mv-brand-name">{config.brandName}</span>
          </a>
          <nav className="mv-nav" aria-label={ui.navMainLabel}>
            {config.nav.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={isCurrent(here, link.href) ? "page" : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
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
            {config.nav.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={isCurrent(here, link.href) ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
          </nav>
        ) : null}
      </header>
    </>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const ui = uiStringsFor(config.language);
  return (
    <footer className="mv-footer" data-chrome="site">
      <div className="mv-footer-inner">
        <div className="mv-footer-cols">
          {(config.footerGroups ?? []).map((group) => (
            <nav key={group.title} className="mv-footer-col" aria-label={group.title}>
              <h2 className="mv-footer-title">{group.title}</h2>
              {group.links.map((link) => (
                <a key={link.href} href={link.href}>
                  {link.label}
                </a>
              ))}
            </nav>
          ))}
        </div>
        <div className="mv-footer-small">
          <p>{config.footerNote}</p>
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

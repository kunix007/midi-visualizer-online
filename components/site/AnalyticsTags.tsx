"use client";
// The owner's analytics tags (siteConfig.analyticsTags, kept current by
// Shipsite). Renders nothing: on the production build only, the effect appends
// each configured tag's script to document.head, with the vendor's bootstrap
// written as ordinary code, never as script text. The platform's measurement
// kit (lib/shipsite-events.ts) forwards the site's custom events through these
// loaders and leaves automatic page views to them, so nothing here reports
// twice. Preview and dev builds load no tag at all.
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

// One install per document: the component is mounted once in the root layout,
// but React may run an effect twice under strict mode, and a tag appended
// twice would double-report.
let installed = false;

type AnalyticsTagsConfig = NonNullable<typeof siteConfig.analyticsTags>;

function appendScript(src: string, attrs: Record<string, string> = {}): void {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
  document.head.appendChild(script);
}

function loadTags(tags: AnalyticsTagsConfig): void {
  const w = window as any;

  if (typeof tags.ga4 === "string" && tags.ga4) {
    // GA4: the bootstrap first, then the loader for this measurement id.
    w.dataLayer = w.dataLayer || [];
    w.gtag = function () { w.dataLayer.push(arguments); };
    w.gtag("js", new Date());
    w.gtag("config", tags.ga4);
    appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
  }

  if (typeof tags.clarity === "string" && tags.clarity) {
    w.clarity = w.clarity || function (...args: unknown[]) {
      (w.clarity.q = w.clarity.q || []).push(args);
    };
    appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
  }

  if (typeof tags.gtm === "string" && tags.gtm) {
    // Google Tag Manager: seed the dataLayer with the container's start event,
    // then the container loader.
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    appendScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
  }

  if (typeof tags.cloudflare === "string" && tags.cloudflare) {
    appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
      "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
    });
  }

  const plausible = tags.plausible;
  const plausibleSrc = plausible?.src;
  if (typeof plausibleSrc === "string" && plausibleSrc) {
    // The src comes from the config, never written here; only https loads.
    try {
      if (new URL(plausibleSrc).protocol === "https:") {
        const attrs: Record<string, string> = {};
        if (typeof plausible?.domain === "string" && plausible.domain) {
          attrs["data-domain"] = plausible.domain;
        }
        appendScript(plausibleSrc, attrs);
      }
    } catch {
      // An invalid configured address contributes no tag.
    }
  }
}

export default function AnalyticsTags(): null {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags;
    if (!tags || installed) return;
    installed = true;
    loadTags(tags);
  }, []);
  return null;
}

/**
 * The site's own event reporter: a key product moment is reported the moment it
 * happens to the site's own Worker (POST /api/_site/events), which stores it in the
 * D1 bound as DB, table shipsite_events. The measurement kit sees this report (its
 * fetch/sendBeacon watcher notes reports to that route it did not make) and drops
 * its own duplicate of the same step, so nothing is recorded twice.
 */

const ROUTE = "/api/_site/events";
const SID_STORE = "shipsite_site_sid";
const SID_IDLE_MS = 30 * 60_000;

/** The visit's id the page sent: 16 hex in sessionStorage, renewed after 30 idle minutes. */
function sid(): string {
  try {
    const kept: { id?: string; at?: number } | null = JSON.parse(sessionStorage.getItem(SID_STORE) || "null");
    const age = Date.now() - Number(kept?.at);
    if (kept?.id && /^[0-9a-f]{16}$/.test(kept.id) && age >= 0 && age < SID_IDLE_MS) return kept.id;
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(SID_STORE, JSON.stringify({ id, at: Date.now() }));
    return id;
  } catch {
    return "";
  }
}

/** Report one event to the site's own record. */
export function sen(name: string, props: Readonly<Record<string, unknown>> = {}): void {
  if (typeof window === "undefined") return;
  const nav = window.navigator as { doNotTrack?: string | null; globalPrivacyControl?: boolean };
  if (nav.doNotTrack === "1" || nav.doNotTrack === "yes" || nav.globalPrivacyControl === true) return;
  const payload = JSON.stringify({ name, path: window.location.pathname, props, sid: sid() });
  try {
    if (navigator.sendBeacon?.(ROUTE, new Blob([payload], { type: "application/json" }))) return;
  } catch {
    /* fall through to fetch */
  }
  void fetch(ROUTE, { method: "POST", body: payload, keepalive: true, headers: { "content-type": "application/json" } }).catch(
    (): undefined => undefined,
  );
}

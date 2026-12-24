// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#0c1220;--surface:#161e30;--text:#f4f1ea;--accent:#e8a23a;--secondary:#8fd0c6;--on-accent:#1a1204;--line:#2a3550;--radius:10px}html,body{background:var(--background);color:var(--text);font-family:Figtree,system-ui,sans-serif}h1,h2,h3{font-family:Syne,system-ui,sans-serif;font-weight:650;letter-spacing:0}.ss-primary{background:var(--accent);color:var(--on-accent);border-radius:8px;min-height:48px}.ss-primary[aria-disabled=true]{opacity:.55}";

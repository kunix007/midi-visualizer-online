// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#0e1a33;--surface:#162544;--text:#f4f1ea;--accent:#e8c56b;--secondary:#7fd0c8;--on-accent:#1a1408;--line:#2c4068;--radius:10px}html,body{background:var(--background);color:var(--text)}";

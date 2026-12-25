# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-25 · Owner's domain midivisualizer.com is the site's public origin: lib/site-config.json "domain" and [env.production.vars] NEXT_PUBLIC_SITE_URL both use it; canonical, og:url, sitemap.xml, robots.txt, llms.txt generate under — why: Owner registered midivisualizer.com ("midivisualizer.com已经注册") and asked the SEO rework to bind it; zone already active with Email Routing. Preview stays on its workers.dev and never redirects. (from run_e69543b7-6c0)
- 2026-12-25 · midivisualizer.com Email Routing is live: MX/SPF/DKIM added on the zone, forwarding rule hello@midivisualizer.com → arthurlee2008@gmail.com (destination pre-verified 2026-10-30, no new confirmation email due). — why: Support contact email hello@ must actually receive mail (P14); zone had zero DNS records before, so no existing mail service was replaced. (from run_801d44f4-072)
- 2026-12-24 · Free-first launch: no sign-in or checkout UI anywhere; the plan's declared auth/pay /api routes stay implemented in worker.mjs and answer not-connected until the owner adds GOOGLE_*/PAYMENT_* keys (check_site_setup S1). — why: The site sells nothing yet (owner has added no keys, no products exist) and QA requires no checkout control when payment keys are absent; keep the routes wired so selling and sign-in turn on when the keys land. (from run_3546521e-808)

## Open issues
- 2026-12-24 · midi-stage's plan acceptance fixture (tool-specs.json, both cases) is a 0-note MIDI, so verify_live's "platform sample correction needed: no verified positive upload for a short piano midi" line is a platform fixture gap — why: The fixture decodes to header + time-signature meta events with no note events; QA's own validator rejects no-note MIDI ("is a MIDI file with no note in it"); propose_sample_amendment refuses file inputs; the site renders real 2613-note files fine and passes e (from run_3546521e-808)

## Lessons
- 2026-12-24 · 首页空态不要把舞台藏起来：投放区撑满舞台卡，四个事实只在有文件后出现，并且独占键盘上方一行。 — why: 上一版空态把舞台藏起来，首屏只剩一块小投放区；渲染实测音符盖住过 120 BPM 那一行。 (from run_782c2571-c7e-design)
- 2026-12-24 · 首页舞台的音符条必须落在键盘上方，节拍、调性、时长和轨道数独占一行，不能被音符盖住。 — why: 渲染实测下落音符盖住了 120 BPM、C major 和 1 track。 (from run_f2eb34e9-c4c-design)

import { HeroTool, Section, Points, Cards, Closing, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import MidiStage from "./MidiStage";
import { uiStringsFor } from "@/lib/ui-strings";
import content from "@/content/midi-file-viewer.json";

type ViewerSection = {
  id: string;
  title: string;
  body?: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
};

type ViewerCta = { label: string; href: string; primary?: boolean };

export default function MidiFileViewerPage() {
  const ui = uiStringsFor("en");
  const sections = content.sections as ViewerSection[];
  const ctas = content.ctas as ViewerCta[];
  const primaryCta = ctas.find((c) => c.primary) ?? ctas[0];

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <HeroTool id="tool" title={content.h1} intro={content.heroText}>
          <MidiStage ui={ui} variant="viewer" />
        </HeroTool>

        {sections.map((s) => {
          if (s.id === "how-to-inspect") {
            return (
              <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
                <Points ordered items={(s.steps ?? []).map((st) => ({ title: st.title, text: st.body }))} />
              </Section>
            );
          }
          if (s.id === "faq") {
            return (
              <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
                <Faq items={(content.faq ?? []).map((f) => ({ question: f.question, answer: f.answer }))} />
              </Section>
            );
          }
          return (
            <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
              {s.items && s.items.length > 0 ? (
                <Cards>
                  {s.items.map((it, i) => (
                    <article key={i} className="mv-card">
                      <h3>{it.title}</h3>
                      <p>{inline(it.body)}</p>
                    </article>
                  ))}
                </Cards>
              ) : null}
            </Section>
          );
        })}

        <Closing
          id="tool-end"
          title={primaryCta ? primaryCta.label : "Open a MIDI file"}
          line="Nothing to install: the viewer runs on this page, reads the file in your browser and keeps it on your device."
          action={
            <a className="mv-primary" href="#tool">
              {primaryCta ? primaryCta.label : "Open a MIDI file"}
            </a>
          }
        />
      </main>
      <p className="mv-updated ss-container">
        {ui.updatedLabel}{" "}
        <time dateTime="2026-12-25">25 December 2026</time>
      </p>
      <SiteFooter config={siteConfig} />
    </>
  );
}

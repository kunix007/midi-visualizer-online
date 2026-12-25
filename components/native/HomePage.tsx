import { HeroTool, Section, Points, Cards, Closing, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import MidiStage from "./MidiStage";
import { uiStringsFor } from "@/lib/ui-strings";
import content from "@/content/home.json";

type HomeSection = {
  id: string;
  title: string;
  body?: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
};

export default function HomePage() {
  const ui = uiStringsFor("en");
  const sections = content.sections as HomeSection[];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <HeroTool id="tool" title={content.h1} intro={content.heroText}>
          <MidiStage ui={ui} />
        </HeroTool>

        {sections.map((s) => {
          if (s.id === "how-it-works") {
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
              <Cards>
                {(s.items ?? []).map((it, i) => (
                  <article key={i} className="mv-card">
                    <h3>{it.title}</h3>
                    <p>{inline(it.body)}</p>
                  </article>
                ))}
              </Cards>
            </Section>
          );
        })}

        <Closing
          id="tool-end"
          title="See a MIDI file play"
          line="Nothing to install and nothing to sign up for: the visualizer runs on this page and your file stays on your device."
          action={
            <a className="mv-primary" href="#tool">
              {ui.backToTool}
            </a>
          }
        />
      </main>
      <p className="mv-updated ss-container">
        {ui.updatedLabel} <time dateTime="2026-12-25">25 December 2026</time>
      </p>
      <SiteFooter config={siteConfig} />
    </>
  );
}

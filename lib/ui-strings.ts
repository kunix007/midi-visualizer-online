// Every word this site's own code writes for a visitor — tool labels, states,
// errors, aria-labels, the chrome's words — comes from here by key. A client
// component receives these as props; it never imports lib/site-config.

export type UiStrings = {
  // chrome
  brandName: string;
  skipToContent: string;
  navVisualizer: string;
  navPricing: string;
  navContact: string;
  navMainLabel: string;
  menuOpen: string;
  menuClose: string;
  footerProductTitle: string;
  footerTrustTitle: string;
  footerPricing: string;
  footerContact: string;
  footerPrivacy: string;
  footerTerms: string;
  footerCookies: string;
  footerRefunds: string;

  // tool
  toolLabel: string;
  dropTitle: string;
  dropSub: string;
  chooseFile: string;
  loadDemo: string;
  demoCredit: string;
  loadedFrom: string;
  reading: string;
  tempoLabel: string;
  bpmUnit: string;
  keyLabel: string;
  lengthLabel: string;
  tracksLabel: string;
  trackWord: string;
  tracksWord: string;
  noteWord: string;
  notesWord: string;
  canvasLabel: string;
  addFileCta: string;
  playCta: string;
  pauseCta: string;
  seekLabel: string;
  saveFrame: string;
  saveFrameHint: string;
  moreOptions: string;
  speedLabel: string;
  speedHint: string;
  volumeLabel: string;
  volumeHint: string;
  loopLabel: string;
  loopOnce: string;
  loopOn: string;
  paletteLabel: string;
  paletteAmber: string;
  paletteTeal: string;
  paletteCream: string;
  viewLabel: string;
  viewFalling: string;
  viewRising: string;
  keyStyleLabel: string;
  keyStyleSharp: string;
  keyStyleRounded: string;
  muteLabel: string;
  soloLabel: string;
  errNotMidi: string;
  errCantRead: string;

  // contact form
  contactName: string;
  contactNameHint: string;
  contactEmail: string;
  contactEmailHint: string;
  contactMessage: string;
  contactMessageHint: string;
  contactSend: string;
  contactSending: string;
  contactSent: string;
  contactFailed: string;

  // shared small words
  notOnSale: string;
  updatedLabel: string;
  backToTool: string;
};

export const en: UiStrings = {
  brandName: "MIDI Visualizer",
  skipToContent: "Skip to the visualizer",
  navVisualizer: "Visualizer",
  navPricing: "Pricing",
  navContact: "Contact",
  navMainLabel: "Site navigation",
  menuOpen: "Menu",
  menuClose: "Close menu",
  footerProductTitle: "Product",
  footerTrustTitle: "Trust",
  footerPricing: "Pricing",
  footerContact: "Contact",
  footerPrivacy: "Privacy",
  footerTerms: "Terms",
  footerCookies: "Cookies",
  footerRefunds: "Refunds",

  toolLabel: "MIDI visualizer",
  dropTitle: "Drop a .mid file",
  dropSub: "It stays in this browser. Never uploaded.",
  chooseFile: "Choose file",
  loadDemo: "Load demo song",
  demoCredit: "Demo: The Entertainer — Scott Joplin (1902). Public domain, from the Mutopia Project.",
  loadedFrom: "Loaded",
  reading: "Reading the file…",
  tempoLabel: "Tempo",
  bpmUnit: "BPM",
  keyLabel: "Key",
  lengthLabel: "Length",
  tracksLabel: "Tracks",
  trackWord: "track",
  tracksWord: "tracks",
  noteWord: "note",
  notesWord: "notes",
  canvasLabel: "Falling-note stage",
  addFileCta: "Add a MIDI file",
  playCta: "Play",
  pauseCta: "Pause",
  seekLabel: "Position in the song",
  saveFrame: "Save frame",
  saveFrameHint: "Saves the current view as a PNG picture.",
  moreOptions: "More options",
  speedLabel: "Speed",
  speedHint: "1 plays the file at its own tempo.",
  volumeLabel: "Volume",
  volumeHint: "0 is silent, 1 is full.",
  loopLabel: "Loop",
  loopOnce: "Once",
  loopOn: "Loop",
  paletteLabel: "Palette",
  paletteAmber: "Amber stage",
  paletteTeal: "Teal stage",
  paletteCream: "Cream stage",
  viewLabel: "View",
  viewFalling: "Notes fall",
  viewRising: "Notes rise",
  keyStyleLabel: "Key style",
  keyStyleSharp: "Sharp",
  keyStyleRounded: "Rounded",
  muteLabel: "Mute",
  soloLabel: "Solo",
  errNotMidi: "That file is not a MIDI file. Choose a .mid file.",
  errCantRead: "This file could not be read. Choose another .mid file.",

  contactName: "Name",
  contactNameHint: "Optional — it helps us reply like a person.",
  contactEmail: "Email",
  contactEmailHint: "We reply to this address.",
  contactMessage: "Message",
  contactMessageHint: "What happened, and which file or page?",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactSent: "Message stored. We reply by email.",
  contactFailed: "The message could not be stored. Try again, or write to the address on this page.",

  notOnSale: "Not on sale yet — this page describes the plan ahead of launch.",
  updatedLabel: "Last updated",
  backToTool: "Drop in a MIDI file",
};

export function uiStringsFor(_lang?: string): UiStrings {
  return en;
}

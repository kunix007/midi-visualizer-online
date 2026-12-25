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
  resolutionLabel: string;
  resolution360: string;
  resolution720: string;
  resolution1080: string;
  lengthFull: string;
  length15: string;
  length30: string;
  length60: string;
  recordWebm: string;
  exportNeedsFile: string;
  exportSampleLoading: string;
  exportSampleSaved: string;
  exportNeedsPlan: string;
  seePlans: string;
  exportQuotaGone: string;
  exportWorking: string;
  exportSaved: string;
  downloadWebm: string;
  exportFailed: string;
  exportUnsupported: string;
  moreOptions: string;
  speedLabel: string;
  speedHint: string;
  volumeLabel: string;
  volumeHint: string;
  loopLabel: string;
  loopOnce: string;
  loopOn: string;
  muteLabel: string;
  soloLabel: string;
  notesUnit: string;
  trackFallback: string;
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
  openVisualizer: string;
  billingLabel: string;
  billingMonthly: string;
  billingYearly: string;
  pricingFaqHeading: string;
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
  resolutionLabel: "Resolution",
  resolution360: "640 × 360",
  resolution720: "1280 × 720",
  resolution1080: "1920 × 1080",
  lengthFull: "Full song",
  length15: "15 seconds",
  length30: "30 seconds",
  length60: "60 seconds",
  recordWebm: "Record WebM",
  exportNeedsFile: "Load a MIDI file first, then record.",
  exportSampleLoading: "No file loaded yet — loading the demo song to record it as a sample…",
  exportSampleSaved: "Sample recording saved — that was the demo song. Load your own MIDI file and record again for your video.",
  exportNeedsPlan: "Video export is part of the Creator plan or the Export Pack.",
  seePlans: "See plans",
  exportQuotaGone: "This month's video exports are used up. Your allowance resets on the 1st.",
  exportWorking: "Recording",
  exportSaved: "Recording saved.",
  downloadWebm: "Download video (.webm)",
  exportFailed: "Recording failed. Your file is untouched — try again.",
  exportUnsupported: "This browser can't record video here. Try Chrome, Edge or Firefox.",
  moreOptions: "More options",
  speedLabel: "Speed",
  speedHint: "1 plays the file at its own tempo.",
  volumeLabel: "Volume",
  volumeHint: "0 is silent, 1 is full.",
  loopLabel: "Loop",
  loopOnce: "Once",
  loopOn: "Loop",
  muteLabel: "Mute",
  soloLabel: "Solo",
  notesUnit: "notes",
  trackFallback: "Track",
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
  contactFailed: "The message could not be stored. Wait a moment and try again.",

  notOnSale: "Not on sale yet — this page describes the plan ahead of launch.",
  updatedLabel: "Last updated",
  backToTool: "Drop in a MIDI file",
  openVisualizer: "Open the visualizer",
  billingLabel: "Billing period",
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  pricingFaqHeading: "Questions about the plans",
};

export function uiStringsFor(_lang?: string): UiStrings {
  return en;
}

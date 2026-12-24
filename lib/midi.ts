// MIDI file parsing for the visualizer: pure TypeScript, no DOM. The parser
// reads a Standard MIDI File into notes, tracks, tempo and key, all as
// seconds on one timeline. Malformed input raises MidiParseError with a
// stable code the tool can show; it never throws anything else.

export type MidiNote = {
  midi: number; // 0..127
  velocity: number; // 1..127
  start: number; // seconds
  end: number; // seconds
  track: number;
  channel: number; // 0..15
};

export type MidiTrackInfo = {
  index: number;
  name: string;
  program: number | null;
  channel: number | null;
  noteCount: number;
  isPercussion: boolean;
};

export type MidiParseResult = {
  format: number;
  division: number;
  tracks: MidiTrackInfo[];
  notes: MidiNote[]; // sorted by start
  tempoBpm: number; // first tempo event, 120 when the file sets none
  keyLabel: string; // "C major", "A minor", …
  keySource: "signature" | "detected" | "default";
  duration: number; // seconds
  pitchLow: number;
  pitchHigh: number;
};

export type MidiParseErrorCode = "not-midi" | "empty";

export class MidiParseError extends Error {
  code: MidiParseErrorCode;
  constructor(code: MidiParseErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "MidiParseError";
  }
}

class Reader {
  view: DataView;
  p = 0;
  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
  }
  get length(): number {
    return this.view.byteLength;
  }
  u8(): number {
    return this.view.getUint8(this.p++);
  }
  peek(): number {
    return this.view.getUint8(this.p);
  }
  u16(): number {
    const v = this.view.getUint16(this.p);
    this.p += 2;
    return v;
  }
  u32(): number {
    const v = this.view.getUint32(this.p);
    this.p += 4;
    return v;
  }
  skip(n: number): void {
    this.p += n;
  }
  varlen(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      if (this.p >= this.length) return value;
      const b = this.u8();
      value = (value << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return value;
  }
  text(n: number): string {
    let out = "";
    for (let i = 0; i < n && this.p < this.length; i++) {
      const b = this.u8();
      if (b >= 32 && b < 127) out += String.fromCharCode(b);
    }
    return out.trim();
  }
}

const MAJOR_SHARP = ["C major", "G major", "D major", "A major", "E major", "B major", "F# major", "C# major"];
const MAJOR_FLAT = ["C major", "F major", "Bb major", "Eb major", "Ab major", "Db major", "Gb major", "Cb major"];
const MINOR_SHARP = ["A minor", "E minor", "B minor", "F# minor", "C# minor", "G# minor", "D# minor", "A# minor"];
const MINOR_FLAT = ["A minor", "D minor", "G minor", "C minor", "F minor", "Bb minor", "Eb minor", "Ab minor"];

const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function keySignatureLabel(sf: number, minor: boolean): string {
  if (sf >= 0) return minor ? MINOR_SHARP[Math.min(sf, 7)] : MAJOR_SHARP[Math.min(sf, 7)];
  return minor ? MINOR_FLAT[Math.min(-sf, 7)] : MAJOR_FLAT[Math.min(-sf, 7)];
}

function detectKey(notes: MidiNote[]): { label: string; source: "detected" | "default" } {
  const weights = new Array<number>(12).fill(0);
  for (const n of notes) weights[n.midi % 12] += Math.max(0, n.end - n.start);
  const distinct = weights.filter((w) => w > 0.01).length;
  const total = weights.reduce((a, b) => a + b, 0);
  if (distinct < 6 || total < 2) return { label: "C major", source: "default" };
  let best = -Infinity;
  let bestLabel = "C major";
  for (let root = 0; root < 12; root++) {
    for (const minor of [false, true]) {
      const profile = minor ? KK_MINOR : KK_MAJOR;
      let r = 0;
      for (let i = 0; i < 12; i++) r += weights[(root + i) % 12] * profile[i];
      if (r > best) {
        best = r;
        bestLabel = keySignatureLabel(root, minor);
      }
    }
  }
  return { label: bestLabel, source: "detected" };
}

type TempoEvent = { tick: number; usPerQuarter: number };

function secondsAtTick(tick: number, tempos: TempoEvent[], division: number, smpteTicksPerSecond: number | null): number {
  if (smpteTicksPerSecond != null) return tick / smpteTicksPerSecond;
  let sec = 0;
  let lastTick = 0;
  let usPerQuarter = 500000; // 120 BPM until the file says otherwise
  for (const t of tempos) {
    if (t.tick >= tick) break;
    sec += ((t.tick - lastTick) / division) * (usPerQuarter / 1e6);
    lastTick = t.tick;
    usPerQuarter = t.usPerQuarter;
  }
  sec += ((tick - lastTick) / division) * (usPerQuarter / 1e6);
  return sec;
}

export function parseMidi(input: ArrayBuffer): MidiParseResult {
  if (input.byteLength < 14) throw new MidiParseError("not-midi", "Too small to be a MIDI file");
  const r = new Reader(input);
  if (r.u32() !== 0x4d546864 /* MThd */) throw new MidiParseError("not-midi", "Missing MThd header");
  const headerLen = r.u32();
  const format = r.u16();
  let trackCount = r.u16();
  const divisionRaw = r.u16();
  if (headerLen > 6) r.skip(headerLen - 6);
  if (trackCount < 1) trackCount = 1;
  if (trackCount > 64) trackCount = 64;

  let division = 480;
  let smpteTicksPerSecond: number | null = null;
  if (divisionRaw & 0x8000) {
    const fps = 256 - ((divisionRaw >> 8) & 0xff);
    const sub = divisionRaw & 0xff;
    if (fps > 0 && sub > 0) smpteTicksPerSecond = fps * sub;
  } else if (divisionRaw > 0) {
    division = divisionRaw;
  }

  const tempos: TempoEvent[] = [];
  let firstTempoUs: number | null = null;
  const notes: MidiNote[] = [];
  const trackInfos: MidiTrackInfo[] = [];
  let keySignature: { sf: number; minor: boolean } | null = null;
  let lastEventTick = 0;

  let chunks = 0;
  while (r.p + 8 <= r.length && trackInfos.length < trackCount) {
    const id = r.u32();
    const len = r.u32();
    if (len < 0 || r.p + len > r.length) break;
    if (id !== 0x4d54726b /* MTrk */) {
      r.skip(len);
      chunks++;
      continue;
    }
    const trackEnd = r.p + len;
    const trackIndex = trackInfos.length;
    let trackName = "";
    let program: number | null = null;
    let firstChannel: number | null = null;
    let trackNoteCount = 0;
    let trackLow = 128;
    let trackHigh = -1;
    const open = new Map<number, { midi: number; velocity: number; startTick: number }>();
    let runningStatus = 0;
    let trackLastTick = 0;

    const pushNote = (key: number, endTick: number) => {
      const n = open.get(key);
      if (!n) return;
      open.delete(key);
      const startSec = secondsAtTick(n.startTick, tempos, division, smpteTicksPerSecond);
      let endTick2 = endTick;
      if (endTick2 < n.startTick) endTick2 = n.startTick;
      const endSec = secondsAtTick(endTick2, tempos, division, smpteTicksPerSecond);
      notes.push({
        midi: n.midi,
        velocity: n.velocity,
        start: startSec,
        end: Math.max(endSec, startSec + 0.02),
        track: trackIndex,
        channel: key >> 7,
      });
      trackNoteCount++;
      if (n.midi < trackLow) trackLow = n.midi;
      if (n.midi > trackHigh) trackHigh = n.midi;
    };

    while (r.p < trackEnd) {
      const delta = r.varlen();
      if (r.p >= trackEnd) break;
      trackLastTick += delta;
      let status = r.peek();
      if (status < 0x80) {
        if (runningStatus === 0) break; // cannot continue without a status
        status = runningStatus;
      } else {
        r.skip(1);
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        if (r.p >= trackEnd) break;
        const type = r.u8();
        const metaLen = r.varlen();
        if (r.p + metaLen > trackEnd) {
          r.p = trackEnd;
          break;
        }
        if (type === 0x51 && metaLen === 3) {
          const us = (r.u8() << 16) | (r.u8() << 8) | r.u8();
          if (us > 0) {
            tempos.push({ tick: trackLastTick, usPerQuarter: us });
            if (firstTempoUs == null) firstTempoUs = us;
          }
        } else if (type === 0x59 && metaLen >= 2 && keySignature == null) {
          const sf = r.view.getInt8(r.p);
          const mi = r.u8();
          r.skip(metaLen - 2);
          keySignature = { sf, minor: mi !== 0 };
        } else if (type === 0x03 && trackName === "") {
          trackName = r.text(metaLen);
        } else if (type === 0x2f) {
          r.skip(metaLen);
          r.p = trackEnd;
          break;
        } else {
          r.skip(metaLen);
        }
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        const sysexLen = r.varlen();
        r.skip(Math.min(sysexLen, trackEnd - r.p));
        continue;
      }

      const high = status & 0xf0;
      const channel = status & 0x0f;
      let dataBytes = 2;
      if (high === 0xc0 || high === 0xd0) dataBytes = 1;
      if (r.p + dataBytes > trackEnd) {
        r.p = trackEnd;
        break;
      }
      const d1 = r.u8();
      const d2 = dataBytes === 2 ? r.u8() : 0;

      if (high === 0x90 || high === 0x80) {
        const key = (channel << 7) | d1;
        const noteOn = high === 0x90 && d2 > 0;
        if (noteOn) {
          if (open.has(key)) pushNote(key, trackLastTick);
          open.set(key, { midi: d1, velocity: Math.min(127, Math.max(1, d2)), startTick: trackLastTick });
          if (firstChannel == null) firstChannel = channel;
        } else {
          pushNote(key, trackLastTick);
        }
      } else if (high === 0xb0) {
        // control change: sustain and friends affect touch, not the note list
      } else if (high === 0xc0) {
        if (program == null) program = d1;
      }
    }
    // close anything left open at the track's end
    for (const key of Array.from(open.keys())) pushNote(key, trackLastTick);
    if (trackLastTick > lastEventTick) lastEventTick = trackLastTick;
    trackInfos.push({
      index: trackIndex,
      name: trackName || `Track ${trackIndex + 1}`,
      program,
      channel: firstChannel,
      noteCount: trackNoteCount,
      isPercussion: firstChannel === 9,
    });
    chunks++;
  }

  if (trackInfos.length === 0) throw new MidiParseError("empty", "No tracks found");

  tempos.sort((a, b) => a.tick - b.tick);
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);

  const tempoBpm = firstTempoUs != null ? Math.round((60000000 / firstTempoUs) * 10) / 10 : 120;
  let duration = 0;
  let pitchLow = 128;
  let pitchHigh = -1;
  for (const n of notes) {
    if (n.end > duration) duration = n.end;
    if (n.midi < pitchLow) pitchLow = n.midi;
    if (n.midi > pitchHigh) pitchHigh = n.midi;
  }
  const eventEnd = secondsAtTick(lastEventTick, tempos, division, smpteTicksPerSecond);
  if (eventEnd > duration) duration = eventEnd;

  let keyLabel: string;
  let keySource: MidiParseResult["keySource"];
  if (keySignature) {
    keyLabel = keySignatureLabel(keySignature.sf, keySignature.minor);
    keySource = "signature";
  } else {
    const detected = detectKey(notes);
    keyLabel = detected.label;
    keySource = detected.source;
  }

  return {
    format,
    division,
    tracks: trackInfos,
    notes,
    tempoBpm,
    keyLabel,
    keySource,
    duration,
    pitchLow: pitchLow === 128 ? 60 : pitchLow,
    pitchHigh: pitchHigh === -1 ? 72 : pitchHigh,
  };
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function formatTempo(bpm: number): string {
  return Number.isInteger(bpm) ? `${bpm}` : `${Math.round(bpm * 10) / 10}`;
}

export const PITCH_CLASS_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export const GM_PROGRAMS = [
  "Piano", "Piano", "Piano", "Piano", "Electric piano", "Electric piano", "Electric piano", "Electric piano",
  "Vibraphone", "Marimba", "Bells", "Bell hits", "Organ", "Organ", "Organ", "Organ",
  "Guitar", "Guitar", "Electric guitar", "Electric guitar", "Electric guitar", "Electric guitar", "Electric guitar", "Electric guitar",
  "Bass", "Bass", "Bass", "Bass", "Strings", "Strings", "Synth strings", "Choir",
  "Brass", "Brass", "Synth brass", "Synth brass", "Sax", "Sax", "Wind", "Wind",
  "Flute", "Flute", "Flute", "Flute", "Synth lead", "Synth lead", "Synth pad", "Synth pad",
];

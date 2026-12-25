"use client";

// The midi-stage tool: drop a .mid file in, see tempo/key/length/tracks, watch
// falling notes over a piano with live spectrum, and shape playback (seek,
// speed, volume, loop, per-track mute/solo). Everything runs in the browser.
// Every word a visitor reads comes in as props (UiStrings) — this component
// never imports lib/site-config.

import { useCallback, useEffect, useRef, useState } from "react";
import { parseMidi, MidiParseError, formatDuration, formatTempo, type MidiParseResult } from "@/lib/midi";
import { SiteEvents } from "@/components/SiteEvents";
import { sen } from "@/lib/sen";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "working" | "success" | "error";
type TrackState = { muted: boolean; solo: boolean };
type PaletteName = "amber";

type ExportMsg = { kind: "notice" | "error" | "working" | "done"; text: string; href?: string; url?: string };

type Settings = {
  speed: number;
  volume: number;
  loop: "off" | "on";
  palette: PaletteName;
  view: "falling" | "rising";
  keyStyle: "sharp" | "rounded";
};

type AudioEngine = {
  ctx: AudioContext;
  master: GainNode;
  analyser: AnalyserNode;
  startPos: number;
  startCtxTime: number;
  schedIdx: number;
  active: { osc: OscillatorNode; gain: GainNode; track: number; until: number }[];
};

const PALETTES: Record<PaletteName, string[]> = {
  amber: ["#e8c56b", "#7fd0c8", "#f4f1ea", "#c9a44a", "#5db3a8"],
};

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const LOOKAHEAD = 0.6; // seconds of song scheduled ahead of the playhead
const WINDOW = 2.6; // seconds of music visible on the stage
const SWEEP = 4; // sweep span when the file itself is shorter than a second

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function MidiStage({ ui, variant = "stage" }: { ui: UiStrings; variant?: "stage" | "viewer" }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [parsed, setParsed] = useState<MidiParseResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [errCode, setErrCode] = useState<string | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [trackStates, setTrackStates] = useState<TrackState[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [speed, setSpeed] = useState("1");
  const [volume, setVolume] = useState("0.8");
  const [loop, setLoop] = useState<"off" | "on">("off");
  const [res, setRes] = useState("1280");
  const [rlen, setRlen] = useState("full");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMsg, setExportMsg] = useState<ExportMsg | null>(null);
  const [recordSupported, setRecordSupported] = useState(true);
  const exportState = !recordSupported
    ? "error"
    : exportBusy
      ? "working"
      : exportMsg
        ? exportMsg.kind === "done"
          ? "success"
          : "error"
        : "idle";

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const seekRef = useRef<HTMLInputElement>(null);
  const outRef = useRef<HTMLOutputElement>(null);
  const parsedRef = useRef<MidiParseResult | null>(null);
  const settingsRef = useRef<Settings>({ speed: 1, volume: 0.8, loop: "off", palette: "amber", view: "falling", keyStyle: "sharp" });
  const trackStatesRef = useRef<TrackState[]>([]);
  const audioRef = useRef<AudioEngine | null>(null);
  const rafRef = useRef<number>(0);
  const playingRef = useRef(false);
  const captureRef = useRef<{ w: number; h: number } | null>(null);
  const dprRef = useRef(1);
  const recRef = useRef<MediaRecorder | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const posRef = useRef(0);
  const specDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  // ---- audio helpers -------------------------------------------------

  const trackGain = useCallback((track: number): number => {
    const states = trackStatesRef.current;
    if (!states.length || track >= states.length) return 1;
    const st = states[track];
    if (st.muted) return 0;
    if (states.some((s) => s.solo) && !st.solo) return 0;
    return 1;
  }, []);

  const cancelActive = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    for (const node of a.active) {
      try { node.osc.stop(0); } catch { /* already stopped */ }
      try { node.osc.disconnect(); node.gain.disconnect(); } catch { /* detached */ }
    }
    a.active = [];
  }, []);

  const ensureAudio = useCallback((): AudioEngine => {
    if (audioRef.current) return audioRef.current;
    const Ctor: typeof AudioContext | undefined =
      typeof window !== "undefined"
        ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctor) throw new Error("no-audio");
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = settingsRef.current.volume;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;
    master.connect(analyser);
    analyser.connect(ctx.destination);
    specDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    const engine: AudioEngine = { ctx, master, analyser, startPos: 0, startCtxTime: ctx.currentTime, schedIdx: 0, active: [] };
    audioRef.current = engine;
    return engine;
  }, []);

  const resetTo = useCallback((t: number) => {
    const a = audioRef.current;
    posRef.current = t;
    if (a) {
      cancelActive();
      a.startPos = t;
      a.startCtxTime = a.ctx.currentTime;
      const notes = parsedRef.current?.notes ?? [];
      let i = 0;
      while (i < notes.length && notes[i].start < t) i++;
      a.schedIdx = i;
    }
  }, [cancelActive]);

  const scheduleAhead = useCallback((pos: number) => {
    const a = audioRef.current;
    const parsedNow = parsedRef.current;
    if (!a || !parsedNow) return;
    const notes = parsedNow.notes;
    while (a.schedIdx < notes.length && notes[a.schedIdx].start < pos + LOOKAHEAD) {
      const note = notes[a.schedIdx++];
      const gain = trackGain(note.track);
      const speedNow = settingsRef.current.speed;
      const t0 = Math.max(a.ctx.currentTime + 0.01, a.startCtxTime + (note.start - a.startPos) / speedNow);
      const durS = Math.max(0.05, (note.end - note.start) / speedNow);
      if (gain > 0 && t0 < a.ctx.currentTime + LOOKAHEAD + 1.5) {
        const osc = a.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = 440 * Math.pow(2, (note.midi - 69) / 12);
        const g = a.ctx.createGain();
        const peak = Math.min(0.5, 0.14 + (note.velocity / 127) * 0.24) * gain;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.012);
        g.gain.setTargetAtTime(0, t0 + durS, 0.05);
        osc.connect(g);
        g.connect(a.master);
        osc.start(t0);
        osc.stop(t0 + durS + 0.4);
        a.active.push({ osc, gain: g, track: note.track, until: t0 + durS + 0.45 });
      }
    }
    if (a.active.length > 256) {
      const now = a.ctx.currentTime;
      a.active = a.active.filter((n) => n.until > now - 0.2);
    }
  }, [trackGain]);

  // ---- drawing -------------------------------------------------------

  const drawFrame = useCallback((pos: number) => {
    const canvas = canvasRef.current;
    const parsedNow = parsedRef.current;
    if (!canvas || !parsedNow) return;
    const c2d = canvas.getContext("2d");
    if (!c2d) return;
    const dpr = dprRef.current;
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    if (!W || !H) return;
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = settingsRef.current;
    const colors = PALETTES[s.palette];
    c2d.fillStyle = "#101c38";
    c2d.fillRect(0, 0, W, H);

    const kbH = Math.min(64, Math.max(40, H * 0.2));
    const falling = s.view !== "rising";
    const kbTop = falling ? H - kbH : 0;
    const fieldTop = falling ? 0 : kbH;
    const fieldH = H - kbH;
    const pps = fieldH / WINDOW;
    const notes = parsedNow.notes;
    const lo = notes.length ? Math.max(21, parsedNow.pitchLow - 3) : 48;
    const hi = notes.length ? Math.min(108, parsedNow.pitchHigh + 3) : 72;
    const whites: number[] = [];
    for (let p = lo; p <= hi; p++) if (WHITE.includes(((p % 12) + 12) % 12)) whites.push(p);
    const whiteIndex = new Map<number, number>();
    whites.forEach((p, i) => whiteIndex.set(p, i));
    const ww = W / Math.max(1, whites.length);
    const rounded = s.keyStyle === "rounded";
    const keyGeom = (midi: number): { x: number; w: number; black: boolean } | null => {
      const pc = ((midi % 12) + 12) % 12;
      if (WHITE.includes(pc)) {
        const i = whiteIndex.get(midi);
        if (i === undefined) return null;
        return { x: i * ww + 1, w: Math.max(2, ww - 2), black: false };
      }
      const leftWhite = whiteIndex.get(midi - 1);
      if (leftWhite === undefined) return null;
      const bw = ww * 0.62;
      return { x: (leftWhite + 1) * ww - bw / 2, w: bw, black: true };
    };

    // spectrum band (opposite the keyboard)
    const specH = 22;
    const specBase = falling ? 0 : H;
    const analyser = audioRef.current?.analyser;
    const specData = specDataRef.current;
    const bars = 44;
    c2d.globalAlpha = 0.55;
    c2d.fillStyle = colors[0];
    for (let i = 0; i < bars; i++) {
      let level = 0;
      if (analyser && specData && playingRef.current) {
        const idx = Math.floor((i / bars) * specData.length * 0.62);
        level = specData[idx] / 255;
      }
      const bh = 2 + level * (specH - 4);
      const x = (i / bars) * W;
      c2d.fillRect(x + 1, falling ? specBase : specBase - bh, (W / bars) - 2, bh);
    }
    c2d.globalAlpha = 1;

    // note bars
    const sounding = new Set<number>();
    for (const n of notes) if (n.start <= pos && pos < n.end) sounding.add(n.midi);
    for (const n of notes) {
      if (n.start > pos + WINDOW + 0.4) break;
      if (n.end < pos - 0.02) continue;
      const g = keyGeom(n.midi);
      if (!g) continue;
      let yA: number, yB: number;
      if (falling) {
        yB = kbTop - (n.start - pos) * pps;
        yA = kbTop - (n.end - pos) * pps;
        yA = Math.max(fieldTop + 2, yA);
        yB = Math.min(kbTop - 1, yB);
      } else {
        yA = kbTop + kbH + (n.start - pos) * pps;
        yB = kbTop + kbH + (n.end - pos) * pps;
        yA = Math.max(kbTop + kbH + 1, yA);
        yB = Math.min(fieldTop + fieldH - 2, yB);
      }
      const bh = yB - yA;
      if (bh < 1.5) continue;
      c2d.globalAlpha = sounding.has(n.midi) ? 1 : 0.85;
      c2d.fillStyle = colors[n.track % colors.length];
      if (rounded && typeof c2d.roundRect === "function") {
        c2d.beginPath();
        c2d.roundRect(g.x, yA, g.w, bh, 3);
        c2d.fill();
      } else {
        c2d.fillRect(g.x, yA, g.w, bh);
      }
    }
    c2d.globalAlpha = 1;

    // keyboard
    for (let i = 0; i < whites.length; i++) {
      const p = whites[i];
      c2d.fillStyle = sounding.has(p) ? colors[0] : "#efeae2";
      c2d.fillRect(i * ww + 0.5, kbTop, ww - 1, kbH);
    }
    c2d.fillStyle = "#101c38";
    for (let i = 1; i < whites.length; i++) c2d.fillRect(i * ww - 0.5, kbTop, 1, kbH);
    for (let p = lo; p <= hi; p++) {
      const pc = ((p % 12) + 12) % 12;
      if (WHITE.includes(pc)) continue;
      const g = keyGeom(p);
      if (!g) continue;
      c2d.fillStyle = sounding.has(p) ? colors[0] : "#141820";
      const kh = kbH * 0.62;
      if (rounded && typeof c2d.roundRect === "function") {
        c2d.beginPath();
        c2d.roundRect(g.x, falling ? kbTop : kbTop + kbH - kh, g.w, kh, [2, 2, 0, 0]);
        c2d.fill();
      } else {
        c2d.fillRect(g.x, falling ? kbTop : kbTop + kbH - kh, g.w, kh);
      }
    }

    // strike line + playhead sweep
    const strikeY = falling ? kbTop : kbTop + kbH;
    c2d.fillStyle = colors[0];
    c2d.globalAlpha = 0.9;
    c2d.fillRect(0, strikeY - 1, W, 2);
    c2d.globalAlpha = 1;
    if (playingRef.current) {
      const span = parsedNow.duration >= 1 ? parsedNow.duration : SWEEP;
      const x = ((pos % span) / span) * W;
      c2d.fillStyle = colors[0];
      c2d.globalAlpha = 0.85;
      c2d.fillRect(x - 1, kbTop, 2, kbH);
      c2d.globalAlpha = 1;
    }
  }, []);

  const syncSeek = useCallback((pos: number) => {
    const max = parsedRef.current?.duration ?? 0;
    if (seekRef.current) seekRef.current.value = String(clamp(pos, 0, Math.max(max, 0.01)));
    if (outRef.current) outRef.current.textContent = formatDuration(pos);
  }, []);

  // ---- playback loop -------------------------------------------------

  const stopLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      if (!playingRef.current) return;
      const a = audioRef.current;
      const parsedNow = parsedRef.current;
      if (!a || !parsedNow) return;
      let pos = a.startPos + (a.ctx.currentTime - a.startCtxTime) * settingsRef.current.speed;
      const dur = parsedNow.duration;
      if (dur >= 1) {
        if (pos >= dur) {
          if (settingsRef.current.loop === "on") {
            resetTo(0);
            pos = 0;
          } else {
            posRef.current = dur;
            playingRef.current = false;
            setPlaying(false);
            stopLoop();
            syncSeek(dur);
            drawFrame(dur);
            return;
          }
        }
      } else if (pos >= SWEEP) {
        resetTo(0);
        pos = 0;
      }
      scheduleAhead(pos);
      posRef.current = pos;
      syncSeek(pos);
      drawFrame(pos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [drawFrame, resetTo, scheduleAhead, stopLoop, syncSeek]);

  const togglePlay = useCallback(() => {
    const parsedNow = parsedRef.current;
    if (!parsedNow) {
      fileInputRef.current?.click();
      return;
    }
    if (playingRef.current) {
      playingRef.current = false;
      setPlaying(false);
      audioRef.current?.ctx.suspend();
      stopLoop();
      drawFrame(posRef.current);
      return;
    }
    let engine: AudioEngine;
    try {
      engine = ensureAudio();
    } catch {
      return;
    }
    const dur = parsedNow.duration;
    if (posRef.current >= dur && dur >= 1) resetTo(0);
    engine.startPos = posRef.current;
    engine.startCtxTime = engine.ctx.currentTime;
    const notes = parsedNow.notes;
    let i = 0;
    while (i < notes.length && notes[i].start < posRef.current) i++;
    engine.schedIdx = i;
    void engine.ctx.resume();
    playingRef.current = true;
    setPlaying(true);
    startLoop();
  }, [drawFrame, ensureAudio, resetTo, startLoop, stopLoop]);

  const seekTo = useCallback((t: number) => {
    const parsedNow = parsedRef.current;
    if (!parsedNow) return;
    const max = Math.max(parsedNow.duration, 0.01);
    resetTo(clamp(t, 0, max));
    if (!playingRef.current) drawFrame(posRef.current);
    syncSeek(posRef.current);
  }, [drawFrame, resetTo, syncSeek]);

  // ---- loading -------------------------------------------------------

  const loadInto = useCallback(
    async (file: File, fromDemo: boolean) => {
      setErr(null);
      setErrCode(undefined);
      setPhase("working");
      await new Promise((r) => setTimeout(r, 30));
      try {
        const result = parseMidi(await file.arrayBuffer());
        if (playingRef.current) {
          playingRef.current = false;
          setPlaying(false);
          stopLoop();
          audioRef.current?.ctx.suspend();
        }
        cancelActive();
        parsedRef.current = result;
        setParsed(result);
        const fresh = result.tracks.map(() => ({ muted: false, solo: false }));
        trackStatesRef.current = fresh;
        setTrackStates(fresh);
        posRef.current = 0;
        setFileName(file.name);
        setDemo(fromDemo);
        setPhase("success");
        syncSeek(0);
      } catch (e) {
        const code = e instanceof MidiParseError ? e.code : null;
        setErr(code === "not-midi" ? ui.errNotMidi : ui.errCantRead);
        setErrCode(code === "not-midi" ? "not_midi" : code === "empty" ? "empty" : "corrupt");
        setPhase(parsedRef.current ? "success" : "error");
      }
    },
    [cancelActive, stopLoop, syncSeek, ui.errCantRead, ui.errNotMidi],
  );

  const onPick = useCallback(() => fileInputRef.current?.click(), []);
  const onFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) void loadInto(file, false);
      e.target.value = "";
    },
    [loadInto],
  );

  const loadDemoInto = useCallback(async () => {
    const res = await fetch("/demo/entertainer.mid");
    if (!res.ok) throw new Error("demo-missing");
    await loadInto(new File([await res.blob()], "the-entertainer.mid", { type: "audio/midi" }), true);
  }, [loadInto]);

  const loadDemo = useCallback(() => {
    setPhase("working");
    loadDemoInto().catch(() => {
      setErr(ui.errCantRead);
      setErrCode("corrupt");
      setPhase(parsedRef.current ? "success" : "error");
    });
  }, [loadDemoInto, ui.errCantRead]);

  // ---- settings changes ----------------------------------------------

  const setSpeedValue = useCallback((raw: string) => {
    setSpeed(raw);
    const v = clamp(parseFloat(raw) || 1, 0.25, 2);
    settingsRef.current.speed = v;
    const a = audioRef.current;
    if (a && playingRef.current) {
      cancelActive();
      a.startPos = posRef.current;
      a.startCtxTime = a.ctx.currentTime;
      const notes = parsedRef.current?.notes ?? [];
      let i = 0;
      while (i < notes.length && notes[i].start < posRef.current) i++;
      a.schedIdx = i;
    }
  }, [cancelActive]);

  const setVolumeValue = useCallback((raw: string) => {
    setVolume(raw);
    const v = clamp(parseFloat(raw), 0, 1);
    if (Number.isFinite(v)) {
      settingsRef.current.volume = v;
      const a = audioRef.current;
      if (a) a.master.gain.setTargetAtTime(v, a.ctx.currentTime, 0.01);
    }
  }, []);

  const setLoopValue = useCallback((v: "off" | "on") => {
    setLoop(v);
    settingsRef.current.loop = v;
  }, []);

  // ---- video export (midi-export): quota is checked before recording starts

  useEffect(() => {
    const ok =
      typeof MediaRecorder !== "undefined" &&
      typeof HTMLCanvasElement !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function";
    setRecordSupported(ok);
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  const waitForCanvas = useCallback(
    () =>
      new Promise<void>((resolve, reject) => {
        const t0 = performance.now();
        const tick = () => {
          if (canvasRef.current) return resolve();
          if (performance.now() - t0 > 4000) return reject(new Error("missing"));
          setTimeout(tick, 50);
        };
        tick();
      }),
    [],
  );

  const recordVideo = useCallback(async (maxSeconds?: number): Promise<string> => {
    const canvas = canvasRef.current;
    const parsedNow = parsedRef.current;
    if (!canvas || !parsedNow) throw new Error("missing");
    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") throw new Error("unsupported");
    const mime =
      (["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"] as const).find((m) =>
        MediaRecorder.isTypeSupported(m),
      ) ?? null;
    if (!mime) throw new Error("unsupported");
    const w = Number(res);
    const h = w >= 1920 ? 1080 : w >= 1280 ? 720 : 360;
    const engine = ensureAudio();
    if (engine.ctx.state === "suspended") await engine.ctx.resume();
    const recDest = engine.ctx.createMediaStreamDestination();
    engine.master.connect(recDest);
    const prevW = canvas.width;
    const prevH = canvas.height;
    captureRef.current = { w, h };
    canvas.width = w;
    canvas.height = h;
    dprRef.current = 1;
    drawFrame(posRef.current);
    const vstream = canvas.captureStream(30);
    const stream = new MediaStream([...vstream.getVideoTracks(), ...recDest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: w >= 1280 ? 5_000_000 : 2_500_000 });
    recRef.current = rec;
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const stopped = new Promise<void>((resolve, reject) => {
      rec.onstop = () => resolve();
      rec.onerror = () => reject(new Error("record-failed"));
    });
    resetTo(0);
    playingRef.current = true;
    setPlaying(true);
    startLoop();
    rec.start(1000);
    const fullLen = rlen === "full" ? Math.min(parsedNow.duration, 1200) : Number(rlen);
    const total = maxSeconds != null ? Math.min(fullLen, maxSeconds) : fullLen;
    try {
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        const iv = window.setInterval(() => {
          const elapsed = (performance.now() - t0) / 1000;
          setExportMsg({ kind: "working", text: `${ui.exportWorking} ${formatDuration(Math.min(elapsed, total))} / ${formatDuration(total)}` });
          if (elapsed >= total || !playingRef.current) {
            window.clearInterval(iv);
            resolve();
          }
        }, 250);
      });
      if (rec.state !== "inactive") rec.stop();
      await stopped;
    } finally {
      captureRef.current = null;
      dprRef.current = window.devicePixelRatio || 1;
      canvas.width = prevW;
      canvas.height = prevH;
      try {
        engine.master.disconnect(recDest);
      } catch {
        /* not connected */
      }
      vstream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      playingRef.current = false;
      setPlaying(false);
      cancelActive();
      stopLoop();
      syncSeek(posRef.current);
    }
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const blob = new Blob(chunks, { type: "video/webm" });
    if (!blob.size) throw new Error("record-failed");
    const url = URL.createObjectURL(blob);
    blobUrlRef.current = url;
    return url;
  }, [res, rlen, ui, ensureAudio, drawFrame, resetTo, startLoop, cancelActive, stopLoop, syncSeek]);

  const sellingRef = useRef<boolean | null>(null);
  // Free-first: recording is free until the owner turns selling on; the quota
  // gate follows /api/pay/status, never a hard-coded lane.
  const sellingEnabled = useCallback(async () => {
    if (sellingRef.current !== null) return sellingRef.current;
    try {
      const r = await fetch("/api/pay/status", { headers: { "X-Requested-With": "fetch" } });
      if (!r.ok) {
        sellingRef.current = false;
        return false;
      }
      const j = await r.json();
      sellingRef.current = Boolean(j?.keysBound);
      return sellingRef.current;
    } catch {
      sellingRef.current = false;
      return false;
    }
  }, []);

  const startExport = useCallback(() => {
    if (exportBusy) return;
    // Nothing loaded yet: record the built-in demo piece as a clearly labelled
    // sample instead of refusing. A sample recording never touches the quota.
    const sampleRun = phase !== "success" || !parsedRef.current;
    setExportBusy(true);
    setExportMsg(sampleRun ? { kind: "working", text: ui.exportSampleLoading } : null);
    void (async () => {
      try {
        if (sampleRun) {
          await loadDemoInto();
          await waitForCanvas();
        }
        if (!sampleRun && (await sellingEnabled())) {
          const r = await fetch("/api/exports/record", { method: "POST", headers: { "X-Requested-With": "fetch" } });
          if (r.status === 401) {
            setExportMsg({ kind: "notice", text: ui.exportNeedsPlan, href: "/pricing/" });
            return;
          }
          if (r.status === 429) {
            setExportMsg({ kind: "notice", text: ui.exportQuotaGone });
            return;
          }
          if (!r.ok) throw new Error("quota-failed");
        }
        const url = await recordVideo(sampleRun ? 6 : undefined);
        setExportMsg({ kind: "done", text: sampleRun ? ui.exportSampleSaved : ui.exportSaved, url });
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        setExportMsg({ kind: "error", text: code === "unsupported" ? ui.exportUnsupported : ui.exportFailed });
      } finally {
        setExportBusy(false);
      }
    })();
  }, [exportBusy, phase, ui, recordVideo, loadDemoInto, waitForCanvas, sellingEnabled]);

  const applyTracks = useCallback((next: TrackState[]) => {
    trackStatesRef.current = next;
    setTrackStates(next);
    const a = audioRef.current;
    if (!a) return;
    const gainFor = (track: number) => {
      const st = next[track];
      if (!st) return 1;
      if (st.muted) return 0;
      if (next.some((s) => s.solo) && !st.solo) return 0;
      return 1;
    };
    for (const node of a.active) {
      const g = gainFor(node.track);
      node.gain.gain.setTargetAtTime(node.gain.gain.value > 0 ? g * Math.max(0.05, node.gain.gain.value) : 0, a.ctx.currentTime, 0.02);
    }
  }, []);

  const toggleMute = useCallback(
    (i: number) => {
      const next = trackStatesRef.current.map((s, j) => (j === i ? { ...s, muted: !s.muted } : s));
      applyTracks(next);
    },
    [applyTracks],
  );

  const toggleSolo = useCallback(
    (i: number) => {
      const next = trackStatesRef.current.map((s, j) => (j === i ? { ...s, solo: !s.solo } : s));
      applyTracks(next);
    },
    [applyTracks],
  );

  // ---- canvas sizing + static redraws --------------------------------

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const resize = () => {
      const cap = captureRef.current;
      const dpr = cap ? 1 : window.devicePixelRatio || 1;
      dprRef.current = dpr;
      if (cap) {
        canvas.width = cap.w;
        canvas.height = cap.h;
        drawFrame(posRef.current);
        return;
      }
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      drawFrame(posRef.current);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [drawFrame, phase]);

  useEffect(() => {
    if (!playingRef.current) drawFrame(posRef.current);
  }, [drawFrame, trackStates, phase, parsed]);

  useEffect(() => () => {
    stopLoop();
    audioRef.current?.ctx.close();
    audioRef.current = null;
  }, [stopLoop]);

  // ---- render ----------------------------------------------------------

  const ready = phase === "success" && parsed !== null;
  const playLabel = playing ? ui.pauseCta : ui.playCta;
  const meta = ready && parsed
    ? [
        { label: ui.tempoLabel, value: formatTempo(parsed.tempoBpm), unit: ui.bpmUnit },
        { label: ui.keyLabel, value: parsed.keyLabel, unit: null },
        { label: ui.lengthLabel, value: formatDuration(parsed.duration), unit: null },
        { label: ui.tracksLabel, value: String(parsed.tracks.length), unit: null },
      ]
    : [];

  return (
    <>
    <section
      className="mv-frame"
      data-capability="midi-stage"
      data-operation="tool-spec"
      data-state={phase}
      data-error={errCode}
      aria-label={ui.toolLabel}
    >
      <SiteEvents />

      {ready ? (
        <div
          className={`mv-filebar${dragOver ? " mv-drop-over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void loadInto(file, false);
          }}
        >
          <span className="mv-filebar-name">{fileName ? `${ui.loadedFrom}: ${fileName}` : ""}</span>
          <button type="button" className="mv-btn" onClick={onPick}>
            {ui.chooseFile}
          </button>
        </div>
      ) : null}

      {ready && err ? (
        <p className="mv-err mv-err-bar" role="alert">
          {err}
        </p>
      ) : null}

      {ready && parsed ? (
        <div className="mv-meta" data-tool-output>
          {meta.map((m) => (
            <div key={m.label} className="mv-meta-item">
              <span className="mv-meta-label">{m.label}</span>
              <span className="mv-meta-value">
                {m.value}
                {m.unit ? <small> {m.unit}</small> : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div className={`mv-stage${ready ? "" : " is-empty"}`} ref={stageRef}>
        {ready ? (
          <canvas ref={canvasRef} data-canvas aria-label={ui.canvasLabel} role="img" />
        ) : (
          <div
            className={`mv-drop mv-drop-fills${dragOver ? " mv-drop-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void loadInto(file, false);
            }}
          >
            <div className="mv-drop-text">
              <svg
                aria-hidden="true"
                className="mv-drop-icon"
                width="36"
                height="36"
                viewBox="0 0 36 36"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 4v16" />
                <path d="M11 13l7 7 7-7" />
                <path d="M6 26v3a3 3 0 0 0 3 3h18a3 3 0 0 0 3-3v-3" />
              </svg>
              <strong>{ui.dropTitle}</strong>
              <p>{phase === "working" ? ui.reading : ui.dropSub}</p>
              {err ? (
                <p className="mv-err" role="alert">
                  {err}
                </p>
              ) : null}
            </div>
            <div className="mv-drop-actions">
              <button type="button" className="mv-btn" onClick={onPick}>
                {ui.chooseFile}
              </button>
            </div>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        data-tool-input="file"
        accept=".mid,.midi,audio/midi,audio/x-midi"
        hidden
        onChange={onFileChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      {ready && parsed && parsed.tracks.length > 0 ? (
        <div className="mv-tracks" role="group" aria-label={ui.tracksLabel}>
          {parsed.tracks.slice(0, 10).map((track) => {
            const state = trackStates[track.index] ?? { muted: false, solo: false };
            const name = track.name || `${ui.trackFallback} ${track.index + 1}`;
            return (
              <div
                key={track.index}
                className={`mv-track${state.muted ? " is-muted" : ""}${state.solo ? " is-solo" : ""}`}
              >
                <span className="mv-track-name">{name}</span>
                <span className="mv-track-notes">
                  {track.noteCount} {ui.notesUnit}
                </span>
                <button
                  type="button"
                  className="mv-track-btn"
                  aria-pressed={state.muted}
                  aria-label={`${ui.muteLabel} ${name}`}
                  onClick={() => toggleMute(track.index)}
                >
                  {ui.muteLabel}
                </button>
                <button
                  type="button"
                  className="mv-track-btn"
                  aria-pressed={state.solo}
                  aria-label={`${ui.soloLabel} ${name}`}
                  onClick={() => toggleSolo(track.index)}
                >
                  {ui.soloLabel}
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {ready ? (
      <div className="mv-transport">
        <button
          type="button"
          className="mv-primary"
          data-play
          data-jtbd-action
          onClick={togglePlay}
          aria-disabled={!ready}
        >
          {playLabel}
        </button>
        <div className="mv-seek-wrap">
          <input
            ref={seekRef}
            type="range"
            data-seek
            className="mv-seek"
            min={0}
            max={parsed?.duration && parsed.duration > 0.01 ? parsed.duration : 1}
            step={0.01}
            defaultValue={0}
            disabled={!ready}
            aria-label={ui.seekLabel}
            onChange={(e) => seekTo(parseFloat(e.target.value))}
          />
          <span className="mv-time">
            <output ref={outRef}>0:00</output> / {parsed ? formatDuration(parsed.duration) : "0:00"}
          </span>
        </div>
      </div>
      ) : null}

      <div className="mv-tweaks">
        <label className="mv-range" htmlFor="mv-speed">
          <span className="mv-range-label">{ui.speedLabel}</span>
          <input
            id="mv-speed"
            type="range"
            data-tool-input="speed"
            min={0.25}
            max={2}
            step={0.05}
            value={speed}
            onChange={(e) => setSpeedValue(e.target.value)}
            disabled={!ready}
          />
          <output>{speed}x</output>
        </label>
        <label className="mv-range" htmlFor="mv-volume">
          <span className="mv-range-label">{ui.volumeLabel}</span>
          <input
            id="mv-volume"
            type="range"
            data-tool-input="volume"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolumeValue(e.target.value)}
            disabled={!ready}
          />
          <output>{Math.round(Number(volume) * 100)}</output>
        </label>
        <label className="mv-range mv-range-select" htmlFor="mv-loop">
          <span className="mv-range-label">{ui.loopLabel}</span>
          <select
            id="mv-loop"
            data-tool-input="loop"
            value={loop}
            onChange={(e) => setLoopValue(e.target.value === "on" ? "on" : "off")}
            disabled={!ready}
          >
            <option value="off">{ui.loopOnce}</option>
            <option value="on">{ui.loopOn}</option>
          </select>
        </label>
      </div>

      {variant === "stage" ? (
      <div
        className="mv-export"
        data-capability="midi-export"
        data-operation="tool-spec"
        data-state={exportState}
      >
            {recordSupported ? (
              <>
                <label className="mv-field" htmlFor="mv-res">
                  <span className="mv-field-label">{ui.resolutionLabel}</span>
                  <select id="mv-res" data-tool-input="res" value={res} onChange={(e) => setRes(e.target.value)}>
                    <option value="640">{ui.resolution360}</option>
                    <option value="1280">{ui.resolution720}</option>
                    <option value="1920">{ui.resolution1080}</option>
                  </select>
                </label>
                <label className="mv-field" htmlFor="mv-rlen">
                  <span className="mv-field-label">{ui.lengthLabel}</span>
                  <select id="mv-rlen" data-tool-input="rlen" value={rlen} onChange={(e) => setRlen(e.target.value)}>
                    <option value="full">{ui.lengthFull}</option>
                    <option value="15">{ui.length15}</option>
                    <option value="30">{ui.length30}</option>
                    <option value="60">{ui.length60}</option>
                  </select>
                </label>
                <button type="button" className="mv-btn mv-record" data-jtbd-action onClick={startExport} aria-busy={exportBusy}>
                  {ui.recordWebm}
                </button>
              </>
            ) : (
              <p className="mv-export-msg">{ui.exportUnsupported}</p>
            )}
            {exportMsg ? (
              <p className="mv-export-msg" data-tool-output data-export-kind={exportMsg.kind} role="status">
                {exportMsg.text}
                {exportMsg.href ? (
                  <a className="mv-export-link" href={exportMsg.href}>{ui.seePlans}</a>
                ) : null}
                {exportMsg.url ? (
                  <a
                    className="mv-export-link"
                    href={exportMsg.url}
                    download="midi-visualizer.webm"
                    onClick={() => sen("export", { format: "webm" })}
                  >
                    {ui.downloadWebm}
                  </a>
                ) : null}
              </p>
            ) : null}
      </div>
      ) : null}
    </section>

    <div className="mv-demo-row">
      <button type="button" className="mv-demo" data-shipsite-sample data-shipsite-example onClick={loadDemo}>
        {ui.loadDemo}
      </button>
      <p className="mv-credit">{ui.demoCredit}</p>
    </div>
    </>
  );
}

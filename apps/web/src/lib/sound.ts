"use client";

import type { SoundPackId } from "./themes";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  return audioCtx;
}

export function playChessSound(
  type: "move" | "capture" | "check" | "castle" | "checkmate",
  pack: SoundPackId = "classic"
) {
  if (pack === "silent") return;
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (pack === "space") {
    osc.type = "sine";
    const freq = type === "checkmate" ? 880 : type === "check" ? 660 : type === "capture" ? 440 : 320;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * (type === "capture" ? 0.5 : 1.4), now + 0.12);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.start(now);
    osc.stop(now + 0.15);
    return;
  }

  if (pack === "tech") {
    osc.type = "square";
    const freq = type === "checkmate" ? 780 : type === "check" ? 590 : type === "capture" ? 260 : 420;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.start(now);
    osc.stop(now + 0.07);
    return;
  }

  if (pack === "cricket") {
    // Crisp wooden bat-knock / stadium chime
    osc.type = "triangle";
    const freq = type === "checkmate" ? 740 : type === "check" ? 540 : type === "capture" ? 190 : 280;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.45), now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.start(now);
    osc.stop(now + 0.11);
    return;
  }

  // Classic wood thock
  osc.type = "triangle";
  const freq = type === "checkmate" ? 660 : type === "check" ? 520 : type === "capture" ? 150 : 220;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.07);
  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  osc.start(now);
  osc.stop(now + 0.09);
}

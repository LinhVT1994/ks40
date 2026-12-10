'use client';

/*
 * Small sounds for notes, made on the spot with Web Audio (no sound files): a sheet stuck, a pin pushed into cork,
 * chalk on the board, a sheet crumpled, a thread pulled. Off unless the member turns them on (the look picker);
 * the choice is kept in this browser. Each look has its own: what you stick on cork is pinned, on a blackboard drawn.
 */
import { useSyncExternalStore } from 'react';
import { readNoteStyle } from './styles';

const KEY = 'lenote:note-sound';
const EVENT = 'lenote:note-sound';

export function soundOn(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function setSoundOn(on: boolean) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* this page only */ }
  window.dispatchEvent(new Event(EVENT));
  if (on) play('stick');
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); };
}
export const useSoundOn = () => useSyncExternalStore(subscribe, soundOn, () => false);

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try { ctx ??= new AudioContext(); } catch { return null; }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** A burst of filtered noise: paper, chalk, a crumple. */
function noise(a: AudioContext, at: number, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const len = Math.ceil(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.012, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(at); src.stop(at + dur + 0.02);
}

/** A short pitched knock: a pin, a click. */
function knock(a: AudioContext, at: number, from: number, to: number, dur: number, gain: number, type: OscillatorType = 'triangle') {
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(a.destination);
  o.start(at); o.stop(at + dur + 0.02);
}

export type NoteSound = 'stick' | 'remove' | 'thread';

/** Plays a note's sound in the chosen look, when sounds are on. */
export function play(what: NoteSound) {
  if (!soundOn()) return;
  const a = audio(); if (!a) return;
  const t = a.currentTime + 0.01;
  const look = readNoteStyle();
  if (what === 'thread') { knock(a, t, 520, 880, 0.12, 0.05, 'sine'); noise(a, t, 0.1, 3000, 2, 0.03); return; }
  if (look === 'chalk') {
    // Chalk: a scratchy stroke to write, a soft wipe to erase.
    if (what === 'stick') { noise(a, t, 0.16, 2600, 6, 0.09); noise(a, t + 0.13, 0.12, 3200, 7, 0.07); }
    else noise(a, t, 0.42, 900, 0.6, 0.07, 'lowpass');
    return;
  }
  if (look === 'pixel') {
    // Pixel: chiptune blips, up to stick, down to throw away.
    if (what === 'stick') { knock(a, t, 660, 660, 0.06, 0.05, 'square'); knock(a, t + 0.07, 990, 990, 0.08, 0.05, 'square'); }
    else { knock(a, t, 520, 130, 0.22, 0.05, 'square'); }
    return;
  }
  if (look === 'cute' && what === 'stick') { knock(a, t, 380, 1100, 0.16, 0.07, 'sine'); knock(a, t + 0.1, 900, 1500, 0.08, 0.04, 'sine'); return; }
  if ((look === 'sketch' || look === 'excalidraw') && what === 'stick') { noise(a, t, 0.12, 3800, 5, 0.05); noise(a, t + 0.1, 0.09, 4200, 6, 0.04); return; }
  if (what === 'stick') {
    if (look === 'cork') { knock(a, t, 1800, 300, 0.05, 0.12); noise(a, t, 0.05, 1200, 1, 0.05); }
    else if (look === 'minimal') knock(a, t, 900, 620, 0.06, 0.05, 'sine');
    else { noise(a, t, 0.09, 1800, 1.2, 0.07); knock(a, t + 0.05, 260, 140, 0.08, 0.06, 'sine'); }
    return;
  }
  // A crumple: a few quick crackles of paper.
  for (let i = 0; i < 5; i++) noise(a, t + i * 0.045 + Math.random() * 0.02, 0.05, 1500 + Math.random() * 2500, 1.5, 0.06);
}

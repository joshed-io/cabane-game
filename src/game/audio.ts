import { resolveSound, soundFile, sounds } from '../../shared/sounds.mjs';
import { useEffect, useRef, useState } from 'react';
import { call } from '../account/api';
import { CELL, type Layout } from '../world/layout';
import type { Room, World } from '../world/schema';
import { game, paused, player } from './store';

type Preferences = { volume: number; muted: boolean };
const defaults = { volume: 0.6, muted: false };
const path = '/api/worlds/audio';
const fade = 1.5;
type Voice = { source: AudioBufferSourceNode; gain: GainNode; started: number; target: number; retired?: number };

// Mix the head into the tail once. At the wrap the next sample is the
// continuation of the head, with neither a timer nor a second decoder.
export function overlap(buffer: AudioBuffer) {
  const count = Math.min(Math.floor(buffer.length / 4), Math.round(buffer.sampleRate * 0.45));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < count; i++) {
      const t = (1 - Math.cos(Math.PI * i / count)) / 2;
      const end = buffer.length - count + i;
      data[end] = data[end]! * (1 - t) + data[i]! * t;
    }
  }
  return count / buffer.sampleRate;
}

export function roomAt(world: World, layout: Layout, zone: number) {
  return zone === 0 ? world.hall : zone === layout.yard?.zone ? world.outside?.room : layout.plans[zone - 1]?.room;
}

export function roomSound(room: Room) {
  return resolveSound(room.sound ?? (room.kind === 'hall' || room.kind === 'yard' ? room.kind : 'room'));
}

type Effect = 'lift' | 'set-down';

class Mixer {
  effects = new Map<Effect, AudioBuffer>();
  played = { lift: 0, 'set-down': 0 };
  last?: Effect;
  activated = false;
  context = new AudioContext();
  effectGain = this.context.createGain();
  master = this.context.createGain();
  voices = new Map<string, Voice>();
  loads = new Map<string, { abort: AbortController; prepare: () => Promise<AudioBuffer | null> }>();
  current = '';
  level = 1;
  masterLevel = -1;
  constructor(readonly worldId: string) {
    this.master.gain.value = 0;
    this.master.connect(this.context.destination);
    this.effectGain.gain.value = 0;
    this.effectGain.connect(this.context.destination);
    for (const name of ['lift', 'set-down'] as const) {
      void fetch('/sounds/' + name + '.mp3')
        .then(r => r.arrayBuffer())
        .then(bytes => this.context.decodeAudioData(bytes))
        .then(buffer => this.effects.set(name, buffer))
        .catch(() => console.warn('Handling sound unavailable', name));
    }
  }
  play(name: Effect) {
    const buffer = this.effects.get(name);
    if (!buffer || document.hidden || !this.effectGain.gain.value) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.effectGain);
    source.start();
    this.last = name;
    this.played[name]++;
  }
  load(id: string) {
    if (this.loads.has(id) || this.voices.has(id)) return;
    const url = Object.hasOwn(sounds, id) ? '/sounds/' + soundFile(id) + '.mp3'
      : '/api/worlds/' + this.worldId + '/pictures/' + encodeURIComponent(id);
    const abort = new AbortController();
    const data = fetch(url, { signal: abort.signal }).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
    let decoded: Promise<AudioBuffer | null> | undefined;
    const prepare = () => decoded ??= data.then(bytes =>
      bytes && !abort.signal.aborted ? this.context.decodeAudioData(bytes) : null,
    ).catch(() => null);
    this.loads.set(id, { abort, prepare });
  }
  async start(id: string) {
    const load = this.loads.get(id);
    if (!load) return;
    const buffer = await load.prepare();
    if (this.current !== id || this.loads.get(id) !== load || this.context.state === 'closed') return;
    this.loads.delete(id);
    if (buffer) {
      const source = this.context.createBufferSource();
      source.loop = true;
      source.loopStart = overlap(buffer);
      source.buffer = buffer;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.master);
      const started = this.context.currentTime;
      source.start(started, source.loopStart);
      this.voices.set(id, { source, gain, started, target: 0 });
    } else {
      console.warn('Room sound unavailable');
    }
    this.mix();
  }
  mix() {
    const now = this.context.currentTime;
    for (const [id, voice] of this.voices) {
      const active = id === this.current;
      const target = active ? this.level : 0;
      if (active) voice.retired = undefined;
      else voice.retired ??= now;
      if (voice.target === target) continue;
      const param = voice.gain.gain;
      const value = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
      param.linearRampToValueAtTime(target, now + fade);
      voice.target = target;
    }
  }
  update(world: World, layout: Layout, prefs: Preferences) {
    const zone = game.get().zone;
    const yard = world.outside?.room;
    const room = roomAt(world, layout, zone);
    const id = room ? roomSound(room) : 'none';
    this.effectGain.gain.value = prefs.muted ? 0 : prefs.volume;
    const master = this.effectGain.gain.value * (paused() ? 0.55 : 1);
    if (master !== this.masterLevel) {
      this.masterLevel = master;
      this.master.gain.setTargetAtTime(master, this.context.currentTime, 0.04);
    }
    // From the hall choose the two closest
    // doors so even a fifty-room world never downloads all its tracks.
    const near = [id];
    if (zone === 0) {
      const doors = layout.plans.map(p => ({ room: p.room, door: p.door }));
      if (yard && layout.yard) doors.push({ room: yard, door: layout.yard.door });
      const distance = ({ door }: typeof doors[number]) =>
        Math.hypot((door.cx + 0.5) * CELL - player.x, (door.cz + 0.5) * CELL - player.z);
      near.push(...doors.sort((a,b) => distance(a) - distance(b)).slice(0, 2).map(p => roomSound(p.room)));
    } else near.push(roomSound(world.hall));
    for (const [key, load] of this.loads) if (!near.includes(key)) {
      load.abort.abort();
      this.loads.delete(key);
    }
    for (const key of near) if (key !== 'none') this.load(key);
    if (this.current !== id || this.level !== (room?.volume ?? 1)) {
      this.current = id;
      this.level = room?.volume ?? 1;
      // Start both ramps together once decoding finishes, even on a slow connection.
      if (id === 'none' || this.voices.has(id)) this.mix();
      else void this.start(id);
    }
    // Warm up nearby defaults after the current track starts. User uploads
    // stay compressed until entry since their decoded sizes are unknown.
    if (this.voices.has(id) || id === 'none') {
      for (const key of near) if (Object.hasOwn(sounds, key)) void this.loads.get(key)?.prepare();
    }
    for (const [key, v] of this.voices) if (v.retired !== undefined && this.context.currentTime - v.retired > 12) {
      v.source.stop();
      v.gain.disconnect();
      this.voices.delete(key);
    }
  }
  close() {
    this.current = '';
    this.loads.forEach(l => l.abort.abort());
    void this.context.close();
  }
}

let mixer: Mixer | undefined;
export function playEffect(name: Effect) {
  mixer?.play(name);
}

export function soundState() {
  const m = mixer;
  return m && {
    effects: { ready: m.effects.size, gain: m.effectGain.gain.value, last: m.last, ...m.played },
    state: m.context.state, master: m.master.gain.value, current: m.current,
    tracks: [...m.voices].map(([id,v]) => ({ id, gain: v.gain.gain.value, started: v.started,
      elapsed: m.context.currentTime - v.started, level: v.gain.gain.value * m.master.gain.value })),
  };
}

export function useSound(id: string | undefined, world: World, layout: Layout) {
  const [prefs, set] = useState<Preferences | null>(id ? null : defaults);
  const [error, fail] = useState(false);
  const latest = useRef({ world, layout, prefs });
  latest.current = { world, layout, prefs };
  useEffect(() => {
    let alive = true;
    // Decode the two short effects on entry. Start ambience on the first gesture.
    if (window.AudioContext) mixer = new Mixer(id ?? '');
    if (id) void call<Preferences>('GET', path).then(p => { if (alive) set(p); }).catch(() => {
      if (alive) { fail(true); set({ ...defaults, muted: true }); }
    });
    function update() {
      const { world, layout, prefs } = latest.current;
      if (mixer?.activated && prefs && !document.hidden) mixer.update(world, layout, prefs);
    }
    function unlock() {
      if (document.hidden || !mixer) return;
      mixer.activated = true;
      if (mixer.context.state !== 'running') void mixer.context.resume();
      update();
    }
    function visibility() {
      if (document.hidden) void mixer?.context.suspend();
      else if (mixer?.activated) unlock();
    }
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('click', unlock, true);
    document.addEventListener('visibilitychange', visibility);
    const timer = setInterval(update, 500);
    const unsubscribe = game.subscribe(update);
    return () => {
      alive = false;
      clearInterval(timer);
      unsubscribe();
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('click', unlock, true);
      document.removeEventListener('visibilitychange', visibility);
      mixer?.close();
      mixer = undefined;
    };
  }, [id]);
  useEffect(() => {
    if (prefs && mixer?.activated) mixer.update(world, layout, prefs);
  }, [prefs, world, layout]);
  const pending = useRef(Promise.resolve());
  const revision = useRef(0);
  function change(next: Preferences) {
    set(next);
    if (!id) return;
    const version = ++revision.current;
    pending.current = pending.current.then(async () => {
      if (version !== revision.current) return;
      try {
        await call('PUT', path, next, { keepalive: true });
        fail(false);
      } catch { fail(true); }
    });
  }
  return { prefs, error, change };
}

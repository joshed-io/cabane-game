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

class Mixer {
  context = new AudioContext();
  master = this.context.createGain();
  voices = new Map<string, Voice>();
  loads = new Map<string, { abort: AbortController; data: Promise<ArrayBuffer | null> }>();
  decoding = new Set<string>();
  current = '';
  level = 1;
  masterLevel = -1;
  constructor(readonly worldId: string) {
    this.master.gain.value = 0;
    this.master.connect(this.context.destination);
  }
  load(id: string) {
    if (this.loads.has(id) || this.voices.has(id) || this.decoding.has(id)) return;
    const url = ['hall', 'room', 'yard'].includes(id) ? '/sounds/' + id + '.mp3'
      : '/api/worlds/' + this.worldId + '/pictures/' + encodeURIComponent(id);
    const abort = new AbortController();
    const data = fetch(url, { signal: abort.signal }).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
    this.loads.set(id, { abort, data });
  }
  async start(id: string) {
    const load = this.loads.get(id);
    if (!load || this.decoding.has(id)) return;
    this.decoding.add(id);
    try {
      const data = await load.data;
      if (this.current !== id) return;
      if (this.loads.get(id) !== load) return;
      if (!data) throw Error('Download failed');
      this.loads.delete(id);
      const buffer = await this.context.decodeAudioData(data);
      if (this.current !== id || this.context.state === 'closed') return;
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
      this.mix();
    } catch {
      // Bad audio must never break walking.
      if (this.current === id) this.mix();
      console.warn('Room sound unavailable');
    } finally {
      this.decoding.delete(id);
      // A quick return may have cancelled this request while it was awaiting bytes.
      if (this.current === id && load.abort.signal.aborted) {
        this.load(id);
        void this.start(id);
      }
    }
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
    const room = zone === 0 ? world.hall : zone === layout.yard?.zone ? yard : layout.plans[zone - 1]?.room;
    const sound = (r: Room) => r.sound ?? (r === world.hall ? 'hall' : r === yard ? 'yard' : 'room');
    const id = room ? sound(room) : 'none';
    const master = prefs.muted ? 0 : prefs.volume * (paused() ? 0.55 : 1);
    if (master !== this.masterLevel) {
      this.masterLevel = master;
      this.master.gain.setTargetAtTime(master, this.context.currentTime, 0.04);
    }
    // Keep only compressed neighbours. From the hall choose the two closest
    // doors so even a fifty-room world never downloads all its tracks.
    const near = [id];
    if (zone === 0) {
      const doors = layout.plans.map(p => ({ room: p.room, door: p.door }));
      if (yard && layout.yard) doors.push({ room: yard, door: layout.yard.door });
      const distance = ({ door }: typeof doors[number]) =>
        Math.hypot((door.cx + 0.5) * CELL - player.x, (door.cz + 0.5) * CELL - player.z);
      near.push(...doors.sort((a,b) => distance(a) - distance(b)).slice(0, 2).map(p => sound(p.room)));
    } else near.push(sound(world.hall));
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
export function soundState() {
  const m = mixer;
  return m && {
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
    if (id) void call<Preferences>('GET', path).then(p => { if (alive) set(p); }).catch(() => {
      if (alive) { fail(true); set({ ...defaults, muted: true }); }
    });
    function update() {
      const { world, layout, prefs } = latest.current;
      if (prefs && !document.hidden) mixer?.update(world, layout, prefs);
    }
    function unlock() {
      if (document.hidden || !window.AudioContext) return;
      mixer ??= new Mixer(id ?? '');
      if (mixer.context.state !== 'running') void mixer.context.resume();
      update();
    }
    function visibility() {
      if (document.hidden) void mixer?.context.suspend();
      else if (mixer) unlock();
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
  useEffect(() => { if (prefs) mixer?.update(world, layout, prefs); }, [prefs, world, layout]);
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

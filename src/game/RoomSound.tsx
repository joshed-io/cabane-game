import { useState } from 'react';
import { sounds } from '../../shared/sounds.mjs';
import { roomAt, roomSound } from './audio';
import { useGameContext } from './context';
import { useGame } from './store';

export function RoomSound() {
  const { source, world, layout } = useGameContext();
  const room = roomAt(world, layout, useGame(s => s.zone));
  const [saving, save] = useState(false);
  const [error, fail] = useState(false);
  if (!room) return null;
  const current = roomSound(room);
  const uploaded = current !== 'none' && !Object.hasOwn(sounds, current);
  async function choose(id: string, sound: string) {
    save(true);
    fail(false);
    try {
      await source.write('update_room', { id, sound });
    } catch {
      fail(true);
    } finally {
      save(false);
    }
  }
  return (
    <>
      <label htmlFor="room-sound">Music · {room.name}</label>
      <select id="room-sound" value={current} disabled={saving}
        onChange={e => void choose(room.id, e.currentTarget.value)}>
        {uploaded && <option value={current}>Uploaded MP3</option>}
        {Object.keys(sounds).map(id => <option key={id} value={id}>{id}</option>)}
        <option value="none">none</option>
      </select>
      <small className="muted">{uploaded ? 'Changing this replaces the assigned MP3.' : sounds[current] ?? 'Silence'}</small>
      {error && <span role="alert">Couldn’t change the music. Try again.</span>}
    </>
  );
}

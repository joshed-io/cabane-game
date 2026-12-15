import { it, expect, vi } from 'vitest';
import { sampleWorld } from './samples';
import { project } from './schema';
import { buildLayout, carryOver, zoneAt } from './layout';
import { follow } from './live';
import { kinds } from '../../shared/kinds.mjs';
it('builds every kind and a stress world with 300 independently placed objects', () => {
  const lib = sampleWorld('library');
  expect(new Set(lib.things.map((t) => t.kind))).toEqual(new Set(Object.keys(kinds)));
  const l = buildLayout(project(lib));
  expect(l.plans).toHaveLength(Object.keys(kinds).length);
  expect(buildLayout(project(sampleWorld('stress'))).placements).toHaveLength(300);
});
it('uses the stored dimensions and metres from the door on both sides of the hall', () => {
  const s = sampleWorld('demo');
  s.rooms[2]!.width = 7;
  s.rooms[2]!.depth = 6;
  for (const t of s.things) {
    if (t.kind === 'board' || t.kind === 'painting') Object.assign(t.place, { x: 2.1, y: 2.2, surface: 'back', size: 1.3 });
    if (t.kind === 'jar') Object.assign(t.place, { x: 1.25, y: 4, turn: 1 });
  }
  const l = buildLayout(project(s));
  const [n, b] = l.plans;
  expect([n!.w, n!.d]).toEqual([7, 6]);
  const get = (k: string) => l.placements.find((p) => p.widget.type === k)!;
  expect(get('board')).toMatchObject({ x: n!.x0 * 2 + 2.1, y: 2.2, z: n!.z0 * 2 + 0.03 });
  expect(get('painting').x).toBeCloseTo((b!.x0 + b!.w) * 2 - 2.1);
  expect(get('painting').rotY).toBe(Math.PI);
  expect(get('jar')).toMatchObject({ x: n!.x0 * 2 + 1.25, z: (n!.z0 + n!.d) * 2 - 4, rotY: -Math.PI / 2 });
  s.rooms.splice(2, 0, { ...s.rooms[2]!, id: 'new' });
  const next = buildLayout(project(s));
  const at = carryOver(l, next, n!.entry)!;
  expect(zoneAt(next, at.x, at.z)).toBe(2);
});
it('reads only affected ids, keeps other references and removes deleted things', async () => {
  const s = sampleWorld('demo');
  const [a, b, c] = s.things;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ events: [{ thing: a!.id }, { thing: b!.id }], next: 2 }))
    .mockResolvedValueOnce(Response.json([{ ...a, title: 'Fresh' }]));
  vi.stubGlobal('fetch', fetch);
  try {
    const next = await follow(s);
    expect(next.seq).toBe(2);
    expect(next.things[0]?.title).toBe('Fresh');
    expect(next.things[1]).toBe(c);
    expect(JSON.parse(fetch.mock.calls[1]![1].body).ids).toEqual([a!.id, b!.id]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('projects date fields before legacy prefixes and keeps notices distinct from tasks',async()=>{
  const {asWidget}=await import('./schema');
  const t=sampleWorld('library').things.find(t=>t.kind==='timeline')!;
  const items=[
    {id:'a',text:'2027-03-10. Event',detail:'2027-01-10. Orsay',date:'2027-05-01',done:false},
    {id:'b',text:'2027-03-10. Event',detail:'2027-01-10. Orsay'},
    {id:'c',text:'2027-03-10, Event',detail:'Other'},
  ];
  expect(asWidget({...t,content:{items}},'test')).toMatchObject({
    dates:[{date:'2027-05-01'},{date:'2027-01-10'},{date:'2027-03-10',text:"Event"}],
    pins:[{kind:'todo'},{kind:'notice'},{kind:'notice'}]
  });
});

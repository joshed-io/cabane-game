import { soundFile } from '../shared/sounds.mjs';
import { kinds } from '../shared/kinds.mjs';
// Play the local build in short, replayable steps. See README for the command vocabulary.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { localGame, starter } from './local-game.mjs';

const [mode = 'demo', ...steps] = process.argv.slice(2);
assert(['demo', 'library', 'stress', 'saved'].includes(mode), 'Choose demo, library, stress or saved');
await localGame(async (browser, origin) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  const loops = new Map();
  page.on('request', r => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/sounds/') && !['/sounds/lift.mp3','/sounds/set-down.mp3'].includes(path)) loops.set(path, (loops.get(path) ?? 0) + 1);
  });
  let refusing = false;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (refusing && msg.text().includes('409 (Conflict)')) { refusing = false; return; } if (msg.type() === 'error') errors.push(msg.text()); });
  const account = mode === 'saved' ? await starter(page, origin) : null;
  const query = account ? 'world=' + account.world : mode;
  await page.goto(origin + '/?' + query + '&pixels=retro&steady');
  const ready = () => page.waitForFunction(() => window.__wc?.scene() && window.__wc.widgets().length);
  await ready();
  let piece, dateId, savedItems, clipId, notice, dir, count = 0, uploaded;
  const starts = new Map();
  const fixtures = new Map();
  const waitPhoto = id => page.waitForFunction(id => {
    let found = false;
    window.__wc.scene().traverse(node => {
      if (node.userData.widgetId === id && node.getObjectByName('card-photo')) found = true;
    });
    return found;
  }, id);
  async function observe(action) {
    // Let input and the next camera update reach the canvas before sampling.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const state = await page.evaluate(() => {
      if (!window.__wc) return { menu: !!document.querySelector('a[href^="?world="]') };
      const { player: { x, z, yaw, pitch }, zone, target, open, mapOpen, catalogue, hand } = window.__wc.state();
      return { showroom: window.__wc.state().showroom, audio: window.__wc.audio(), pose: [x, z, yaw, pitch].map(n => +n.toFixed(3)), zone, target, open, mapOpen, catalogue,
        aimed: document.querySelector('.crosshair')?.dataset.on, carrying: !!hand, issue: window.__wc.state().issue, reason: hand && window.__wc.state().reason, locked: !!document.pointerLockElement, dialog: document.querySelector('dialog[open]')?.innerText.slice(0, 120) };
    });
    console.log(action, JSON.stringify(state));
    assert.deepEqual(errors, []);
    return state;
  }
  async function act(step) {
    const [cmd, value, amount] = step.split(':');
    switch (cmd) {
      case 'exhibit': {
        assert.equal(mode, 'library');
        const id = amount === 'typical' ? 'thing-' + (Object.keys(kinds).indexOf(value) + 3) : value + '-' + amount;
        const distance = ['calendar', 'timer', 'tray', 'documents', 'jar', 'frame', 'photobook', 'book', 'diary', 'answerphone'].includes(
          value,
        )
          ? 0.86
          : 1.9;
        // Entering a cold room mounts the target before its precise aim point exists.
        await page.waitForFunction(([id, d]) => window.__wc.face(id, d) && window.__wc.state().target === id, [id, distance]);
        if (value === 'card' && amount !== 'empty') await waitPhoto(id);
        break;
      }
      case 'cards': {
        assert(account);
        const { url, picture } = await account.mcp('start_upload');
        const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' },
          body: readFileSync('public/demo/images/berries.jpg') });
        assert.equal(result.status, 201);
        const address = 'https://photos.example.invalid/walnuts.jpg';
        await page.route(address, route => route.fulfill({ path: 'public/demo/images/walnuts.jpg',
          headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'image/jpeg' }));
        const place = x => ({ room: 'study', surface: 'back', x, y: 1.5 });
        const text = '**20 minutes**\n\n## Ingredients\n- Flour\n- Milk';
        await account.mcp('upsert_things', { things: [
          { ref: 'upload', kind: 'card', title: 'Berry pancakes', place: place(5), content: { picture, text, link: 'https://example.org/' } },
          { ref: 'url', kind: 'card', title: 'Walnut pancakes', place: place(6.5), content: { url: address, text } },
          { ref: 'sign', kind: 'sign', title: 'Kitchen', place: place(2.4), content: { picture, text: 'Breakfast at eight' } },
          { ref: 'art', kind: 'painting', title: 'Breakfast', place: { ...place(4), surface: 'left' }, content: { pictures: [{ picture }] } },
        ] });
        for (const t of (await account.mcp('get_world')).things) if (t.ref) fixtures.set(t.ref, t.id);
        await page.waitForFunction(id => window.__wc.widgets().includes(id), fixtures.get('upload'));
        break;
      }
      case 'see': {
        const id = fixtures.get(value);
        assert(id);
        await page.waitForFunction(id => window.__wc.face(id, 1.8) && window.__wc.state().target === id, id);
        if (value === 'url' || value === 'upload') await waitPhoto(id);
        break;
      }
      case 'editcard': {
        const id = await page.evaluate(() => window.__wc.state().open);
        assert([fixtures.get('upload'), fixtures.get('url')].includes(id));
        const { content } = await account.mcp('get_thing', { id });
        await page.waitForFunction(() => document.querySelector('.words-photo')?.naturalWidth > 0);
        assert.equal(await page.evaluate(() => document.activeElement.tagName), 'DIALOG');
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        const text = 'Serve **warm**', link = 'https://example.org/recipe';
        await page.locator('.editor textarea').fill(text);
        await page.locator('.editor input[type=url]').fill(link);
        await page.getByRole('button', { name: 'Save text' }).click();
        await page.getByText('warm', { exact: true }).waitFor();
        assert.deepEqual((await account.mcp('get_thing', { id })).content, { ...content, text, link });
        break;
      }
      case 'dates': {
        assert(account);
        const kind=value;
        const items=['Musée du quai','Salon des artistes','Visite du jardin','Exposition de paysages','Sur la rivière'].map((text,i)=>{
          const day=new Date();
          day.setDate(day.getDate()+[26,1,-2,8,14][i]);
          return {id:String(i),text,date:day.toISOString().slice(0,10)};
        });
        if(!dateId){
          await assert.rejects(account.mcp('create_thing',{kind:'timeline',content:{items:[{id:'orsay',text:'Closing'}]}}),e=>{
            console.log(e.message);
            return /timeline entry orsay needs a valid date/.test(e.message);
          });
          ({id:dateId}=await account.mcp('create_thing',{kind,title:'Closing soon at the museum and in the garden',place:{room:'study',surface:'back',x:4,y:1.5},content:{items}}));
          savedItems=items;
        }else{
          const desk=kind==='calendar';
          const place=desk?{room:'study',surface:'floor',x:4,y:4}:{room:'study',surface:'back',x:4,y:1.5};
          const before=await account.mcp('get_thing',{id:dateId});
          await account.mcp('update_thing',{id:dateId,kind,...(desk!==(before.kind==='calendar')?{place}:{})});
        }
        assert.deepEqual((await account.mcp('get_thing',{id:dateId})).content.items,savedItems);
        await page.waitForFunction(([id,k])=>window.__wc.writing(id)?.kind===k,[dateId,kind]);
        await page.evaluate(([id,d])=>window.__wc.face(id,d),[dateId,kind==='calendar'?.85:1.8]);
        break;
      }
      case 'sign': {
        // sign:repeat opens its words with its own title, sign:apart doesn't.
        assert(account && ['repeat','apart'].includes(value));
        const text=(value==='repeat'?'The kitchen\n':'')+'food and health\n\nA door for now.';
        const {id}=await account.mcp('create_thing',{kind:'sign',title:'The kitchen',place:{room:'study',surface:value==='repeat'?'right':'front'},content:{text}});
        await page.waitForFunction(id=>window.__wc.face(id,1.9),id);
        break;
      }
      case 'clipboard': {
        assert(account);
        const items=['Pack a picnic','Find a trail','Lace up shoes','Fill the bottles','Sketch a map','Take a photo'].map((text,i)=>({text,id:String(i),done:i===1||i===2,detail:'Before the walk.'}));
        ({id:clipId}=await account.mcp('create_thing',{kind:'checklist',title:'Before the walk',place:{room:'study',surface:'left',x:4,y:1.5},content:{items}}));
        await page.waitForFunction(id=>window.__wc.face(id,1.9),clipId);
        break;
      }
      case 'tick': {
        assert(account && clipId);
        const box=page.getByRole('checkbox').first();
        await box.click();
        await page.waitForFunction(()=>document.querySelector('.item input')?.checked);
        assert.equal((await account.mcp('get_thing',{id:clipId})).content.items[0].done,true);
        break;
      }
      case 'piece': {
        assert(account);
        const deck = value === 'flashcards';
        const cards = Array.from({ length: 20 }, (_, i) => ({ id: String(i), front: 'Question ' + (i + 1), back: 'Answer ' + (i + 1) }));
        const items = ['First paper', 'Second paper', 'Third paper'].map((text, i) => ({ id: String(i), text }));
        const fixtures = {
          flashcards: { title: 'Revision', content: { prompt: 'Say the answer aloud', cards } },
          jar: { title: 'Walks', content: { label: 'Walks', value: 7, max: 12, unit: 'km' } },
          timer: { title: 'Quiet time' },
          tray: { title: 'Inbox', content: { items } },
        };
        assert(fixtures[value]);
        const data = deck && amount ? JSON.parse(readFileSync(0, 'utf8'))[Number(amount)] : fixtures[value];
        const { id, seq } = await account.mcp('create_thing', {
          kind: value,
          title: data.title,
          content: data.content,
          place: { room: 'study', surface: 'floor', x: 2 + Object.keys(fixtures).indexOf(value) * 1.5, y: 4 },
        });
        piece = { id, seq, content: data.content };
        if (value === 'tray') clipId = id;
        await page.waitForFunction(([id, d]) => window.__wc.face(id, d) && window.__wc.state().target === id, [id, deck ? 1.35 : 0.86]);
        break;
      }
      case 'card-keys': {
        const deck = page.locator('.deck');
        const status = deck.locator('small').first();
        const count = piece.content.cards.length;
        await deck.locator('article p').first().click();
        await page.keyboard.press('Space');
        assert.equal(await status.innerText(), '1 of ' + count + ' · Back');
        await page.keyboard.press('ArrowRight');
        assert.equal(await status.innerText(), '2 of ' + count + ' · Front');
        await deck.locator('article').click();
        await page.keyboard.press('ArrowLeft');
        assert.equal(await status.innerText(), '1 of ' + count + ' · Front');
        await page.keyboard.press('Tab');
        assert(await deck.getByRole('button', {name:'Next'}).evaluate(el => el === document.activeElement));
        await page.keyboard.press('Space');
        assert.equal(await status.innerText(), '1 of ' + count + ' · Back');
        await page.keyboard.press('Space');
        await page.getByRole('button', {name:'Answer deck prompt'}).click();
        await page.keyboard.type('two words');
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('textarea').inputValue(), 'two words');
        assert.equal(await status.innerText(), '1 of ' + count + ' · Front');
        await page.keyboard.press('Escape');
        break;
      }
      case 'plus-three': {
        const plus = page.getByRole('button', { name: '+1', exact: true });
        await page.keyboard.press('Tab');
        for (let i = 0; i < 3; i++) {
          assert(await plus.evaluate(el => el === document.activeElement), 'Lost focus on +1');
          await page.keyboard.press('Space');
        }
        const expected = piece.content.value + 3;
        await page.waitForFunction(n => document.querySelector('input[type=number]')?.valueAsNumber === n, expected);
        assert(await plus.evaluate(el => el === document.activeElement));
        const { events } = await account.mcp('list_events', { after: piece.seq });
        assert.deepEqual(events.map(e => [e.type, e.actor]), Array(3).fill(['thing.content', 'player']));
        assert.equal((await account.mcp('get_thing', {id:piece.id})).content.value, expected);
        break;
      }
      case 'tray-ends': {
        for (const [name, position] of [['Next', '3 of 3'], ['Previous', '1 of 3']]) {
          const button = page.getByRole('button', { name, exact: true });
          await button.click();
          await page.keyboard.press('Space');
          assert(await button.evaluate(el => el === document.activeElement), 'Lost focus on ' + name);
          await page.keyboard.press('Space');
          assert.equal(await page.locator('.row [aria-live]').innerText(), position);
        }
        break;
      }
      case 'revise': {
        const cards = piece.content.cards;
        const deck = page.locator('.deck');
        for (let i = 0; i < cards.length; i++) {
          for (const side of ['Front', 'Back']) {
            assert.equal(await deck.locator('small').first().innerText(), i + 1 + ' of ' + cards.length + ' · ' + side);
            assert((await deck.locator('article').innerText()).trim().length);
            if (side === 'Front') await page.keyboard.press('Space');
          }
          if (i < cards.length - 1) await page.keyboard.press('ArrowRight');
        }
        console.log('Turned', cards.length, 'cards');
        break;
      }
      case 'set': {
        await page.getByRole('spinbutton').fill(value);
        await page.getByRole('button', { name: 'Set', exact: true }).click();
        await page.waitForFunction(() => !document.querySelector('input[type=number]')?.readOnly);
        break;
      }
      case 'verify': {
        const { id, seq } = piece;
        const { content } = await account.mcp('get_thing', { id });
        assert.equal(content[value], Number(amount));
        const { events } = await account.mcp('list_events', { after: seq });
        assert.deepEqual(
          events.map((e) => [e.type, e.actor]),
          [['thing.content', 'player']],
        );
        console.log(value, content[value], events);
        break;
      }
      case 'materials':
        await page.waitForFunction(() => window.__wc.state().showroom === 'ready', null, { timeout: 60000 });
        break;
      case 'approach':
      case 'walk':
      case 'turn': {
        const distance = cmd === 'approach' ? 0 : Number(amount);
        assert(cmd === 'approach' || (distance > 0 && Number.isFinite(distance)));
        const start = await page.evaluate(() => window.__wc.state().player);
        await page.keyboard.down(value);
        try {
          await page.waitForFunction(({ start, distance, cmd }) => {
            const { player: p, target } = window.__wc.state();
            if (cmd === 'approach') return !!target;
            return (cmd === 'turn' ? Math.abs(p.yaw - start.yaw) : Math.hypot(p.x - start.x, p.z - start.z)) >= distance;
          }, { start, distance, cmd }, { timeout: 8000 });
        } finally {
          await page.keyboard.up(value);
        }
        break;
      }
      case 'stand': {
        const pose = step.split(':').slice(1).map(Number);
        assert(pose.length === 4 && pose.every(Number.isFinite));
        await page.evaluate(p => window.__wc.stand(...p), pose);
        break;
      }
      case 'refuse':
        assert(account);
        refusing = true;
        await page.route('**/ops/create_thing', route => route.fulfill({ status: 409, json: { error: 'Place taken' } }), { times: 1 });
        break;
      case 'notice': {
        assert(account);
        const place = { room: 'study', surface: 'back', x: 4, y: 1.5 };
        const paragraph = 'Build a city together. Leave space for a garden and a quiet path to the lake. Put the blocks back on the shelves before you go.';
        const texts = {
          short: 'Welcome to play',
          room: '# The playroom\n*Make something together*\n\nBuild a **city** with a garden.\n- Share the blocks\n- Keep a path clear',
          long: Array(5).fill(paragraph).join('\n\n'),
        };
        const text = texts[value] ?? texts.room;
        const setup = !notice;
        if (!notice) ({ id: notice } = await account.mcp('create_thing', { kind: 'sign', place, content: { text } }));
        else await account.mcp('set_content', { id: notice, content: { text } });
        if (value === 'near') {
          await account.mcp('set_content', { id: notice, content: { text: texts.short } });
          await account.mcp('create_thing', { kind: 'clock', place: { ...place, x: 5.5 } });
          await account.mcp('set_content', { id: notice, content: { text } });
        }
        if (value === 'edge') await account.mcp('move_thing', { id: notice, place: { ...place, x: 0.8 } });
        const width = { short: 1.4, room: 2.6, long: 3.2, near: 2, edge: 1.4 }[value];
        assert(width);
        await page.waitForFunction(([id, text, width]) => {
          const face = window.__wc.writing(id);
          return face?.text === text && face.footprint[0] === width;
        }, [notice, text, width], { timeout: 30000 }).catch(async error => {
          console.log(await page.evaluate(id => window.__wc.writing(id), notice), errors);
          throw error;
        });
        if (setup || value === 'edge') await page.evaluate(id => window.__wc.face(id, 3), notice);
        console.log('Notice', value, width);
        break;
      }
      case 'extend':
        assert(account);
        await account.mcp('create_room', { name: 'Extension', width: 7 });
        break;
      case 'places': {
        assert(account);
        const { things } = await account.mcp('get_world');
        await page.waitForFunction(ids => ids.every(id => window.__wc.widgets().includes(id)), things.map(t => t.id));
        console.log('Placed', JSON.stringify(things.map(t => [t.kind, t.place])));
        break;
      }
      case 'goto':
      case 'face':
        assert(await page.evaluate(([cmd, id]) => window.__wc[cmd](id), [cmd, value]), 'Unknown destination');
        break;
      case 'list':
        console.log(await page.evaluate(() => [window.__wc.rooms(), window.__wc.widgets()]));
        break;
      case 'shot':
        mkdirSync('shots', { recursive: true });
        dir ??= mkdtempSync('shots/play-');
        console.log(await saveFrame());
        break;
      case 'door':
        await page.evaluate(id => {
          const wc = window.__wc;
          if (id === 'yard') {
            const { cx, cz } = wc.yard().door;
            wc.stand(cx * 2 + 3, cz * 2 + 1, Math.PI / 2, 0);
          } else {
            if (!wc.goto(id)) throw Error('Unknown doorway');
            const { x, z, yaw } = wc.state().player;
            wc.stand(x, z + Math.cos(yaw) * 4, yaw, 0);
          }
        }, value);
        break;
      case 'resolved': {
        const audio = await page.evaluate(() => window.__wc.audio());
        assert.equal(audio.current, value);
        assert.equal(audio.tracks.filter(t => t.id === value).length, 1);
        assert.equal(loops.get('/sounds/' + soundFile(value) + '.mp3'), 1);
        if (await page.locator('#room-sound').count()) assert.equal(await page.inputValue('#room-sound'), value);
        break;
      }
      case 'prefetch':
        console.log([...loops]);
        assert(loops.size > 0 && loops.size <= 3);
        break;
      case 'music':
        assert(account);
        await account.mcp('update_room', { id: value, sound: amount });
        break;
      case 'bad-music':
        assert(account);
        await assert.rejects(account.mcp('update_room', { id: 'study', sound: value }), error => {
          console.log(error.message);
          return /keys .*harp .*none/.test(error.message);
        });
        break;
      case 'choose-music': {
        const before = account && await account.mcp('get_world');
        await page.locator('#room-sound').selectOption(value);
        await page.waitForFunction(id => window.__wc.audio()?.current === id, value);
        if (account) {
          const { events } = await account.mcp('list_events', { after: before.seq });
          assert.deepEqual(events.map(e => [e.actor, e.type, e.fields]), [['player', 'room.updated', ['sound']]]);
          const { rooms } = await account.mcp('get_world');
          assert.equal(rooms.find(r => r.id === events[0].room).sound, value);
          console.log(events);
        }
        break;
      }
      case 'mp3': {
        assert(account);
        const { sound, url } = await account.mcp('start_upload', { type: 'sound' });
        const body = readFileSync('public/sounds/yard.mp3').subarray(0, 96000);
        const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'audio/mpeg' }, body });
        assert.equal(result.status, 201);
        await account.mcp('update_room', { id: 'study', sound, volume: 0.7 });
        uploaded = sound;
        break;
      }
      case 'listen': {
        const id = value === 'upload' ? uploaded : value;
        assert(id);
        await page.waitForFunction(id => {
          const audio = window.__wc.audio();
          return audio?.state === 'running' && audio.current === id &&
            audio.tracks.some(t => t.id === id && t.level > 0.01) &&
            audio.tracks.every(t => t.id === id || t.gain < 0.001);
        }, id);
        const start = await page.evaluate(id => window.__wc.audio().tracks.find(t => t.id === id).started, id);
        if (amount === 'resume') assert.equal(start, starts.get(id));
        starts.set(id, start);
        break;
      }
      case 'volume':
        await page.getByRole('slider').fill(value);
        break;
      case 'master':
        await page.waitForFunction(v => Math.abs(window.__wc.audio()?.master - v) < 0.001, Number(value));
        break;
      case 'painting': {
        assert(account);
        const png = await page.evaluate(() => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#164972';
          ctx.fillRect(0, 0, 300, 150);
          ctx.fillStyle = '#ffd778';
          ctx.beginPath();
          ctx.arc(150, 75, 50, 0, 2 * Math.PI);
          ctx.fill();
          return canvas.toDataURL().split(',')[1];
        });
        const { url, picture } = await account.mcp('start_upload');
        const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: Buffer.from(png, 'base64') });
        assert.equal(result.status, 201);
        const loaded = page.waitForResponse(r => r.url() === url && r.ok());
        const { id } = await account.mcp('create_thing', { kind: 'painting', place: { room: 'study' }, content: { pictures: [{ picture }] } });
        await page.waitForFunction(id => window.__wc.face(id), id);
        await loaded;
        await page.waitForTimeout(600);
        break;
      }
      case 'events':
        assert(account, 'Use saved for events');
        console.log((await account.mcp('list_events')).events.slice(-5));
        break;
      case 'arrange':
        await page.locator('summary.arrange-toggle').click();
        break;
      case 'leave':
        await page.keyboard.press('Escape');
        await page.getByText('Enter world', { exact: true }).first().waitFor();
        break;
      case 'resume':
        assert(account, 'Use saved for resume');
        await page.locator('a[href="?world=' + account.world + '"]').first().evaluate(link => {
          link.href += '&pixels=retro&steady';
          link.click();
        });
        await ready();
        break;
      case 'reload':
        await page.reload();
        await ready();
        break;
      case 'click':
        await page.getByRole('button', { name: step.slice(6), exact: true }).click();
        break;
      case 'type':
        await page.keyboard.insertText(step.slice(5));
        break;
      default:
        await page.keyboard.press(step);
    }
    return observe(step);
  }
  async function saveFrame() {
    const path = dir + '/' + ++count + '.png';
    await page.screenshot({ path, timeout: 60000 });
    return path;
  }

  await observe('start');
  if (!steps.length) {
    assert((await act('q')).locked);
    await act('walk:w:0.6');
    await act('turn:ArrowRight:0.3');
    await act('shot');
    const map = await act('m');
    assert(map.mapOpen && !map.locked);
    await act('shot');
    const back = await act('m');
    assert(!back.mapOpen && back.locked);
  } else if (steps[0] === '-') {
    const input = createInterface({ input: process.stdin });
    for await (const line of input) {
      if (line === 'quit') break;
      if (line.trim()) await act(line.trim());
    }
  } else {
    for (const step of steps) await act(step);
  }
});

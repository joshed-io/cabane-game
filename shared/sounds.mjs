// CC0 credits and reproduction notes in public/sounds/README.md.
export const sounds = {
  keys: 'Soft electric keys playing slow, open chords',
  piano: 'Afternoon, a solo piano recording',
  birds: 'Two whistling birds with silence between calls',
  harp: 'Plucked strings in rising and falling runs',
  bells: 'Spaced chimes with long decays',
  marimba: 'A lightly syncopated wooden mallet pattern',
  strings: 'Low strings swelling in overlapping chords',
  flute: 'A single high melody in short phrases',
};
export const soundChoices = Object.entries(sounds).map(([id, description]) => id + ' — ' + description).join('; ')
  + '; none — silence, or an uploaded sound id from this world';

// Keep old snapshots, clients and public MP3 URLs working. Resolve before
// looking up a voice so the same sound never competes with its alias.
const aliases = { room: 'keys', hall: 'piano', yard: 'birds' };
export const resolveSound = id => Object.hasOwn(aliases, id) ? aliases[id] : id;
export const soundFile = name => Object.keys(aliases).find(id => aliases[id] === name) ?? name;

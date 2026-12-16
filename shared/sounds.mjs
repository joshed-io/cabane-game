// CC0 credits and reproduction notes in public/sounds/README.md.
export const sounds = {
  room: 'Soft electric keys playing slow, open chords',
  hall: 'Afternoon, a solo piano recording',
  yard: 'Two whistling birds with silence between calls',
  harp: 'Plucked strings in rising and falling runs',
  bells: 'Spaced chimes with long decays',
  marimba: 'A lightly syncopated wooden mallet pattern',
  strings: 'Low strings swelling in overlapping chords',
  flute: 'A single high melody in short phrases',
};
export const soundChoices = Object.entries(sounds).map(([id, description]) => id + ' — ' + description).join('; ')
  + '; none — silence, or an uploaded sound id from this world';

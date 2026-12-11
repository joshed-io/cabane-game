// Writes public/demo/workspace.json: the made-up workspace behind the demo cabin.
// It's authored here, as JavaScript, so the long texts stay readable.
import { readdirSync, writeFileSync } from 'node:fs';

const iso = (daysAgo, h = 9) => new Date(Date.UTC(2026, 0, 20 - daysAgo, h, 15)).toISOString();
const msg = (id, author, role, daysAgo, body, h = 9) => ({ id, role, kind: 'message', createdAt: iso(daysAgo, h), author, body });

const images = Object.fromEntries(
  readdirSync('public/demo/images')
    .filter((f) => f.endsWith('.svg'))
    .map((f) => [`/pictures/${f}`, `/demo/images/${f}`]),
);

const data = {
  workspace: { id: 'demo', name: 'Demo cabin' },
  files: {
    // The level: what hangs in the hall, then every room, in order. Three have a file of their own; three are written here.
    '/game/world.json': {
      version: 2,
      name: 'Demo cabin',
      hall: {
        widgets: [
          {
            type: 'board',
            title: "Don't miss",
            results: '/game/ticked.csv',
            pins: [
              { kind: 'todo', text: 'Answer Sage about the shelf', detail: 'Oak or pine? The question is in the mailbox across the hall.', urgent: true },
              { kind: 'todo', text: 'Mock test before Friday', detail: 'Forty questions, timed. The plinth in the **Study** has three to warm up on.', colour: 'pink' },
              { text: 'Six books chosen for the summer', detail: 'The shortlist is in the **Reading room**, on the table.', colour: 'green' },
              { kind: 'photo', image: '/pictures/lake-at-dawn.svg', text: 'Lake at dawn' },
              { kind: 'todo', text: 'Verbs of movement', done: true, colour: 'blue' },
              'Twelve days in a row in the Study',
            ],
          },
          { type: 'mailbox', id: 'mailbox' },
          { type: 'sign', id: 'motto', look: 'banner', text: 'Everything here was written by the workspace' },
        ],
      },
      rooms: [
        { file: '/rooms/reading/game.json' },
        { file: '/rooms/study/game.json', name: 'Study' },
        { file: '/rooms/workshop/game.json', name: 'Workshop' },
        { file: '/game/gallery.json' },
        {
          id: 'office',
          name: 'Office',
          // A preset, with two parts of it changed.
          style: { base: 'parlour', wall: 'panels', wallColour: '#5b4636', floor: 'carpet', floorColour: '#2f4a44', light: 'bright' },
          decor: ['window', { type: 'plant', place: 'back' }, 'lamp', { type: 'rug', colour: '#7a2f35' }],
          widgets: [
            { type: 'chart', title: 'Pages read', unit: 'pages', goal: 40, size: 'large', points: [{ label: 'Mon', value: 12 }, { label: 'Tue', value: 30 }, { label: 'Wed', value: 22 }, { label: 'Thu', value: 41 }, { label: 'Fri', value: 35 }, { label: 'Sat', value: 52 }, { label: 'Sun', value: 46 }], detail: 'The goal is **40 pages a day**. Thursday was the first day over it.' },
            { type: 'chart', title: 'Shelf budget', unit: '€', draw: 'bars', place: 'left', values: [20, 45, 45, 80, 110], labels: ['wood', 'screws', 'oil', 'brackets', 'total'] },
            { type: 'documents', title: 'Papers', folder: '/papers', place: 'centre' },
            { type: 'painting', image: '/pictures/pine-ridge.svg', title: 'Pine ridge', place: 'right' },
            { type: 'sign', id: 'open', look: 'neon', place: 'front', text: 'Open late', detail: 'A sign is words on a wall: a **plaque**, a **banner**, a **chalk** slate or a **neon**. This part is only read here, in the panel.' },
            { type: 'note', title: 'About the office', place: 'right', text: 'Everything about this room is written in the level file: its panelled walls and carpet, the window, the plant, the lamp and the rug, and where each widget asked to be.\n\nThe game chose the exact spots.' },
          ],
        },
        {
          id: 'cellar',
          name: 'Cellar',
          style: { base: 'stone', light: 'dim' },
          widgets: [
            { type: 'note', title: 'About the cellar', text: 'This room is written **inline** in the level file. It belongs to no Cabane room.\n\nThe crate beside you is a widget whose `type` the game has never heard of. It still gets a place, and opening it shows what the file said.' },
            { type: 'jukebox', label: 'Jukebox', tracks: ['One', 'Two'] },
            { type: 'sign', id: 'mind', look: 'chalk', place: 'left', text: 'Mind your head\nLow beams' },
          ],
        },
      ],
      // The yard: the front door at the west end of the hall opens onto a porch, a path and a gate.
      outside: {
        style: { ground: 'grass', path: 'gravel', fence: 'picket', roof: 'shingles' },
        sky: 'clock',
        // What's outside is placed like what's in a room: in order, each where it asks if it can be.
        widgets: [
          { type: 'sign', id: 'gate-sign', look: 'plaque', text: 'Demo cabin', place: 'gate', detail: 'A sign by the gate, on a stand the game put there. Everything out here is written under `outside` in the level.' },
          { type: 'note', id: 'porch-note', title: 'The yard', place: 'porch', text: 'Out here is the level\'s `outside`: the porch, the path, the gate, the fence and the sky are the game\'s; the sign, this note, the list, the chart, the painting and the quiz are the level\'s, and so are the trees, the hedges, the flowers and the rock.\n\nFrom out here, a room\'s window is lit when something in it needs you, and the lantern by the door when anything inside does.' },
          { type: 'list', id: 'garden-jobs', title: 'Garden jobs', place: 'path', attention: 'The bulbs go in this week', items: ['Plant the bulbs', { text: 'Mend the gate', done: true }, 'Rake the leaves', 'Oil the bench'] },
          { type: 'chart', id: 'rain', title: 'Rain this week', unit: 'mm', draw: 'bars', place: 'path', points: [{ label: 'Mon', value: 4 }, { label: 'Tue', value: 0 }, { label: 'Wed', value: 12 }, { label: 'Thu', value: 7 }, { label: 'Fri', value: 1 }] },
          { type: 'painting', id: 'view', image: '/pictures/lake-at-dawn.svg', title: 'The lake, from the back', place: 'back' },
          { type: 'quiz', id: 'trees', title: 'Name that tree', place: 'left', questions: [{ prompt: 'Which tree keeps its needles all winter?', options: ['The pine', 'The larch', 'The oak'], answer: 0, explain: 'The larch is a conifer that drops its needles in autumn.' }] },
        ],
        decor: ['tree', 'tree', { type: 'tree', place: 'left' }, { type: 'tree', place: 'back' }, { type: 'tree', place: 'right' }, { type: 'hedge', place: 'front' }, { type: 'hedge', place: 'front' }, { type: 'hedge', place: 'right' }, { type: 'flowers', place: 'front' }, { type: 'flowers', place: 'front', colour: '#f2c84b' }, { type: 'flowers', place: 'path' }, 'rock', { type: 'bench', place: 'front' }, { type: 'plant', place: 'porch' }, { type: 'plant', place: 'porch' }],
      },
    },
    '/game/gallery.json': {
      id: 'gallery',
      name: 'Gallery',
      kind: 'gallery',
      widgets: [
        { type: 'note', title: 'The gallery', place: 'front', text: 'Every image in the folder `/pictures` hangs here. Add a file to the folder and a painting appears; nobody edits a list.\n\nThe room is of the kind `gallery`: long and shallow, with benches.' },
        { type: 'gallery', folder: '/pictures' },
      ],
    },
    '/game/ticked.csv': 'date,widget,item,result\n',
    '/papers/cutting-list.md': '# Cutting list\n\n| Part | Length | Count |\n| --- | --- | --- |\n| Side | 90 cm | 2 |\n| Shelf | 76 cm | 3 |\n| Back rail | 76 cm | 1 |\n\nCut the sides first.',
    '/papers/summer-books.md': '# Books for the summer\n\n1. The long novel, part two\n2. A history of maps\n3. Poems, the short ones\n4. A cookbook, to read not to cook from\n5. The atlas, again\n6. Something chosen on the day',
    '/papers/letter-to-the-carpenter.md': '# Letter to the carpenter\n\nThank you for the offcuts. The shelf is going up in the hall this month, oak if the budget holds.',

    '/rooms/reading/ABOUT.md': '# Reading room\n\nWhat the household is reading, and what it thought of it.\n\nThis note is a file, `/rooms/reading/ABOUT.md`, which the room\'s own file hangs on the wall. Nothing is in a room unless a level puts it there: this note, a chalkboard showing one conversation, and an easel standing for a page.',
    '/rooms/reading/game.json': {
      name: 'Reading room',
      style: 'cabin',
      decor: ['window', 'lamp'],
      widgets: [
        { type: 'note', id: 'about', title: 'Reading room', file: '/rooms/reading/ABOUT.md' },
        { type: 'chalkboard', id: 'novel', label: 'The long novel', conversation: 'conv-reading-1' },
        { type: 'easel', id: 'page', title: 'The reading list, as a page', path: '/rooms/reading/index.html' },
        { type: 'painting', id: 'atlas', image: '/pictures/pine-ridge.svg', title: 'From the atlas', attention: 'Hung this week: say if it stays' },
      ],
    },
    '/rooms/reading/index.html': '<!doctype html><title>Reading room</title>',


    '/rooms/study/game.json': {
      kind: 'study',
      decor: [{ type: 'plant', place: 'front' }],
      widgets: [
        {
          type: 'flashcards',
          title: "Today's words",
          results: '/rooms/study/reviews.csv',
          cards: [
            { front: 'la cabane', back: 'the cabin, the hut', hint: 'Where you are standing.' },
            { front: 'le tableau noir', back: 'the blackboard' },
            { front: 'la boîte aux lettres', back: 'the mailbox' },
            { front: 'se promener', back: 'to go for a walk' },
            { front: 'le couloir', back: 'the corridor, the hall' },
            { front: 'accrocher', back: 'to hang (something) up' },
          ],
        },
        {
          type: 'quiz',
          title: 'Highway code',
          results: '/rooms/study/reviews.csv',
          questions: [
            { prompt: 'A triangular sign with a red border means…', options: ['An obligation', 'A danger ahead', 'A prohibition', 'A direction'], answer: 1, explain: 'Triangles warn. Round signs with a red border prohibit, and round blue signs oblige.' },
            { prompt: 'In a built-up area, with no sign saying otherwise, the speed limit is…', options: ['30 km/h', '50 km/h', '70 km/h'], answer: 1, explain: '50 km/h, unless a sign sets a zone at 30.' },
            { prompt: 'At a junction with no sign and no markings, who goes first?', options: ['The vehicle on the wider road', 'The vehicle coming from the right', 'The vehicle going fastest'], answer: 1, explain: 'Priority to the right.' },
          ],
        },
        { type: 'gauge', label: 'Streak', place: 'left', value: 12, max: 30, unit: 'days', detail: 'Twelve days in a row. The best so far is **19**.' },
        { type: 'list', title: 'This week', attention: 'The mock test is this week', items: [{ text: 'Verbs of movement', done: true }, { text: 'Signs: priorities', done: true }, 'Listening: a radio programme', { text: 'Mock test', detail: 'Forty questions, timed.' }] },
        { type: 'sign', id: 'daily', place: 'front', text: 'Un peu chaque jour' },
      ],
    },
    '/rooms/study/reviews.csv': 'date,widget,item,result\n',

    '/rooms/workshop/game.json': {
      style: 'workshop',
      decor: ['bench', 'lamp'],
      widgets: [
        { type: 'documents', id: 'plans', title: 'Plans for the shelf', files: [{ file: '/papers/cutting-list.md', title: 'Cutting list' }, { file: '/papers/letter-to-the-carpenter.md', title: 'Letter to the carpenter' }] },
        { type: 'chalkboard', id: 'shelf', label: 'A shelf for the hall', conversation: 'conv-workshop-1' },
        { type: 'sign', id: 'measure', look: 'chalk', text: 'Measure twice\ncut once' },
      ],
    },
    // The widget library's book: a long text in chapters.
    '/books/building-the-shelf.md': '# Building the shelf\n\nA short book about one shelf, from the first measurement to the last coat of oil.\n\n## Measuring\n\nThe hall is 92 cm between the door frame and the corner. The shelf is **90 cm**, so it clears the frame with a finger to spare.\n\nMeasure twice: once at the floor, once at head height. Old walls lean.\n\n## Choosing the wood\n\nOak lasts and costs more. Pine is light, cheap and dents. The carpenter\'s offcuts are oak, which settles it if the budget holds.\n\n## Cutting\n\nCut the sides first, then the three shelves, then the back rail. Label every piece in pencil on the face that will not show.\n\n## Joining\n\nHousing joints for the shelves, glued and clamped overnight. The back rail is screwed, so the shelf can come apart if it ever moves.\n\n## Oil\n\nThree thin coats, a day apart. Rub down between coats with the finest paper. The last coat is the one that shows.',
    // What widgets are pointed at with `from`: a Markdown list a checklist ticks and a pin points into, a notebook's file of dated lines, and a table.
    '/lists/shed-jobs.md': '# The shed\n\nWhat is left before the rain.\n\n## Roof\n\n- [x] Order the felt\n- [ ] Strip the old felt\n- [ ] Lay the new felt, **overlapping** by a hand\n\n## Door\n\n- [ ] Oil the door hinges\n- [ ] Plane the edge that sticks\n',
    '/lists/day-book.md': '# Day book\n\n- **2026-01-18 21:10** The offcuts arrived, and they are oak.\n- **2026-01-19 20:45** Cut both sides without a single wrong line.\n',
    '/lists/sunday.md': '# Sunday\n\n- [ ] The lake\n- [ ] The market\n- [ ] Stay in\n',
    '/lists/pages-read.csv': 'day,pages\nMon,12\nTue,30\nWed,22\nThu,41\nFri,35\n',
    // The widget library's diary: a page a day, named by its date. `{day-1}` is yesterday when the demo is opened.
    '/daybook/{day-1}.md': 'Glued the shelves into their housings and left them clamped.\n\nThe hall smells of oak.',
    '/daybook/{day-3}.md': 'Measured the hall twice. It is **92 cm** at the floor and 91.5 at head height: old walls lean.',
    '/daybook/{day-8}.md': 'The carpenter rang about the offcuts. Collect them on Thursday.',
    // The widget library's photobook: words for the folder's pictures, by file name.
    '/pictures/captions.csv': 'file,title,caption,date\nlake-at-dawn.svg,The lake at dawn,"First light, before anyone was up.",2026-04-12\norchard.svg,The orchard,The trees the year the shelf went up.,2026-05-03\nred-roofs.svg,Red roofs,From the hill above the village.,2026-07-21\n',
  },
  images,
  conversations: [
    { id: 'conv-reading-1', title: 'The long novel', roomSlug: 'reading', updatedAt: iso(1), messageCount: 3, summary: { text: 'Notes on a long novel read over the winter: what worked, what dragged, and whether to read the sequel.' }, lastMessage: { preview: 'Read the sequel, but not straight away.', createdAt: iso(1), author: { handle: 'sage' } } },
    { id: 'conv-reading-2', title: 'Books for the summer', roomSlug: 'reading', updatedAt: iso(4), messageCount: 2, summary: { text: 'A shortlist of six books for the summer, two of them rereads.' }, lastMessage: { preview: 'Six is plenty. I would drop the biography.', createdAt: iso(4), author: { handle: 'sage' } } },
    { id: 'conv-reading-3', title: 'Poems worth learning by heart', roomSlug: 'reading', updatedAt: iso(9), messageCount: 2, summary: null, lastMessage: { preview: 'Start with the short one.', createdAt: iso(9), author: { handle: 'sage' } } },
    { id: 'conv-study-1', title: 'Exercise of the day', roomSlug: 'study', updatedAt: iso(0), messageCount: 2, summary: { text: 'The standing conversation for the daily French exercise.' }, lastMessage: { preview: 'Today: the verbs of movement.', createdAt: iso(0), author: { handle: 'sage' } } },
    { id: 'conv-workshop-1', title: 'A shelf for the hall', roomSlug: 'workshop', updatedAt: iso(2), messageCount: 2, summary: { text: 'Measurements and a cutting list for a shelf in the hall.' }, lastMessage: { preview: 'Cut the sides first.', createdAt: iso(2), author: { handle: 'sage' } } },
  ],
  // A few tasks, for a widget pointed at a board (`{ "tasks": { "board": "SH" } }`) or at one task.
  tasks: [
    { reference: 'SH1', title: 'Collect the offcuts from the carpenter', state: 'done', tags: ['this-week'] },
    { reference: 'SH2', title: 'Buy brackets and oil', state: 'open', tags: ['this-week'] },
    { reference: 'SH3', title: 'Put the shelf up in the hall', state: 'open', tags: ['this-week'] },
    { reference: 'SH4', title: 'Decide what goes on it', state: 'open' },
  ],
  asks: [
    { id: 'ask-1', state: 'open', questions: ['Should the shelf be oak or pine?'], createdAt: iso(0, 8), conversationId: 'conv-workshop-1', conversationTitle: 'A shelf for the hall', messageId: 'm51', asker: { handle: 'sage', name: 'Sage' } },
  ],
  messages: {
    'chat-reading': [
      msg('m1', 'alex', 'user', 3, 'Has anyone seen the book with the green cover?'),
      msg('m2', 'sage', 'agent', 3, 'It is on the **second shelf**, behind the atlas.', 10),
      msg('m3', 'alex', 'user', 1, 'Found it. Thank you!'),
    ],
    'chat-study': [msg('m4', 'sage', 'agent', 0, 'Today: the verbs of movement. The cards are on the lectern.')],
    'chat-workshop': [],
    'conv-reading-1': [
      msg('m10', 'alex', 'user', 2, 'I finished the long novel last night. The middle third dragged.'),
      msg('m11', 'sage', 'agent', 2, 'That is a common view of it. What kept you going?\n\n- the narrator\n- the setting\n- stubbornness', 10),
      msg('m12', 'sage', 'agent', 1, 'Read the sequel, but not straight away.'),
    ],
    'conv-reading-2': [msg('m20', 'alex', 'user', 4, 'Six books for the summer. Too many?'), msg('m21', 'sage', 'agent', 4, 'Six is plenty. I would drop the biography.', 10)],
    'conv-reading-3': [msg('m30', 'alex', 'user', 9, 'Which poem should I learn first?'), msg('m31', 'sage', 'agent', 9, 'Start with the short one.', 10)],
    'conv-study-1': [msg('m40', 'sage', 'agent', 1, 'Yesterday you got five of six.'), msg('m41', 'sage', 'agent', 0, 'Today: the verbs of movement.')],
    'conv-workshop-1': [msg('m50', 'alex', 'user', 2, 'The shelf is 90 cm wide. Where do I start?'), msg('m51', 'sage', 'agent', 2, 'Cut the sides first.', 10)],
  },
};

writeFileSync('public/demo/workspace.json', `${JSON.stringify(data, null, 2)}\n`);
console.log('wrote public/demo/workspace.json');

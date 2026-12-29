// modeDialogConfig.js — per-mode copy + accent/background for the mode dialog. Split out of the
// old animated-canvas module so it carries no rAF/draw code. `bg` is a 2-stop static gradient
// (NOT repeating); `anim` is retained as data only (the animation itself was removed).
export const MODES = {
  bomb: {
    accent: '#FF6B3D', bg: ['#3a1206', '#160503'], anim: 'flame',
    chip: 'SOLO/MULTI', t1: 'WORD', t2: 'BOMB',
    liner: 'BEAT THE BOMB. COMBO OR CHOKE.',
    // Primary CTA reads PLAY, not CREATE: it opens a room you can play solo immediately (and
    // share the code to add friends). A newcomer shouldn't have to decode CREATE-vs-JOIN just to
    // start (audit #4). JOIN (with a code) stays as the secondary action in ModeDialog.
    // C2: PLAY SOLO now leads this dialog, so a second button called just "PLAY" read as the same
    // thing twice. It opens a room you share — say so.
    // Andy oct8: the three actions read SOLO / CREATE ROOM / JOIN — say what each one does.
    create: 'CREATE ROOM',
    lead: 'PLAY VS BOT', // dec26 audit #1: the one-tap round leads (ModeDialog's solo slot)
  },
  blitz: {
    accent: '#3DA8FF', bg: ['#052a4a', '#03101f'], anim: 'streaks',
    chip: 'SOLO/MULTI', t1: 'CATEGORY', t2: 'BLITZ',
    liner: 'NAME THE TOP ANSWERS. 30 SECONDS.',
    // Andy oct10: CREATE ROOM + JOIN, the same two buttons as every room mode.
    create: 'CREATE ROOM',
    lead: 'PLAY VS BOT', // dec26 audit #1
  },
  // Solo modes (CHAIN / FUSE). `solo: true` flips ModeDialog to a single PLAY
  // button. `name` is the whole-word title (these aren't a two-word split).
  chain: {
    accent: '#2EFFE0', bg: ['#052a2a', '#02100f'], anim: 'streaks', solo: true,
    chip: 'SOLO', name: 'CHAIN', t1: 'CHAIN', t2: '',
    liner: "EACH WORD STARTS ON THE LAST ONE'S LETTER.",
    create: 'PLAY',
  },
  // WORD RACE: multiplayer, so the full action row — QUICK MATCH (the lead, via the solo slot),
  // a private room to share, and JOIN WITH CODE.
  race: {
    accent: '#FF4FA3', bg: ['#3a0620', '#16030c'], anim: 'streaks',
    chip: 'SOLO/MULTI', t1: 'WORD', t2: 'RACE',
    // H6: race/config.js RACE_WORDS = 25 whole words, the same for everyone. (It said "SAME LETTERS.
    // FIRST TO 12 WINS." — wrong number, wrong unit, and "WINS" read as the currency.)
    liner: 'SAME WORDS. FIRST TO 25.',
    create: 'CREATE ROOM',
    lead: 'QUICK MATCH',
  },
  // SAT RUSH (Andy oct8: "should be a popup as well"): the same dialog as CHAIN / FUSE, but its PLAY is the
  // mode pick — BRIEFING or LINEUP — so the old cover + PICK YOUR BEAT pages are skipped from the menu.
  sat: {
    accent: '#FFE94A', bg: ['#2b2620', '#120f0b'], anim: 'streaks', solo: true,
    chip: 'SOLO', name: 'SAT RUSH', t1: 'SAT', t2: 'RUSH',
    liner: 'TYPE THE WORD BEFORE IT SPELLS ITSELF.',
    create: 'PLAY',
    choices: [
      { id: 'briefing', label: 'BRIEFING', line: 'STUDY 5 WORDS, THEN HUNT THEM' },
      { id: 'lineup', label: 'LINEUP', line: 'NO STUDY · PICK FROM THE SUSPECTS' },
    ],
  },
  // LONGSHOT (Andy dec25: "has no game card and seems like a whole diff game"): the same dialog as every mode, its
  // three ways in as the choices, so the card no longer drops you on a title screen of its own.
  longshot: {
    accent: '#12B7C4', bg: ['#2a0b4e', '#12052a'], anim: 'streaks', solo: true,
    chip: 'SOLO/MULTI', name: 'LONGSHOT', t1: 'LONG', t2: 'SHOT',
    liner: 'NAME THE ANSWER NOBODY ELSE WILL.',
    create: 'PLAY',
    choices: [
      { id: 'daily', label: "TODAY'S 6", line: 'ONE SET A DAY · SHARE IT' },
      { id: 'endless', label: 'ENDLESS', line: '3 LIVES · GO FAR' },
      { id: 'room', label: 'ROOM', line: 'PLAY WITH FRIENDS' },
    ],
  },
  fuse: {
    accent: '#FFE94A', bg: ['#3a2a06', '#160f03'], anim: 'flame', solo: true,
    chip: 'SOLO', name: 'FUSE', t1: 'FUSE', t2: '',
    liner: 'SNEAK THE LETTERS INTO A WORD. BEAT THE FUSE.',
    create: 'PLAY',
  },
};

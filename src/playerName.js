// playerName.js
// Shared player-name helpers for the flows that DON'T have a name-entry screen
// in front of them: Quick Play (one tap from the homepage) and the public-room
// browser (tap a row to join). Both need a name to send to the backend without
// stopping to ask, so we remember the last name the player used and fall back to
// a generated arcade handle the first time.
//
// The Create/Join lobby still collects a name explicitly; it just calls
// rememberName() on submit so Quick Play / Browse default to that same name.

const STORAGE_KEY = 'wa_playername';

// WIDER (board review dec12): 16 x 15 = 240 stems put ~42 players on every stem by 10k names, and the board read as
// families of bots (VAPORRACCOON85 / 62 / 55 / 63 / 98 ...). Now 64 x 64 = 4,096 stems (~2.4 per stem at 10k). Every
// word is short (adjective <= 6, noun <= 7, so stem + 2 digits <= 15 and fits the board's 16), clean on its own AND in
// every pairing - playerName.test.js runs all 4,096 stems through the board's name filter (VAPOR + N... spelled
// 'porn', ULTRA + PE... 'rape': both are gone).
export const ADJECTIVES = [
  'NEON', 'TURBO', 'HYPER', 'CHAOS', 'PIXEL', 'GLITCH', 'SHADOW', 'CYBER',
  'RABID', 'FERAL', 'COSMIC', 'TOXIC', 'NITRO', 'MEGA', 'SUPER', 'FUNKY',
  'LUCKY', 'SNEAKY', 'SPICY', 'FUZZY', 'JUMBO', 'SALTY', 'SPOOKY', 'BRAVE',
  'SWIFT', 'MIGHTY', 'SILLY', 'GOOFY', 'CRISPY', 'BOUNCY', 'FROSTY', 'SUNNY',
  'STORMY', 'ROYAL', 'SECRET', 'GOLDEN', 'ATOMIC', 'LASER', 'ROBO', 'MYSTIC',
  'WILD', 'RAPID', 'JAZZY', 'ZESTY', 'PLASMA', 'SOLAR', 'LUNAR', 'TINY',
  'GIANT', 'DIZZY', 'SLEEPY', 'GRUMPY', 'NIFTY', 'SNAPPY', 'QUIRKY', 'CLEVER',
  'NOBLE', 'RUSTY', 'MISTY', 'DAPPER', 'ZIPPY', 'BREEZY', 'COMIC', 'EPIC',
];
export const NOUNS = [
  'BANDIT', 'GOBLIN', 'RACCOON', 'WIZARD', 'NINJA', 'GREMLIN', 'PHANTOM', 'YETI',
  'KRAKEN', 'COMET', 'HORNET', 'BISON', 'VIPER', 'MAGPIE', 'DJINN', 'OTTER',
  'BADGER', 'FALCON', 'PANDA', 'LLAMA', 'WALRUS', 'TOUCAN', 'LOBSTER', 'PENGUIN',
  'MOOSE', 'GECKO', 'IGUANA', 'FERRET', 'WOMBAT', 'KOALA', 'SQUID', 'NARWHAL',
  'PUFFIN', 'HAMSTER', 'TURTLE', 'DRAGON', 'ROBOT', 'PIRATE', 'KNIGHT', 'GOLEM',
  'CACTUS', 'PICKLE', 'WAFFLE', 'TACO', 'NOODLE', 'MUFFIN', 'DONUT', 'BAGEL',
  'NACHO', 'ROCKET', 'METEOR', 'TORNADO', 'CYCLONE', 'JACKAL', 'COBRA', 'MANTIS',
  'BEETLE', 'CRICKET', 'PELICAN', 'HERON', 'RAVEN', 'TIGER', 'SHARK', 'ORCA',
];

function pick(arr, rand) {
  return arr[Math.floor(rand() * arr.length)];
}

// e.g. "NEONGOBLIN42" - always <= 15 characters (the board takes 16). `rand` is a test seam (a seeded generator).
export function randomPlayerName(rand = Math.random) {
  const n = Math.floor(rand() * 90) + 10; // 10-99
  return `${pick(ADJECTIVES, rand)}${pick(NOUNS, rand)}${n}`;
}

// The last name the player used, or '' if none stored / storage unavailable
// (private mode, etc. - never throw, just behave as if nothing was saved).
export function getStoredName() {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

// Persist a name so the no-prompt flows can reuse it. No-ops on empty input or
// if storage is unavailable.
export function rememberName(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(STORAGE_KEY, trimmed);
  } catch {
    /* storage unavailable - the in-memory name still works for this session */
  }
}

// The name to use for a no-prompt join (Quick Play / Browse): the remembered
// one, or a fresh generated handle (which we also persist so it stays stable for
// the rest of the session).
export function resolvePlayerName() {
  const stored = getStoredName();
  if (stored) return stored;
  const generated = randomPlayerName();
  rememberName(generated);
  return generated;
}

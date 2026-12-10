// oddball/display.js — how an answer is SPELLED on screen. The lists and the server keep answers in lower case; this
// gives them capitals. A letter after an apostrophe is a capital in a NAME (O'Neal, D'Angelo) and never in a word's
// tail (It's, Rita's, Don't): 795 answers read "It'S A Small World" before dec9.
const TAIL = /([A-Za-zÀ-ÿ0-9])(['’])(S|T|M|D|N|Re|Ve|Ll|Er|Em|Am|All|O|E|A|Un|More|Mores|Rent|Easter|Ever|Pea|Clock|Atar|Ak|Az|Uda|Oeuvres|Etich)(?![A-Za-zÀ-ÿ])/g;
// Short names said letter by letter keep their capitals ("FC Cincinnati", "Apple TV", "Henry VIII", "PS5", "DVDs").
const WORD = /[A-Z][a-z0-9]{1,5}(?![A-Za-zÀ-ÿ0-9]|['’][a-z])/g;
const OWN = { Iphone: 'iPhone', Ipad: 'iPad', Ipod: 'iPod', Ebay: 'eBay' };
const NOT_LETTERS = /^(Mrs?|Dr|Jr|Sr|St|Vs|Ms|Sgt|Mtn|Ft|Ppl|Ph|Ltd|Mnm|Hmm+|Sh+|Brr+|Nth|Pst|Psst|Zzz+|Grr+|M3gan|N9ne|Fl4k|X3m)$/;
const LETTERS = /^(Bbq|Ufo|Usa|Uk|Usb|Iii?|Iv|Vii|Viii|Ix|Xii?|Xiv|Xvi|Id|Ac|Ea|Aaa?|Oj|Uv|Espn|Nasa|Wnba|Cctv|Dslr|Tmnt|Rsvp|Dmv|Adhd|Asmr|Diy|Ikea|Ihop|Cia|Fbi|Hbo|Abc|Nba|Rpg|Gta|Suvs?|Atvs?|Atms?|Dna|Mri|Mma|Mvp|Emt|Pez|Ux|Pe|Snkrs|Wwe|Ufc|Nypd|Oled|Aed|Ged|Ied|Jid)$/;
const PLURAL = /^(Cd|Ufo|Dvd|Tv|Rv|Pj|Nft|Dj|Dm|Bff|Pc|Af1)s$/;
const letters = (w, at, all) => {
  if (OWN[w]) return OWN[w];
  if (NOT_LETTERS.test(w)) return w;
  if (PLURAL.test(w)) return w.slice(0, -1).toUpperCase() + 's';
  if (LETTERS.test(w) || /^[A-Z][a-z]{0,3}[0-9]+$/.test(w) || /^[B-DF-HJ-NP-TV-XZ][b-df-hj-np-tv-xz]{1,2}$/.test(w)) return w.toUpperCase();
  if (w === 'Vi' && / $/.test(all.slice(0, at))) return 'VI';
  if (w === 'Ai' && !/^-|^ Sugiyama/.test(all.slice(at + 2))) return 'AI';
  return w;
};
/** An answer that arrives with capitals of its own (the 60 topics: "Attack on Titan") is left alone. */
export function displayName(s) {
  if (/[A-Z]/.test(s || '')) return String(s);
  return String(s == null ? '' : s)
    .replace(/(^|[\s\-(/.'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase())
    .replace(TAIL, (m, a, q, t) => a + q + t.toLowerCase())
    .replace(WORD, letters)
    .replace(/PB&j/g, 'PB&J')
    .replace(/C-?3p([o0])/g, (m) => m.toUpperCase());
}

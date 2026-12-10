// oddball/askSoft.js — a prompt in running text ("MLS TEAM" -> "MLS team", "PIXAR MOVIE" -> "Pixar movie"): the big prompt
// is all capitals, but the rows on the results card are sentence-size, where a plain toLowerCase() broke every name.
const CAPS = 'TV US NBA NFL MLB NHL MLS WNBA GTA F1 FNAF K-pop';
const NAMES = `McDonald's Thanksgiving Australian Walmart Halloween Christmas Disney Nickelodeon Olympic European African Asian American Latin Eastern
  Pokemon Minecraft Pixar English British Greek Olympian James Bond Japanese Mario Kart Norse Roman Shakespeare Egyptian YouTuber DreamWorks Irish Skyrim
  Overwatch Valorant Terraria Balatro Roblox Undertale`;
// names whose words are ordinary words anywhere else: only as a whole phrase
const PHRASES = ['Disney Channel', 'Fourth of July', 'Area 51', 'Girl Scout', 'Cartoon Network', 'Middle Eastern', 'Call of Duty', 'Premier League', 'Star Wars', 'First Lady', 'Among Us',
  'Angry Birds', 'Apex Legend', 'Kong family', 'Half-Life', 'League of Legends', 'Resident Evil', 'Stardew Valley', 'Street Fighter', 'Smash Bros', 'Brawl Stars', 'Elden Ring', 'Hollow Knight',
  'Clash Royale', 'Geometry Dash', 'Broadway', 'Gen 1', 'Greek Titan'];
const WORDS = new Map(`${CAPS} ${NAMES}`.split(/\s+/).map((w) => [w.toLowerCase(), w]));
export const askSoft = (ask) => {
  let s = String(ask || '').toLowerCase().replace(/[a-z0-9'-]+/g, (w) => WORDS.get(w) || w);
  for (const p of PHRASES) s = s.replace(p.toLowerCase().replace(/[a-z0-9'-]+/g, (w) => WORDS.get(w) || w), p);
  return s;
};

// nameMash.test.js — the keyboard-mash check for NEW names: catches the smashes found on the live board (dec12) and
// stays quiet on real names from many languages, gamer handles, stretched-but-real names and every generated handle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isNameMash, mashReason } from './nameMash.js';
import { nameVerdict } from './nameFilter.js';
import { firstName, syncBoardName } from './autoName.js';
import { randomPlayerName } from '../playerName.js';

// names that really are on the live board (dec12 review) and read as a key smash
const MASH = [
  'ooooooooooooooou', 'AAAAAA', 'aaaaaaa', 'wwwwww', 'mmmmmm', 'bbbbbbbbbbbbbbbb', 'Bobbbbbbbbbbbbs',
  'asdfghjkl', 'asdfghjkarl', 'qwertyuiop', 'QWERTYuiop_', 'qwertyuiopaul', 'zxcvbnm', 'lkjhgf', 'poiuytrewq',
  'lsfkjfjfsjf', 'fzzzbxmvcxmy', 'bmvhmvmmvbvm', 'mnvxmczvc', 'jafjkdgsgjsj', 'jsjjdjgf', 'zxmbzbjx',
  'ssjjdudsjlkkg', 'waofhkjsdahkjsad', 'jjwdrxz', 'kjafhhgs', 'nxvmznzz', 'jsgaitahjhl', 'Djcmvikf',
];

// real names and handles that must NEVER read as a mash
const REAL = [
  // many languages
  'Szczepan', 'Krzysztof', 'Zbigniew', 'Wojciech', 'Przemyslaw', 'Mkhitaryan', 'Tsvetkov', 'Dzhokhar', 'Nguyen',
  'Phuong', 'Xiao_Wei', 'Zhang_Wei', 'Zhizhong', 'YipingJT', 'Qiang', 'Xiaoqing', 'Mbappe', 'Ngozi', 'Nkechi',
  'Oluwaseun', 'Chukwuemeka', 'Siobhan', 'Niamh', 'Caoimhe', 'Gwyneth', 'Llewellyn', 'Rhys', 'Bjorn', 'Sjoerd',
  'Knightsbridge', 'Schwarzkopf', 'Hvorostovsky', 'Dvorak', 'Andrii43272687', 'Mailliw_iac', 'Aaliyah', 'Aarav',
  'Ishaan', 'Saoirse', 'Tjasa', 'Mbali', 'Mxolisi', 'Thandeka', 'Jose_Maria', 'Joaquin', 'Xochitl', 'Kwabena',
  'Yaw', 'Kofi', 'Hjalmar', 'Ljubica', 'Dragomir', 'Hwang', 'Kyung', 'Jhoan', 'Djokovic', 'Vlad',
  // stretched but real, wrapped, gamer-ish
  'Yesssss', 'sophieeeee', 'trinityyyy', 'kennedyyyy', 'Destinyyyyy', 'livvyyyy', 'mehdiiii', 'xxharveyxx',
  'xxseraphinaxx', 'xquincyxx', 'NicNacNicNac', 'wxtchthethrone', 'Skrrrt', 'XXLONGNAMENOSPAC', 'qwerty',
  'bongoqwerty', 'orcaqwerty', 'TOO_GOOD_PART2', 'he_did_not_win', 'COB4_KQVA', 'xXSniperXx', 'mr_pickles',
  'TOM_PEARL', 'ETHAN3411', 'YAOGUANGZAI', 'RYRYLILI', 'UNEMPLOYED_FINAL', 'Better_Than_JT', 'gg_ez', 'kayla',
];

test('the live board\'s key smashes are caught', () => {
  const missed = MASH.filter((n) => !isNameMash(n));
  assert.deepEqual(missed, []);
});

test('real names and handles are never called a mash', () => {
  const flagged = REAL.filter((n) => isNameMash(n)).map((n) => `${n}:${mashReason(n)}`);
  assert.deepEqual(flagged, []);
});

test('generated handles are never a mash', () => {
  let a = 42;
  const rand = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
  const bad = [];
  for (let i = 0; i < 5000; i++) { const n = randomPlayerName(rand); if (isNameMash(n)) bad.push(n); }
  assert.deepEqual(bad, []);
});

test('each rule names itself', () => {
  assert.equal(mashReason('AAAAAAAA'), 'held');
  assert.equal(mashReason('asdfgh'), 'row');
  assert.equal(mashReason('lsfkjfjfsjf'), 'soup');
  assert.equal(mashReason('Noah'), null);
  assert.equal(mashReason(''), null);
  assert.equal(mashReason('12345'), null);
});

test('nameVerdict: only a name being chosen is judged for a mash', () => {
  assert.equal(nameVerdict('asdfghjkl', { fresh: true }), 'mash');
  assert.equal(nameVerdict('asdfghjkl'), 'ok'); // the live ticker / existing rows: unchanged
  assert.equal(nameVerdict('Szczepan', { fresh: true }), 'ok');
  assert.equal(nameVerdict('a', { fresh: true }), 'shape'); // shape and the word filter still come first
});

test('autoName: a mash multiplayer name is not carried onto the board', () => {
  assert.equal(firstName('asdfghjkl', () => 'NEONGOBLIN42'), 'NEONGOBLIN42');
  assert.equal(firstName('Szczepan', () => 'NEONGOBLIN42'), 'Szczepan');
  let claimed = null;
  const claim = (n) => { claimed = n; return Promise.resolve(); };
  const profile = () => ({ username: 'OLDNAME' });
  assert.equal(syncBoardName('qwertyuiop', { claim, profile, enabled: true }), false);
  assert.equal(claimed, null);
  assert.equal(syncBoardName('Krzysztof', { claim, profile, enabled: true }), true);
  assert.equal(claimed, 'Krzysztof');
});

// 098_default_hero.sql (dec10): BOMB on low-rebirth board bots. Pure text, no database: it only touches bots, and it ends
// the same whether it runs before or after 096's 2,000 seeds (their planned heroes are left alone).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const url = (p) => new URL(`../../${p}`, import.meta.url);
const SQL = fs.readFileSync(url('supabase/migrations/098_default_hero.sql'), 'utf8');
const code = SQL.replace(/--.*$/gm, '');
const skipped = new Set(SQL.match(/'[0-9a-f]{8}-[0-9a-f-]{27}'/g).map((s) => s.slice(1, -1)));

test('one update, the hero column of bot rows only; nothing is inserted or deleted', () => {
  assert.equal(code.match(/\bupdate\b/g).length, 1);
  assert.match(code, /update public\.profile_showcase s\s+set hero = 'bomb'\s+from/);
  assert.match(code, /and p\.is_bot\s/);
  assert.doesNotMatch(code, /\b(insert|delete|truncate|drop|alter)\b/i);
  assert.equal(skipped.size, 177);
});

const SEED = url('claude/096_seed_board_2000.sql');
test('it would change no row of the 096 seed', { skip: !fs.existsSync(SEED) && '096 is not on this branch yet' }, () => {
  const changed = fs.readFileSync(SEED, 'utf8').split(/\r?\n/).filter((l) => l.startsWith("  ('")).filter((l) => {
    const f = l.slice(3).split(', ');
    const [id, name, hero] = [f[0], f[1], f[15]].map((v) => v.replace(/^'|'$/g, ''));
    const roll = parseInt(createHash('md5').update(name.toLowerCase()).digest('hex').slice(0, 8), 16) % 100;
    const low = Number(f[3]) <= 0 || (Number(f[3]) <= 2 && roll < 70);
    return hero !== 'null' && hero !== 'bomb' && low && !skipped.has(id);
  });
  assert.deepEqual(changed, []);
});

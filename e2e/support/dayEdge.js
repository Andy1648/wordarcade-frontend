// DAY EDGE (dec24 date sweep): a spec that seeds "today" and then plays a round reads two different days if local
// midnight falls inside it — the contracts re-deal mid-round and the K.O. line counts one done instead of two. Found by
// running the date-keyed specs with the clock shifted to 23:59:50 (Dec 31, Feb 28). Call this BEFORE the seed: if
// midnight is less than `ms` away, wait it out, so the seed and the round share one day.
export async function clearOfMidnight(ms = 60_000) {
  const now = new Date();
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  const left = next.getTime() - now.getTime();
  if (left < ms) await new Promise((r) => setTimeout(r, left + 1500));
}

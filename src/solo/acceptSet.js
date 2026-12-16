// acceptSet.js — the solo ACCEPT membership set (words.js builds it; chain.js / fuse.js read it).
// dec16 (Chromebook feel): the accept set is ONE base Set plus the lazy extension in small PARTS. Adding 182k words to
// the 88k base Set made it rehash (copy every entry) at each doubling — one 6000-word slice became a 230 ms task at 6x
// CPU, mid-typing on a fresh CHAIN / FUSE run. A part never grows past one slice, so no slice copies the big table.
// Same surface the engines use: has(), add(), size, for…of (base words first, in insertion order).
export class AcceptSet {
  constructor(base) {
    this.base = base instanceof Set ? base : new Set(base || []);
    this.parts = [];
  }
  has(w) {
    if (this.base.has(w)) return true;
    for (const p of this.parts) if (p.has(w)) return true;
    return false;
  }
  add(w) {
    if (!this.has(w)) this.base.add(w);
    return this;
  }
  addPart(part) {
    if (part && !this.parts.includes(part)) this.parts.push(part); // may still be filling (words.js merges in slices)
  }
  get size() {
    let n = this.base.size;
    for (const p of this.parts) n += p.size;
    return n;
  }
  *[Symbol.iterator]() {
    yield* this.base;
    for (const p of this.parts) yield* p;
  }
}

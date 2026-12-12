// e2e/support/classCrowd.js — a CLASS of socket students for the class-room / team-race specs. Each student is a bare
// WebSocket (Node's global) speaking the class protocol (chain-reaction-backend classRoom.js): class_join, then
// class_result per word when the test says so. A crowd of 20+ costs no browser contexts, so the teacher's board can be
// filled the way a real classroom fills it.
const STUDENT_NAMES = [
  'Maximilian-Alexander', 'Anastasia Konstantina', 'Jean-Baptiste Lefèvre', '王小明同学在这里',
  '김민준최고수가되자', 'Zoë', 'Ana', 'Ben', 'Chloé Dubois', 'Dmitri', 'Esperanza', 'François',
  'Gabriella Montgomery', 'Héloïse', 'Ignacio', 'Jamal', 'Kenji Watanabe', 'Lucía', 'Mohammed Al-Rashid',
  'Noah', 'Oluwaseun', 'Priyanka Venkatesh', 'Quinn', 'Rafael', 'Sofía', 'Thandiwe',
];

export function namesFor(n) {
  return Array.from({ length: n }, (_, i) => STUDENT_NAMES[i % STUDENT_NAMES.length] + (i >= STUDENT_NAMES.length ? ` ${i}` : ''));
}

export async function joinCrowd(wsUrl, code, names) {
  const crowd = await Promise.all(names.map((name, i) => new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const s = { ws, name, index: -1, phase: 'lobby' };
    const t = setTimeout(() => reject(new Error(`join timeout: ${name}`)), 15000);
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      const p = m.payload || {};
      if (m.type === 'class_state') { s.phase = p.phase; if (Number.isInteger(p.index)) s.index = p.index; }
      if (m.type === 'class_joined') { clearTimeout(t); resolve(s); }
      if (m.type === 'class_error') { clearTimeout(t); reject(new Error(`${name}: ${p.code}`)); }
    });
    ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'class_join', payload: { code, name, token: `crowd${String(i).padStart(4, '0')}${Math.random().toString(36).slice(2, 10)}` } })));
    ws.addEventListener('error', () => { clearTimeout(t); reject(new Error(`socket error: ${name}`)); });
  })));
  return crowd;
}

// every student in `who` answers the current word: outcome(i) → 'clean' | 'hinted' | 'miss'
export async function answer(crowd, who, outcome) {
  for (let tries = 0; tries < 50 && !crowd.every((s) => s.phase === 'word'); tries += 1) await new Promise((r) => setTimeout(r, 100));
  for (const [k, s] of crowd.entries()) {
    if (!who(k)) continue;
    s.ws.send(JSON.stringify({ type: 'class_result', payload: { index: s.index, outcome: outcome(k), hints: outcome(k) === 'hinted' ? 1 : 0 } }));
  }
}

export function closeCrowd(crowd) {
  for (const s of crowd || []) try { s.ws.close(); } catch { /* gone */ }
}

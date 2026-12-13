import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  REPO_DIR, SCRATCH_DIR, sleep, api, login, ensurePoolSetup, loginLearners,
  createLiveSession, LoadClient, initCsvFile, getBackendErrorsSince, querySql
} from './lib.mjs';

const CONFLICTS_CSV = `${SCRATCH_DIR}\\load-test-conflicts-after-fix.csv`;
initCsvFile(CONFLICTS_CSV, 'subtest,round,noteId,converged,winner,finalState,c1Error,c2Error,c3Error');

console.log('\n================ Test 4 (AFTER FIX): Update Conflicts (1 ONGOING room, 3 clients) ================');
const phaseStartIso = new Date().toISOString();
const pool = await ensurePoolSetup(100);
const hostAuth = await login('instructor@class2life.com', 'instructor123');
const authed = await loginLearners(pool.learners.slice(0, 3), 3);
const { sessionId, detail, roomAssignments } = await createLiveSession(hostAuth.token, pool.liveLessonId, authed, 3);
const rm = roomAssignments[0];

const stRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, hostAuth.token, { status: 'ONGOING' });
if (stRes.status !== 200) throw new Error(`ONGOING failed: ${stRes.status} ${stRes.text}`);

const boards = [new Map(), new Map(), new Map()];
const errQueues = [[], [], []];
const stompErrors = [];

function applyNote(map, evt) {
  if (!evt || !evt.note) return;
  if (evt.action === 'CREATE' || evt.action === 'UPDATE') {
    map.set(evt.note.id, {
      id: evt.note.id,
      content: evt.note.content,
      posX: evt.note.posX,
      posY: evt.note.posY,
      color: evt.note.color,
      createdBy: evt.note.createdBy,
    });
  } else if (evt.action === 'DELETE') {
    map.delete(evt.note.id);
  }
}

const clients = rm.learners.map((l, idx) => new LoadClient({
  label: `C${idx + 1}`,
  userId: l.id,
  token: l.token,
  roomId: rm.roomId,
  roomIndex: 0,
  sessionId,
  wsInfo: detail.websocket,
  onNote: (client, msg) => applyNote(boards[idx], msg),
  onErrorQueue: (rec) => errQueues[idx].push(rec),
  onStompError: (e) => stompErrors.push(e),
}));

const connRes = await Promise.all(clients.map(c => c.connect(15000)));
console.log(`Test 4 (after fix) connected: ${connRes.filter(r => r.ok).length}/3`);
await sleep(500);

function noteEq(a, b) {
  if (a === undefined && b === undefined) return true;
  if (!a || !b) return false;
  return a.id === b.id && a.content === b.content && a.posX === b.posX && a.posY === b.posY && a.color === b.color && a.createdBy === b.createdBy;
}

function drainErrors() {
  const out = errQueues.map(q => q.map(e => e.json?.errorCode || e.body).join(';'));
  for (const q of errQueues) q.length = 0;
  return out;
}

// --- 4a: Two clients UPDATE same note within 10ms with different posX/content, 50 times ---
console.log('Running Test 4a: concurrent UPDATE vs UPDATE (50 rounds)...');
const res4a = [];
for (let i = 1; i <= 50; i++) {
  drainErrors();
  const nid = crypto.randomUUID();
  clients[0].sendNote('CREATE', { id: nid, content: `init_4a_${i}`, posX: 0, posY: i, color: '#FFE066' });
  await sleep(70);

  const delayMs = i % 6; // 0,1,2,3,4,5 ms
  clients[0].sendNote('UPDATE', { id: nid, content: `C1_4a_${i}`, posX: 100 + i, posY: i, color: '#93C5FD' });
  if (delayMs > 0) await sleep(delayMs);
  clients[1].sendNote('UPDATE', { id: nid, content: `C2_4a_${i}`, posX: 200 + i, posY: i, color: '#FCA5A5' });

  await sleep(120);
  const [e1, e2, e3] = drainErrors();
  const s0 = boards[0].get(nid), s1 = boards[1].get(nid), s2 = boards[2].get(nid);
  const converged = noteEq(s0, s1) && noteEq(s1, s2);
  const winner = !s0 ? 'NONE' : (s0.content.startsWith('C1_') ? 'C1' : (s0.content.startsWith('C2_') ? 'C2' : 'OTHER'));
  const finalState = s0 ? `${s0.content}@${s0.posX}` : 'DELETED';
  res4a.push({ round: i, noteId: nid, converged, winner, finalState, e1, e2, e3 });
  fs.appendFileSync(CONFLICTS_CSV, `4a_update_vs_update,${i},${nid},${converged ? 'yes' : 'no'},${winner},"${finalState}","${e1}","${e2}","${e3}"\n`);
}

// --- 4b: DELETE vs UPDATE of same note at same moment, 20 times ---
console.log('Running Test 4b: concurrent DELETE vs UPDATE (20 rounds)...');
const res4b = [];
for (let i = 1; i <= 20; i++) {
  drainErrors();
  const nid = crypto.randomUUID();
  clients[0].sendNote('CREATE', { id: nid, content: `init_4b_${i}`, posX: 0, posY: 100 + i, color: '#FFE066' });
  await sleep(70);

  if (i % 2 === 1) {
    clients[0].sendNote('DELETE', { id: nid });
    clients[1].sendNote('UPDATE', { id: nid, content: `C2_4b_${i}`, posX: 300 + i, posY: 100 + i, color: '#A7F3D0' });
  } else {
    clients[1].sendNote('UPDATE', { id: nid, content: `C2_4b_${i}`, posX: 300 + i, posY: 100 + i, color: '#A7F3D0' });
    clients[0].sendNote('DELETE', { id: nid });
  }

  await sleep(140);
  const [e1, e2, e3] = drainErrors();
  const s0 = boards[0].get(nid), s1 = boards[1].get(nid), s2 = boards[2].get(nid);
  const converged = noteEq(s0, s1) && noteEq(s1, s2);
  const finalState = s0 ? `${s0.content}@${s0.posX}` : 'DELETED';
  const winner = !s0 ? (e2 ? 'DELETE (UPDATE rejected)' : 'UPDATE then DELETE') : 'UPDATE (DELETE lost / RESURRECTED)';
  res4b.push({ round: i, noteId: nid, converged, winner, finalState, e1, e2, e3 });
  fs.appendFileSync(CONFLICTS_CSV, `4b_delete_vs_update,${i},${nid},${converged ? 'yes' : 'no'},"${winner}","${finalState}","${e1}","${e2}","${e3}"\n`);
}

// --- 4c: Two CREATEs with same client-generated note id at same moment, 20 times ---
console.log('Running Test 4c: concurrent CREATE vs CREATE same UUID (20 rounds)...');
const res4c = [];
for (let i = 1; i <= 20; i++) {
  drainErrors();
  const nid = crypto.randomUUID();

  if (i % 2 === 1) {
    clients[0].sendNote('CREATE', { id: nid, content: `C1_4c_${i}`, posX: 10 + i, posY: 200 + i, color: '#93C5FD' });
    clients[1].sendNote('CREATE', { id: nid, content: `C2_4c_${i}`, posX: 50 + i, posY: 200 + i, color: '#FCA5A5' });
  } else {
    clients[1].sendNote('CREATE', { id: nid, content: `C2_4c_${i}`, posX: 50 + i, posY: 200 + i, color: '#FCA5A5' });
    clients[0].sendNote('CREATE', { id: nid, content: `C1_4c_${i}`, posX: 10 + i, posY: 200 + i, color: '#93C5FD' });
  }

  await sleep(140);
  const [e1, e2, e3] = drainErrors();
  const s0 = boards[0].get(nid), s1 = boards[1].get(nid), s2 = boards[2].get(nid);
  const converged = noteEq(s0, s1) && noteEq(s1, s2);
  const winner = !s0 ? 'NONE' : (s0.content.startsWith('C1_') ? 'C1' : (s0.content.startsWith('C2_') ? 'C2' : 'OTHER'));
  const finalState = s0 ? `${s0.content}@${s0.posX}` : 'NONE';
  res4c.push({ round: i, noteId: nid, converged, winner, finalState, e1, e2, e3 });
  fs.appendFileSync(CONFLICTS_CSV, `4c_create_vs_create,${i},${nid},${converged ? 'yes' : 'no'},${winner},"${finalState}","${e1}","${e2}","${e3}"\n`);
}

await sleep(1000);

function mapEquals(mA, mB) {
  if (mA.size !== mB.size) return { ok: false, reason: `size ${mA.size} vs ${mB.size}` };
  for (const [id, na] of mA.entries()) {
    const nb = mB.get(id);
    if (!noteEq(na, nb)) return { ok: false, reason: `mismatch on ${id}` };
  }
  return { ok: true, reason: 'exact match' };
}

const clientsAllSame = mapEquals(boards[0], boards[1]).ok && mapEquals(boards[1], boards[2]).ok;

const api50Res = await api('GET', `/api/live-sessions/${sessionId}/rooms/${rm.roomId}/state`, clients[0].token);
const api50Map = new Map();
for (const n of (api50Res.json?.data?.notes || [])) api50Map.set(n.id, n);
const api50Match = mapEquals(boards[0], api50Map);

await Promise.all(clients.map(c => c.close()));
const compRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, hostAuth.token, { status: 'COMPLETED' });
if (compRes.status !== 200) throw new Error(`COMPLETED failed: ${compRes.status} ${compRes.text}`);

const minioRes = await fetch(`http://127.0.0.1:9000/class2life/whiteboards/${sessionId}/${rm.roomId}.json`);
const minioNotes = minioRes.status === 200 ? await minioRes.json() : [];
const minioMap = new Map(minioNotes.map(n => [n.id, n]));
const minioMatch = mapEquals(boards[0], minioMap);

const histRes = await api('GET', `/api/live-sessions/${sessionId}/history`, hostAuth.token);
const histNotes = histRes.json?.data?.rooms?.[0]?.notes || [];
let api48Match = histNotes.length === boards[0].size;
for (const exp of boards[0].values()) {
  if (!histNotes.some(n => n.content === exp.content && n.posX === exp.posX && n.posY === exp.posY && n.color === exp.color && n.createdBy === exp.createdBy)) {
    api48Match = false;
  }
}
const dbCount = parseInt(querySql(`SELECT count(*) FROM whiteboard_notes WHERE room_id = '${rm.roomId}';`), 10);

const api50AfterRes = await api('GET', `/api/live-sessions/${sessionId}/rooms/${rm.roomId}/state`, hostAuth.token);
const api50AfterNotes = api50AfterRes.json?.data?.notes || [];
let api50AfterMatch = api50AfterNotes.length === boards[0].size;
for (const exp of boards[0].values()) {
  if (!api50AfterNotes.some(n => n.content === exp.content && n.posX === exp.posX && n.posY === exp.posY && n.color === exp.color && n.createdBy === exp.createdBy)) {
    api50AfterMatch = false;
  }
}

const beLogs = getBackendErrorsSince(phaseStartIso);
const realErrors = beLogs.sampleErrors.filter(l => /\sERROR\s|Exception:|Caused by:/.test(l));

const summarize = (arr) => {
  const winners = {};
  const errCounts = {};
  for (const r of arr) {
    winners[r.winner] = (winners[r.winner] || 0) + 1;
    for (const e of [r.e1, r.e2, r.e3]) {
      if (e) errCounts[e] = (errCounts[e] || 0) + 1;
    }
  }
  return {
    total: arr.length,
    convergedYes: arr.filter(r => r.converged).length,
    convergedNo: arr.filter(r => !r.converged).length,
    winners,
    errorQueueCounts: errCounts,
    nonConvergedSample: arr.filter(r => !r.converged).slice(0, 5),
  };
};

const out = {
  testName: 'Test4_Conflicts_AfterFix',
  sessionId,
  roomId: rm.roomId,
  sub4a: summarize(res4a),
  sub4b: summarize(res4b),
  sub4c: summarize(res4c),
  finalBoardNoteCount: boards[0].size,
  clientsAllSame,
  api50BeforeCompleted: { status: api50Res.status, count: api50Map.size, ...api50Match },
  minioAfterCompleted: { status: minioRes.status, count: minioMap.size, ...minioMatch },
  api48AfterCompleted: { status: histRes.status, count: histNotes.length, ok: api48Match },
  api50AfterCompleted: { status: api50AfterRes.status, count: api50AfterNotes.length, ok: api50AfterMatch },
  dbWhiteboardNotesCount: dbCount,
  stompErrors: stompErrors.length,
  backendErrors: realErrors.length,
  backendErrorSample: realErrors.slice(0, 5),
};
fs.writeFileSync(`${SCRATCH_DIR}\\test4_after.json`, JSON.stringify(out, null, 2));
console.log('\n=== TEST 4 (AFTER FIX) COMPLETE ===');
console.log(JSON.stringify(out, null, 2));

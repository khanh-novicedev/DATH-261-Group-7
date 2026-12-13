import fs from 'node:fs';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  REPO_DIR, SCRATCH_DIR, sleep, api, login, ensurePoolSetup, loginLearners,
  createLiveSession, LoadClient, statsOf, DockerStatsSampler, initCsvFile, getBackendErrorsSince, querySql
} from './lib.mjs';

const SUMMARY_CSV = `${SCRATCH_DIR}\\load-test-summary.csv`;
const DOCKER_CSV = `${SCRATCH_DIR}\\load-test-docker-stats.csv`;
const RAW_MSG_CSV = `${SCRATCH_DIR}\\load-test-messages-raw.csv`;
const PER_MIN_CSV = `${SCRATCH_DIR}\\load-test-stability-per-minute.csv`;

initCsvFile(PER_MIN_CSV, 'minute,chatSent,chatExpected,chatReceived,chatLossPct,chatP50Ms,chatP95Ms,chatP99Ms,chatMaxMs,noteSent,noteExpected,noteReceived,noteLossPct,noteP50Ms,noteP95Ms,noteP99Ms,noteMaxMs,disconnects,stompErrors,queueErrors');

const testName = 'Test2_20min_100learners';
const numLearners = 100;
const learnersPerRoom = 10;
const durationSec = 1200; // 20 minutes
const chatIntervalMs = 5000;
const noteIntervalMs = 10000;

console.log(`\n================ ${testName} (${numLearners} learners, 10 rooms, 20 min) ================`);
const phaseStartIso = new Date().toISOString();
const pool = await ensurePoolSetup(100);
const hostAuth = await login('instructor@class2life.com', 'instructor123');
const authedLearners = await loginLearners(pool.learners.slice(0, numLearners), 15);
const { sessionId, detail, roomAssignments } = await createLiveSession(hostAuth.token, pool.liveLessonId, authedLearners, learnersPerRoom);

const stRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, hostAuth.token, { status: 'ONGOING' });
if (stRes.status !== 200) throw new Error(`ONGOING failed: ${stRes.status} ${stRes.text}`);

const msgMap = new Map();
const allLats = { chat: [], note_update: [] };
const sentCounts = { chat: 0, note_update: 0 };
const expectedCounts = { chat: 0, note_update: 0 };
const receivedCounts = { chat: 0, note_update: 0 };
const stompErrors = [];
const queueErrors = [];
const disconnects = [];

// Per-minute buckets (1..20)
const minBuckets = Array.from({ length: 20 }, (_, m) => ({
  minute: m + 1,
  chatSent: 0, chatExpected: 0, chatReceived: 0, chatLats: [],
  noteSent: 0, noteExpected: 0, noteReceived: 0, noteLats: [],
  disconnects: 0, stompErrors: 0, queueErrors: 0,
}));

// Sequence tracking per (receiverLabel, msgType, senderLabel) -> Set of received seq numbers
const recvSeqSets = new Map();
// Track last received note state per room (from the clients' perspective)
const clientBoardByRoom = new Map(roomAssignments.map(rm => [rm.roomId, new Map()]));

let measuring = false;
let windowStartPerf = 0;

function currentMinuteIdx() {
  const sec = Math.floor((performance.now() - windowStartPerf) / 1000);
  return Math.min(19, Math.max(0, Math.floor(sec / 60)));
}

const onChat = (client, msg, recvMs) => {
  if (!measuring || !msg || !msg.content) return;
  const parts = msg.content.split('|');
  if (parts.length < 4 || parts[0] !== 'c') return;
  const sender = parts[1];
  const seq = parseInt(parts[2], 10);
  const sendPerf = parseFloat(parts[3]);
  const lat = Math.max(0, +(recvMs - sendPerf).toFixed(2));

  const key = `c:${sender}:${seq}`;
  const entry = msgMap.get(key);
  if (entry) {
    entry.received++;
    entry.lats.push(lat);
    minBuckets[entry.minIdx].chatReceived++;
    minBuckets[entry.minIdx].chatLats.push(lat);
  }
  receivedCounts.chat++;
  allLats.chat.push(lat);

  const sKey = `${client.label}|c|${sender}`;
  let set = recvSeqSets.get(sKey);
  if (!set) { set = new Set(); recvSeqSets.set(sKey, set); }
  set.add(seq);
};

const onNote = (client, msg, recvMs) => {
  if (!msg || !msg.note) return;
  // Always track latest observed board state per room (including CREATE and UPDATE)
  const roomBoard = clientBoardByRoom.get(client.roomId);
  if (roomBoard) {
    if (msg.action === 'CREATE' || msg.action === 'UPDATE') {
      roomBoard.set(msg.note.id, {
        id: msg.note.id,
        content: msg.note.content,
        posX: msg.note.posX,
        posY: msg.note.posY,
        color: msg.note.color,
        createdBy: msg.note.createdBy,
      });
    } else if (msg.action === 'DELETE') {
      roomBoard.delete(msg.note.id);
    }
  }

  if (!measuring || msg.action !== 'UPDATE' || !msg.note.content) return;
  const parts = msg.note.content.split('|');
  if (parts.length < 4 || parts[0] !== 'n') return;
  const sender = parts[1];
  const seq = parseInt(parts[2], 10);
  const sendPerf = parseFloat(parts[3]);
  const lat = Math.max(0, +(recvMs - sendPerf).toFixed(2));

  const key = `n:${sender}:${seq}`;
  const entry = msgMap.get(key);
  if (entry) {
    entry.received++;
    entry.lats.push(lat);
    minBuckets[entry.minIdx].noteReceived++;
    minBuckets[entry.minIdx].noteLats.push(lat);
  }
  receivedCounts.note_update++;
  allLats.note_update.push(lat);

  const sKey = `${client.label}|n|${sender}`;
  let set = recvSeqSets.get(sKey);
  if (!set) { set = new Set(); recvSeqSets.set(sKey, set); }
  set.add(seq);
};

const onStompError = (rec) => {
  stompErrors.push(rec);
  if (measuring) minBuckets[currentMinuteIdx()].stompErrors++;
};
const onErrorQueue = (rec) => {
  queueErrors.push(rec);
  if (measuring) minBuckets[currentMinuteIdx()].queueErrors++;
};
const onDisconnect = (rec) => {
  disconnects.push(rec);
  if (measuring) minBuckets[currentMinuteIdx()].disconnects++;
};

const hostClient = new LoadClient({
  label: 'host',
  userId: hostAuth.user.id,
  token: hostAuth.token,
  roomId: null,
  roomIndex: -1,
  sessionId,
  wsInfo: detail.websocket,
  isHost: true,
  onStompError,
  onErrorQueue,
  onDisconnect,
});

const learnerClients = [];
for (const rm of roomAssignments) {
  for (const l of rm.learners) {
    const lc = new LoadClient({
      label: `L${String(l.idx).padStart(3, '0')}`,
      userId: l.id,
      token: l.token,
      roomId: rm.roomId,
      roomIndex: rm.roomIndex,
      sessionId,
      wsInfo: detail.websocket,
      isHost: false,
      onChat,
      onNote,
      onStompError,
      onErrorQueue,
      onDisconnect,
    });
    lc.noteId = crypto.randomUUID();
    lc.learnerIdx = l.idx;
    learnerClients.push(lc);
  }
}

const allClients = [hostClient, ...learnerClients];
const connectT0 = performance.now();
const connectResults = await Promise.all(allClients.map(c => c.connect(20000)));
const connectWallMs = +(performance.now() - connectT0).toFixed(2);
const connectSuccess = connectResults.filter(r => r.ok).length;
const connectStats = statsOf(connectResults.filter(r => r.ok).map(r => r.connectMs));
console.log(`Connected ${connectSuccess}/${allClients.length} in ${connectWallMs}ms (p95=${connectStats.p95}ms)`);
await sleep(1000);

// Initial note CREATE for every learner
for (let i = 0; i < learnerClients.length; i++) {
  const lc = learnerClients[i];
  if (lc.connected) {
    lc.sendNote('CREATE', {
      id: lc.noteId,
      content: `init|${lc.label}`,
      posX: 1.0,
      posY: lc.learnerIdx,
      color: '#A7F3D0',
    });
  }
  if (i % 25 === 24) await sleep(50);
}
await sleep(2500);

const sampler = new DockerStatsSampler(testName, DOCKER_CSV);
sampler.start(30000);

measuring = true;
windowStartPerf = performance.now();
const timers = [];
const chatSeq = new Int32Array(learnerClients.length);
const noteSeq = new Int32Array(learnerClients.length);

for (let i = 0; i < learnerClients.length; i++) {
  const lc = learnerClients[i];
  const chatOffset = Math.floor((i * chatIntervalMs) / learnerClients.length);
  const noteOffset = Math.floor((i * noteIntervalMs) / learnerClients.length);

  timers.push(setTimeout(() => {
    const sendOneChat = () => {
      if (!measuring || !lc.connected) return;
      const seq = ++chatSeq[i];
      const minIdx = currentMinuteIdx();
      const sendPerf = performance.now();
      const key = `c:${lc.label}:${seq}`;
      msgMap.set(key, { type: 'chat', sender: lc.label, seq, roomIndex: lc.roomIndex, minIdx, expected: learnersPerRoom, received: 0, lats: [] });
      sentCounts.chat++;
      expectedCounts.chat += learnersPerRoom;
      minBuckets[minIdx].chatSent++;
      minBuckets[minIdx].chatExpected += learnersPerRoom;
      lc.sendChat(`c|${lc.label}|${seq}|${sendPerf.toFixed(2)}`);
    };
    sendOneChat();
    timers.push(setInterval(sendOneChat, chatIntervalMs));
  }, chatOffset));

  timers.push(setTimeout(() => {
    const sendOneNote = () => {
      if (!measuring || !lc.connected) return;
      const seq = ++noteSeq[i];
      const minIdx = currentMinuteIdx();
      const sendPerf = performance.now();
      const key = `n:${lc.label}:${seq}`;
      msgMap.set(key, { type: 'note_update', sender: lc.label, seq, roomIndex: lc.roomIndex, minIdx, expected: learnersPerRoom, received: 0, lats: [] });
      sentCounts.note_update++;
      expectedCounts.note_update += learnersPerRoom;
      minBuckets[minIdx].noteSent++;
      minBuckets[minIdx].noteExpected += learnersPerRoom;
      lc.sendNote('UPDATE', {
        id: lc.noteId,
        content: `n|${lc.label}|${seq}|${sendPerf.toFixed(2)}`,
        posX: +(seq * 2.5).toFixed(1),
        posY: lc.learnerIdx,
        color: '#A7F3D0',
      });
    };
    sendOneNote();
    timers.push(setInterval(sendOneNote, noteIntervalMs));
  }, noteOffset));
}

// Log progress every minute for 20 minutes
for (let m = 1; m <= 20; m++) {
  await sleep(60000);
  const b = minBuckets[m - 1];
  const cs = statsOf(b.chatLats);
  const ns = statsOf(b.noteLats);
  const latestDocker = sampler.samples[sampler.samples.length - 1];
  console.log(`[Test2 min ${String(m).padStart(2, '0')}/20] chat p95=${cs.p95}ms (recv ${b.chatReceived}/${b.chatExpected}) | note p95=${ns.p95}ms (recv ${b.noteReceived}/${b.noteExpected}) | disc=${b.disconnects} errs=${b.stompErrors}/${b.queueErrors} | mem=${latestDocker?.memMiB ?? '?'}MiB cpu=${latestDocker?.cpuPct ?? '?'}%`);
}

// Stop sending & drain 5s
for (const t of timers) { clearTimeout(t); clearInterval(t); }
await sleep(5000);
measuring = false;
sampler.sampleOnce();
await sleep(1000);
sampler.stop();

// Compute sequence-gap loss across all (receiver, sender) pairs within each room
let chatSeqGaps = 0;
let noteSeqGaps = 0;
for (const rm of roomAssignments) {
  const roomLabels = rm.learners.map(l => `L${String(l.idx).padStart(3, '0')}`);
  for (const sender of rm.learners) {
    const sLabel = `L${String(sender.idx).padStart(3, '0')}`;
    const maxChat = chatSeq[sender.idx];
    const maxNote = noteSeq[sender.idx];
    for (const rLabel of roomLabels) {
      const cSet = recvSeqSets.get(`${rLabel}|c|${sLabel}`) || new Set();
      for (let s = 1; s <= maxChat; s++) { if (!cSet.has(s)) chatSeqGaps++; }
      const nSet = recvSeqSets.get(`${rLabel}|n|${sLabel}`) || new Set();
      for (let s = 1; s <= maxNote; s++) { if (!nSet.has(s)) noteSeqGaps++; }
    }
  }
}

// Re-login host (fresh JWT after 20 min!) and complete session
const freshHost = await login('instructor@class2life.com', 'instructor123');
const compRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, freshHost.token, { status: 'COMPLETED' });
if (compRes.status !== 200) throw new Error(`COMPLETED failed: ${compRes.status} ${compRes.text}`);

await Promise.all(allClients.map(c => c.close()));

// Verify saved whiteboards match client last-seen state via API-48, MinIO, and read-only SQL
const histRes = await api('GET', `/api/live-sessions/${sessionId}/history`, freshHost.token);
const histRooms = histRes.json?.data?.rooms || [];
const sqlRooms = querySql(`SELECT id, name, final_whiteboard_url FROM breakout_rooms WHERE session_id = '${sessionId}' ORDER BY name;`);
const sqlNoteCounts = querySql(`SELECT br.name, count(wn.id) FROM breakout_rooms br LEFT JOIN whiteboard_notes wn ON wn.room_id = br.id WHERE br.session_id = '${sessionId}' GROUP BY br.name ORDER BY br.name;`);

const whiteboardVerification = [];
let allRoomsMatch = true;
for (const rm of roomAssignments) {
  const expectedMap = clientBoardByRoom.get(rm.roomId);
  const histRm = histRooms.find(r => r.id === rm.roomId);
  const api48Notes = histRm?.notes || [];

  // Check MinIO JSON snapshot directly
  const minioUrl = `http://127.0.0.1:9000/class2life/whiteboards/${sessionId}/${rm.roomId}.json`;
  const minioRes = await fetch(minioUrl);
  let minioNotes = [];
  if (minioRes.status === 200) {
    minioNotes = await minioRes.json();
  }

  let minioMatches = minioNotes.length === expectedMap.size;
  const mismatches = [];
  for (const [nid, exp] of expectedMap.entries()) {
    const mNote = minioNotes.find(n => n.id === nid);
    if (!mNote || mNote.content !== exp.content || mNote.posX !== exp.posX || mNote.posY !== exp.posY || mNote.color !== exp.color || mNote.createdBy !== exp.createdBy) {
      minioMatches = false;
      mismatches.push({ nid, expected: exp, actualMinio: mNote || null });
    }
  }

  // Also verify API-48 notes (DB whiteboard_notes rows have DB-generated ids, so match by content+posX+posY+createdBy)
  let dbMatches = api48Notes.length === expectedMap.size;
  for (const exp of expectedMap.values()) {
    const found = api48Notes.some(n => n.content === exp.content && n.posX === exp.posX && n.posY === exp.posY && n.color === exp.color && n.createdBy === exp.createdBy);
    if (!found) dbMatches = false;
  }

  if (!minioMatches || !dbMatches || minioRes.status !== 200) allRoomsMatch = false;
  whiteboardVerification.push({
    room: rm.name,
    roomId: rm.roomId,
    expectedNotes: expectedMap.size,
    minioStatus: minioRes.status,
    minioCount: minioNotes.length,
    minioMatches,
    api48Count: api48Notes.length,
    dbMatches,
    finalWhiteboardUrl: histRm?.finalWhiteboardUrl || null,
    mismatches: mismatches.slice(0, 5),
  });
}

const beLogs = getBackendErrorsSince(phaseStartIso);

// Write per-minute CSV
for (const b of minBuckets) {
  const cs = statsOf(b.chatLats);
  const ns = statsOf(b.noteLats);
  const cLoss = b.chatExpected > 0 ? +(((b.chatExpected - b.chatReceived) / b.chatExpected) * 100).toFixed(4) : 0;
  const nLoss = b.noteExpected > 0 ? +(((b.noteExpected - b.noteReceived) / b.noteExpected) * 100).toFixed(4) : 0;
  fs.appendFileSync(
    PER_MIN_CSV,
    `${b.minute},${b.chatSent},${b.chatExpected},${b.chatReceived},${cLoss},${cs.p50 ?? ''},${cs.p95 ?? ''},${cs.p99 ?? ''},${cs.max ?? ''},${b.noteSent},${b.noteExpected},${b.noteReceived},${nLoss},${ns.p50 ?? ''},${ns.p95 ?? ''},${ns.p99 ?? ''},${ns.max ?? ''},${b.disconnects},${b.stompErrors},${b.queueErrors}\n`
  );
}

// Append raw per-message CSV rows
const rawStream = fs.createWriteStream(RAW_MSG_CSV, { flags: 'a' });
for (const entry of msgMap.values()) {
  const s = statsOf(entry.lats);
  const loss = Math.max(0, entry.expected - entry.received);
  rawStream.write(`${testName},${entry.type},${entry.sender},${entry.seq},${entry.roomIndex},${entry.expected},${entry.received},${loss},${s.min ?? ''},${s.p50 ?? ''},${s.p95 ?? ''},${s.max ?? ''}\n`);
}
await new Promise(res => rawStream.end(res));

const typeSummaries = {};
for (const msgType of ['chat', 'note_update']) {
  const s = statsOf(allLats[msgType]);
  const sent = sentCounts[msgType];
  const exp = expectedCounts[msgType];
  const act = receivedCounts[msgType];
  const lossPct = exp > 0 ? +(((exp - act) / exp) * 100).toFixed(4) : 0;
  typeSummaries[msgType] = { sent, expectedReceives: exp, actualReceives: act, lossPct, ...s };
  fs.appendFileSync(
    SUMMARY_CSV,
    `${testName},${numLearners},10,${durationSec},${connectSuccess},${allClients.length},${connectWallMs},${connectStats.p95 ?? ''},${msgType},${sent},${exp},${act},${lossPct},${s.min ?? ''},${s.p50 ?? ''},${s.p95 ?? ''},${s.p99 ?? ''},${s.max ?? ''},${s.mean ?? ''},${stompErrors.length},${queueErrors.length},${disconnects.length},${beLogs.errorCount}\n`
  );
}

const out = {
  testName,
  sessionId,
  durationSec,
  connect: { success: connectSuccess, total: allClients.length, wallMs: connectWallMs, ...connectStats },
  messages: typeSummaries,
  sequenceGaps: { chatSeqGaps, noteSeqGaps },
  disconnectsCount: disconnects.length,
  disconnectsSample: disconnects.slice(0, 10),
  stompErrorsCount: stompErrors.length,
  queueErrorsCount: queueErrors.length,
  dockerSamples: sampler.samples,
  whiteboardAllRoomsMatch: allRoomsMatch,
  whiteboardVerification,
  sqlRooms,
  sqlNoteCounts,
  backendErrors: beLogs,
};
fs.writeFileSync(`${SCRATCH_DIR}\\test2_20min.json`, JSON.stringify(out, null, 2));
console.log('\n=== TEST 2 COMPLETE ===');
console.log(JSON.stringify({
  messages: out.messages,
  sequenceGaps: out.sequenceGaps,
  disconnects: out.disconnectsCount,
  whiteboardAllRoomsMatch: out.whiteboardAllRoomsMatch,
  backendErrors: out.backendErrors.errorCount,
}, null, 2));

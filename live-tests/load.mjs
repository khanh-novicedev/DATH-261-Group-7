import fs from 'node:fs';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  REPO_DIR, SCRATCH_DIR, sleep, api, login, ensurePoolSetup, loginLearners,
  createLiveSession, LoadClient, statsOf, DockerStatsSampler, getBackendErrorsSince
} from './lib.mjs';

const SUMMARY_CSV = `${SCRATCH_DIR}\\load-test-summary.csv`;
const DOCKER_CSV = `${SCRATCH_DIR}\\load-test-docker-stats.csv`;
const RAW_MSG_CSV = `${SCRATCH_DIR}\\load-test-messages-raw.csv`;

const numLearners = Number(process.argv[2] ?? 100); // node load.mjs 200
const testName = `Test1_${numLearners}learners`;
const learnersPerRoom = 10;
const durationSec = 300;
const chatIntervalMs = 2000;
const noteIntervalMs = 5000;
const broadcastIntervalMs = 30000;

console.log(`\n================ ${testName} (${numLearners} learners, ${numLearners / 10} rooms, 300s) ================`);
const phaseStartIso = new Date().toISOString();

const pool = await ensurePoolSetup(numLearners);
const hostAuth = await login('instructor@class2life.com', 'instructor123');
const authedLearners = await loginLearners(pool.learners.slice(0, numLearners), 15);
const { sessionId, detail, roomAssignments } = await createLiveSession(hostAuth.token, pool.liveLessonId, authedLearners, learnersPerRoom);
const stRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, hostAuth.token, { status: 'ONGOING' });
if (stRes.status !== 200) throw new Error(`ONGOING failed: ${stRes.status} ${stRes.text}`);

const msgMap = new Map();
const allLats = { chat: [], note_update: [], broadcast: [] };
const sentCounts = { chat: 0, note_update: 0, broadcast: 0 };
const expectedCounts = { chat: 0, note_update: 0, broadcast: 0 };
const receivedCounts = { chat: 0, note_update: 0, broadcast: 0 };
const stompErrors = [];
const queueErrors = [];
const disconnects = [];
let measuring = false;

const onChat = (client, msg, recvMs) => {
  if (!measuring || !msg || !msg.content) return;
  const parts = msg.content.split('|');
  if (parts.length < 4) return;
  const prefix = parts[0];
  const type = prefix === 'b' ? 'broadcast' : (prefix === 'c' ? 'chat' : null);
  if (!type) return;
  const lat = Math.max(0, +(recvMs - parseFloat(parts[3])).toFixed(2));
  const entry = msgMap.get(`${prefix}:${parts[1]}:${parts[2]}`);
  if (entry) { entry.received++; entry.lats.push(lat); }
  receivedCounts[type]++;
  allLats[type].push(lat);
};

const onNote = (client, msg, recvMs) => {
  if (!measuring || !msg || msg.action !== 'UPDATE' || !msg.note?.content) return;
  const parts = msg.note.content.split('|');
  if (parts.length < 4 || parts[0] !== 'n') return;
  const lat = Math.max(0, +(recvMs - parseFloat(parts[3])).toFixed(2));
  const entry = msgMap.get(`n:${parts[1]}:${parts[2]}`);
  if (entry) { entry.received++; entry.lats.push(lat); }
  receivedCounts.note_update++;
  allLats.note_update.push(lat);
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
  onStompError: (e) => stompErrors.push(e),
  onErrorQueue: (e) => queueErrors.push(e),
  onDisconnect: (d) => disconnects.push(d),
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
      onChat,
      onNote,
      onStompError: (e) => stompErrors.push(e),
      onErrorQueue: (e) => queueErrors.push(e),
      onDisconnect: (d) => disconnects.push(d),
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

for (let i = 0; i < learnerClients.length; i++) {
  const lc = learnerClients[i];
  if (lc.connected) {
    lc.sendNote('CREATE', { id: lc.noteId, content: `init|${lc.label}`, posX: 1.0, posY: lc.learnerIdx, color: '#FFE066' });
  }
  if (i % 25 === 24) await sleep(50);
}
await sleep(2500);

const sampler = new DockerStatsSampler(testName, DOCKER_CSV);
sampler.start(30000);

measuring = true;
const timers = [];
const chatSeq = new Int32Array(learnerClients.length);
const noteSeq = new Int32Array(learnerClients.length);
let bcSeq = 0;

for (let i = 0; i < learnerClients.length; i++) {
  const lc = learnerClients[i];
  const chatOffset = Math.floor((i * chatIntervalMs) / learnerClients.length);
  const noteOffset = Math.floor((i * noteIntervalMs) / learnerClients.length);

  timers.push(setTimeout(() => {
    const sendOneChat = () => {
      if (!measuring || !lc.connected) return;
      const seq = ++chatSeq[i];
      const sendPerf = performance.now();
      msgMap.set(`c:${lc.label}:${seq}`, { type: 'chat', sender: lc.label, seq, roomIndex: lc.roomIndex, expected: learnersPerRoom, received: 0, lats: [] });
      sentCounts.chat++;
      expectedCounts.chat += learnersPerRoom;
      lc.sendChat(`c|${lc.label}|${seq}|${sendPerf.toFixed(2)}`);
    };
    sendOneChat();
    timers.push(setInterval(sendOneChat, chatIntervalMs));
  }, chatOffset));

  timers.push(setTimeout(() => {
    const sendOneNote = () => {
      if (!measuring || !lc.connected) return;
      const seq = ++noteSeq[i];
      const sendPerf = performance.now();
      msgMap.set(`n:${lc.label}:${seq}`, { type: 'note_update', sender: lc.label, seq, roomIndex: lc.roomIndex, expected: learnersPerRoom, received: 0, lats: [] });
      sentCounts.note_update++;
      expectedCounts.note_update += learnersPerRoom;
      lc.sendNote('UPDATE', { id: lc.noteId, content: `n|${lc.label}|${seq}|${sendPerf.toFixed(2)}`, posX: +(seq * 1.5).toFixed(1), posY: lc.learnerIdx, color: '#FFE066' });
    };
    sendOneNote();
    timers.push(setInterval(sendOneNote, noteIntervalMs));
  }, noteOffset));
}

timers.push(setTimeout(() => {
  const sendOneBc = () => {
    if (!measuring || !hostClient.connected) return;
    const seq = ++bcSeq;
    const sendPerf = performance.now();
    msgMap.set(`b:host:${seq}`, { type: 'broadcast', sender: 'host', seq, roomIndex: -1, expected: numLearners, received: 0, lats: [] });
    sentCounts.broadcast++;
    expectedCounts.broadcast += numLearners;
    hostClient.sendBroadcast(`b|host|${seq}|${sendPerf.toFixed(2)}`);
  };
  sendOneBc();
  timers.push(setInterval(sendOneBc, broadcastIntervalMs));
}, 15000));

for (let sec = 60; sec <= durationSec; sec += 60) {
  await sleep(60000);
  const cSt = statsOf(allLats.chat);
  const nSt = statsOf(allLats.note_update);
  const bSt = statsOf(allLats.broadcast);
  console.log(`[${testName} t=${sec}s/${durationSec}s] chat: sent=${sentCounts.chat} recv=${receivedCounts.chat} p95=${cSt.p95}ms | note: sent=${sentCounts.note_update} recv=${receivedCounts.note_update} p95=${nSt.p95}ms | bc: sent=${sentCounts.broadcast} p95=${bSt.p95}ms | errs=${stompErrors.length}/${queueErrors.length} disc=${disconnects.length}`);
}

for (const t of timers) { clearTimeout(t); clearInterval(t); }
await sleep(4000);
measuring = false;
sampler.sampleOnce();
await sleep(1000);
sampler.stop();

await Promise.all(allClients.map(c => c.close()));
const freshHost = await login('instructor@class2life.com', 'instructor123');
await api('PATCH', `/api/live-sessions/${sessionId}/status`, freshHost.token, { status: 'COMPLETED' });

const beLogs = getBackendErrorsSince(phaseStartIso);
const realErrors = beLogs.sampleErrors.filter(l => /\sERROR\s|Exception:|Caused by:/.test(l)).length;

const rawStream = fs.createWriteStream(RAW_MSG_CSV, { flags: 'a' });
for (const entry of msgMap.values()) {
  const s = statsOf(entry.lats);
  const loss = Math.max(0, entry.expected - entry.received);
  rawStream.write(`${testName},${entry.type},${entry.sender},${entry.seq},${entry.roomIndex},${entry.expected},${entry.received},${loss},${s.min ?? ''},${s.p50 ?? ''},${s.p95 ?? ''},${s.max ?? ''}\n`);
}
await new Promise(res => rawStream.end(res));

const typeSummaries = {};
for (const msgType of ['chat', 'note_update', 'broadcast']) {
  const s = statsOf(allLats[msgType]);
  const sent = sentCounts[msgType];
  const exp = expectedCounts[msgType];
  const act = receivedCounts[msgType];
  const lossPct = exp > 0 ? +(((exp - act) / exp) * 100).toFixed(4) : 0;
  typeSummaries[msgType] = { sent, expectedReceives: exp, actualReceives: act, lossPct, ...s };
  fs.appendFileSync(
    SUMMARY_CSV,
    `${testName},${numLearners},${numLearners / 10},${durationSec},${connectSuccess},${allClients.length},${connectWallMs},${connectStats.p95 ?? ''},${msgType},${sent},${exp},${act},${lossPct},${s.min ?? ''},${s.p50 ?? ''},${s.p95 ?? ''},${s.p99 ?? ''},${s.max ?? ''},${s.mean ?? ''},${stompErrors.length},${queueErrors.length},${disconnects.length},${realErrors}\n`
  );
}

const out = {
  testName,
  sessionId,
  connect: { success: connectSuccess, total: allClients.length, wallMs: connectWallMs, ...connectStats },
  messages: typeSummaries,
  stompErrors: stompErrors.length,
  queueErrors: queueErrors.length,
  disconnects: disconnects.length,
  dockerSamples: sampler.samples,
  backendErrors: realErrors,
};
fs.writeFileSync(`${SCRATCH_DIR}\\load_${numLearners}.json`, JSON.stringify(out, null, 2));
console.log(`\n=== LOAD TEST (${numLearners} LEARNERS) COMPLETE ===`);
console.log(JSON.stringify({ connect: out.connect, messages: out.messages, stompErrors: out.stompErrors, queueErrors: out.queueErrors, disconnects: out.disconnects, backendErrors: out.backendErrors }, null, 2));

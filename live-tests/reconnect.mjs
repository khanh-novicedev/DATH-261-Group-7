import fs from 'node:fs';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  REPO_DIR, SCRATCH_DIR, sleep, api, login, ensurePoolSetup, loginLearners,
  createLiveSession, LoadClient, statsOf, initCsvFile, getBackendErrorsSince
} from './lib.mjs';

const RECONN_3B_CSV = `${SCRATCH_DIR}\\load-test-reconnect-3b.csv`;
initCsvFile(
  RECONN_3B_CSV,
  'client,room,reconnectOk,reconnectConnectMs,api50Status,api50Ms,bufferedChatCount,bufferedNoteCount,notesEqualAlwaysOnline,noteCountClient,noteCountReference,msgCountClient,msgCountApi48,msgsEqualApi48,duplicateMsgIds'
);

console.log('\n================ Test 3b: Reconnect with API-50 State Recovery (100 learners, drop 10 for 15s) ================');
const phaseStartIso = new Date().toISOString();
const pool = await ensurePoolSetup(100);
const hostAuth = await login('instructor@class2life.com', 'instructor123');
const authedLearners = await loginLearners(pool.learners.slice(0, 100), 15);
const { sessionId, detail, roomAssignments } = await createLiveSession(hostAuth.token, pool.liveLessonId, authedLearners, 10);

const stRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, hostAuth.token, { status: 'ONGOING' });
if (stRes.status !== 200) throw new Error(`ONGOING failed: ${stRes.status} ${stRes.text}`);

const dropIndices = new Set([0, 1, 2, 3, 4, 10, 11, 12, 13, 14]); // 5 in Room 01, 5 in Room 02
const stateByClient = new Map();

function applyNoteEvent(boardMap, evt) {
  if (!evt || !evt.note) return;
  if (evt.action === 'CREATE' || evt.action === 'UPDATE') {
    boardMap.set(evt.note.id, {
      id: evt.note.id,
      content: evt.note.content,
      posX: evt.note.posX,
      posY: evt.note.posY,
      color: evt.note.color,
    });
  } else if (evt.action === 'DELETE') {
    boardMap.delete(evt.note.id);
  }
}

function applyChatEvent(msgMap, msg) {
  if (!msg || !msg.id) return;
  if (!msgMap.has(msg.id)) {
    msgMap.set(msg.id, msg);
  }
}

function boardsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [id, na] of a.entries()) {
    const nb = b.get(id);
    if (!nb) return false;
    if (na.content !== nb.content || na.posX !== nb.posX || na.posY !== nb.posY || na.color !== nb.color) {
      return false;
    }
  }
  return true;
}

const stompErrors = [];
const queueErrors = [];
const learnerClients = [];

for (const rm of roomAssignments) {
  for (const l of rm.learners) {
    const label = `L${String(l.idx).padStart(3, '0')}`;
    const st = {
      label,
      roomName: rm.name,
      roomId: rm.roomId,
      roomIndex: rm.roomIndex,
      buffering: false,
      chatBuffer: [],
      noteBuffer: [],
      board: new Map(),
      messages: new Map(),
      allReceivedChatIds: [], // to also check duplicate insertion if any bug
      reconnectOk: false,
      reconnectConnectMs: null,
      api50Status: null,
      api50Ms: null,
      bufferedChatCount: 0,
      bufferedNoteCount: 0,
    };
    stateByClient.set(label, st);

    const lc = new LoadClient({
      label,
      userId: l.id,
      token: l.token,
      roomId: rm.roomId,
      roomIndex: rm.roomIndex,
      sessionId,
      wsInfo: detail.websocket,
      onChat: (client, msg) => {
        if (!msg) return;
        if (st.buffering) {
          st.chatBuffer.push(msg);
        } else {
          applyChatEvent(st.messages, msg);
        }
      },
      onNote: (client, msg) => {
        if (!msg) return;
        if (st.buffering) {
          st.noteBuffer.push(msg);
        } else {
          applyNoteEvent(st.board, msg);
        }
      },
      onStompError: (e) => stompErrors.push(e),
      onErrorQueue: (e) => queueErrors.push(e),
    });
    lc.noteId = crypto.randomUUID();
    lc.learnerIdx = l.idx;
    lc.roomName = rm.name;
    learnerClients.push(lc);
  }
}

const connRes = await Promise.all(learnerClients.map(c => c.connect(20000)));
console.log(`Test 3b initial connect: ${connRes.filter(r => r.ok).length}/${learnerClients.length}`);
await sleep(1000);

// Initial note CREATE for every learner + 2 pre-drop chats in Room 01 and Room 02
for (let i = 0; i < learnerClients.length; i++) {
  const c = learnerClients[i];
  c.sendNote('CREATE', { id: c.noteId, content: `init|${c.label}`, posX: 1, posY: c.learnerIdx, color: '#FDE68A' });
  if (i % 25 === 24) await sleep(50);
}
learnerClients[5].sendChat('pre|R01|1');
learnerClients[15].sendChat('pre|R02|1');
await sleep(2000);

// API-50 access control checks:
// 1) Learner of Room 01 calling API-50 for Room 02 -> 403 NOT_IN_ROOM
const otherRoomRes = await api('GET', `/api/live-sessions/${sessionId}/rooms/${roomAssignments[1].roomId}/state`, learnerClients[0].token);
// 2) Wrong roomId -> 404 ROOM_NOT_FOUND
const wrongRoomRes = await api('GET', `/api/live-sessions/${sessionId}/rooms/${crypto.randomUUID()}/state`, learnerClients[0].token);
console.log(`API-50 auth checks: otherRoom=${otherRoomRes.status} (${otherRoomRes.json?.errorCode}), wrongRoom=${wrongRoomRes.status} (${wrongRoomRes.json?.errorCode})`);

// Force-drop 10 clients (hard TCP close)
const droppedClients = learnerClients.filter(c => dropIndices.has(c.learnerIdx));
const activeClients = learnerClients.filter(c => !dropIndices.has(c.learnerIdx));
console.log(`Force-closing 10 clients: ${droppedClients.map(c => c.label).join(', ')}`);
for (const dc of droppedClients) {
  dc.forceDrop();
  // Simulate cold reload / lost local memory on reconnect (clear local board & chat before reconnect)
  const st = stateByClient.get(dc.label);
  st.board.clear();
  st.messages.clear();
}
await sleep(500);

// Active senders in Rooms 01 and 02 continuously send chat every 1.5s and note UPDATE every 3s
// throughout the 15s drop AND right across the reconnect window + 8s post-reconnect!
let sending = true;
let seq = 0;
const timers = [];
const extraCreatedNoteIds = [];

// Also create 1 new note and delete 1 note in each of Room 01 & Room 02 during the drop
for (const refIdx of [5, 15]) {
  const refClient = learnerClients[refIdx];
  const tempId = crypto.randomUUID();
  const keptId = crypto.randomUUID();
  extraCreatedNoteIds.push({ refIdx, tempId, keptId });
  refClient.sendNote('CREATE', { id: tempId, content: `temp|${refClient.label}`, posX: 77, posY: 77, color: '#FCA5A5' });
  refClient.sendNote('CREATE', { id: keptId, content: `added_during_drop|${refClient.label}`, posX: 88, posY: 88, color: '#86EFAC' });
}

for (const ac of activeClients) {
  if (ac.roomIndex <= 1) {
    const sendChat = () => {
      if (!sending) return;
      ac.sendChat(`live|c|${ac.label}|${++seq}`);
    };
    const sendNote = () => {
      if (!sending) return;
      const s = ++seq;
      ac.sendNote('UPDATE', { id: ac.noteId, content: `live|n|${ac.label}|${s}`, posX: +(10 + (s % 500)), posY: ac.learnerIdx, color: '#93C5FD' });
    };
    sendChat();
    sendNote();
    timers.push(setInterval(sendChat, 1500));
    timers.push(setInterval(sendNote, 3000));
  }
}

// Delete the temp notes at t=7s into the drop
await sleep(7000);
for (const item of extraCreatedNoteIds) {
  learnerClients[item.refIdx].sendNote('DELETE', { id: item.tempId });
}

// Finish remaining 8s of the 15s drop
await sleep(8000);

// Reconnect all 10 dropped clients WHILE active senders are STILL sending live events!
// Exact API-50 recovery protocol:
//   1) Enable buffering -> CONNECT + subscribe to chat & notes
//   2) Call API-50 GET /api/live-sessions/{sessionId}/rooms/{roomId}/state
//   3) Load snapshot (notes + messages), then apply buffered events in order (dedup chat by id)
//   4) Disable buffering -> continue applying live events directly
console.log('Reconnecting 10 dropped clients with API-50 buffer->fetch->apply recovery...');
await Promise.all(droppedClients.map(async (dc) => {
  const st = stateByClient.get(dc.label);
  st.chatBuffer = [];
  st.noteBuffer = [];
  st.buffering = true;

  const r = await dc.connect(15000);
  st.reconnectOk = r.ok;
  st.reconnectConnectMs = r.connectMs;

  // Brief 150ms pause so subscriptions are live and actively buffering concurrent events during API-50 fetch
  await sleep(150);

  const tApi = performance.now();
  const stateRes = await api('GET', `/api/live-sessions/${sessionId}/rooms/${dc.roomId}/state`, dc.token);
  st.api50Ms = +(performance.now() - tApi).toFixed(2);
  st.api50Status = stateRes.status;

  if (stateRes.status === 200 && stateRes.json?.data) {
    const snap = stateRes.json.data;
    // 1) Draw from API-50 snapshot
    st.board.clear();
    for (const n of (snap.notes || [])) {
      st.board.set(n.id, { id: n.id, content: n.content, posX: n.posX, posY: n.posY, color: n.color });
    }
    st.messages.clear();
    for (const m of (snap.messages || [])) {
      applyChatEvent(st.messages, m);
    }
    // 2) Apply buffered events on top
    st.bufferedChatCount = st.chatBuffer.length;
    st.bufferedNoteCount = st.noteBuffer.length;
    for (const m of st.chatBuffer) applyChatEvent(st.messages, m);
    for (const ne of st.noteBuffer) applyNoteEvent(st.board, ne);
    st.chatBuffer = [];
    st.noteBuffer = [];
  }
  st.buffering = false;
}));

// Let traffic run for 8 more seconds after reconnect, then stop & drain 3s
await sleep(8000);
sending = false;
for (const t of timers) clearInterval(t);
await sleep(3000);

// Close clients and move session to COMPLETED to fetch API-48 history
await Promise.all(learnerClients.map(c => c.close()));
const freshHost = await login('instructor@class2life.com', 'instructor123');
const compRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, freshHost.token, { status: 'COMPLETED' });
if (compRes.status !== 200) throw new Error(`COMPLETED failed: ${compRes.status} ${compRes.text}`);
const histRes = await api('GET', `/api/live-sessions/${sessionId}/history`, freshHost.token);
const histRooms = histRes.json?.data?.rooms || [];

// Compare each dropped client against always-online reference client (L005 for Room 01, L015 for Room 02) and API-48
const refStateByRoom = new Map([
  [roomAssignments[0].roomId, stateByClient.get('L005')],
  [roomAssignments[1].roomId, stateByClient.get('L015')],
]);

const perClient = [];
for (const dc of droppedClients) {
  const st = stateByClient.get(dc.label);
  const refSt = refStateByRoom.get(dc.roomId);
  const histRm = histRooms.find(r => r.id === dc.roomId);
  const api48Msgs = histRm?.messages || [];

  const notesMatch = boardsEqual(st.board, refSt.board);

  // Compare messages against API-48:
  // API-48 RoomHistoryResponse messages may or may not include `id`; check!
  const api48Count = api48Msgs.length;
  const clientMsgList = Array.from(st.messages.values());
  const uniqueIds = new Set(clientMsgList.map(m => m.id));
  const duplicateIds = clientMsgList.length - uniqueIds.size;

  // Also compare exact content multiset against API-48 AND exact ID set against always-online reference client
  const clientContents = clientMsgList.map(m => m.content).sort();
  const api48Contents = api48Msgs.map(m => m.content).sort();
  const msgsEqualApi48 = (clientMsgList.length === api48Count) && (duplicateIds === 0) &&
    clientContents.every((c, idx) => c === api48Contents[idx]);

  const row = {
    client: dc.label,
    room: st.roomName,
    reconnectOk: st.reconnectOk,
    reconnectConnectMs: st.reconnectConnectMs,
    api50Status: st.api50Status,
    api50Ms: st.api50Ms,
    bufferedChatCount: st.bufferedChatCount,
    bufferedNoteCount: st.bufferedNoteCount,
    notesEqualAlwaysOnline: notesMatch ? 'yes' : 'no',
    noteCountClient: st.board.size,
    noteCountReference: refSt.board.size,
    msgCountClient: clientMsgList.length,
    msgCountApi48: api48Count,
    msgsEqualApi48: msgsEqualApi48 ? 'yes' : 'no',
    duplicateMsgIds: duplicateIds,
  };
  perClient.push(row);
  fs.appendFileSync(
    RECONN_3B_CSV,
    `${row.client},${row.room},${row.reconnectOk},${row.reconnectConnectMs},${row.api50Status},${row.api50Ms},${row.bufferedChatCount},${row.bufferedNoteCount},${row.notesEqualAlwaysOnline},${row.noteCountClient},${row.noteCountReference},${row.msgCountClient},${row.msgCountApi48},${row.msgsEqualApi48},${row.duplicateMsgIds}\n`
  );
}

const beLogs = getBackendErrorsSince(phaseStartIso);
const realErrors = beLogs.sampleErrors.filter(l => /\sERROR\s|Exception:|Caused by:/.test(l));

const out = {
  testName: 'Test3b_Reconnect_API50',
  sessionId,
  api50AuthChecks: {
    otherRoomLearner: { status: otherRoomRes.status, errorCode: otherRoomRes.json?.errorCode, message: otherRoomRes.json?.message },
    wrongRoomId: { status: wrongRoomRes.status, errorCode: wrongRoomRes.json?.errorCode, message: wrongRoomRes.json?.message },
  },
  allNotesConverged: perClient.every(r => r.notesEqualAlwaysOnline === 'yes'),
  allMsgsMatchedApi48: perClient.every(r => r.msgsEqualApi48 === 'yes'),
  perClient,
  stompErrors: stompErrors.length,
  queueErrors: queueErrors.length,
  backendErrors: realErrors.length,
  backendErrorSample: realErrors.slice(0, 5),
};
fs.writeFileSync(`${SCRATCH_DIR}\\test3b_reconnect.json`, JSON.stringify(out, null, 2));
console.log('\n=== TEST 3b COMPLETE ===');
console.log(JSON.stringify(out, null, 2));

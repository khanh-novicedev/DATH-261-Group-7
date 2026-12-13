import { Client } from '@stomp/stompjs';
import WebSocket from 'ws';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

Object.assign(global, { WebSocket });

const BASE = 'http://127.0.0.1:8080';
const WS_URL = 'ws://127.0.0.1:8080/ws';
const RUN = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(4, 14);

const results = [];

function record(id, expected, actual, pass, extra = null) {
  results.push({ id, expected, actual, result: pass ? 'PASS' : 'FAIL', extra });
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${id} | expected: ${expected} | actual: ${actual}`);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function api(method, path, token = null, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

async function login(email, password) {
  const r = await api('POST', '/api/auth/login', null, { email, password });
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status} ${r.text}`);
  return { token: r.json.data.accessToken, user: r.json.data.user };
}

async function registerAndLogin(label, role = 'LEARNER') {
  const email = `stomp-${label}-${RUN}@test.local`;
  const password = `Stomp-${RUN}-pw!`;
  const fullName = `STOMP ${label} ${RUN}`;
  const r = await api('POST', '/api/auth/register', null, { fullName, email, password, role });
  if (r.status !== 201) throw new Error(`Register failed for ${email}: ${r.status} ${r.text}`);
  const l = await login(email, password);
  return { id: r.json.data.id, fullName, email, token: l.token };
}

class StompTester {
  constructor(name) {
    this.name = name;
    this.client = null;
    this.messages = [];
    this.stompErrors = [];
    this.wsCloses = [];
    this.connected = false;
    this.waiters = [];
  }

  connect(token, timeoutMs = 4000) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (outcome) => {
        if (!settled) { settled = true; clearTimeout(timer); resolve(outcome); }
      };
      const timer = setTimeout(() => done({ status: 'TIMEOUT' }), timeoutMs);

      const connectHeaders = {};
      if (token !== null && token !== undefined) {
        connectHeaders['Authorization'] = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
      }

      this.client = new Client({
        webSocketFactory: () => new WebSocket(WS_URL),
        connectHeaders,
        reconnectDelay: 0,
        heartbeatIncoming: 0,
        heartbeatOutgoing: 0,
        onConnect: (frame) => {
          this.connected = true;
          done({ status: 'CONNECTED', frame: { command: frame.command, headers: frame.headers } });
        },
        onStompError: (frame) => {
          const rec = { command: frame.command, headers: frame.headers, body: frame.body };
          this.stompErrors.push(rec);
          this._notify({ kind: 'STOMP_ERROR', frame: rec });
          done({ status: 'STOMP_ERROR', frame: rec });
        },
        onWebSocketClose: (evt) => {
          this.connected = false;
          const rec = { code: evt.code, reason: evt.reason };
          this.wsCloses.push(rec);
          this._notify({ kind: 'WS_CLOSE', close: rec });
          done({ status: 'WS_CLOSE', close: rec });
        },
        onWebSocketError: (evt) => {
          this._notify({ kind: 'WS_ERROR', error: String(evt.message || evt.type) });
        },
      });

      this.client.activate();
    });
  }

  _notify(evt) {
    for (let i = this.waiters.length - 1; i >= 0; i--) {
      const w = this.waiters[i];
      if (w.pred(evt)) {
        this.waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(evt);
      }
    }
  }

  subscribe(destination) {
    return this.client.subscribe(destination, (frame) => {
      let json = null;
      try { json = JSON.parse(frame.body); } catch {}
      const rec = { destination, headers: frame.headers, body: frame.body, json };
      this.messages.push(rec);
      this._notify({ kind: 'MESSAGE', message: rec });
    });
  }

  publish(destination, bodyObj) {
    this.client.publish({
      destination,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(bodyObj),
    });
  }

  waitForMessage(pred, timeoutMs = 3000, fromIdx = 0) {
    for (let i = fromIdx; i < this.messages.length; i++) {
      if (pred(this.messages[i])) return Promise.resolve(this.messages[i]);
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(w);
        if (idx >= 0) this.waiters.splice(idx, 1);
        resolve(null);
      }, timeoutMs);
      const w = {
        pred: (evt) => evt.kind === 'MESSAGE' && pred(evt.message),
        resolve: (evt) => resolve(evt.message),
        timer,
      };
      this.waiters.push(w);
    });
  }

  waitForErrorOrClose(timeoutMs = 3000, fromErrIdx = 0, fromCloseIdx = 0) {
    if (this.stompErrors.length > fromErrIdx) {
      return Promise.resolve({ kind: 'STOMP_ERROR', frame: this.stompErrors[fromErrIdx] });
    }
    if (this.wsCloses.length > fromCloseIdx) {
      return Promise.resolve({ kind: 'WS_CLOSE', close: this.wsCloses[fromCloseIdx] });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(w);
        if (idx >= 0) this.waiters.splice(idx, 1);
        resolve(null);
      }, timeoutMs);
      const w = {
        pred: (evt) => evt.kind === 'STOMP_ERROR' || evt.kind === 'WS_CLOSE',
        resolve,
        timer,
      };
      this.waiters.push(w);
    });
  }

  async deactivate() {
    try { if (this.client) await this.client.deactivate(); } catch {}
  }
}

console.log(`=== Setup (run ${RUN}) ===`);
const host = await login('instructor@class2life.com', 'instructor123');
const hostId = host.user.id;
const learnerB = await registerAndLogin('learnerB');
const learnerC = await registerAndLogin('learnerC');
const learnerD = await registerAndLogin('learnerD');

// Create course with LIVE_PRACTICE lesson and publish
const cRes = await api('POST', '/api/courses', host.token, {
  title: `STOMP Course ${RUN}`,
  description: 'STOMP real-time test course',
  category: 'Testing',
  lessons: [
    { sequenceNumber: 1, title: 'Live Practice Lesson', type: 'LIVE_PRACTICE', contentUrl: null }
  ]
});
if (cRes.status !== 201) throw new Error(`Create course failed: ${cRes.status} ${cRes.text}`);
const courseId = cRes.json.data.id;
const liveLessonId = cRes.json.data.lessons[0].id;

const pubRes = await api('PATCH', `/api/courses/${courseId}/status`, host.token, { status: 'PUBLISHED' });
if (pubRes.status !== 200) throw new Error(`Publish course failed: ${pubRes.status} ${pubRes.text}`);

// Enrol C and D (B stays not enrolled)
for (const l of [learnerC, learnerD]) {
  const eRes = await api('POST', `/api/courses/${courseId}/enrolment`, l.token);
  if (eRes.status !== 201) throw new Error(`Enrol failed for ${l.email}: ${eRes.status} ${eRes.text}`);
}

// Create live session with Group 1 (C) and Group 2 (D)
const when = new Date(Date.now() + 3600_000).toISOString().slice(0, 19);
const sRes = await api('POST', '/api/live', host.token, {
  lessonId: liveLessonId,
  scheduledTime: when,
  rooms: [
    { name: 'Group 1', learnerIds: [learnerC.id] },
    { name: 'Group 2', learnerIds: [learnerD.id] },
  ]
});
if (sRes.status !== 201) throw new Error(`Create live session failed: ${sRes.status} ${sRes.text}`);
const sessionId = sRes.json.data.id;

// API-44 get room ids and websocket destinations
const dRes = await api('GET', `/api/live-sessions/${sessionId}`, host.token);
if (dRes.status !== 200) throw new Error(`API-44 failed: ${dRes.status} ${dRes.text}`);
const wsInfo = dRes.json.data.websocket;
const rooms = dRes.json.data.rooms;
const g1Id = rooms.find(r => r.name === 'Group 1').id;
const g2Id = rooms.find(r => r.name === 'Group 2').id;

const dest = {
  subChat: (rid) => wsInfo.subscribe.chat.replace('{roomId}', rid),
  subNotes: (rid) => wsInfo.subscribe.notes.replace('{roomId}', rid),
  subStatus: wsInfo.subscribe.status.replace('{sessionId}', sessionId),
  subErrors: wsInfo.subscribe.errors,
  sendChat: (rid) => wsInfo.send.chat.replace('{roomId}', rid),
  sendNotes: (rid) => wsInfo.send.notes.replace('{roomId}', rid),
  sendBroadcast: wsInfo.send.broadcast.replace('{sessionId}', sessionId),
};
console.log(`Setup ready: sessionId=${sessionId}, g1=${g1Id}, g2=${g2Id}`);
console.log('Destinations:', dest);

// --- S01: CONNECT without token -> refused ---
{
  const t = new StompTester('S01');
  const out = await t.connect(null);
  const pass = out.status === 'STOMP_ERROR' || out.status === 'WS_CLOSE';
  record('S01', 'CONNECT without token refused (ERROR frame / disconnect)', JSON.stringify(out), pass);
  await t.deactivate();
}

// --- S02: CONNECT with garbage token -> refused ---
{
  const t = new StompTester('S02');
  const out = await t.connect('Bearer garbage.invalid.token');
  const pass = out.status === 'STOMP_ERROR' || out.status === 'WS_CLOSE';
  record('S02', 'CONNECT with garbage token refused (ERROR frame / disconnect)', JSON.stringify(out), pass);
  await t.deactivate();
}

// --- S03: learner C subscribes to Group 1 chat -> allowed ---
const clientC = new StompTester('learnerC');
const connC = await clientC.connect(learnerC.token);
clientC.subscribe(dest.subErrors);
clientC.subscribe(dest.subChat(g1Id));
clientC.subscribe(dest.subNotes(g1Id));
clientC.subscribe(dest.subStatus);
await sleep(500);
record('S03', 'Learner C subscribes to Group 1 chat -> allowed',
  `connect=${connC.status}, connected=${clientC.connected}, errors=${JSON.stringify(clientC.stompErrors)}`,
  connC.status === 'CONNECTED' && clientC.connected && clientC.stompErrors.length === 0);

// --- S04: learner C subscribes to Group 2 chat or notes -> refused (NOT_IN_ROOM or FORBIDDEN) ---
{
  const tChat = new StompTester('S04-chat');
  await tChat.connect(learnerC.token);
  tChat.subscribe(dest.subChat(g2Id));
  const errChat = await tChat.waitForErrorOrClose(2500);
  await tChat.deactivate();

  const tNotes = new StompTester('S04-notes');
  await tNotes.connect(learnerC.token);
  tNotes.subscribe(dest.subNotes(g2Id));
  const errNotes = await tNotes.waitForErrorOrClose(2500);
  await tNotes.deactivate();

  const chatMsg = errChat?.frame?.headers?.message || '';
  const notesMsg = errNotes?.frame?.headers?.message || '';
  const okChat = errChat?.kind === 'STOMP_ERROR' && /NOT_IN_ROOM|FORBIDDEN/.test(chatMsg);
  const okNotes = errNotes?.kind === 'STOMP_ERROR' && /NOT_IN_ROOM|FORBIDDEN/.test(notesMsg);
  record('S04', 'Learner C subscribes to Group 2 chat & notes -> refused (NOT_IN_ROOM/FORBIDDEN)',
    `chat=${JSON.stringify(errChat)}, notes=${JSON.stringify(errNotes)}`,
    okChat && okNotes);
}

// --- S05: learner B subscribes to any room or session status topic -> refused ---
{
  const tRoom = new StompTester('S05-room');
  await tRoom.connect(learnerB.token);
  tRoom.subscribe(dest.subChat(g1Id));
  const errRoom = await tRoom.waitForErrorOrClose(2500);
  await tRoom.deactivate();

  const tStat = new StompTester('S05-status');
  await tStat.connect(learnerB.token);
  tStat.subscribe(dest.subStatus);
  const errStat = await tStat.waitForErrorOrClose(2500);
  await tStat.deactivate();

  const okRoom = errRoom?.kind === 'STOMP_ERROR';
  const okStat = errStat?.kind === 'STOMP_ERROR';
  record('S05', 'Learner B subscribes to room & session status -> refused (ERROR frame)',
    `room=${JSON.stringify(errRoom)}, status=${JSON.stringify(errStat)}`,
    okRoom && okStat);
}

// --- S06: host subscribes to both rooms' chat -> allowed ---
const clientHost = new StompTester('host');
const connH = await clientHost.connect(host.token);
clientHost.subscribe(dest.subErrors);
clientHost.subscribe(dest.subChat(g1Id));
clientHost.subscribe(dest.subChat(g2Id));
clientHost.subscribe(dest.subNotes(g1Id));
clientHost.subscribe(dest.subNotes(g2Id));
clientHost.subscribe(dest.subStatus);
await sleep(500);
record('S06', 'Host subscribes to both rooms chat -> allowed',
  `connect=${connH.status}, connected=${clientHost.connected}, errors=${JSON.stringify(clientHost.stompErrors)}`,
  connH.status === 'CONNECTED' && clientHost.connected && clientHost.stompErrors.length === 0);

// Also connect Learner D to Group 2 chat, notes, status, errors
const clientD = new StompTester('learnerD');
await clientD.connect(learnerD.token);
clientD.subscribe(dest.subErrors);
clientD.subscribe(dest.subChat(g2Id));
clientD.subscribe(dest.subNotes(g2Id));
clientD.subscribe(dest.subStatus);
await sleep(400);

// --- S07: before ONGOING: learner C sends a note -> SESSION_NOT_ONGOING on /user/queue/errors ---
{
  const cErrIdx = clientC.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'CREATE',
    note: { id: crypto.randomUUID(), content: 'Too early', posX: 1, posY: 2, color: 'yellow' }
  });
  const errMsg = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, cErrIdx);
  const pass = errMsg?.json?.errorCode === 'SESSION_NOT_ONGOING';
  record('S07', 'Before ONGOING: note CREATE -> SESSION_NOT_ONGOING on /user/queue/errors',
    errMsg ? errMsg.body : 'NO_MESSAGE', pass);
}

// --- S08: host PATCHes status to ONGOING -> C, D and host all receive {sessionId, status:"ONGOING"} ---
{
  const ci = clientC.messages.length, di = clientD.messages.length, hi = clientHost.messages.length;
  const pRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, host.token, { status: 'ONGOING' });
  const [mC, mD, mH] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subStatus, 3000, ci),
    clientD.waitForMessage(m => m.destination === dest.subStatus, 3000, di),
    clientHost.waitForMessage(m => m.destination === dest.subStatus, 3000, hi),
  ]);
  const ok = (m) => m?.json?.sessionId === sessionId && m?.json?.status === 'ONGOING';
  record('S08', 'PATCH ONGOING -> C, D, host receive {sessionId, status:"ONGOING"}',
    `http=${pRes.status}, C=${mC?.body}, D=${mD?.body}, H=${mH?.body}`,
    pRes.status === 200 && ok(mC) && ok(mD) && ok(mH));
}

// --- S09: C sends chat in Group 1 -> C & host receive with senderId/senderName/sentAt/isBroadcast=false; D does NOT (wait 2s) ---
const chatText = `Hello Group 1 (${RUN})`;
{
  const ci = clientC.messages.length, hi = clientHost.messages.length, di = clientD.messages.length;
  clientC.publish(dest.sendChat(g1Id), { content: chatText });
  const [mC, mH] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subChat(g1Id), 3000, ci),
    clientHost.waitForMessage(m => m.destination === dest.subChat(g1Id), 3000, hi),
  ]);
  const mD = await clientD.waitForMessage(m => m.destination === dest.subChat(g2Id), 2000, di);
  const validMsg = (m) =>
    m?.json?.content === chatText &&
    m?.json?.senderId === learnerC.id &&
    m?.json?.senderName === learnerC.fullName &&
    Boolean(m?.json?.sentAt) &&
    m?.json?.isBroadcast === false;
  record('S09', 'C chat in Group 1 -> C & host receive valid msg, D gets nothing in 2s',
    `C=${mC?.body}, H=${mH?.body}, D=${mD ? mD.body : 'none (2s)'}`,
    validMsg(mC) && validMsg(mH) && mD === null);
}

// --- S10: C sends blank chat "" -> VALIDATION_ERROR on C's error queue, nothing published ---
{
  const ci = clientC.messages.length, hi = clientHost.messages.length;
  clientC.publish(dest.sendChat(g1Id), { content: '' });
  const errMsg = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, ci);
  const pubMsg = await clientHost.waitForMessage(m => m.destination === dest.subChat(g1Id), 1500, hi);
  const pass = errMsg?.json?.errorCode === 'VALIDATION_ERROR' && pubMsg === null;
  record('S10', 'Blank chat "" -> VALIDATION_ERROR on /user/queue/errors, nothing published',
    `err=${errMsg?.body || 'none'}, published=${pubMsg ? pubMsg.body : 'none'}`, pass);
}

// --- S11: host broadcast -> both rooms receive with isBroadcast: true ---
const bcText = `Broadcast all rooms (${RUN})`;
{
  const ci = clientC.messages.length, di = clientD.messages.length;
  clientHost.publish(dest.sendBroadcast, { content: bcText });
  const [mC, mD] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subChat(g1Id), 3000, ci),
    clientD.waitForMessage(m => m.destination === dest.subChat(g2Id), 3000, di),
  ]);
  const ok = (m, rid) => m?.json?.content === bcText && m?.json?.isBroadcast === true && m?.json?.roomId === rid;
  record('S11', 'Host broadcast -> both rooms receive with isBroadcast: true',
    `G1=${mC?.body}, G2=${mD?.body}`, ok(mC, g1Id) && ok(mD, g2Id));
}

// --- S12: learner C sends to broadcast destination -> refused ---
{
  const c2 = new StompTester('S12-learnerC');
  await c2.connect(learnerC.token);
  const ci = clientC.messages.length;
  c2.publish(dest.sendBroadcast, { content: 'Unauthorized broadcast' });
  const errOrClose = await c2.waitForErrorOrClose(2500);
  const delivered = await clientC.waitForMessage(m => m.destination === dest.subChat(g1Id), 1000, ci);
  await c2.deactivate();
  const pass = (errOrClose?.kind === 'STOMP_ERROR' || errOrClose?.kind === 'WS_CLOSE') && delivered === null;
  record('S12', 'Learner C sends to broadcast destination -> refused',
    `event=${JSON.stringify(errOrClose)}, delivered=${delivered ? delivered.body : 'none'}`, pass);
}

// --- S13: note CREATE (C, client UUID, posX/posY set) -> Group 1 subscribers receive createdBy=C, by=C ---
const noteId = crypto.randomUUID();
{
  const ci = clientC.messages.length, hi = clientHost.messages.length, di = clientD.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'CREATE',
    note: { id: noteId, content: 'Idea 1', posX: 10.5, posY: 20.0, color: 'yellow' }
  });
  const [mC, mH] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subNotes(g1Id), 3000, ci),
    clientHost.waitForMessage(m => m.destination === dest.subNotes(g1Id), 3000, hi),
  ]);
  const mD = await clientD.waitForMessage(m => m.destination === dest.subNotes(g2Id), 800, di);
  const ok = (m) =>
    m?.json?.action === 'CREATE' &&
    m?.json?.note?.id === noteId &&
    m?.json?.note?.createdBy === learnerC.id &&
    m?.json?.by === learnerC.id &&
    m?.json?.note?.posX === 10.5 &&
    m?.json?.note?.posY === 20.0;
  record('S13', 'Note CREATE (C) -> Group 1 receives createdBy=C, by=C',
    `C=${mC?.body}, H=${mH?.body}, D=${mD ? mD.body : 'none'}`,
    ok(mC) && ok(mH) && mD === null);
}

// --- S14: same id CREATE again -> NOTE_ALREADY_EXISTS ---
{
  const ci = clientC.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'CREATE',
    note: { id: noteId, content: 'Duplicate', posX: 1, posY: 2, color: 'blue' }
  });
  const errMsg = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, ci);
  record('S14', 'Same id CREATE again -> NOTE_ALREADY_EXISTS',
    errMsg ? errMsg.body : 'NO_MESSAGE', errMsg?.json?.errorCode === 'NOTE_ALREADY_EXISTS');
}

// --- S15: UPDATE that note (new posX) -> received with new position, createdBy unchanged ---
// Send as Host to strictly verify createdBy stays C while by becomes Host!
{
  const ci = clientC.messages.length, hi = clientHost.messages.length;
  clientHost.publish(dest.sendNotes(g1Id), {
    action: 'UPDATE',
    note: { id: noteId, content: 'Idea 1 moved', posX: 99.5, posY: 20.0, color: 'green' }
  });
  const [mC, mH] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subNotes(g1Id), 3000, ci),
    clientHost.waitForMessage(m => m.destination === dest.subNotes(g1Id), 3000, hi),
  ]);
  const ok = (m) =>
    m?.json?.action === 'UPDATE' &&
    m?.json?.note?.id === noteId &&
    m?.json?.note?.posX === 99.5 &&
    m?.json?.note?.createdBy === learnerC.id &&
    m?.json?.by === hostId;
  record('S15', 'UPDATE note (new posX=99.5) -> received with new posX, createdBy unchanged (=C)',
    `C=${mC?.body}, H=${mH?.body}`, ok(mC) && ok(mH));
}

// --- S16: UPDATE unknown id -> NOTE_NOT_FOUND ---
{
  const ci = clientC.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'UPDATE',
    note: { id: crypto.randomUUID(), content: 'Missing', posX: 1, posY: 1, color: 'red' }
  });
  const errMsg = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, ci);
  record('S16', 'UPDATE unknown id -> NOTE_NOT_FOUND',
    errMsg ? errMsg.body : 'NO_MESSAGE', errMsg?.json?.errorCode === 'NOTE_NOT_FOUND');
}

// --- S17: CREATE with 501-char content, and without posX -> VALIDATION_ERROR ---
{
  const ci1 = clientC.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'CREATE',
    note: { id: crypto.randomUUID(), content: 'a'.repeat(501), posX: 10, posY: 10, color: 'yellow' }
  });
  const err501 = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, ci1);

  const ci2 = clientC.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'CREATE',
    note: { id: crypto.randomUUID(), content: 'No posX', posY: 10, color: 'yellow' }
  });
  const errNoPosX = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, ci2);

  const pass = err501?.json?.errorCode === 'VALIDATION_ERROR' && errNoPosX?.json?.errorCode === 'VALIDATION_ERROR';
  record('S17', 'CREATE 501-char content & without posX -> VALIDATION_ERROR',
    `501chars=${err501?.body || 'none'}, noPosX=${errNoPosX?.body || 'none'}`, pass);
}

// --- S18: DELETE the note -> received with only the id ---
{
  const ci = clientC.messages.length, hi = clientHost.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'DELETE',
    note: { id: noteId }
  });
  const [mC, mH] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subNotes(g1Id), 3000, ci),
    clientHost.waitForMessage(m => m.destination === dest.subNotes(g1Id), 3000, hi),
  ]);
  const onlyId = (m) => {
    if (m?.json?.action !== 'DELETE' || !m?.json?.note) return false;
    const keys = Object.keys(m.json.note);
    return keys.length === 1 && keys[0] === 'id' && m.json.note.id === noteId;
  };
  record('S18', 'DELETE note -> received with action=DELETE and note holding only id',
    `C=${mC?.body}, H=${mH?.body}`, onlyId(mC) && onlyId(mH));
}

// --- S19: host PATCHes to COMPLETED -> status event received; afterwards note CREATE -> SESSION_NOT_ONGOING ---
{
  const ci = clientC.messages.length, di = clientD.messages.length, hi = clientHost.messages.length;
  const pRes = await api('PATCH', `/api/live-sessions/${sessionId}/status`, host.token, { status: 'COMPLETED' });
  const [mC, mD, mH] = await Promise.all([
    clientC.waitForMessage(m => m.destination === dest.subStatus, 3000, ci),
    clientD.waitForMessage(m => m.destination === dest.subStatus, 3000, di),
    clientHost.waitForMessage(m => m.destination === dest.subStatus, 3000, hi),
  ]);
  const okStat = (m) => m?.json?.sessionId === sessionId && m?.json?.status === 'COMPLETED';

  const ciErr = clientC.messages.length;
  clientC.publish(dest.sendNotes(g1Id), {
    action: 'CREATE',
    note: { id: crypto.randomUUID(), content: 'After end', posX: 1, posY: 2, color: 'yellow' }
  });
  const errAfter = await clientC.waitForMessage(m => m.destination === dest.subErrors, 3000, ciErr);
  const pass = pRes.status === 200 && okStat(mC) && okStat(mD) && okStat(mH) && errAfter?.json?.errorCode === 'SESSION_NOT_ONGOING';
  record('S19', 'PATCH COMPLETED -> status event received & subsequent note CREATE -> SESSION_NOT_ONGOING',
    `http=${pRes.status}, C=${mC?.body}, D=${mD?.body}, H=${mH?.body}, errAfter=${errAfter?.body || 'none'}`, pass);
}

// Clean up WS clients
await Promise.all([clientC.deactivate(), clientD.deactivate(), clientHost.deactivate()]);

// --- S20: after COMPLETED: API-48 history as host shows chat & broadcast; MinIO has whiteboards/<sessionId>/<roomId>.json ---
{
  const histRes = await api('GET', `/api/live-sessions/${sessionId}/history`, host.token);
  const histRooms = histRes.json?.data?.rooms || [];
  const g1Hist = histRooms.find(r => r.id === g1Id);
  const g2Hist = histRooms.find(r => r.id === g2Id);
  const g1Msgs = g1Hist?.messages || [];
  const g2Msgs = g2Hist?.messages || [];
  const hasChatInG1 = g1Msgs.some(m => m.content === chatText && m.isBroadcast === false);
  const hasBcInG1 = g1Msgs.some(m => m.content === bcText && m.isBroadcast === true);
  const hasBcInG2 = g2Msgs.some(m => m.content === bcText && m.isBroadcast === true);

  // Read-only SQL check on breakout_rooms.final_whiteboard_url
  const sqlOut = execSync(
    `docker compose exec -T postgres psql -U class2life -d class2life -t -A -c "SELECT id, name, final_whiteboard_url FROM breakout_rooms WHERE session_id = '${sessionId}' ORDER BY name;"`,
    { encoding: 'utf8', cwd: 'D:\\ClaudeDir\\Class2Life' }
  ).trim();

  // Check MinIO HTTP GET for both rooms
  const urlG1 = `http://127.0.0.1:9000/class2life/whiteboards/${sessionId}/${g1Id}.json`;
  const urlG2 = `http://127.0.0.1:9000/class2life/whiteboards/${sessionId}/${g2Id}.json`;
  const [rG1, rG2] = await Promise.all([fetch(urlG1), fetch(urlG2)]);
  const [tG1, tG2] = await Promise.all([rG1.text(), rG2.text()]);

  const sqlHasBoth = sqlOut.includes(`whiteboards/${sessionId}/${g1Id}.json`) && sqlOut.includes(`whiteboards/${sessionId}/${g2Id}.json`);
  const minioOk = rG1.status === 200 && rG2.status === 200;
  const pass = histRes.status === 200 && hasChatInG1 && hasBcInG1 && hasBcInG2 && sqlHasBoth && minioOk;
  record('S20', 'API-48 history has chat + broadcast; DB final_whiteboard_url & MinIO whiteboards/<sid>/<rid>.json exist',
    `hist=${histRes.status}, g1Chat=${hasChatInG1}, g1Bc=${hasBcInG1}, g2Bc=${hasBcInG2}, sql=${JSON.stringify(sqlOut)}, minioG1=${rG1.status}(${tG1.slice(0,80)}), minioG2=${rG2.status}(${tG2.slice(0,80)})`,
    pass);
}

const failed = results.filter(r => r.result === 'FAIL');
console.log(`\n=== SUMMARY: ${results.length - failed.length} passed, ${failed.length} failed, ${results.length} total ===`);
fs.mkdirSync('results', { recursive: true }); fs.writeFileSync('results/live-features.json', JSON.stringify({ run: RUN, sessionId, g1Id, g2Id, results }, null, 2));

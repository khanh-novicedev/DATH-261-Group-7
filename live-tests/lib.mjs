import { Client } from '@stomp/stompjs';
import WebSocket from 'ws';
import { execSync, exec } from 'node:child_process';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

Object.assign(global, { WebSocket });

export const BASE = 'http://127.0.0.1:8080';
export const WS_URL = 'ws://127.0.0.1:8080/ws';
// paths relative to this file, so the scripts run wherever the repo is cloned
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_DIR = path.resolve(HERE, '..');
export const SCRATCH_DIR = path.join(HERE, 'results'); fs.mkdirSync(SCRATCH_DIR, { recursive: true });

export function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

export async function api(method, path, token = null, body = null) {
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

export async function login(email, password) {
  const r = await api('POST', '/api/auth/login', null, { email, password });
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status} ${r.text}`);
  return {
    token: r.json.data.accessToken,
    refreshToken: r.json.data.refreshToken,
    user: r.json.data.user,
  };
}

export async function runPool(items, concurrency, fn) {
  const out = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return out;
}

export async function ensurePoolSetup(totalLearners = 200) {
  const stateFile = `${SCRATCH_DIR}\\pool_state.json`;
  const hostLogin = await login('instructor@class2life.com', 'instructor123');

  let state = null;
  if (fs.existsSync(stateFile)) {
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  }

  if (!state) {
    const runTag = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(4, 14);
    const cRes = await api('POST', '/api/courses', hostLogin.token, {
      title: `Load Eval Course ${runTag}`,
      description: 'Live classroom performance & stability evaluation',
      category: 'Testing',
      lessons: [
        { sequenceNumber: 1, title: 'Load Live Practice', type: 'LIVE_PRACTICE', contentUrl: null }
      ],
    });
    if (cRes.status !== 201) throw new Error(`Create course failed: ${cRes.status} ${cRes.text}`);
    const courseId = cRes.json.data.id;
    const liveLessonId = cRes.json.data.lessons[0].id;
    const pub = await api('PATCH', `/api/courses/${courseId}/status`, hostLogin.token, { status: 'PUBLISHED' });
    if (pub.status !== 200) throw new Error(`Publish failed: ${pub.status} ${pub.text}`);
    state = { runTag, courseId, liveLessonId, learners: [] };
  }

  const existing = state.learners.length;
  if (existing < totalLearners) {
    const toCreate = Array.from({ length: totalLearners - existing }, (_, k) => existing + k);
    console.log(`Registering & enrolling learners ${existing}..${totalLearners - 1} (${toCreate.length} new)...`);
    const created = await runPool(toCreate, 10, async (i) => {
      const email = `load-l${String(i).padStart(3, '0')}-${state.runTag}@test.local`;
      const password = `Load-${state.runTag}-pw!`;
      const fullName = `Load Learner ${String(i).padStart(3, '0')}`;
      const r = await api('POST', '/api/auth/register', null, { fullName, email, password, role: 'LEARNER' });
      if (r.status !== 201) throw new Error(`Register failed for ${email}: ${r.status} ${r.text}`);
      const l = await login(email, password);
      const e = await api('POST', `/api/courses/${state.courseId}/enrolment`, l.token);
      if (e.status !== 201) throw new Error(`Enrol failed for ${email}: ${e.status} ${e.text}`);
      return { idx: i, id: r.json.data.id, email, password, fullName };
    });
    state.learners.push(...created);
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  }

  return state;
}

export async function loginLearners(learners, concurrency = 12) {
  return runPool(learners, concurrency, async (l) => {
    const res = await login(l.email, l.password);
    return { ...l, token: res.token };
  });
}

export async function createLiveSession(hostToken, liveLessonId, learners, learnersPerRoom = 10) {
  const numRooms = Math.ceil(learners.length / learnersPerRoom);
  const roomsReq = [];
  for (let r = 0; r < numRooms; r++) {
    const slice = learners.slice(r * learnersPerRoom, (r + 1) * learnersPerRoom);
    roomsReq.push({
      name: `Room ${String(r + 1).padStart(2, '0')}`,
      learnerIds: slice.map(l => l.id),
    });
  }
  const when = new Date(Date.now() + 60_000).toISOString().slice(0, 19);
  const sRes = await api('POST', '/api/live', hostToken, {
    lessonId: liveLessonId,
    scheduledTime: when,
    rooms: roomsReq,
  });
  if (sRes.status !== 201) throw new Error(`API-42 failed: ${sRes.status} ${sRes.text}`);
  const sessionId = sRes.json.data.id;

  const dRes = await api('GET', `/api/live-sessions/${sessionId}`, hostToken);
  if (dRes.status !== 200) throw new Error(`API-44 failed: ${dRes.status} ${dRes.text}`);
  const detail = dRes.json.data;
  const roomByName = new Map(detail.rooms.map(rm => [rm.name, rm]));
  const roomAssignments = [];
  for (let r = 0; r < numRooms; r++) {
    const name = `Room ${String(r + 1).padStart(2, '0')}`;
    const rm = roomByName.get(name);
    const slice = learners.slice(r * learnersPerRoom, (r + 1) * learnersPerRoom);
    roomAssignments.push({ roomIndex: r, roomId: rm.id, name, learners: slice });
  }
  return { sessionId, detail, roomAssignments };
}

export class LoadClient {
  constructor({ label, userId, token, roomId, roomIndex, sessionId, wsInfo, isHost = false, onChat, onNote, onStatus, onErrorQueue, onStompError, onDisconnect }) {
    this.label = label;
    this.userId = userId;
    this.token = token;
    this.roomId = roomId;
    this.roomIndex = roomIndex;
    this.sessionId = sessionId;
    this.wsInfo = wsInfo;
    this.isHost = isHost;
    this.onChat = onChat;
    this.onNote = onNote;
    this.onStatus = onStatus;
    this.onErrorQueue = onErrorQueue;
    this.onStompError = onStompError;
    this.onDisconnect = onDisconnect;

    this.client = null;
    this.rawWs = null;
    this.connected = false;
    this.intentionalClose = false;
    this.connectMs = null;
    this.stompErrors = [];
    this.queueErrors = [];
    this.disconnectCount = 0;
  }

  connect(timeoutMs = 15000) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      let settled = false;
      const done = (ok, err = null) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.connectMs = +(performance.now() - t0).toFixed(2);
          resolve({ ok, connectMs: this.connectMs, err });
        }
      };
      const timer = setTimeout(() => done(false, 'CONNECT_TIMEOUT'), timeoutMs);

      this.intentionalClose = false;
      this.client = new Client({
        webSocketFactory: () => {
          const sock = new WebSocket(WS_URL);
          this.rawWs = sock;
          return sock;
        },
        connectHeaders: { Authorization: `Bearer ${this.token}` },
        reconnectDelay: 0,
        heartbeatIncoming: 0,
        heartbeatOutgoing: 0,
        onConnect: () => {
          this.connected = true;
          this._subscribeAll();
          done(true);
        },
        onStompError: (frame) => {
          const rec = { label: this.label, headers: frame.headers, body: frame.body, ts: new Date().toISOString() };
          this.stompErrors.push(rec);
          if (this.onStompError) this.onStompError(rec);
          done(false, `STOMP_ERROR:${frame.headers?.message}`);
        },
        onWebSocketClose: (evt) => {
          const wasConnected = this.connected;
          this.connected = false;
          if (!this.intentionalClose && wasConnected) {
            this.disconnectCount++;
            if (this.onDisconnect) this.onDisconnect({ label: this.label, code: evt.code, reason: evt.reason, ts: new Date().toISOString() });
          }
          done(false, `WS_CLOSE:${evt.code}`);
        },
        onWebSocketError: (evt) => {
          done(false, `WS_ERROR:${evt.message || evt.type}`);
        },
      });
      this.client.activate();
    });
  }

  _subscribeAll() {
    const errDest = this.wsInfo.subscribe.errors;
    const statusDest = this.wsInfo.subscribe.status.replace('{sessionId}', this.sessionId);

    this.client.subscribe(errDest, (frame) => {
      const recvMs = performance.now();
      let json = null;
      try { json = JSON.parse(frame.body); } catch {}
      const rec = { label: this.label, body: frame.body, json, recvMs, ts: new Date().toISOString() };
      this.queueErrors.push(rec);
      if (this.onErrorQueue) this.onErrorQueue(rec);
    });

    this.client.subscribe(statusDest, (frame) => {
      const recvMs = performance.now();
      let json = null;
      try { json = JSON.parse(frame.body); } catch {}
      if (this.onStatus) this.onStatus(this, json, recvMs);
    });

    if (this.roomId) {
      const chatDest = this.wsInfo.subscribe.chat.replace('{roomId}', this.roomId);
      const notesDest = this.wsInfo.subscribe.notes.replace('{roomId}', this.roomId);

      this.client.subscribe(chatDest, (frame) => {
        const recvMs = performance.now();
        let json = null;
        try { json = JSON.parse(frame.body); } catch {}
        if (this.onChat) this.onChat(this, json, recvMs);
      });

      this.client.subscribe(notesDest, (frame) => {
        const recvMs = performance.now();
        let json = null;
        try { json = JSON.parse(frame.body); } catch {}
        if (this.onNote) this.onNote(this, json, recvMs);
      });
    }
  }

  sendChat(content) {
    if (!this.connected) return false;
    const dest = this.wsInfo.send.chat.replace('{roomId}', this.roomId);
    this.client.publish({
      destination: dest,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    return true;
  }

  sendNote(action, note) {
    if (!this.connected) return false;
    const dest = this.wsInfo.send.notes.replace('{roomId}', this.roomId);
    this.client.publish({
      destination: dest,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, note }),
    });
    return true;
  }

  sendBroadcast(content) {
    if (!this.connected) return false;
    const dest = this.wsInfo.send.broadcast.replace('{sessionId}', this.sessionId);
    this.client.publish({
      destination: dest,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    return true;
  }

  forceDrop() {
    this.intentionalClose = true;
    this.connected = false;
    try {
      if (this.rawWs) this.rawWs.terminate();
    } catch {}
    try {
      if (this.client) this.client.forceDisconnect();
    } catch {}
  }

  async close() {
    this.intentionalClose = true;
    this.connected = false;
    try {
      if (this.client) await this.client.deactivate();
    } catch {}
  }
}

export function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return +sorted[idx].toFixed(2);
}

export function statsOf(arr) {
  if (!arr || arr.length === 0) {
    return { count: 0, min: null, p50: null, p95: null, p99: null, max: null, mean: null };
  }
  const sorted = Float64Array.from(arr).sort();
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) sum += sorted[i];
  return {
    count: sorted.length,
    min: +sorted[0].toFixed(2),
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: +sorted[sorted.length - 1].toFixed(2),
    mean: +(sum / sorted.length).toFixed(2),
  };
}

export function parseMemToMiB(memUsageStr) {
  // e.g. "412.5MiB / 7.36GiB" -> 412.5
  const first = (memUsageStr || '').split('/')[0].trim();
  const m = first.match(/^([0-9.]+)\s*(KiB|MiB|GiB|B|kB|MB|GB)$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === 'gib' || unit === 'gb') return +(val * 1024).toFixed(2);
  if (unit === 'mib' || unit === 'mb') return +val.toFixed(2);
  if (unit === 'kib' || unit === 'kb') return +(val / 1024).toFixed(2);
  return +(val / (1024 * 1024)).toFixed(2);
}

export class DockerStatsSampler {
  constructor(testName, csvPath) {
    this.testName = testName;
    this.csvPath = csvPath;
    this.timer = null;
    this.samples = [];
    this.t0 = Date.now();
    this.inFlight = false;
  }

  sampleOnce() {
    if (this.inFlight) return;
    this.inFlight = true;
    const elapsedSec = Math.round((Date.now() - this.t0) / 1000);
    const ts = new Date().toISOString();
    exec(
      'docker stats --no-stream --format "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}|{{.NetIO}}|{{.PIDs}}" class2life-backend-1',
      { timeout: 10000 },
      (err, stdout) => {
        this.inFlight = false;
        if (err || !stdout) return;
        const line = stdout.trim().split(/\r?\n/)[0];
        if (!line) return;
        const [container, cpuPerc, memUsage, memPerc, netIO, pids] = line.split('|');
        const cpuNum = parseFloat((cpuPerc || '0').replace('%', ''));
        const memMiB = parseMemToMiB(memUsage);
        const memPctNum = parseFloat((memPerc || '0').replace('%', ''));
        const row = { testName: this.testName, ts, elapsedSec, container, cpuPct: cpuNum, memMiB, memUsage, memPct: memPctNum, netIO, pids };
        this.samples.push(row);
        fs.appendFileSync(this.csvPath, `${this.testName},${ts},${elapsedSec},${container},${cpuNum},${memMiB},"${memUsage}",${memPctNum},"${netIO}",${pids}\n`);
      }
    );
  }

  start(intervalMs = 30000) {
    this.t0 = Date.now();
    this.sampleOnce();
    this.timer = setInterval(() => this.sampleOnce(), intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export function initCsvFile(path, header) {
  fs.writeFileSync(path, header + '\n', 'utf8');
}

export function getBackendErrorsSince(sinceIso) {
  try {
    const out = execSync(
      `docker compose logs --since "${sinceIso}" backend`,
      { cwd: REPO_DIR, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }
    );
    const lines = out.split(/\r?\n/);
    const errLines = lines.filter(l => /\bERROR\b|Exception:|Caused by:/i.test(l));
    return { totalLines: lines.length, errorCount: errLines.length, sampleErrors: errLines.slice(0, 30) };
  } catch (e) {
    return { totalLines: 0, errorCount: -1, sampleErrors: [String(e)] };
  }
}

export function querySql(sql) {
  return execSync(
    `docker compose exec -T postgres psql -U class2life -d class2life -t -A -c "${sql.replace(/"/g, '\\"')}"`,
    { cwd: REPO_DIR, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
  ).trim();
}

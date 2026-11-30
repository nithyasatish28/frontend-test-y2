// Demo backend: same functions as firebase.js, but everything lives in this browser's localStorage.
// Open the student page and the admin page in two tabs and they talk to each other.
// Logins are per tab, so you can be the instructor in one tab and a student in another.
import { nameKey, uid as randomId } from "../lib/util.js";
import { STARTER_SETS } from "../data/starter-sets.js";
import { publishSet, sessionSecret } from "../lib/grade.js";
import { presenting } from "../config.js";

const KEY = "class-test-demo-v1";
const fail = msg => { const e = new Error(msg); e.friendly = true; return e; };
const NOW = { __now: true };
const clone = v => JSON.parse(JSON.stringify(v));
const stamp = v => {
  if (v && v.__now) return Date.now();
  if (Array.isArray(v)) return v.map(stamp);
  if (v && typeof v === "object") { const o = {}; for (const k in v) o[k] = stamp(v[k]); return o; }
  return v;
};
const later = () => new Promise(r => setTimeout(r, 40 + Math.random() * 60));   // feel like a network

// ─────────── a demo that looks like a class ───────────
//
// Demo mode is what anybody sees who has not signed up, so an empty Live page with "0 students
// joined" is the first impression the app makes. These two sessions give it a class: one
// running right now with people part-way through, and one from last week with its marks in and
// three written answers still to read.
//
// It is all made from the starter sets through the real publishSet, so the questions a demo
// student sees have had their answers stripped exactly as a real session's would.
const CLASS = ["Aarav Menon", "Diya Nair", "Rohan Pillai", "Ananya Iyer", "Kabir Raghavan",
  "Meera Krishnan", "Arjun Varma", "Sanya Bhat", "Vihaan Rao", "Isha Kurup", "Aditya Shenoy",
  "Nithya Prasad", "Karthik Reddy", "Tara D’Souza", "Rishi Chandran", "Priya Balan",
  "Neel Gopinath", "Anjali Menon", "Vikram Suri", "Lakshmi Warrier", "Zoya Hameed", "Dev Anand"];

// A fixed pattern rather than random numbers: the same demo every time it is reset, so a
// screenshot taken today matches the one taken tomorrow.
const spread = i => [0.95, 0.5, 0.8, 1, 0.35, 0.7, 0.9, 0.6, 0.45, 1, 0.75, 0.85, 0.3, 0.65,
  0.95, 0.55, 0.8, 0.4, 0.7, 1, 0.6, 0.9][i % 22];

const WRITTEN = [
  "The list only has five items, so marks[5] is past the end — positions start at 0, so the last one is marks[4].",
  "It reads off the end of the list. I would check len(marks) first, or loop over the list instead of indexing it.",
  "Index out of range because it asks for the sixth item of a five-item list.",
];

function demoAttempts(questions, howFar, scoreShare, startIndex) {
  const q = {};
  const take = Math.round(questions.length * howFar);
  questions.slice(0, take).forEach((question, i) => {
    const right = (i / Math.max(1, take)) < scoreShare;
    if (question.type === "subjective") {
      const text = WRITTEN[(startIndex + i) % WRITTEN.length];
      // A few are already marked; the rest are what "3 to mark by hand" on the Live page means.
      q[question.id] = (startIndex + i) % 4 !== 0
        ? { text, awarded: right ? Number(question.points) || 1 : 1, note: right ? "Clear, and gives a fix." : "Right error, no reason given." }
        : { text, handed: true };
    } else if (question.type === "code") {
      q[question.id] = right ? { s: "c", checks: "3/3" } : { s: "w", checks: "1/3" };
    } else {
      q[question.id] = right ? { s: "c" } : { s: "w" };
    }
    if ((startIndex + i) % 7 === 0) q[question.id].h = true;    // somebody took the hint
  });
  return q;
}

function demoSession(docs, { id, setKey, title, status, minutes, startedMinutesAgo, people, howFar }) {
  const set = docs["questionSets/" + setKey];
  const salt = "demo-" + id;
  const pub = publishSet(set, salt);
  const started = Date.now() - startedMinutesAgo * 60000;
  docs["sessions/" + id] = {
    title, setId: setKey, setTitle: set.title || "", minutes, status, salt,
    hintPenalty: set.hintPenalty ?? 0.5, hintsAllowed: set.hintsAllowed !== false,
    partMarks: set.partMarks !== false, ownerUid: "demo-owner", ownerName: "demo@example.com",
    createdAt: started, startAt: started,
    ...(status === "ended" ? { endAt: started + minutes * 60000, resultsReleased: true } : {}),
    ...pub,
  };
  docs[`secrets/${id}`] = sessionSecret(set, salt);
  CLASS.slice(0, people).forEach((name, i) => {
    const far = status === "ended" ? 1 : howFar(i);
    docs[`sessions/${id}/attempts/student-${id}-${i}`] = {
      uid: `student-${id}-${i}`, name, status: status === "ended" || far >= 1 ? "submitted" : "running",
      joinedAt: started + i * 1500, ...(status === "ended" ? { submittedAt: started + minutes * 60000 } : {}),
      q: demoAttempts(pub.questions, far, spread(i), i),
    };
  });
  return id;
}

function seed() {
  const owner = "demo-owner";
  const docs = {
    ["_auth/" + owner]: { email: "demo@example.com", password: "demo1234" },
    "meta/owner": { uid: owner, email: "demo@example.com" },
    ["admins/" + owner]: { email: "demo@example.com", name: "Demo instructor" },
    "settings/app": { activeSessionId: null },
  };
  STARTER_SETS.forEach((s, i) => { docs["questionSets/starter" + i] = { ...clone(s), createdAt: Date.now() - (i + 1) * 1000, updatedAt: Date.now() - (i + 1) * 1000 }; });
  // Only for ?present. Plain ?demo is somebody trying the app out, and they should meet it the
  // way a new instructor does: two question sets and nothing else. ?present is for showing it
  // to a room, where an empty Live page is the wrong first impression.
  if (presenting()) {
    for (let i = 0; i < STARTER_SETS.length; i++) {
      Object.assign(docs["questionSets/starter" + i], { ownerUid: owner, ownerName: "demo@example.com" });
    }
    docs["instructorSettings/" + owner] = { starters: true };   // ...and the live one, below.
  }

  if (!presenting()) return { docs };

  // Last week's, finished and marked; and today's, eight minutes in.
  demoSession(docs, { id: "demo-week4", setKey: "starter1", title: "Week 4 · Python basics",
    status: "ended", minutes: 30, startedMinutesAgo: 60 * 24 * 6, people: 19, howFar: () => 1 });
  const live = demoSession(docs, { id: "demo-today", setKey: "starter0", title: "Today · JS + React",
    status: "running", minutes: 45, startedMinutesAgo: 8, people: 22,
    howFar: i => [0.55, 0.3, 0.75, 0.4, 0.6, 0.2, 0.85, 0.45, 0.35, 0.7][i % 10] });
  // Which session the Live tab opens on is an instructor's own setting, not the app's.
  docs["settings/app"].activeSessionId = live;
  docs["instructorSettings/" + owner].activeSessionId = live;
  return { docs };
}

export async function create(role) {
  let db;
  const load = () => { try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; } if (!db || !db.docs) { db = seed(); persist(); } };
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn("Demo storage is full", e); } };
  load();

  const watchers = new Set();
  const notify = () => {
    for (const w of watchers) {
      const v = w.read(), s = JSON.stringify(v);
      if (s !== w.last) { w.last = s; try { w.cb(clone(v ?? null)); } catch (e) { console.error(e); } }
    }
  };
  addEventListener("storage", e => { if (e.key === KEY) { load(); notify(); } });
  const watch = (read, cb) => { const w = { read, cb, last: undefined }; watchers.add(w); setTimeout(() => { if (watchers.has(w)) { w.last = JSON.stringify(read()); cb(clone(read() ?? null)); } }, 0); return () => watchers.delete(w); };

  const get = path => (db.docs[path] ? { id: path.split("/").pop(), ...db.docs[path] } : null);
  const col = path => Object.keys(db.docs).filter(k => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/")).map(get);
  const set = (path, value, merge) => { firestoreSafe(value, path); db.docs[path] = merge ? deepMerge(db.docs[path] || {}, stamp(value)) : stamp(value); };
  const del = path => { delete db.docs[path]; };
  const commit = () => { persist(); notify(); };
  const write = async fn => { await later(); load(); const r = fn(); commit(); return r; };

  // Auth (per tab)
  const AUTH_KEY = "class-test-demo-auth-" + role;
  const authStore = role === "student" ? sessionStorage : localStorage;
  let user = null;
  try { user = JSON.parse(authStore.getItem(AUTH_KEY)); } catch {}
  const authCbs = new Set();
  const setUser = u => { user = u; u ? authStore.setItem(AUTH_KEY, JSON.stringify(u)) : authStore.removeItem(AUTH_KEY); authCbs.forEach(cb => cb(u)); };

  // The same limits the Firestore rules apply: a session's link works until 10 minutes after it ends.
  const isAdmin = () => !!(user && db.docs["admins/" + user.uid]);
  const linkOpen = s => { const now = Date.now(); return !s.deletedAt && s.status === "waiting" || (s.status === "running" && now < s.startAt + (s.minutes + 10) * 60000) || (s.status === "ended" && now < s.endAt + 10 * 60000); };
  // The same limits the Firestore rules apply to students' saves.
  const canSave = (sid, uid) => {
    const s = db.docs["sessions/" + sid], a = db.docs[`sessions/${sid}/attempts/${uid}`], now = Date.now();
    if (a && a.status === "submitted") return false;
    if (!s || s.deletedAt) return false;
    return s.status === "waiting" || (s.status === "running" && now < s.startAt + (s.minutes + 3) * 60000) || (s.status === "ended" && now < s.endAt + 3 * 60000);
  };

  return {
    mode: "demo",
    NOW,
    time: ms => ms,
    serverNow: () => Date.now(),
    resetDemo() { localStorage.removeItem(KEY); load(); notify(); },

    onAuth(cb) { authCbs.add(cb); setTimeout(() => cb(user), 0); return () => authCbs.delete(cb); },
    async signOut() { setUser(null); },

    async studentSignIn() { await later(); const id = "u" + randomId(10); setUser({ uid: id, email: null, emailVerified: false }); return id; },
    async adminSignIn(email, password) {
      await later(); load();
      const hit = Object.entries(db.docs).find(([k, v]) => k.startsWith("_auth/") && v.email === email.trim().toLowerCase());
      if (!hit || hit[1].password !== password) throw fail("Wrong email or password. (Demo: demo@example.com / demo1234)");
      const id = hit[0].slice(6);
      setUser({ uid: id, email: hit[1].email, emailVerified: hit[1].verified !== false });
      return id;
    },
    async adminSignInGoogle() { throw fail("Demo mode can’t use Google sign-in. Log in with demo@example.com / demo1234."); },
    async adminResetPassword() { throw fail("Demo mode can’t send emails. The demo login is demo@example.com / demo1234."); },

    /* ─────────── Becoming an instructor ─────────── */
    // No emails in demo mode, so the verification link is skipped: a new account is treated as
    // verified straight away. Everything after that works exactly as it does on Firebase.
    async adminSignUp(email, password) {
      return write(() => {
        const mail = email.trim().toLowerCase();
        if (Object.entries(db.docs).some(([k, v]) => k.startsWith("_auth/") && v.email === mail)) {
          throw fail("That email already has an account. Log in instead.");
        }
        const id = "a" + randomId(10);
        set("_auth/" + id, { email: mail, password, verified: true });
        setTimeout(() => setUser({ uid: id, email: mail, emailVerified: true }), 0);
        return id;
      });
    },
    async resendVerification() { throw fail("Demo mode can’t send emails: your account is already verified."); },
    async refreshUser() { load(); return user; },
    async requestAccess(name) {
      if (!user) throw fail("You’re not signed in any more. Log in and try again.");
      return write(() => set("pendingAdmins/" + user.uid, { uid: user.uid, email: user.email, name: name.trim(), askedAt: Date.now() }));
    },
    async getRequest(id) { load(); return clone(get("pendingAdmins/" + id)); },
    async cancelRequest(id) { return write(() => del("pendingAdmins/" + id)); },
    watchRequest: (id, cb) => watch(() => get("pendingAdmins/" + id), cb),
    watchRequests: cb => watch(() => col("pendingAdmins"), cb),
    watchAdmins: cb => watch(() => col("admins"), cb),
    async approveRequest(r) {
      return write(() => {
        set("admins/" + r.uid, { email: r.email, name: r.name || r.email });
        del("pendingAdmins/" + r.uid);
      });
    },
    async removeAdmin(id) { return write(() => del("admins/" + id)); },
    async hasOwner() { load(); return !!db.docs["meta/owner"]; },
    async ownerUid() { load(); return db.docs["meta/owner"]?.uid ?? null; },
    async isAdmin(id) { load(); return !!db.docs["admins/" + id]; },
    async adminRole(id) {
      load();
      const mine = db.docs["admins/" + id];
      if (!mine) return null;
      if (mine.role === "super") return "super";
      const owner = db.docs["meta/owner"];
      return owner && owner.uid === id ? "super" : "instructor";
    },
    async setRole(id, role) { return write(() => set("admins/" + id, { role }, true)); },
    async adminCreateOwner(name) {
      if (!user) throw fail("You’re not signed in any more. Log in and try again.");
      return write(() => {
        if (db.docs["meta/owner"]) throw fail("There’s already an instructor account.");
        set("meta/owner", { uid: user.uid, email: user.email });
        set("admins/" + user.uid, { email: user.email, name, role: "super" });
        set("settings/app", { activeSessionId: null }, true);
        setTimeout(() => authCbs.forEach(cb => cb(user)), 0);
        return user.uid;
      });
    },

    watchSettings: (cb, uid) => watch(() => get("instructorSettings/" + uid), cb),
    setSettings: (patch, uid) => write(() => set("instructorSettings/" + uid, patch, true)),

    // owner: whose work to show; null is everything, for the super admin.
    watchSets: (cb, owner) => watch(() => col("questionSets")
      .filter(x => !owner || x.ownerUid === owner)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)), cb),
    getSet: async id => { load(); return clone(get("questionSets/" + id)); },
    saveSet: (id, s) => write(() => {
      const { id: _drop, ...rest } = clone(s);
      const nid = id || randomId(16);
      set("questionSets/" + nid, { ...rest, updatedAt: NOW, createdAt: rest.createdAt || Date.now() });
      return nid;
    }),
    deleteSet: id => write(() => del("questionSets/" + id)),

    createSession: s => write(() => { const id = randomId(16); set("sessions/" + id, { ...clone(s), createdAt: NOW }); return id; }),
    importSession: (s, attempts) => write(() => {
      const id = randomId(16);
      set("sessions/" + id, clone(s));
      for (const a of attempts) set(`sessions/${id}/attempts/${a.uid}`, clone(a));
      return id;
    }),
    updateSession: (id, patch) => write(() => set("sessions/" + id, patch, true)),
    deleteSession: id => write(() => set("sessions/" + id, { ...get("sessions/" + id), deletedAt: Date.now() })),
    restoreSession: id => write(() => { const s = { ...get("sessions/" + id) }; delete s.deletedAt; set("sessions/" + id, s); }),
    destroySession: id => write(() => { for (const k of Object.keys(db.docs)) if (k.startsWith(`sessions/${id}/`)) del(k); del("sessions/" + id); }),
    async saveSecret(sid, data) { return write(() => set(`sessions/${sid}/secret/keys`, data)); },
    async getSecret(sid) { load(); return clone(get(`sessions/${sid}/secret/keys`)); },
    watchSession: (id, cb) => watch(() => { const s = get("sessions/" + id); return s && !isAdmin() && !linkOpen(s) ? { __closed: true } : s; }, v => (v && v.__closed ? cb(null, fail("Firebase said no (permission denied).")) : cb(v))),
    watchSessions: (cb, owner) => watch(() => col("sessions")
      .filter(x => !owner || x.ownerUid === owner)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), cb),
    async adoptUnowned(uid) {
      return write(() => {
        let sets = 0, sessions = 0;
        for (const k of Object.keys(db.docs)) {
          const isSet = k.startsWith("questionSets/"), isSess = /^sessions\/[^/]+$/.test(k);
          if ((isSet || isSess) && !db.docs[k].ownerUid) {
            db.docs[k].ownerUid = uid;
            isSet ? sets++ : sessions++;
          }
        }
        return { sets, sessions };
      });
    },

    watchAttempts: (sid, cb) => watch(() => col(`sessions/${sid}/attempts`), cb),
    watchAttempt: (sid, id, cb) => watch(() => get(`sessions/${sid}/attempts/${id}`), cb),
    getAttempt: async (sid, id) => { load(); return clone(get(`sessions/${sid}/attempts/${id}`)); },
    saveAttempt: (sid, id, patch) => write(() => {
      if (user && user.uid === id && !isAdmin() && !canSave(sid, id)) throw fail("Firebase said no (permission denied).");
      set(`sessions/${sid}/attempts/${id}`, { ...patch, uid: id }, true);
    }),
    deleteAttempt: (sid, id) => write(() => del(`sessions/${sid}/attempts/${id}`)),
    getSession: async id => { load(); const s = get("sessions/" + id); if (s && !isAdmin() && !linkOpen(s)) throw fail("Firebase said no (permission denied)."); return clone(s); },
    syncClock: async (sid, id) => {
      await write(() => { if (!canSave(sid, id)) throw fail("Firebase said no (permission denied)."); set(`sessions/${sid}/attempts/${id}`, { uid: id, lastSeen: NOW }, true); });
      return 0;
    },
  };
}

function deepMerge(a, b) {
  const out = { ...a };
  for (const k in b) {
    const v = b[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" && !Array.isArray(a[k]) ? deepMerge(a[k], v) : v;
  }
  return out;
}

// Refuse what Firestore refuses, so problems show up in demo mode too.
function firestoreSafe(v, where, inArray = false) {
  if (v === undefined) throw new Error(`Unsupported field value: undefined (in ${where})`);
  if (typeof v === "function" || (typeof v === "number" && !Number.isFinite(v))) throw new Error(`Unsupported field value (in ${where})`);
  if (Array.isArray(v)) {
    if (inArray) throw new Error(`Nested arrays are not supported (in ${where})`);
    v.forEach((x, i) => firestoreSafe(x, `${where}[${i}]`, true));
  } else if (v && typeof v === "object" && !v.__now) {
    for (const k in v) firestoreSafe(v[k], `${where}.${k}`, false);
  }
}

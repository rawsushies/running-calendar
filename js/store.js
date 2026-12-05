// Storage adapter: Firestore when configured, localStorage otherwise.
// Both expose the same API and push full snapshots to subscribers:
//   { runs: [...], races: [...], settings: { runners: [a, b] } }
import { firebaseConfig } from './firebase-config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2';

export const DEFAULT_SETTINGS = { runners: ['Me', 'Friend'] };

// Only used to fill a brand-new database. Edit races in the app.
export const SEED_RACES = [
  { name: 'Jakim 2027', date: '2027-06-13', distance: 'Half marathon', confirmed: true },
  { name: 'JRF 2027', date: '2027-10-23', distance: 'Half marathon', confirmed: true },
  { name: 'ITRF 2027', date: '2027-11-07', distance: 'Trail run', confirmed: false },
];

export function isFirebaseConfigured() {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.apiKey !== 'PASTE_ME' && firebaseConfig.projectId);
}

export async function createStore() {
  return isFirebaseConfigured() ? createFirestoreStore() : createLocalStore();
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* ---------------- localStorage ---------------- */

const LS_KEY = 'calenderify:data:v1';

function createLocalStore() {
  const listeners = new Set();

  const load = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY));
      if (raw && Array.isArray(raw.runs)) return raw;
    } catch { /* fall through to seed */ }
    const seeded = {
      runs: [],
      races: SEED_RACES.map((r) => ({ id: uid(), ...r })),
      settings: { ...DEFAULT_SETTINGS },
    };
    localStorage.setItem(LS_KEY, JSON.stringify(seeded));
    return seeded;
  };

  let data = load();
  const emit = () => listeners.forEach((cb) => cb(structuredClone(data)));
  const save = () => {
    localStorage.setItem(LS_KEY, JSON.stringify(data));
    emit();
  };

  // Keep other tabs in sync.
  window.addEventListener('storage', (e) => {
    if (e.key === LS_KEY) { data = load(); emit(); }
  });

  const upsert = (list, id, patch) => {
    const i = data[list].findIndex((x) => x.id === id);
    if (i >= 0) data[list][i] = { ...data[list][i], ...patch };
  };

  return {
    mode: 'local',
    subscribe(cb) { listeners.add(cb); cb(structuredClone(data)); return () => listeners.delete(cb); },
    async addRun(run) { const id = uid(); data.runs.push({ id, createdAt: Date.now(), ...run }); save(); return id; },
    async updateRun(id, patch) { upsert('runs', id, patch); save(); },
    async deleteRun(id) {
      data.runs = data.runs.filter((r) => r.id !== id);
      // Drop dangling counter links.
      data.runs.forEach((r) => { if (r.counterTo === id) r.counterTo = null; });
      save();
    },
    async addRace(race) { data.races.push({ id: uid(), ...race }); save(); },
    async updateRace(id, patch) { upsert('races', id, patch); save(); },
    async deleteRace(id) { data.races = data.races.filter((r) => r.id !== id); save(); },
    async saveSettings(settings) { data.settings = { ...data.settings, ...settings }; save(); },
  };
}

/* ---------------- Firestore ---------------- */

async function createFirestoreStore() {
  const { initializeApp } = await import(`${FB}/firebase-app.js`);
  const fs = await import(`${FB}/firebase-firestore.js`);
  const app = initializeApp(firebaseConfig);
  const db = fs.getFirestore(app);

  const runsCol = fs.collection(db, 'runs');
  const racesCol = fs.collection(db, 'races');
  const settingsDoc = fs.doc(db, 'settings', 'main');

  const state = { runs: [], races: [], settings: { ...DEFAULT_SETTINGS } };
  const ready = { runs: false, races: false, settings: false };
  const listeners = new Set();
  const emit = () => {
    if (!ready.runs || !ready.races || !ready.settings) return;
    listeners.forEach((cb) => cb(structuredClone(state)));
  };

  // Seed once: settings doc absent means a brand new project.
  const first = await fs.getDoc(settingsDoc);
  if (!first.exists()) {
    const batch = fs.writeBatch(db);
    batch.set(settingsDoc, { ...DEFAULT_SETTINGS });
    SEED_RACES.forEach((r) => batch.set(fs.doc(racesCol), r));
    await batch.commit();
  }

  const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  fs.onSnapshot(runsCol, (s) => { state.runs = docs(s); ready.runs = true; emit(); });
  fs.onSnapshot(racesCol, (s) => { state.races = docs(s); ready.races = true; emit(); });
  fs.onSnapshot(settingsDoc, (s) => {
    state.settings = { ...DEFAULT_SETTINGS, ...(s.data() || {}) };
    ready.settings = true;
    emit();
  });

  return {
    mode: 'firebase',
    subscribe(cb) { listeners.add(cb); emit(); return () => listeners.delete(cb); },
    async addRun(run) { const ref = await fs.addDoc(runsCol, { createdAt: Date.now(), ...run }); return ref.id; },
    async updateRun(id, patch) { await fs.updateDoc(fs.doc(runsCol, id), patch); },
    async deleteRun(id) {
      const batch = fs.writeBatch(db);
      batch.delete(fs.doc(runsCol, id));
      state.runs.filter((r) => r.counterTo === id)
        .forEach((r) => batch.update(fs.doc(runsCol, r.id), { counterTo: null }));
      await batch.commit();
    },
    async addRace(race) { await fs.addDoc(racesCol, race); },
    async updateRace(id, patch) { await fs.updateDoc(fs.doc(racesCol, id), patch); },
    async deleteRace(id) { await fs.deleteDoc(fs.doc(racesCol, id)); },
    async saveSettings(settings) { await fs.setDoc(settingsDoc, settings, { merge: true }); },
  };
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export function getDataDir() {
  return process.env.ZIWEI_GEMINI_DATA_DIR || path.join(os.homedir(), '.ziwei-gemini');
}

function ensureDataDir() {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  return dir;
}

function readJson(filename, fallback) {
  const filePath = path.join(ensureDataDir(), filename);
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(filename, data, { restricted = false } = {}) {
  const dir = ensureDataDir();
  const filePath = path.join(dir, filename);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), {
    encoding: 'utf8',
    mode: restricted ? 0o600 : 0o644,
  });
  fs.renameSync(tmpPath, filePath);
  if (restricted && process.platform !== 'win32') {
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore chmod errors on filesystems that do not support POSIX perms
    }
  }
}

export const DEFAULT_SETTINGS = {
  provider: 'gemini-cli', // 'gemini-cli' | 'gemini-api'
  cliModel: '', // empty = Gemini CLI default (uses user's Gemini Pro / Google account)
  apiModel: 'gemini-2.5-flash',
  apiKey: '',
  language: 'zh-TW',
};

export function loadSettings() {
  const saved = readJson('settings.json', {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(patch) {
  const current = loadSettings();
  const next = {
    ...current,
    ...patch,
  };
  if (!['gemini-cli', 'gemini-api'].includes(next.provider)) {
    next.provider = 'gemini-cli';
  }
  writeJson('settings.json', next, { restricted: true });
  return next;
}

export function getPublicSettings() {
  const s = loadSettings();
  return {
    provider: s.provider,
    cliModel: s.cliModel,
    apiModel: s.apiModel,
    hasSavedApiKey: Boolean(s.apiKey && s.apiKey.trim()),
    hasEnvApiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    language: s.language,
  };
}

// --- Profiles ---

export function listProfiles() {
  const data = readJson('profiles.json', { profiles: [] });
  return Array.isArray(data.profiles) ? data.profiles : [];
}

export function getProfile(id) {
  return listProfiles().find((p) => p.id === id) || null;
}

export function saveProfile(input) {
  const profiles = listProfiles();
  const now = new Date().toISOString();
  const id = input.id || crypto.randomUUID();
  const existingIdx = profiles.findIndex((p) => p.id === id);

  const record = {
    id,
    name: String(input.name || '未命名').trim().slice(0, 40),
    relation: ['self', 'family', 'friend'].includes(input.relation) ? input.relation : 'self',
    calendar: input.calendar === 'lunar' ? 'lunar' : 'solar',
    birthDate: String(input.birthDate || '').trim(),
    isLeapMonth: Boolean(input.isLeapMonth),
    birthTimeIndex: Number.isInteger(Number(input.birthTimeIndex))
      ? Math.max(0, Math.min(12, Number(input.birthTimeIndex)))
      : 0,
    gender: input.gender === '女' ? '女' : '男',
    birthPlace: String(input.birthPlace || '').trim().slice(0, 60),
    createdAt: existingIdx >= 0 ? profiles[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    profiles[existingIdx] = record;
  } else {
    profiles.unshift(record);
  }
  writeJson('profiles.json', { profiles });
  return record;
}

export function deleteProfile(id) {
  const profiles = listProfiles().filter((p) => p.id !== id);
  writeJson('profiles.json', { profiles });

  // Clean up related memories and preps
  const memories = readJson('memories.json', {});
  delete memories[id];
  writeJson('memories.json', memories);

  const preps = readJson('preps.json', {});
  delete preps[id];
  writeJson('preps.json', preps);
}

// --- Preparation Items (我的準備清單) ---

export function listPreps(profileId) {
  const all = readJson('preps.json', {});
  return Array.isArray(all[profileId]) ? all[profileId] : [];
}

export function addPrep(profileId, item) {
  const all = readJson('preps.json', {});
  const list = Array.isArray(all[profileId]) ? all[profileId] : [];
  const record = {
    id: crypto.randomUUID(),
    domain: String(item.domain || '綜合規劃').trim().slice(0, 30),
    year: Number(item.year) || new Date().getFullYear(),
    title: String(item.title || '').trim().slice(0, 120),
    reason: String(item.reason || '').trim().slice(0, 400),
    steps: String(item.steps || '').trim().slice(0, 600),
    benefit: String(item.benefit || '').trim().slice(0, 400),
    done: Boolean(item.done),
    createdAt: new Date().toISOString(),
  };
  list.unshift(record);
  all[profileId] = list;
  writeJson('preps.json', all);
  return record;
}

export function updatePrep(profileId, prepId, patch) {
  const all = readJson('preps.json', {});
  const list = Array.isArray(all[profileId]) ? all[profileId] : [];
  const idx = list.findIndex((x) => x.id === prepId);
  if (idx < 0) return null;
  list[idx] = {
    ...list[idx],
    ...(typeof patch.done === 'boolean' ? { done: patch.done } : {}),
    ...(typeof patch.title === 'string' ? { title: patch.title.trim().slice(0, 120) } : {}),
    ...(typeof patch.steps === 'string' ? { steps: patch.steps.trim().slice(0, 600) } : {}),
    updatedAt: new Date().toISOString(),
  };
  all[profileId] = list;
  writeJson('preps.json', all);
  return list[idx];
}

export function deletePrep(profileId, prepId) {
  const all = readJson('preps.json', {});
  const list = Array.isArray(all[profileId]) ? all[profileId] : [];
  all[profileId] = list.filter((x) => x.id !== prepId);
  writeJson('preps.json', all);
}

// --- Consultation Memories (問答紀錄) ---

export function listMemories(profileId) {
  const all = readJson('memories.json', {});
  return Array.isArray(all[profileId]) ? all[profileId] : [];
}

export function addMemory(profileId, entry) {
  const all = readJson('memories.json', {});
  const list = Array.isArray(all[profileId]) ? all[profileId] : [];
  const record = {
    id: crypto.randomUUID(),
    year: Number(entry.year) || new Date().getFullYear(),
    domain: String(entry.domain || '綜合規劃'),
    question: String(entry.question || '').trim(),
    answer: String(entry.answer || '').trim(),
    provider: String(entry.provider || 'gemini-cli'),
    model: String(entry.model || ''),
    createdAt: new Date().toISOString(),
  };
  list.unshift(record);
  // Keep latest 50 entries per profile
  all[profileId] = list.slice(0, 50);
  writeJson('memories.json', all);
  return record;
}

export function deleteMemory(profileId, memoryId) {
  const all = readJson('memories.json', {});
  const list = Array.isArray(all[profileId]) ? all[profileId] : [];
  all[profileId] = list.filter((x) => x.id !== memoryId);
  writeJson('memories.json', all);
}

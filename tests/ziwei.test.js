import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Use isolated temporary data directory for tests
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ziwei-gemini-test-'));
process.env.ZIWEI_GEMINI_DATA_DIR = tempDir;

const { computeChart, exportProfileMarkdown } = await import('../src/lib/ziwei.js');
const { extractPrepSuggestions, buildUserPrompt } = await import('../src/lib/prompts.js');
const storage = await import('../src/lib/storage.js');
const { createAppServer } = await import('../src/server.js');

test('computeChart calculates valid 12-palace natal chart and 10-year timeline', () => {
  const profile = {
    name: '測試者',
    relation: 'self',
    calendar: 'solar',
    birthDate: '1992-05-18',
    birthTimeIndex: 6,
    gender: '男',
  };
  const chart = computeChart(profile, 2026);
  assert.equal(chart.palaces.length, 12);
  assert.equal(chart.timeline.length, 10);
  assert.equal(chart.targetYear, 2026);
  assert.ok(chart.basic.fiveElementsClass.length > 0);
  assert.equal(chart.activeHoroscope.yearly.mutagen.length, 4);
  assert.equal(chart.activeHoroscope.decadal.mutagen.length, 4);
});

test('extractPrepSuggestions parses prep-json block and strips it from display text', () => {
  const sample = `這是給你的白話分析。\n\n\`\`\`prep-json\n[{"title":"整理作品集","year":2026,"domain":"事業與職涯發展","reason":"今年適合展現成果","steps":"每週整理一個專案案例","benefit":"轉職談判更有底氣"}]\n\`\`\``;
  const { cleanText, suggestions } = extractPrepSuggestions(sample);
  assert.equal(cleanText, '這是給你的白話分析。');
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].title, '整理作品集');
  assert.equal(suggestions[0].year, 2026);
});

test('storage persists profiles, preps, memories, and exports Markdown', () => {
  const saved = storage.saveProfile({
    name: '小明',
    calendar: 'solar',
    birthDate: '1995-08-20',
    birthTimeIndex: 4,
    gender: '女',
  });
  assert.ok(saved.id);
  assert.equal(storage.listProfiles().length, 1);

  const prep = storage.addPrep(saved.id, {
    title: '建立緊急預備金',
    year: 2026,
    domain: '財務與資源管理',
    steps: '每月固定存下收入的 15%',
  });
  assert.equal(prep.done, false);
  const updated = storage.updatePrep(saved.id, prep.id, { done: true });
  assert.equal(updated.done, true);

  const chart = computeChart(saved, 2026);
  const prompt = buildUserPrompt({
    profile: saved,
    chartData: chart,
    focusPalaceName: '財帛',
    question: '今年理財要注意什麼？',
    preps: storage.listPreps(saved.id),
  });
  assert.match(prompt, /建立緊急預備金/);
  assert.match(prompt, /財帛/);

  const md = exportProfileMarkdown(saved, chart, storage.listPreps(saved.id), []);
  assert.match(md, /# 小明 的紫微斗數命盤與人生規劃筆記/);
  assert.match(md, /建立緊急預備金/);
});

test('HTTP server bootstrap, profile creation, and chart endpoints work end-to-end', async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const bootRes = await fetch(`${base}/api/bootstrap`);
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.settings.provider, 'gemini-cli');
    assert.equal(boot.timeSlots.length, 13);

    const createRes = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'API測試',
        calendar: 'solar',
        birthDate: '1990-01-15',
        birthTimeIndex: 3,
        gender: '男',
      }),
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.ok(created.profile.id);

    const chartRes = await fetch(`${base}/api/chart/${created.profile.id}?year=2026`);
    assert.equal(chartRes.status, 200);
    const chartPayload = await chartRes.json();
    assert.equal(chartPayload.chart.palaces.length, 12);

    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /紫微星語/);
  } finally {
    server.close();
  }
});

test.after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

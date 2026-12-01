import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listProfiles,
  getProfile,
  saveProfile,
  deleteProfile,
  listPreps,
  addPrep,
  updatePrep,
  deletePrep,
  listMemories,
  addMemory,
  deleteMemory,
  getPublicSettings,
  saveSettings,
  getDataDir,
} from './lib/storage.js';
import { computeChart, exportProfileMarkdown, TIME_SLOTS, DOMAIN_ORDER } from './lib/ziwei.js';
import { detectGeminiStatus, askGemini } from './lib/gemini.js';
import { SYSTEM_INSTRUCTION, buildUserPrompt, extractPrepSuggestions } from './lib/prompts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('請求內容過大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON 格式不正確'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(resolved).pipe(res);
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = url.pathname;
      const method = (req.method || 'GET').toUpperCase();

      // --- API Routes ---
      if (pathname === '/api/bootstrap' && method === 'GET') {
        const geminiStatus = await detectGeminiStatus();
        return sendJson(res, 200, {
          settings: getPublicSettings(),
          gemini: geminiStatus,
          profiles: listProfiles(),
          timeSlots: TIME_SLOTS,
          domainOrder: DOMAIN_ORDER,
          dataDir: getDataDir(),
          currentYear: new Date().getFullYear(),
        });
      }

      if (pathname === '/api/gemini/status' && method === 'GET') {
        const geminiStatus = await detectGeminiStatus();
        return sendJson(res, 200, { gemini: geminiStatus, settings: getPublicSettings() });
      }

      if (pathname === '/api/settings' && method === 'POST') {
        const body = await readJsonBody(req);
        const patch = {};
        if (body.provider) patch.provider = body.provider;
        if (typeof body.cliModel === 'string') patch.cliModel = body.cliModel.trim();
        if (typeof body.apiModel === 'string') patch.apiModel = body.apiModel.trim();
        if (typeof body.apiKey === 'string') {
          // Only overwrite if user explicitly supplied a new value or cleared it
          if (body.clearApiKey) {
            patch.apiKey = '';
          } else if (body.apiKey.trim()) {
            patch.apiKey = body.apiKey.trim();
          }
        } else if (body.clearApiKey) {
          patch.apiKey = '';
        }
        saveSettings(patch);
        const geminiStatus = await detectGeminiStatus();
        return sendJson(res, 200, { ok: true, settings: getPublicSettings(), gemini: geminiStatus });
      }

      if (pathname === '/api/profiles' && method === 'GET') {
        return sendJson(res, 200, { profiles: listProfiles() });
      }

      if (pathname === '/api/profiles' && method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.birthDate || !/^\d{4}-\d{1,2}-\d{1,2}$/.test(String(body.birthDate).trim())) {
          return sendJson(res, 400, { error: '請輸入正確的出生日期（格式：YYYY-MM-DD）' });
        }
        // Validate with iztro before saving
        try {
          computeChart(
            {
              calendar: body.calendar === 'lunar' ? 'lunar' : 'solar',
              birthDate: String(body.birthDate).trim(),
              isLeapMonth: Boolean(body.isLeapMonth),
              birthTimeIndex: Number(body.birthTimeIndex) || 0,
              gender: body.gender === '女' ? '女' : '男',
            },
            new Date().getFullYear()
          );
        } catch (err) {
          return sendJson(res, 400, { error: `排盤日期無效，請檢查日期是否正確：${err?.message || ''}` });
        }

        const profile = saveProfile(body);
        return sendJson(res, 200, { ok: true, profile, profiles: listProfiles() });
      }

      const profileMatch = pathname.match(/^\/api\/profiles\/([^/]+)$/);
      if (profileMatch && method === 'DELETE') {
        const id = decodeURIComponent(profileMatch[1]);
        deleteProfile(id);
        return sendJson(res, 200, { ok: true, profiles: listProfiles() });
      }

      const chartMatch = pathname.match(/^\/api\/chart\/([^/]+)$/);
      if (chartMatch && method === 'GET') {
        const id = decodeURIComponent(chartMatch[1]);
        const profile = getProfile(id);
        if (!profile) return sendJson(res, 404, { error: '找不到此命盤資料' });
        const year = Number(url.searchParams.get('year')) || new Date().getFullYear();
        const chart = computeChart(profile, year);
        return sendJson(res, 200, {
          profile,
          chart,
          preps: listPreps(id),
          memories: listMemories(id),
        });
      }

      const prepsMatch = pathname.match(/^\/api\/preps\/([^/]+)$/);
      if (prepsMatch && method === 'POST') {
        const profileId = decodeURIComponent(prepsMatch[1]);
        if (!getProfile(profileId)) return sendJson(res, 404, { error: '找不到此命盤資料' });
        const body = await readJsonBody(req);
        if (!body.title || !String(body.title).trim()) {
          return sendJson(res, 400, { error: '請填寫準備項目標題' });
        }
        const item = addPrep(profileId, body);
        return sendJson(res, 200, { ok: true, item, preps: listPreps(profileId) });
      }

      const prepItemMatch = pathname.match(/^\/api\/preps\/([^/]+)\/([^/]+)$/);
      if (prepItemMatch && method === 'PATCH') {
        const profileId = decodeURIComponent(prepItemMatch[1]);
        const prepId = decodeURIComponent(prepItemMatch[2]);
        const body = await readJsonBody(req);
        const updated = updatePrep(profileId, prepId, body);
        if (!updated) return sendJson(res, 404, { error: '找不到該準備項目' });
        return sendJson(res, 200, { ok: true, item: updated, preps: listPreps(profileId) });
      }

      if (prepItemMatch && method === 'DELETE') {
        const profileId = decodeURIComponent(prepItemMatch[1]);
        const prepId = decodeURIComponent(prepItemMatch[2]);
        deletePrep(profileId, prepId);
        return sendJson(res, 200, { ok: true, preps: listPreps(profileId) });
      }

      const memoryItemMatch = pathname.match(/^\/api\/memories\/([^/]+)\/([^/]+)$/);
      if (memoryItemMatch && method === 'DELETE') {
        const profileId = decodeURIComponent(memoryItemMatch[1]);
        const memId = decodeURIComponent(memoryItemMatch[2]);
        deleteMemory(profileId, memId);
        return sendJson(res, 200, { ok: true, memories: listMemories(profileId) });
      }

      const exportMatch = pathname.match(/^\/api\/export\/([^/]+)$/);
      if (exportMatch && method === 'GET') {
        const profileId = decodeURIComponent(exportMatch[1]);
        const profile = getProfile(profileId);
        if (!profile) return sendJson(res, 404, { error: '找不到此命盤資料' });
        const year = Number(url.searchParams.get('year')) || new Date().getFullYear();
        const chart = computeChart(profile, year);
        const markdown = exportProfileMarkdown(profile, chart, listPreps(profileId), listMemories(profileId));
        res.writeHead(200, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(profile.name)}-ziwei-${year}.md"`,
          'Cache-Control': 'no-store',
        });
        res.end(markdown);
        return;
      }

      // --- Streaming Gemini Consultation (SSE) ---
      if (pathname === '/api/ask' && method === 'POST') {
        const body = await readJsonBody(req);
        const profile = getProfile(body.profileId);
        if (!profile) return sendJson(res, 404, { error: '請先建立並選擇命盤' });
        const question = String(body.question || '').trim();
        if (!question) return sendJson(res, 400, { error: '請輸入想詢問的問題' });

        const year = Number(body.year) || new Date().getFullYear();
        const focusPalaceName = String(body.palaceName || '命宮');
        const chartData = computeChart(profile, year);
        const preps = listPreps(profile.id);
        const memories = listMemories(profile.id);
        const focusPalace = chartData.palaces.find((p) => p.name === focusPalaceName);
        const domainLabel = focusPalace ? focusPalace.domain : '綜合規劃';

        const userPrompt = buildUserPrompt({
          profile,
          chartData,
          focusPalaceName,
          question,
          preps,
          memories,
        });

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });

        const sendEvent = (event, data) => {
          if (!res.writableEnded) {
            res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
          }
        };

        const ac = new AbortController();
        req.on('close', () => ac.abort());

        sendEvent('status', { message: '正在透過 Gemini 分析命盤與流年脈絡…' });

        const result = await askGemini({
          systemInstruction: SYSTEM_INSTRUCTION,
          userPrompt,
          signal: ac.signal,
          onStatus: (message) => sendEvent('status', { message }),
          onChunk: (chunk) => sendEvent('delta', { text: chunk }),
        });

        if (result.ok) {
          const { cleanText, suggestions } = extractPrepSuggestions(result.text);
          const savedMemory = addMemory(profile.id, {
            year,
            domain: domainLabel,
            question,
            answer: cleanText,
            provider: result.provider,
            model: result.model,
          });
          sendEvent('done', {
            ok: true,
            text: cleanText,
            suggestions,
            provider: result.provider,
            model: result.model,
            memory: savedMemory,
          });
        } else {
          sendEvent('error', {
            ok: false,
            error: result.error || 'AI 暫時無法回應，請稍後再試。',
            provider: result.provider,
          });
        }
        res.end();
        return;
      }

      // --- Static files ---
      if (method === 'GET' && !pathname.startsWith('/api/')) {
        return serveStatic(pathname, res);
      }

      sendJson(res, 404, { error: '找不到請求的資源' });
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: err?.message || '伺服器內部錯誤' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });
}

let activeServer = null;
let activeUrl = null;

export function startServer({ port = Number(process.env.PORT || 3789), host = '127.0.0.1' } = {}) {
  if (activeServer && activeUrl) {
    return Promise.resolve({ server: activeServer, url: activeUrl });
  }
  return new Promise((resolve, reject) => {
    const server = createAppServer();
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && port !== 0) {
        // Retry with an OS-assigned free port
        server.listen(0, host);
      } else {
        reject(err);
      }
    });
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      activeServer = server;
      activeUrl = `http://${host}:${actualPort}`;
      resolve({ server, url: activeUrl });
    });
  });
}

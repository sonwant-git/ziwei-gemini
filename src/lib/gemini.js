import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadSettings } from './storage.js';

const DEFAULT_TIMEOUT_MS = Number(process.env.ZIWEI_GEMINI_TIMEOUT_MS || 180_000);

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * Locate the `gemini` CLI executable cross-platform (Windows, macOS, Linux).
 */
export function findGeminiCli() {
  if (process.env.GEMINI_CLI_PATH && isFile(process.env.GEMINI_CLI_PATH)) {
    return { cmd: process.env.GEMINI_CLI_PATH, pre: [] };
  }

  const dirs = String(process.env.PATH || '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((d) => d.replace(/^"|"$/g, ''));

  for (const dir of dirs) {
    if (process.platform === 'win32') {
      const exe = path.join(dir, 'gemini.exe');
      if (isFile(exe)) return { cmd: exe, pre: [] };

      const cmd = path.join(dir, 'gemini.cmd');
      if (isFile(cmd)) {
        // Prefer running the underlying node entry point directly to avoid cmd.exe quoting issues
        const candidates = [
          path.join(dir, 'node_modules', '@google', 'gemini-cli', 'bundle', 'gemini.js'),
          path.join(dir, 'node_modules', '@google', 'gemini-cli', 'dist', 'index.js'),
        ];
        for (const entry of candidates) {
          if (isFile(entry)) {
            return { cmd: process.execPath, pre: [entry] };
          }
        }
        return { cmd: 'cmd.exe', pre: ['/d', '/s', '/c', cmd] };
      }
    } else {
      const bin = path.join(dir, 'gemini');
      if (isFile(bin)) return { cmd: bin, pre: [] };
    }
  }
  return null;
}

function buildCliChildEnv() {
  // Preserve user's PATH and HOME so Gemini CLI can read ~/.gemini OAuth credentials,
  // while removing API key env vars so Gemini CLI uses the user's Google account (Gemini Pro) subscription.
  const env = { ...process.env };
  delete env.GEMINI_API_KEY;
  delete env.GOOGLE_API_KEY;
  env.GEMINI_CLI_TRUST_WORKSPACE = 'true';
  return env;
}

function runQuickCommand(resolved, args, timeoutMs = 10_000) {
  return new Promise((resolve) => {
    let out = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    let child;
    try {
      child = spawn(resolved.cmd, [...resolved.pre, ...args], {
        cwd: os.tmpdir(),
        env: buildCliChildEnv(),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      finish({ ok: false, out: String(err?.message || '') });
      return;
    }

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    const append = (chunk) => {
      if (out.length < 64 * 1024) out += chunk;
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.on('error', (err) => finish({ ok: false, out: String(err?.message || '') }));
    child.on('close', (code) => finish({ ok: code === 0, out: out.trim() }));

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finish({ ok: false, out: out.trim() });
    }, timeoutMs);
  });
}

function detectGeminiOAuthFiles() {
  const geminiDir = path.join(os.homedir(), '.gemini');
  const oauthCreds = path.join(geminiDir, 'oauth_creds.json');
  const settingsFile = path.join(geminiDir, 'settings.json');
  const hasOAuthCreds = isFile(oauthCreds);
  let selectedAuthType = null;
  if (isFile(settingsFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      selectedAuthType = parsed?.security?.auth?.selectedType || parsed?.selectedAuthType || null;
    } catch {
      // ignore parse errors
    }
  }
  return { hasOAuthCreds, selectedAuthType };
}

/**
 * Inspect local Gemini CLI and Gemini API readiness.
 */
export async function detectGeminiStatus() {
  const settings = loadSettings();
  const resolved = findGeminiCli();
  const { hasOAuthCreds, selectedAuthType } = detectGeminiOAuthFiles();

  let cliInstalled = false;
  let cliVersion = null;
  if (resolved) {
    const res = await runQuickCommand(resolved, ['--version'], 12_000);
    const verMatch = res.out.match(/\d+\.\d+\.\d+[\w.-]*/);
    if (res.ok || verMatch) {
      cliInstalled = true;
      cliVersion = verMatch ? verMatch[0] : 'installed';
    }
  }

  const hasApiKey = Boolean(
    (settings.apiKey && settings.apiKey.trim()) ||
      (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim())
  );

  return {
    activeProvider: settings.provider,
    cli: {
      installed: cliInstalled,
      version: cliVersion,
      hasOAuthCreds,
      selectedAuthType,
      ready: cliInstalled,
      hint: !cliInstalled
        ? '尚未偵測到 Gemini CLI。請先執行 npm install -g @google/gemini-cli，再輸入 gemini 用你的 Google（Gemini Pro）帳號登入。'
        : hasOAuthCreds
          ? '已偵測到 Gemini CLI 與本機 Google 帳號登入憑證，可直接以你的 Gemini Pro 資格進行分析。'
          : '已安裝 Gemini CLI。若尚未登入，請在終端機執行一次 gemini 並選擇「Login with Google」完成授權。',
    },
    api: {
      configured: hasApiKey,
      source: settings.apiKey?.trim()
        ? 'settings'
        : process.env.GEMINI_API_KEY?.trim()
          ? 'env'
          : 'none',
      model: settings.apiModel,
      hint: hasApiKey
        ? '已設定 Gemini API Key，可作為主要或備援引擎。'
        : '選填：若想改用 Google AI Studio API Key，可在下方輸入並儲存於本機。',
    },
  };
}

/**
 * Stream a response from local Gemini CLI (`@google/gemini-cli`) using the user's Google account.
 */
export function askViaGeminiCli({ prompt, model = '', onChunk, onStatus, signal }) {
  return new Promise((resolve) => {
    const resolved = findGeminiCli();
    if (!resolved) {
      resolve({
        ok: false,
        provider: 'gemini-cli',
        model: model || 'auto',
        text: '',
        error: '找不到 Gemini CLI。請先安裝（npm install -g @google/gemini-cli）並執行 gemini 完成 Google 帳號登入。',
      });
      return;
    }

    const useStdin = resolved.cmd === 'cmd.exe' || prompt.length > 24_000;
    const args = useStdin
      ? ['--output-format', 'stream-json']
      : ['-p', prompt, '--output-format', 'stream-json'];
    if (model && model.trim()) {
      args.push('-m', model.trim());
    }

    let child;
    try {
      child = spawn(resolved.cmd, [...resolved.pre, ...args], {
        cwd: os.tmpdir(),
        env: buildCliChildEnv(),
        stdio: [useStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve({
        ok: false,
        provider: 'gemini-cli',
        model: model || 'auto',
        text: '',
        error: `無法啟動 Gemini CLI：${err?.message || '未知錯誤'}`,
      });
      return;
    }

    let buf = '';
    let fullText = '';
    let rawPlainText = '';
    let sawJsonEvent = false;
    let detectedModel = model || 'auto';
    let stderrHead = '';
    let stderrTail = '';
    let finished = false;

    const cleanupAndResolve = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const killChild = () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    };

    const onAbort = () => {
      killChild();
      cleanupAndResolve({
        ok: false,
        provider: 'gemini-cli',
        model: detectedModel,
        text: fullText,
        error: '已取消本次分析。',
      });
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const emitText = (chunk) => {
      if (!chunk) return;
      fullText += chunk;
      if (typeof onChunk === 'function') onChunk(chunk);
    };

    const processLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let ev = null;
      try {
        ev = JSON.parse(trimmed);
      } catch {
        // Non-JSON line (older CLI or plain text fallback)
        if (!sawJsonEvent) {
          rawPlainText += `${line}\n`;
        }
        return;
      }
      sawJsonEvent = true;

      if (ev.type === 'init' && ev.model) {
        detectedModel = ev.model;
        if (typeof onStatus === 'function') {
          onStatus(`已連線 ${ev.model}，正在思考命盤與流年脈絡…`);
        }
      } else if (ev.type === 'message' && ev.role === 'assistant') {
        if (typeof ev.content === 'string') {
          if (ev.delta) {
            emitText(ev.content);
          } else if (ev.content.startsWith(fullText)) {
            emitText(ev.content.slice(fullText.length));
          } else {
            emitText(ev.content);
          }
        }
      } else if (ev.type === 'result') {
        if (!fullText && typeof ev.response === 'string') {
          emitText(ev.response);
        }
      } else if (typeof ev.response === 'string' && !fullText) {
        // `--output-format json` single-object fallback
        emitText(ev.response);
      }
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    if (child.stdin) child.stdin.on('error', () => {});

    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        processLine(line);
      }
    });

    child.stderr.on('data', (chunk) => {
      if (stderrHead.length < 800) {
        stderrHead = (stderrHead + chunk).slice(0, 800);
      }
      stderrTail = (stderrTail + chunk).slice(-1200);
      if (typeof onStatus === 'function' && /status 503|high demand|Retrying with backoff/i.test(chunk)) {
        onStatus(`目前 ${detectedModel} 流量較高（503），Gemini CLI 正在自動重試中，請稍候…`);
      }
    });

    const timer = setTimeout(() => {
      killChild();
      const detail = stderrHead.trim() ? `（輸出：${stderrHead.trim().slice(0, 180)}）` : '';
      cleanupAndResolve({
        ok: false,
        provider: 'gemini-cli',
        model: detectedModel,
        text: fullText,
        error: `Gemini CLI 回應時間過長，已自動停止，請稍後再試。${detail}`,
      });
    }, DEFAULT_TIMEOUT_MS);

    child.on('error', (err) => {
      cleanupAndResolve({
        ok: false,
        provider: 'gemini-cli',
        model: detectedModel,
        text: fullText,
        error: `Gemini CLI 執行失敗：${err?.message || '未知錯誤'}`,
      });
    });

    child.on('close', (code) => {
      if (buf.trim()) processLine(buf);
      if (!fullText && rawPlainText.trim()) {
        emitText(rawPlainText.trim());
      }
      if (code === 0 && fullText.trim()) {
        cleanupAndResolve({
          ok: true,
          provider: 'gemini-cli',
          model: detectedModel,
          text: fullText.trim(),
        });
      } else {
        const combinedErr = `${stderrHead}\n${stderrTail}`;
        const isModelNotFound =
          /\b404\b|NOT_FOUND|Requested entity was not found|model.*not found/i.test(combinedErr);

        let hint = 'Gemini CLI 暫時無法回應。';
        if (/auth|login|credential|unauthenticated|401/i.test(combinedErr)) {
          hint = 'Gemini CLI 尚未登入或授權已過期，請在終端機執行 gemini 重新以 Google 帳號登入。';
        } else if (/quota|rate|429|resource_exhausted/i.test(combinedErr)) {
          hint = '目前 Gemini 額度已達上限，請稍後再試，或在設定中切換較輕量的模型（如 gemini-3.8-flash）。';
        } else if (isModelNotFound) {
          hint =
            'Gemini CLI 回傳 404（找不到模型或目前帳號無此模型權限）。請在「AI 與資料設定」改選 gemini-4-hydrogen、gemini-3.8-flash 或「自動」，或在終端機更新 Gemini CLI（npm install -g @google/gemini-cli@latest）。';
        } else if (stderrHead.trim()) {
          hint = `Gemini CLI 回傳錯誤：${stderrHead.trim().slice(0, 260)}`;
        }
        cleanupAndResolve({
          ok: false,
          provider: 'gemini-cli',
          model: detectedModel,
          text: fullText.trim(),
          error: hint,
          isModelNotFound,
        });
      }
    });

    if (useStdin && child.stdin) {
      try {
        child.stdin.end(`${prompt}\n`);
      } catch {
        // handled by close/error
      }
    }
  });
}

/**
 * Stream a response directly from the Gemini REST API (SSE) using a user-supplied API Key.
 */
export async function askViaGeminiApi({ systemInstruction, prompt, model, apiKey, onChunk, signal }) {
  const key = (apiKey || process.env.GEMINI_API_KEY || '').trim();
  const targetModel = (model || 'gemini-2.5-flash').trim();
  if (!key) {
    return {
      ok: false,
      provider: 'gemini-api',
      model: targetModel,
      text: '',
      error: '尚未設定 Gemini API Key。請在「AI 設定」輸入 API Key，或切換為「Gemini CLI（Google 帳號）」模式。',
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel
  )}:streamGenerateContent?alt=sse`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    ...(systemInstruction
      ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
      : {}),
    generationConfig: {
      temperature: 0.7,
    },
  };

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    return {
      ok: false,
      provider: 'gemini-api',
      model: targetModel,
      text: '',
      error: err?.name === 'AbortError' ? '已取消本次分析。' : `連線 Gemini API 失敗：${err?.message || '網路錯誤'}`,
    };
  }

  if (!res.ok) {
    let errDetail = '';
    try {
      const errJson = await res.json();
      errDetail = errJson?.error?.message || '';
    } catch {
      errDetail = await res.text().catch(() => '');
    }
    return {
      ok: false,
      provider: 'gemini-api',
      model: targetModel,
      text: '',
      error: `Gemini API 錯誤（HTTP ${res.status}）：${errDetail || '請確認 API Key 與模型名稱是否正確。'}`,
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf8');
  let buffer = '';
  let fullText = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const parts = parsed?.candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            if (typeof part.text === 'string' && part.text) {
              fullText += part.text;
              if (typeof onChunk === 'function') onChunk(part.text);
            }
          }
        } catch {
          // ignore partial JSON chunks
        }
      }
    }
  } catch (err) {
    return {
      ok: false,
      provider: 'gemini-api',
      model: targetModel,
      text: fullText,
      error: err?.name === 'AbortError' ? '已取消本次分析。' : `讀取串流失敗：${err?.message || '未知錯誤'}`,
    };
  }

  return {
    ok: Boolean(fullText.trim()),
    provider: 'gemini-api',
    model: targetModel,
    text: fullText.trim(),
    error: fullText.trim() ? null : 'Gemini API 未回傳文字內容，請稍後再試。',
  };
}

/**
 * Unified entry point that dispatches to Gemini CLI or Gemini API based on saved settings.
 */
export async function askGemini({ systemInstruction, userPrompt, onChunk, onStatus, signal }) {
  const settings = loadSettings();
  if (settings.provider === 'gemini-api') {
    return askViaGeminiApi({
      systemInstruction,
      prompt: userPrompt,
      model: settings.apiModel,
      apiKey: settings.apiKey,
      onChunk,
      signal,
    });
  }

  // Gemini CLI mode combines system instruction and user prompt cleanly
  const combinedPrompt = `${systemInstruction}\n\n---\n\n${userPrompt}`;
  const requestedModel = (settings.cliModel || '').trim();
  const first = await askViaGeminiCli({
    prompt: combinedPrompt,
    model: requestedModel,
    onChunk,
    onStatus,
    signal,
  });

  if (first.ok || !first.isModelNotFound || first.text || signal?.aborted) {
    return first;
  }

  // Automatically fall back to current Gemini models if requested/default model returns 404
  const fallbacks = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'].filter(
    (m) => m !== requestedModel
  );
  let lastResult = first;
  for (const fallbackModel of fallbacks) {
    if (signal?.aborted) break;
    if (typeof onStatus === 'function') {
      onStatus(`模型不可用（404），自動切換至 ${fallbackModel} 重試…`);
    }
    lastResult = await askViaGeminiCli({
      prompt: combinedPrompt,
      model: fallbackModel,
      onChunk,
      onStatus,
      signal,
    });
    if (lastResult.ok || !lastResult.isModelNotFound || lastResult.text) {
      return lastResult;
    }
  }
  return lastResult;
}

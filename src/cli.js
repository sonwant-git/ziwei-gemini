#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { startServer } from './server.js';
import { detectGeminiStatus } from './lib/gemini.js';

function openBrowser(url) {
  if (process.env.NO_OPEN === '1') return;
  try {
    if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    }
  } catch {
    // Ignore browser launch errors in headless environments
  }
}

async function main() {
  const { url } = await startServer();
  const status = await detectGeminiStatus();

  console.log('');
  console.log('===============================================');
  console.log('  紫微星語 (ZiWei Gemini) 本機伺服器已啟動');
  console.log(`  本機網址：${url}`);
  console.log('  資料隱私：所有命盤與紀錄僅儲存於本機');
  console.log('-----------------------------------------------');
  if (status.cli.installed) {
    console.log(`  Gemini CLI：已安裝 (${status.cli.version})`);
  } else {
    console.log('  Gemini CLI：尚未安裝（請執行 npm install -g @google/gemini-cli）');
  }
  console.log(`  目前模式：${status.activeProvider === 'gemini-cli' ? 'Gemini CLI（Google / Gemini Pro 帳號）' : 'Gemini API Key'}`);
  console.log('  按 Ctrl+C 可關閉伺服器');
  console.log('===============================================');
  console.log('');

  if (!process.argv.includes('--no-open')) {
    openBrowser(url);
  }
}

main().catch((err) => {
  console.error('啟動失敗：', err);
  process.exit(1);
});

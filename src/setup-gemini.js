#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpScriptPath = path.resolve(__dirname, 'mcp-server.js');
const geminiDir = path.join(os.homedir(), '.gemini');
const settingsPath = path.join(geminiDir, 'settings.json');

function main() {
  if (!fs.existsSync(geminiDir)) {
    fs.mkdirSync(geminiDir, { recursive: true });
  }

  let current = {};
  if (fs.existsSync(settingsPath)) {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    try {
      current = JSON.parse(raw);
    } catch (err) {
      console.error(`無法解析現有的 ${settingsPath}：`, err.message);
      process.exit(1);
    }
    const backupPath = `${settingsPath}.bak.${Date.now()}`;
    fs.copyFileSync(settingsPath, backupPath);
    console.log(`已備份原本的 Gemini 設定檔至：${backupPath}`);
  }

  const mcpServers =
    current.mcpServers && typeof current.mcpServers === 'object' ? { ...current.mcpServers } : {};

  mcpServers['ziwei-gemini'] = {
    command: 'node',
    args: [mcpScriptPath],
  };

  const next = {
    ...current,
    mcpServers,
  };

  fs.writeFileSync(settingsPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');

  console.log('');
  console.log('✓ 已成功將「紫微星語 (ziwei-gemini)」MCP Server 註冊到 Gemini CLI！');
  console.log(`  設定檔位置：${settingsPath}`);
  console.log(`  MCP 程式：${mcpScriptPath}`);
  console.log('');
  console.log('接下來你可以直接打開終端機執行 `gemini`，然後試著輸入：');
  console.log('  - 「幫我打開紫微星語介面」');
  console.log('  - 「幫我排盤：陽曆 1992-05-18 午時 男生，看看今年工作怎麼準備」');
  console.log('');
}

main();

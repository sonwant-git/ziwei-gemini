# 紫微星語 ZiWei Gemini

原生整合 **Gemini CLI（支援你的 Gemini Pro Google 帳號）** 與 **Gemini API** 的本機紫微斗數排盤與人生規劃助手，提供互動式本機網頁介面與 MCP Server，所有出生資料與筆記皆僅儲存於你的電腦本機。

## 特色

- **原生支援 Gemini Pro 帳號（免 API Key）**：透過 Google 官方 [Gemini CLI](https://github.com/google-gemini/gemini-cli) 直接以個人 Google 帳號（含 Gemini Pro 資格）進行串流分析，同時保留 Gemini API Key 作為選配。
- **本機排盤、資料不外流**：底層使用 MIT 開源套件 [iztro](https://github.com/SylarLong/iztro) 於本機即時計算紫微命盤、大限與流年；所有人物資料、準備清單與問答紀錄皆儲存在本機 `~/.ziwei-gemini/`。
- **雙模式命盤介面**：
  - **生活範疇模式**：將十二宮轉化為易懂的十二個生活領域（自我特質、事業發展、財務資源、感情伴侶…），隨年份即時更新流年焦點。
  - **傳統十二宮盤面**：經典 4×4 紫微方盤，點選任一宮位自動標亮「三方四正」並一鍵請 Gemini 解讀。
- **大限與十年流年時間軸**：一覽人生每十年大限與近十年流年干支、四化（祿權科忌）與已安排的準備項目。
- **我的準備清單 & 記憶延續**：Gemini 分析後會附上結構化準備建議，可一鍵加入「我的準備」；後續再提問時，Gemini 會自動參考你的準備進度與近期問答紀錄。
- **內建 MCP Server**：一行指令即可掛載進 Gemini CLI，在終端機直接對話排盤、管理準備清單或啟動本機網頁介面。

---

## 快速開始

### 1. 環境需求

- [Node.js](https://nodejs.org/) 18 以上版本
- Google 官方 **Gemini CLI**（若想使用你的 Gemini Pro 帳號）：

```bash
npm install -g @google/gemini-cli
```

首次使用請在終端機執行一次 `gemini`，選擇 **Login with Google** 並登入你的 Gemini Pro Google 帳號即可完成授權。

### 2. 下載並啟動網頁介面

```bash
git clone https://github.com/sonwant-git/ziwei-gemini.git
cd ziwei-gemini
npm install
npm start
```

啟動後會自動開啟本機瀏覽器（預設 `http://127.0.0.1:3789`），所有操作皆在本機完成。

### 3. （選用）一鍵掛載 MCP Server 到 Gemini CLI

如果你想直接在終端機用 `gemini` 對話排盤、查流年或請 Gemini 幫你管理準備清單，執行：

```bash
npm run setup-gemini
```

腳本會自動備份原本的 `~/.gemini/settings.json` 並加入 `ziwei-gemini` MCP Server。接著開啟 `gemini`，就可以直接輸入：

- 「幫我排盤：陽曆 1992-05-18 午時 男生，看看今年工作怎麼準備」
- 「打開紫微星語網頁介面」
- 「列出我本機儲存的命盤和準備清單」

---

## 切換 Gemini API Key（選配）

除了預設的 Gemini CLI（Google 帳號）模式外，你也可以在網頁介面右上角進入 **「AI 與資料設定」**：
- 切換為 **Gemini API Key（Google AI Studio）**
- 輸入你的 API Key（僅儲存於本機 `~/.ziwei-gemini/settings.json`，檔案權限 `0600`）或透過環境變數 `GEMINI_API_KEY` 提供

---

## 測試

```bash
npm test
```

## 聲明與授權

- 本專案之命盤分析僅供自我覺察與規劃參考，不可取代醫療、法律、財務或心理諮商等專業意見。
- 本專案採用 [MIT License](LICENSE) 開源釋出；排盤演算法採用開源套件 [iztro](https://github.com/SylarLong/iztro)（MIT）。

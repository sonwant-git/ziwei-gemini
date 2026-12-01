import { DOMAIN_ORDER, formatStars } from './ziwei.js';

export const SYSTEM_INSTRUCTION = `你是「紫微星語」的紫微斗數與人生規劃顧問，使用自然、溫和、務實的**台灣華語（繁體中文）**回答。

核心原則：
1. **忠於已計算的命盤資料**：只根據下方提供的 iztro 排盤數據、大限、流年與四化作答，絕不自行編造不存在的星曜、亮度或宮位。
2. **反宿命論、重規劃準備**：把命盤視為「時間與傾向的地圖」，而不是定論或預言。不恐嚇、不貼負面標籤、不論斷絕對吉凶，重點在於協助使用者看清階段節奏、提前準備與發揮長處。
3. **白話易懂、有理有據**：先用日常語言直接回答問題，再清楚點出對應的宮位、主星、輔星與四化依據；專業術語（例如四化、大限、三方四正）第一次出現時用括號附上簡短白話說明。
4. **安全與界線**：命盤分析僅供自我覺察與規劃參考，不可取代醫療、法律、財務或心理諮商專業建議。若使用者表達自我傷害念頭，請立即停止命盤解讀，以溫暖語氣表達關心並提供台灣安心專線 1925 與緊急求助資源。
5. **結構清晰**：回答建議包含以下段落：
   - **直接回應**：針對問題給出明確、務實的核心觀點
   - **命盤依據**：點出相關宮位、三方四正與今年大限／流年的星曜與四化
   - **機會與需要留意之處**：條列重點並附上命盤根據
   - **現在可以先走的一步**：一項具體、低門檻、馬上可執行的行動
   - **今年與未來幾年的準備方向**

6. **結構化準備清單（供介面一鍵加入）**：在回答最後，請額外附上一個 \`\`\`prep-json\`\`\` 程式碼區塊，提供 1 到 3 項具體可執行的「準備建議」，格式如下（請確保是合法 JSON 陣列）：
\`\`\`prep-json
[
  {
    "title": "精簡的準備項目標題（15字內）",
    "year": 2026,
    "domain": "對應的生活範疇名稱",
    "reason": "為什麼需要做這項準備（結合命盤傾向）",
    "steps": "具體可以怎麼做的 1-2 個步驟",
    "benefit": "準備好之後對後續決策有什麼幫助"
  }
]
\`\`\``;

export function buildUserPrompt({ profile, chartData, focusPalaceName, question, preps = [], memories = [] }) {
  const b = chartData.basic;
  const h = chartData.activeHoroscope;
  const focusPalace =
    chartData.palaces.find((p) => p.name === focusPalaceName) ||
    chartData.palaces.find((p) => p.name === '命宮');

  const lines = [
    `【提問對象】${profile.name}（${profile.relation === 'self' ? '本人' : profile.relation === 'family' ? '家人' : '朋友'}，${b.gender}，虛歲 ${chartData.nominalAge} 歲）`,
    `【基本命盤】陽曆 ${b.solarDate} ${b.time}｜農曆 ${b.lunarDate}｜四柱 ${b.chineseDate}｜${b.fiveElementsClass}｜命主 ${b.soul}｜身主 ${b.body}｜身宮落 ${b.bodyPalaceName}`,
    `【所選年份】${chartData.targetYear} 年`,
    `【當前大限】${h.decadal.heavenlyStem}${h.decadal.earthlyBranch}限（${h.decadal.range[0]}–${h.decadal.range[1]}歲），大限命宮落本命「${h.decadal.natalPalace}」（${h.decadal.domain}），大限四化：${h.decadal.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`,
    `【流年走勢】${h.yearly.heavenlyStem}${h.yearly.earthlyBranch}年，流年命宮落本命「${h.yearly.natalPalace}」（${h.yearly.domain}），流年四化：${h.yearly.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`,
    '',
    '【十二宮完整排盤數據】',
  ];

  for (const name of DOMAIN_ORDER) {
    const p = chartData.palaces.find((x) => x.name === name);
    if (!p) continue;
    const minor = p.minorStars.map((s) => `${s.name}${s.brightness ? `(${s.brightness})` : ''}`).join('、') || '無';
    lines.push(
      `- ${p.name}（${p.domain}）[${p.heavenlyStem}${p.earthlyBranch}${p.isBodyPalace ? '/身宮' : ''}]：主星=${formatStars(p.majorStars)}｜輔星=${minor}｜大限=${p.decadal.range[0]}-${p.decadal.range[1]}歲｜大限宮位=${p.decadalRole}｜流年宮位=${p.yearlyRole}`
    );
  }

  if (focusPalace) {
    const surr = focusPalace.surrounded;
    const related = [surr.target, surr.opposite, surr.trineA, surr.trineB]
      .map((i) => chartData.palaces[i])
      .filter(Boolean)
      .map((p) => `${p.name}(${formatStars(p.majorStars)})`)
      .join('；');
    lines.push('', `【本次聚焦範疇】${focusPalace.name}（${focusPalace.domain}）｜三方四正：${related}`);
  }

  // Include next 3 years from timeline for forward planning
  const upcoming = chartData.timeline
    .filter((t) => t.year >= chartData.targetYear && t.year <= chartData.targetYear + 3)
    .map(
      (t) =>
        `${t.year}年(${t.heavenlyStem}${t.earthlyBranch}，流年命宮落${t.yearlyNatalPalace}/${t.yearlyDomain}，四化：${t.mutagen.map((m) => `${m.star}${m.type}`).join('、')})`
    );
  if (upcoming.length) {
    lines.push('', `【今明與未來幾年節奏】\n- ${upcoming.join('\n- ')}`);
  }

  if (preps.length) {
    lines.push('', '【使用者目前的「我的準備」清單（請納入考量，避免重複建議已完成的項目）】');
    for (const item of preps.slice(0, 10)) {
      lines.push(`- [${item.done ? '已完成' : '進行中'}] ${item.year}年・${item.domain}：${item.title}（${item.steps || item.reason}）`);
    }
  }

  if (memories.length) {
    lines.push('', '【近期問答背景摘要】');
    for (const m of memories.slice(0, 3)) {
      lines.push(`- ${m.year}年・${m.domain} 曾問：「${m.question}」`);
    }
  }

  lines.push('', `【使用者本次提問】\n${question}`);
  return lines.join('\n');
}

/**
 * Extract the trailing ```prep-json ... ``` block if present, returning clean display text + parsed items.
 */
export function extractPrepSuggestions(rawText) {
  const regex = /```prep-json\s*([\s\S]*?)```/i;
  const match = rawText.match(regex);
  if (!match) {
    return { cleanText: rawText.trim(), suggestions: [] };
  }
  const cleanText = rawText.replace(regex, '').trim();
  let suggestions = [];
  try {
    const parsed = JSON.parse(match[1].trim());
    if (Array.isArray(parsed)) {
      suggestions = parsed
        .filter((x) => x && typeof x.title === 'string' && x.title.trim())
        .slice(0, 4)
        .map((x) => ({
          title: String(x.title).trim(),
          year: Number(x.year) || new Date().getFullYear(),
          domain: String(x.domain || '綜合規劃').trim(),
          reason: String(x.reason || '').trim(),
          steps: String(x.steps || '').trim(),
          benefit: String(x.benefit || '').trim(),
        }));
    }
  } catch {
    suggestions = [];
  }
  return { cleanText, suggestions };
}

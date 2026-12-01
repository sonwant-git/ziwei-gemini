#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  listProfiles,
  getProfile,
  saveProfile,
  listPreps,
  addPrep,
  updatePrep,
  listMemories,
} from './lib/storage.js';
import { computeChart, formatStars, DOMAIN_ORDER, TIME_SLOTS } from './lib/ziwei.js';
import { startServer } from './server.js';

const server = new McpServer({
  name: 'ziwei-gemini',
  version: '1.0.0',
});

function summarizeChartText(profile, chart) {
  const b = chart.basic;
  const h = chart.activeHoroscope;
  const lines = [
    `# ${profile.name} 的紫微斗數命盤（${chart.targetYear} 年・虛歲 ${chart.nominalAge} 歲）`,
    `- 基本資料：${b.gender}｜陽曆 ${b.solarDate} ${b.time}（${b.timeRange}）｜農曆 ${b.lunarDate}｜四柱 ${b.chineseDate}`,
    `- 命盤格局：${b.fiveElementsClass}｜命主 ${b.soul}｜身主 ${b.body}｜身宮落「${b.bodyPalaceName}」`,
    `- 當前大限：${h.decadal.heavenlyStem}${h.decadal.earthlyBranch}限（${h.decadal.range[0]}–${h.decadal.range[1]}歲），落本命「${h.decadal.natalPalace}」（${h.decadal.domain}），大限四化：${h.decadal.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`,
    `- ${chart.targetYear} 年流年：${h.yearly.heavenlyStem}${h.yearly.earthlyBranch}年，流年命宮落本命「${h.yearly.natalPalace}」（${h.yearly.domain}），流年四化：${h.yearly.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`,
    '',
    '## 十二宮盤面',
  ];

  for (const name of DOMAIN_ORDER) {
    const p = chart.palaces.find((x) => x.name === name);
    if (!p) continue;
    const minor = p.minorStars.map((s) => s.name).join('、') || '無';
    lines.push(
      `- **${p.name}（${p.domain}）** [${p.heavenlyStem}${p.earthlyBranch}${p.isBodyPalace ? '/身宮' : ''}]：主星 ${formatStars(p.majorStars)}｜輔星 ${minor}｜大限 ${p.decadal.range[0]}-${p.decadal.range[1]}歲｜大限宮=${p.decadalRole}｜流年宮=${p.yearlyRole}`
    );
  }

  return lines.join('\n');
}

server.tool(
  'ziwei_list_profiles',
  '列出本機已儲存的所有紫微斗數命盤人物資料（僅存於本機）。',
  {},
  async () => {
    const profiles = listProfiles();
    if (!profiles.length) {
      return {
        content: [
          {
            type: 'text',
            text: '目前本機尚未儲存任何命盤資料。請提供出生日期（YYYY-MM-DD）、出生時辰（0=早子時～12=晚子時）與性別（男/女），我就能立即為你排盤。',
          },
        ],
      };
    }
    const text = profiles
      .map((p) => {
        const slot = TIME_SLOTS[p.birthTimeIndex] || TIME_SLOTS[0];
        return `- ID: \`${p.id}\`｜名稱：${p.name}（${p.gender}，${p.calendar === 'lunar' ? '農曆' : '陽曆'} ${p.birthDate} ${slot.label}）`;
      })
      .join('\n');
    return { content: [{ type: 'text', text }] };
  }
);

server.tool(
  'ziwei_calculate_chart',
  '使用 iztro 計算紫微斗數本命盤與指定年份的大限／流年；可選擇是否將資料儲存至本機。',
  {
    name: z.string().optional().describe('稱呼或姓名，例如「小明」'),
    calendar: z.enum(['solar', 'lunar']).default('solar').describe('曆法：solar（陽曆）或 lunar（農曆）'),
    birthDate: z.string().describe('出生日期，格式 YYYY-MM-DD，例如 1992-05-18'),
    birthTimeIndex: z
      .number()
      .int()
      .min(0)
      .max(12)
      .describe('出生時辰索引：0=早子(00-01), 1=丑(01-03), 2=寅(03-05), 3=卯(05-07), 4=辰(07-09), 5=巳(09-11), 6=午(11-13), 7=未(13-15), 8=申(15-17), 9=酉(17-19), 10=戌(19-21), 11=亥(21-23), 12=晚子(23-00)'),
    gender: z.enum(['男', '女']).describe('性別：男 或 女'),
    isLeapMonth: z.boolean().optional().default(false).describe('農曆是否為閏月'),
    year: z.number().int().optional().describe('要檢視流年的西元年份，預設今年'),
    save: z.boolean().optional().default(true).describe('是否儲存至本機命盤清單'),
  },
  async (params) => {
    const profileInput = {
      name: params.name || '我的命盤',
      calendar: params.calendar,
      birthDate: params.birthDate,
      birthTimeIndex: params.birthTimeIndex,
      gender: params.gender,
      isLeapMonth: params.isLeapMonth,
    };
    const year = params.year || new Date().getFullYear();
    const chart = computeChart(profileInput, year);
    const saved = params.save ? saveProfile(profileInput) : profileInput;
    const summary = summarizeChartText(saved, chart);
    return {
      content: [
        {
          type: 'text',
          text: `${summary}\n\n${saved.id ? `（已儲存至本機，Profile ID: \`${saved.id}\`）` : ''}`,
        },
      ],
    };
  }
);

server.tool(
  'ziwei_get_horoscope',
  '查詢已儲存命盤在指定年份的完整大限、流年與未來 10 年時間軸，以及使用者已建立的「我的準備」清單。',
  {
    profileId: z.string().describe('命盤 Profile ID（可透過 ziwei_list_profiles 取得）'),
    year: z.number().int().optional().describe('目標西元年份，預設今年'),
  },
  async ({ profileId, year }) => {
    const profile = getProfile(profileId);
    if (!profile) {
      return { content: [{ type: 'text', text: `找不到 Profile ID: ${profileId}` }], isError: true };
    }
    const targetYear = year || new Date().getFullYear();
    const chart = computeChart(profile, targetYear);
    const preps = listPreps(profileId);
    const memories = listMemories(profileId);

    const timelineText = chart.timeline
      .map(
        (t) =>
          `- ${t.year} 年（虛歲 ${t.nominalAge}，${t.heavenlyStem}${t.earthlyBranch}）：流年命宮落「${t.yearlyNatalPalace}」（${t.yearlyDomain}）｜四化：${t.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`
      )
      .join('\n');

    const prepText = preps.length
      ? preps
          .map((p) => `- [${p.done ? '已完成' : '進行中'}] ${p.year}年・${p.domain}：${p.title}（${p.steps || p.reason}）`)
          .join('\n')
      : '（目前尚未建立準備項目）';

    const memText = memories.length
      ? memories
          .slice(0, 5)
          .map((m) => `- ${m.year}年・${m.domain}：${m.question}`)
          .join('\n')
      : '（尚無歷史問答）';

    return {
      content: [
        {
          type: 'text',
          text: `${summarizeChartText(profile, chart)}\n\n## 十年流年時間軸\n${timelineText}\n\n## 我的準備清單\n${prepText}\n\n## 近期問答主題\n${memText}`,
        },
      ],
    };
  }
);

server.tool(
  'ziwei_manage_preps',
  '管理指定命盤的「我的準備」清單（列出、新增或標記完成）。',
  {
    action: z.enum(['list', 'add', 'toggle']).describe('操作類型：list / add / toggle'),
    profileId: z.string().describe('命盤 Profile ID'),
    title: z.string().optional().describe('新增時的準備標題'),
    domain: z.string().optional().describe('生活範疇，例如「事業與職涯發展」'),
    year: z.number().int().optional().describe('目標年份'),
    reason: z.string().optional().describe('為什麼需要準備'),
    steps: z.string().optional().describe('具體做法'),
    benefit: z.string().optional().describe('準備後的幫助'),
    prepId: z.string().optional().describe('toggle 時的項目 ID'),
    done: z.boolean().optional().describe('toggle 時的完成狀態'),
  },
  async (params) => {
    const profile = getProfile(params.profileId);
    if (!profile) {
      return { content: [{ type: 'text', text: `找不到 Profile ID: ${params.profileId}` }], isError: true };
    }
    if (params.action === 'add') {
      if (!params.title) {
        return { content: [{ type: 'text', text: '新增準備項目時必須提供 title。' }], isError: true };
      }
      const created = addPrep(params.profileId, params);
      return {
        content: [{ type: 'text', text: `已新增準備項目：**${created.title}**（${created.year} 年・${created.domain}，ID: \`${created.id}\`）` }],
      };
    }
    if (params.action === 'toggle') {
      if (!params.prepId || typeof params.done !== 'boolean') {
        return { content: [{ type: 'text', text: 'toggle 操作需提供 prepId 與 done（布林值）。' }], isError: true };
      }
      const updated = updatePrep(params.profileId, params.prepId, { done: params.done });
      if (!updated) {
        return { content: [{ type: 'text', text: `找不到準備項目 ID: ${params.prepId}` }], isError: true };
      }
      return {
        content: [{ type: 'text', text: `已更新「${updated.title}」為${updated.done ? '已完成' : '進行中'}。` }],
      };
    }
    const items = listPreps(params.profileId);
    if (!items.length) {
      return { content: [{ type: 'text', text: `${profile.name} 目前尚未建立任何準備項目。` }] };
    }
    const text = items
      .map(
        (p) =>
          `- [${p.done ? 'x' : ' '}] \`${p.id}\` **${p.title}**（${p.year}年・${p.domain}）\n  做法：${p.steps || '未填寫'}`
      )
      .join('\n');
    return { content: [{ type: 'text', text }] };
  }
);

server.tool(
  'ziwei_open_ui',
  '啟動（或沿用）本機紫微星語網頁介面，回傳僅限本機使用的 http://127.0.0.1 網址。',
  {},
  async () => {
    const { url } = await startServer({ port: 3789 });
    return {
      content: [
        {
          type: 'text',
          text: `紫微星語本機網頁介面已啟動：\n${url}\n\n（此網址僅限本機瀏覽器開啟，所有資料皆儲存在你的電腦本機。）`,
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('MCP Server error:', err);
  process.exit(1);
});

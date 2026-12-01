import { astro } from 'iztro';

export const TIME_SLOTS = [
  { index: 0, label: '早子時', range: '00:00 – 01:00' },
  { index: 1, label: '丑時', range: '01:00 – 03:00' },
  { index: 2, label: '寅時', range: '03:00 – 05:00' },
  { index: 3, label: '卯時', range: '05:00 – 07:00' },
  { index: 4, label: '辰時', range: '07:00 – 09:00' },
  { index: 5, label: '巳時', range: '09:00 – 11:00' },
  { index: 6, label: '午時', range: '11:00 – 13:00' },
  { index: 7, label: '未時', range: '13:00 – 15:00' },
  { index: 8, label: '申時', range: '15:00 – 17:00' },
  { index: 9, label: '酉時', range: '17:00 – 19:00' },
  { index: 10, label: '戌時', range: '19:00 – 21:00' },
  { index: 11, label: '亥時', range: '21:00 – 23:00' },
  { index: 12, label: '晚子時', range: '23:00 – 00:00' },
];

export const MUTAGEN_LABELS = ['化祿', '化權', '化科', '化忌'];

export const DOMAIN_META = {
  命宮: {
    domain: '自我與核心特質',
    short: '自我特質',
    summary: '天生性格、處事風格與發揮長處的方式',
    prompts: ['我的核心性格優勢是什麼？適合怎麼發揮？', '今年在心態調整上，我最需要留意什麼？'],
  },
  官祿: {
    domain: '事業與職涯發展',
    short: '事業發展',
    summary: '工作節奏、轉職評估、專案推進與職場定位',
    prompts: ['今年適合轉職或承擔新專案嗎？該怎麼準備？', '未來三年我的事業節奏偏向主動衝刺還是累積實力？'],
  },
  財帛: {
    domain: '財務與資源管理',
    short: '財務資源',
    summary: '收入結構、理財習慣、風險控管與資源運用',
    prompts: ['我適合哪種理財與累積財務的節奏？', '今年在財務規劃與開支上，有哪些機會與盲點？'],
  },
  夫妻: {
    domain: '感情與伴侶關係',
    short: '感情伴侶',
    summary: '親密關係互動模式、溝通節奏與伴侶相處',
    prompts: ['我在親密關係中最看重什麼？容易遇到哪種溝通盲點？', '今年感情與人際緣分的節奏如何？'],
  },
  遷移: {
    domain: '外出、人脈與新環境',
    short: '外出人脈',
    summary: '外在形象、跨領域發展、遠行遷居與貴人互動',
    prompts: ['今年適合拓展新圈子、出差或轉換環境嗎？', '別人眼中的我通常呈現什麼特質？'],
  },
  疾厄: {
    domain: '身心節奏與健康保養',
    short: '身心健康',
    summary: '壓力釋放方式、作息調整與日常保養重點',
    prompts: ['我在高壓時期容易忽略哪些身心訊號？', '今年適合建立什麼樣的作息與舒壓習慣？'],
  },
  田宅: {
    domain: '居住環境與資產規劃',
    short: '居住資產',
    summary: '居家安定感、置產租屋規劃與家庭空間',
    prompts: ['這兩年適合規劃搬家、裝修或置產嗎？該先準備什麼？', '什麼樣的居住環境最能讓我恢復能量？'],
  },
  福德: {
    domain: '內在心境與生活品味',
    short: '內在心境',
    summary: '精神滿足來源、思緒模式、興趣與休息品質',
    prompts: ['我容易因為什麼事情內耗？怎麼讓自己安定下來？', '哪些興趣或生活方式最能替我充電？'],
  },
  父母: {
    domain: '長輩、主管與制度關係',
    short: '長輩主管',
    summary: '與父母、師長、上司互動及面對規範的態度',
    prompts: ['怎樣和長輩或主管溝通會更順暢？', '今年在向上管理或長輩互動上需要注意什麼？'],
  },
  兄弟: {
    domain: '手足、同儕與協作夥伴',
    short: '同儕協作',
    summary: '平輩互動、團隊合作默契與日常人情往來',
    prompts: ['我在團隊合作中適合扮演什麼角色？', '今年與平輩夥伴協作時該注意哪些界線？'],
  },
  子女: {
    domain: '子女、晚輩與創作能量',
    short: '子女創作',
    summary: '親子互動、帶領晚輩、合夥關係與作品產出',
    prompts: ['我適合用什麼方式帶領晚輩或與孩子互動？', '今年在創作、副業或合夥上有什麼建議？'],
  },
  僕役: {
    domain: '社交圈、客戶與合作對象',
    short: '社交合作',
    summary: '交友圈層、客戶關係、外部資源與人脈篩選',
    prompts: ['今年在交友與合作對象的選擇上，應該留意什麼？', '我如何經營長期互惠的人脈關係？'],
  },
};

export const DOMAIN_ORDER = [
  '命宮',
  '官祿',
  '財帛',
  '夫妻',
  '遷移',
  '疾厄',
  '田宅',
  '福德',
  '父母',
  '兄弟',
  '子女',
  '僕役',
];

function serializeStar(star) {
  return {
    name: star.name,
    brightness: star.brightness || '',
    mutagen: star.mutagen || '',
    type: star.type || '',
  };
}

function getSurroundedIndices(idx) {
  return {
    target: idx,
    opposite: (idx + 6) % 12,
    trineA: (idx + 4) % 12,
    trineB: (idx + 8) % 12,
  };
}

function getAstrolabe(profile) {
  const gender = profile.gender === '女' ? '女' : '男';
  const timeIdx = Number(profile.birthTimeIndex) || 0;
  if (profile.calendar === 'lunar') {
    return astro.byLunar(profile.birthDate, timeIdx, gender, Boolean(profile.isLeapMonth), true, 'zh-TW');
  }
  return astro.bySolar(profile.birthDate, timeIdx, gender, true, 'zh-TW');
}

function formatMutagenPairs(stars = []) {
  return stars.map((starName, idx) => ({
    type: MUTAGEN_LABELS[idx] || '',
    star: starName,
  }));
}

function getScopePalaceName(horoscopeScope, natalIndex) {
  if (!horoscopeScope || !Array.isArray(horoscopeScope.palaceNames)) return '';
  const offset = (natalIndex - horoscopeScope.index + 12) % 12;
  return horoscopeScope.palaceNames[offset] || '';
}

/**
 * Compute full Zi Wei Dou Shu natal chart, active year horoscope, decades, and 10-year timeline.
 */
export function computeChart(profile, targetYear = new Date().getFullYear()) {
  const year = Number(targetYear) || new Date().getFullYear();
  const astrolabe = getAstrolabe(profile);
  const birthYear = Number(String(astrolabe.solarDate).split('-')[0]) || 1990;

  // Mid-year date avoids lunar new year boundary ambiguity for yearly overview
  const horoscope = astrolabe.horoscope(new Date(year, 5, 15));

  const palaces = astrolabe.palaces.map((p) => {
    const meta = DOMAIN_META[p.name] || {
      domain: p.name,
      short: p.name,
      summary: '',
      prompts: [],
    };
    return {
      index: p.index,
      name: p.name,
      domain: meta.domain,
      shortDomain: meta.short,
      domainSummary: meta.summary,
      samplePrompts: meta.prompts,
      isBodyPalace: Boolean(p.isBodyPalace),
      isOriginalPalace: Boolean(p.isOriginalPalace),
      heavenlyStem: p.heavenlyStem,
      earthlyBranch: p.earthlyBranch,
      majorStars: (p.majorStars || []).map(serializeStar),
      minorStars: (p.minorStars || []).map(serializeStar),
      adjectiveStars: (p.adjectiveStars || []).slice(0, 6).map((s) => s.name),
      changsheng12: p.changsheng12 || '',
      decadal: p.decadal || { range: [0, 0], heavenlyStem: '', earthlyBranch: '' },
      surrounded: getSurroundedIndices(p.index),
      decadalRole: getScopePalaceName(horoscope.decadal, p.index),
      yearlyRole: getScopePalaceName(horoscope.yearly, p.index),
    };
  });

  // Sort decades chronologically by starting age
  const decades = palaces
    .filter((p) => p.decadal && Array.isArray(p.decadal.range) && p.decadal.range[1] > 0)
    .map((p) => ({
      palaceIndex: p.index,
      natalPalace: p.name,
      domain: p.domain,
      startAge: p.decadal.range[0],
      endAge: p.decadal.range[1],
      startYear: birthYear + p.decadal.range[0] - 1,
      endYear: birthYear + p.decadal.range[1] - 1,
      heavenlyStem: p.decadal.heavenlyStem,
      earthlyBranch: p.decadal.earthlyBranch,
      majorStars: p.majorStars.map((s) => s.name),
    }))
    .sort((a, b) => a.startAge - b.startAge);

  // Build 10-year annual timeline centered near selected year
  const timelineStart = year - 2;
  const timeline = [];
  for (let y = timelineStart; y <= timelineStart + 9; y++) {
    const h = astrolabe.horoscope(new Date(y, 5, 15));
    const yearlyPalace = palaces[h.yearly.index];
    const decadalPalace = palaces[h.decadal.index];
    timeline.push({
      year: y,
      nominalAge: Math.max(1, y - birthYear + 1),
      heavenlyStem: h.yearly.heavenlyStem,
      earthlyBranch: h.yearly.earthlyBranch,
      mutagen: formatMutagenPairs(h.yearly.mutagen),
      yearlyNatalPalace: yearlyPalace ? yearlyPalace.name : '',
      yearlyDomain: yearlyPalace ? yearlyPalace.domain : '',
      yearlyMajorStars: yearlyPalace ? yearlyPalace.majorStars.map((s) => s.name) : [],
      decadalStemBranch: `${h.decadal.heavenlyStem}${h.decadal.earthlyBranch}`,
      decadalNatalPalace: decadalPalace ? decadalPalace.name : '',
      decadalDomain: decadalPalace ? decadalPalace.domain : '',
    });
  }

  const soulPalace = palaces.find((p) => p.name === '命宮') || palaces[0];
  const bodyPalace = palaces.find((p) => p.isBodyPalace) || null;
  const activeDecadalPalace = palaces[horoscope.decadal.index] || null;
  const activeYearlyPalace = palaces[horoscope.yearly.index] || null;

  return {
    targetYear: year,
    nominalAge: Math.max(1, year - birthYear + 1),
    basic: {
      solarDate: astrolabe.solarDate,
      lunarDate: astrolabe.lunarDate,
      chineseDate: astrolabe.chineseDate,
      time: astrolabe.time,
      timeRange: astrolabe.timeRange,
      gender: astrolabe.gender,
      zodiac: astrolabe.zodiac,
      sign: astrolabe.sign,
      soul: astrolabe.soul,
      body: astrolabe.body,
      fiveElementsClass: astrolabe.fiveElementsClass,
      soulPalaceBranch: astrolabe.earthlyBranchOfSoulPalace,
      bodyPalaceBranch: astrolabe.earthlyBranchOfBodyPalace,
      soulMajorStars: soulPalace ? soulPalace.majorStars.map((s) => s.name) : [],
      bodyPalaceName: bodyPalace ? bodyPalace.name : '',
    },
    activeHoroscope: {
      decadal: {
        heavenlyStem: horoscope.decadal.heavenlyStem,
        earthlyBranch: horoscope.decadal.earthlyBranch,
        natalPalace: activeDecadalPalace ? activeDecadalPalace.name : '',
        domain: activeDecadalPalace ? activeDecadalPalace.domain : '',
        range: activeDecadalPalace ? activeDecadalPalace.decadal.range : [0, 0],
        mutagen: formatMutagenPairs(horoscope.decadal.mutagen),
        majorStars: activeDecadalPalace ? activeDecadalPalace.majorStars.map((s) => s.name) : [],
      },
      yearly: {
        year,
        heavenlyStem: horoscope.yearly.heavenlyStem,
        earthlyBranch: horoscope.yearly.earthlyBranch,
        natalPalace: activeYearlyPalace ? activeYearlyPalace.name : '',
        domain: activeYearlyPalace ? activeYearlyPalace.domain : '',
        mutagen: formatMutagenPairs(horoscope.yearly.mutagen),
        majorStars: activeYearlyPalace ? activeYearlyPalace.majorStars.map((s) => s.name) : [],
      },
    },
    palaces,
    decades,
    timeline,
  };
}

/**
 * Format a star list concisely for prompts or exports.
 */
export function formatStars(stars = []) {
  if (!stars.length) return '無主星（可參考對宮借星）';
  return stars
    .map((s) => {
      const parts = [s.name];
      if (s.brightness) parts.push(`(${s.brightness})`);
      if (s.mutagen) parts.push(`[化${s.mutagen}]`);
      return parts.join('');
    })
    .join('、');
}

/**
 * Export a profile's chart, preps, and Q&A history as clean Markdown.
 */
export function exportProfileMarkdown(profile, chartData, preps = [], memories = []) {
  const b = chartData.basic;
  const h = chartData.activeHoroscope;
  const lines = [
    `# ${profile.name} 的紫微斗數命盤與人生規劃筆記`,
    '',
    `- **匯出時間**：${new Date().toLocaleString('zh-TW')}`,
    `- **性別**：${b.gender} ｜ **五行局**：${b.fiveElementsClass}`,
    `- **陽曆**：${b.solarDate} ${b.time}（${b.timeRange}）`,
    `- **農曆**：${b.lunarDate}`,
    `- **四柱**：${b.chineseDate}`,
    `- **命主**：${b.soul} ｜ **身主**：${b.body} ｜ **身宮落點**：${b.bodyPalaceName}`,
    '',
    `## ${chartData.targetYear} 年運勢節奏（虛歲 ${chartData.nominalAge} 歲）`,
    `- **當前大限**：${h.decadal.heavenlyStem}${h.decadal.earthlyBranch}限（${h.decadal.range[0]}–${h.decadal.range[1]}歲），落於本命「${h.decadal.natalPalace}」（${h.decadal.domain}），大限四化：${h.decadal.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`,
    `- **流年焦點**：${h.yearly.heavenlyStem}${h.yearly.earthlyBranch}年，流年命宮落於本命「${h.yearly.natalPalace}」（${h.yearly.domain}），流年四化：${h.yearly.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`,
    '',
    '## 十二宮盤面摘要',
  ];

  for (const name of DOMAIN_ORDER) {
    const p = chartData.palaces.find((x) => x.name === name);
    if (!p) continue;
    const minor = p.minorStars.map((s) => s.name).join('、') || '無';
    lines.push(
      `- **${p.name}（${p.domain}）**〔${p.heavenlyStem}${p.earthlyBranch}${p.isBodyPalace ? '・身宮' : ''}〕：主星 ${formatStars(p.majorStars)}｜輔星 ${minor}｜大限 ${p.decadal.range[0]}–${p.decadal.range[1]}歲`
    );
  }

  if (preps.length) {
    lines.push('', '## 我的準備清單');
    for (const item of preps) {
      lines.push(
        `- [${item.done ? 'x' : ' '}] **${item.title}**（${item.year} 年・${item.domain}）`,
        item.reason ? `  - 理由：${item.reason}` : '',
        item.steps ? `  - 做法：${item.steps}` : '',
        item.benefit ? `  - 幫助：${item.benefit}` : ''
      );
    }
  }

  if (memories.length) {
    lines.push('', '## AI 問答紀錄');
    for (const m of memories) {
      lines.push(
        `### ${m.year} 年・${m.domain}：${m.question}`,
        '',
        m.answer,
        ''
      );
    }
  }

  return lines.filter((l) => l !== undefined).join('\n');
}

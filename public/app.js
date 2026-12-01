const state = {
  view: 'overview',
  overviewMode: 'domains', // 'domains' | 'grid'
  profiles: [],
  activeProfileId: null,
  activeYear: new Date().getFullYear(),
  currentYear: new Date().getFullYear(),
  chart: null,
  preps: [],
  memories: [],
  settings: null,
  gemini: null,
  timeSlots: [],
  domainOrder: [],
  dataDir: '',
  selectedPalaceIndex: null,
  drawerPalaceName: '命宮',
  askController: null,
};

// Traditional 4x4 grid placement for iztro palace indices (0=寅 .. 11=丑)
const GRID_COORDS = {
  3: [1, 1], // 巳
  4: [2, 1], // 午
  5: [3, 1], // 未
  6: [4, 1], // 申
  2: [1, 2], // 辰
  7: [4, 2], // 酉
  1: [1, 3], // 卯
  8: [4, 3], // 戌
  0: [1, 4], // 寅
  11: [2, 4], // 丑
  10: [3, 4], // 子
  9: [4, 4], // 亥
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdown(text) {
  const escaped = escapeHtml(text || '');
  const lines = escaped.split('\n');
  const html = [];
  let inList = false;

  const formatInline = (line) =>
    line
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      continue;
    }
    if (/^###\s+/.test(line)) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h4>${formatInline(line.replace(/^###\s+/, ''))}</h4>`);
    } else if (/^##\s+/.test(line)) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h3>${formatInline(line.replace(/^##\s+/, ''))}</h3>`);
    } else if (/^#\s+/.test(line)) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h2>${formatInline(line.replace(/^#\s+/, ''))}</h2>`);
    } else if (/^[-*•]\s+/.test(line)) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${formatInline(line.replace(/^[-*•]\s+/, ''))}</li>`);
    } else {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<p>${formatInline(line)}</p>`);
    }
  }
  if (inList) html.push('</ul>');
  return html.join('');
}

let toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `請求失敗 (${res.status})`);
  }
  return data;
}

// --- Bootstrap & Data Loading ---

async function bootstrap() {
  const data = await api('/api/bootstrap');
  state.settings = data.settings;
  state.gemini = data.gemini;
  state.profiles = data.profiles || [];
  state.timeSlots = data.timeSlots || [];
  state.domainOrder = data.domainOrder || [];
  state.dataDir = data.dataDir || '';
  state.currentYear = data.currentYear || new Date().getFullYear();
  state.activeYear = state.currentYear;

  populateTimeSlotSelect();
  renderGeminiStatus();
  renderProfileSelect();
  renderSettingsView();

  if (state.profiles.length > 0) {
    state.activeProfileId = state.profiles[0].id;
    $('profile-select').value = state.activeProfileId;
    await loadActiveChart();
  } else {
    renderViewVisibility();
  }
}

function populateTimeSlotSelect() {
  const select = $('f-time');
  select.innerHTML = state.timeSlots
    .map((s) => `<option value="${s.index}">${escapeHtml(s.label)}（${escapeHtml(s.range)}）</option>`)
    .join('');
  select.value = '6';
}

async function loadActiveChart() {
  if (!state.activeProfileId) {
    state.chart = null;
    renderViewVisibility();
    return;
  }
  const data = await api(`/api/chart/${encodeURIComponent(state.activeProfileId)}?year=${state.activeYear}`);
  state.chart = data.chart;
  state.preps = data.preps || [];
  state.memories = data.memories || [];

  const soul = state.chart.palaces.find((p) => p.name === '命宮');
  if (state.selectedPalaceIndex === null && soul) {
    state.selectedPalaceIndex = soul.index;
  }

  renderViewVisibility();
  renderOverview();
  renderTimeline();
  renderJournal();
  populatePrepDomainSelect();
}

// --- View Routing ---

function switchView(view) {
  state.view = view;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === view);
  });
  renderViewVisibility();
}

function renderViewVisibility() {
  const hasProfile = Boolean(state.activeProfileId && state.chart);
  const showSettings = state.view === 'settings';

  $('empty-state').classList.toggle('hidden', hasProfile || showSettings);
  $('view-overview').classList.toggle('hidden', !hasProfile || state.view !== 'overview');
  $('view-timeline').classList.toggle('hidden', !hasProfile || state.view !== 'timeline');
  $('view-journal').classList.toggle('hidden', !hasProfile || state.view !== 'journal');
  $('view-settings').classList.toggle('hidden', !showSettings);
}

// --- Topbar & Gemini Status ---

function renderProfileSelect() {
  const select = $('profile-select');
  if (!state.profiles.length) {
    select.innerHTML = '<option value="">尚未建立命盤</option>';
    select.disabled = true;
    return;
  }
  select.disabled = false;
  select.innerHTML = state.profiles
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}（${escapeHtml(p.gender)}）</option>`)
    .join('');
  if (state.activeProfileId) {
    select.value = state.activeProfileId;
  }
}

function renderGeminiStatus() {
  const chip = $('gemini-status-chip');
  const label = $('gemini-status-label');
  const g = state.gemini;
  if (!g) return;

  chip.classList.remove('is-ready', 'is-warn');
  if (g.activeProvider === 'gemini-cli') {
    if (g.cli.installed) {
      chip.classList.add('is-ready');
      label.textContent = `Gemini CLI (${g.cli.version || '就緒'})`;
    } else {
      chip.classList.add('is-warn');
      label.textContent = 'Gemini CLI 未安裝';
    }
  } else {
    if (g.api.configured) {
      chip.classList.add('is-ready');
      label.textContent = `Gemini API (${g.api.model})`;
    } else {
      chip.classList.add('is-warn');
      label.textContent = '尚未設定 API Key';
    }
  }

  $('ask-provider-note').textContent =
    g.activeProvider === 'gemini-cli'
      ? `目前引擎：Gemini CLI（Google / Gemini Pro 帳號${state.settings?.cliModel ? ` · ${state.settings.cliModel}` : ''}）`
      : `目前引擎：Gemini API（${state.settings?.apiModel || 'gemini-2.5-flash'}）`;
}

// --- Overview View ---

function renderOverview() {
  const c = state.chart;
  if (!c) return;
  const profile = state.profiles.find((p) => p.id === state.activeProfileId);
  const b = c.basic;
  const h = c.activeHoroscope;

  $('chart-owner-name').textContent = profile ? profile.name : '命盤';
  $('chart-five-elements').textContent = b.fiveElementsClass;
  $('chart-soul-body').textContent = `命主 ${b.soul} · 身主 ${b.body} · 身宮落${b.bodyPalaceName}`;
  $('chart-dates-line').textContent = `陽曆 ${b.solarDate} ${b.time}（${b.timeRange}）｜農曆 ${b.lunarDate}｜四柱 ${b.chineseDate}`;

  $('active-year-number').textContent = `${c.targetYear} 年`;
  $('active-year-age').textContent = `虛歲 ${c.nominalAge} 歲`;

  $('strip-decadal').textContent = `${h.decadal.heavenlyStem}${h.decadal.earthlyBranch}限（${h.decadal.range[0]}–${h.decadal.range[1]}歲）· ${h.decadal.domain}`;
  $('strip-decadal-mutagen').textContent = `大限四化：${h.decadal.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`;

  $('strip-yearly').textContent = `${h.yearly.heavenlyStem}${h.yearly.earthlyBranch}年 · 流年命宮落「${h.yearly.natalPalace}」（${h.yearly.domain}）`;
  $('strip-yearly-mutagen').textContent = `流年四化：${h.yearly.mutagen.map((m) => `${m.star}${m.type}`).join('、')}`;

  $('domains-grid').classList.toggle('hidden', state.overviewMode !== 'domains');
  $('traditional-grid-wrap').classList.toggle('hidden', state.overviewMode !== 'grid');

  renderDomainsGrid();
  renderTraditionalGrid();
}

function renderStarChips(stars) {
  if (!stars || !stars.length) {
    return '<span class="star-chip is-empty">無主星（參考對宮）</span>';
  }
  return stars
    .map(
      (s) =>
        `<span class="star-chip">${escapeHtml(s.name)}${
          s.brightness ? `<span class="star-brightness">${escapeHtml(s.brightness)}</span>` : ''
        }${s.mutagen ? `<span class="star-mutagen">${escapeHtml(s.mutagen)}</span>` : ''}</span>`
    )
    .join('');
}

function renderDomainsGrid() {
  const c = state.chart;
  if (!c) return;
  const container = $('domains-grid');
  const ordered = state.domainOrder
    .map((name) => c.palaces.find((p) => p.name === name))
    .filter(Boolean);

  container.innerHTML = ordered
    .map((p) => {
      const prepCount = state.preps.filter((item) => item.domain === p.domain && !item.done).length;
      const isYearlyFocus = p.yearlyRole === '命宮';
      return `
        <article class="domain-card" data-palace="${escapeHtml(p.name)}">
          <div class="domain-card-top">
            <div>
              <h3 class="domain-title">${escapeHtml(p.domain)}</h3>
              <span class="domain-palace-sub">${escapeHtml(p.name)} · ${escapeHtml(p.heavenlyStem)}${escapeHtml(p.earthlyBranch)}${p.isBodyPalace ? ' · 身宮' : ''}</span>
            </div>
            <div class="domain-badges">
              ${isYearlyFocus ? '<span class="tag tag-seal">今年焦點</span>' : `<span class="tag tag-stone">流年${escapeHtml(p.yearlyRole)}</span>`}
            </div>
          </div>
          <div class="star-row">${renderStarChips(p.majorStars)}</div>
          <p class="domain-summary">${escapeHtml(p.domainSummary)}</p>
          <div class="domain-footer">
            <span>${prepCount > 0 ? `進行中準備 ${prepCount} 項` : `大限 ${p.decadal.range[0]}–${p.decadal.range[1]} 歲`}</span>
            <span class="domain-ask-link">請 Gemini 分析 →</span>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.domain-card').forEach((card) => {
    card.addEventListener('click', () => openAskDrawer(card.dataset.palace));
  });
}

function renderTraditionalGrid() {
  const c = state.chart;
  if (!c) return;
  const grid = $('traditional-grid');
  const selected = c.palaces[state.selectedPalaceIndex] || c.palaces[0];
  const relatedSet = new Set(
    selected ? [selected.surrounded.opposite, selected.surrounded.trineA, selected.surrounded.trineB] : []
  );

  const cellsHtml = c.palaces
    .map((p) => {
      const [col, row] = GRID_COORDS[p.index] || [1, 1];
      const isSel = selected && p.index === selected.index;
      const isRel = relatedSet.has(p.index);
      const majorHtml = p.majorStars.length
        ? p.majorStars
            .map(
              (s) =>
                `<span class="palace-major-item">${escapeHtml(s.name)}${
                  s.brightness ? `<small>${escapeHtml(s.brightness)}</small>` : ''
                }${s.mutagen ? `<span class="star-mutagen">${escapeHtml(s.mutagen)}</span>` : ''}</span>`
            )
            .join('')
        : '<span class="palace-minor-list">（無主星）</span>';

      const minorText = p.minorStars.map((s) => s.name).join('、');
      return `
        <div
          class="palace-cell ${isSel ? 'is-selected' : ''} ${isRel ? 'is-related' : ''}"
          style="grid-column:${col};grid-row:${row};"
          data-index="${p.index}"
          data-palace="${escapeHtml(p.name)}"
        >
          <div class="palace-cell-stars">
            <div class="palace-major-list">${majorHtml}</div>
            ${minorText ? `<div class="palace-minor-list">${escapeHtml(minorText)}</div>` : ''}
          </div>
          <div class="palace-cell-bottom">
            <div>
              <div class="palace-cell-name">${escapeHtml(p.name)}${p.isBodyPalace ? '・身' : ''}</div>
              <div class="palace-cell-stem">流年${escapeHtml(p.yearlyRole)}</div>
            </div>
            <div class="palace-cell-stem">${escapeHtml(p.heavenlyStem)}${escapeHtml(p.earthlyBranch)}<br/>${p.decadal.range[0]}–${p.decadal.range[1]}</div>
          </div>
        </div>
      `;
    })
    .join('');

  const b = c.basic;
  const centerHtml = `
    <div class="palace-center">
      <h3>${escapeHtml(selected ? `${selected.name}（${selected.domain}）` : '紫微命盤')}</h3>
      <div class="palace-center-meta">
        ${escapeHtml(b.fiveElementsClass)} · 命主 ${escapeHtml(b.soul)} · 身主 ${escapeHtml(b.body)}<br/>
        ${c.targetYear} 年（${escapeHtml(c.activeHoroscope.yearly.heavenlyStem)}${escapeHtml(c.activeHoroscope.yearly.earthlyBranch)}）虛歲 ${c.nominalAge} 歲<br/>
        三方四正已於盤面標亮
      </div>
      <button class="btn btn-primary btn-sm" id="btn-grid-ask-selected">請 Gemini 解讀此宮位</button>
    </div>
  `;

  grid.innerHTML = cellsHtml + centerHtml;

  grid.querySelectorAll('.palace-cell').forEach((cell) => {
    cell.addEventListener('click', () => {
      state.selectedPalaceIndex = Number(cell.dataset.index);
      renderTraditionalGrid();
    });
  });

  const askBtn = $('btn-grid-ask-selected');
  if (askBtn && selected) {
    askBtn.addEventListener('click', () => openAskDrawer(selected.name));
  }
}

// --- Timeline View ---

function renderTimeline() {
  const c = state.chart;
  if (!c) return;

  const decadesRail = $('decades-rail');
  decadesRail.innerHTML = c.decades
    .map((d) => {
      const isCurrent = c.nominalAge >= d.startAge && c.nominalAge <= d.endAge;
      return `
        <div class="decade-card ${isCurrent ? 'is-current' : ''}">
          <div class="decade-age">${d.startAge} – ${d.endAge} 歲 ${isCurrent ? '· 當前大限' : ''}</div>
          <div class="decade-title">${escapeHtml(d.domain)}</div>
          <div class="decade-years">${d.startYear}–${d.endYear} 年 · ${escapeHtml(d.heavenlyStem)}${escapeHtml(d.earthlyBranch)}（${escapeHtml(d.natalPalace)}）</div>
        </div>
      `;
    })
    .join('');

  const annualEl = $('annual-timeline');
  annualEl.innerHTML = c.timeline
    .map((t) => {
      const isActive = t.year === state.activeYear;
      const yearPreps = state.preps.filter((p) => Number(p.year) === t.year);
      return `
        <article class="year-row-card ${isActive ? 'is-active' : ''}">
          <div class="year-row-top">
            <div>
              <span class="year-row-title">${t.year} 年</span>
              <span class="tag tag-stone">${escapeHtml(t.heavenlyStem)}${escapeHtml(t.earthlyBranch)} · 虛歲 ${t.nominalAge} 歲</span>
            </div>
            <button class="btn btn-ghost btn-sm btn-jump-year" data-year="${t.year}">切到此年</button>
          </div>
          <div>
            <strong>流年焦點：${escapeHtml(t.yearlyDomain)}</strong>（本命${escapeHtml(t.yearlyNatalPalace)}）
          </div>
          <div class="year-row-mutagen">
            ${t.mutagen.map((m) => `<span class="tag tag-gold">${escapeHtml(m.star)}${escapeHtml(m.type)}</span>`).join('')}
          </div>
          ${
            yearPreps.length
              ? `<div class="year-preps-inline">已安排準備：${yearPreps.map((p) => `${p.done ? '✓ ' : ''}${escapeHtml(p.title)}`).join('、')}</div>`
              : ''
          }
        </article>
      `;
    })
    .join('');

  annualEl.querySelectorAll('.btn-jump-year').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.activeYear = Number(btn.dataset.year);
      await loadActiveChart();
      switchView('overview');
      showToast(`已切換至 ${state.activeYear} 年流年盤`);
    });
  });
}

// --- Journal View ---

function renderJournal() {
  $('prep-count').textContent = `${state.preps.length} 項`;
  $('memory-count').textContent = `${state.memories.length} 筆`;

  const prepList = $('prep-list');
  if (!state.preps.length) {
    prepList.innerHTML = '<p class="empty-note">尚未加入任何準備項目。在 Gemini 分析結果下方可一鍵加入，或點右上角手動新增。</p>';
  } else {
    prepList.innerHTML = state.preps
      .map(
        (p) => `
          <div class="prep-item ${p.done ? 'is-done' : ''}">
            <div class="prep-item-head">
              <label class="prep-check-label">
                <input type="checkbox" class="prep-toggle" data-id="${escapeHtml(p.id)}" ${p.done ? 'checked' : ''} />
                <div>
                  <div class="prep-title">${escapeHtml(p.title)}</div>
                  <div class="prep-meta">${p.year} 年 · ${escapeHtml(p.domain)}</div>
                </div>
              </label>
              <button class="btn-icon prep-del" data-id="${escapeHtml(p.id)}" title="刪除">✕</button>
            </div>
            ${p.reason ? `<div class="prep-detail"><strong>理由：</strong>${escapeHtml(p.reason)}</div>` : ''}
            ${p.steps ? `<div class="prep-detail"><strong>做法：</strong>${escapeHtml(p.steps)}</div>` : ''}
            ${p.benefit ? `<div class="prep-detail"><strong>幫助：</strong>${escapeHtml(p.benefit)}</div>` : ''}
          </div>
        `
      )
      .join('');

    prepList.querySelectorAll('.prep-toggle').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const res = await api(`/api/preps/${encodeURIComponent(state.activeProfileId)}/${encodeURIComponent(chk.dataset.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ done: chk.checked }),
        });
        state.preps = res.preps;
        renderJournal();
        renderOverview();
        renderTimeline();
      });
    });

    prepList.querySelectorAll('.prep-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await api(`/api/preps/${encodeURIComponent(state.activeProfileId)}/${encodeURIComponent(btn.dataset.id)}`, {
          method: 'DELETE',
        });
        state.preps = res.preps;
        renderJournal();
        renderOverview();
        renderTimeline();
        showToast('已刪除準備項目');
      });
    });
  }

  const memList = $('memory-list');
  if (!state.memories.length) {
    memList.innerHTML = '<p class="empty-note">目前尚無 Gemini 問答紀錄。</p>';
  } else {
    memList.innerHTML = state.memories
      .map(
        (m) => `
          <div class="memory-item">
            <div class="prep-item-head">
              <span class="prep-meta">${m.year} 年 · ${escapeHtml(m.domain)} · ${escapeHtml(m.provider)}</span>
              <button class="btn-icon mem-del" data-id="${escapeHtml(m.id)}" title="刪除此紀錄">✕</button>
            </div>
            <div class="memory-q">Q：${escapeHtml(m.question)}</div>
            <div class="memory-a">${escapeHtml(m.answer)}</div>
          </div>
        `
      )
      .join('');

    memList.querySelectorAll('.mem-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await api(`/api/memories/${encodeURIComponent(state.activeProfileId)}/${encodeURIComponent(btn.dataset.id)}`, {
          method: 'DELETE',
        });
        state.memories = res.memories;
        renderJournal();
        showToast('已刪除問答紀錄');
      });
    });
  }
}

// --- Settings View ---

function renderSettingsView() {
  const s = state.settings;
  const g = state.gemini;
  if (!s || !g) return;

  document.querySelectorAll('input[name="provider"]').forEach((r) => {
    r.checked = r.value === s.provider;
  });

  const cliBadge = $('cli-badge');
  cliBadge.className = `pill ${g.cli.installed ? 'is-ok' : 'is-warn'}`;
  cliBadge.textContent = g.cli.installed ? `已安裝 ${g.cli.version || ''}` : '尚未安裝';
  $('cli-hint').textContent = g.cli.hint;

  const apiBadge = $('api-badge');
  apiBadge.className = `pill ${g.api.configured ? 'is-ok' : ''}`;
  apiBadge.textContent = g.api.configured ? '已設定 Key' : '未設定';
  $('api-hint').textContent = g.api.hint;

  const syncModelField = (selectId, customId, value) => {
    const sel = $(selectId);
    const custom = $(customId);
    const val = value == null ? '' : String(value);
    const hasOption = Array.from(sel.options).some((opt) => opt.value === val && val !== '__custom__');
    if (hasOption) {
      sel.value = val;
      custom.classList.add('hidden');
      custom.value = '';
    } else {
      sel.value = '__custom__';
      custom.classList.remove('hidden');
      custom.value = val;
    }
  };

  syncModelField('input-cli-model', 'input-cli-model-custom', s.cliModel ?? 'gemini-4-hydrogen');
  syncModelField('input-api-model', 'input-api-model-custom', s.apiModel || 'gemini-4-hydrogen');
  $('settings-data-dir').textContent = state.dataDir;

  const list = $('settings-profile-list');
  if (!state.profiles.length) {
    list.innerHTML = '<p class="empty-note">尚未建立任何命盤資料。</p>';
  } else {
    list.innerHTML = state.profiles
      .map(
        (p) => `
          <div class="settings-profile-row">
            <div>
              <strong>${escapeHtml(p.name)}</strong>
              <div class="prep-meta">${p.calendar === 'lunar' ? '農曆' : '陽曆'} ${escapeHtml(p.birthDate)} · ${escapeHtml(p.gender)}</div>
            </div>
            <button class="btn btn-ghost btn-sm profile-del" data-id="${escapeHtml(p.id)}">刪除</button>
          </div>
        `
      )
      .join('');

    list.querySelectorAll('.profile-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('確定要刪除這位人物的命盤、準備清單與問答紀錄嗎？此動作無法復原。')) return;
        const res = await api(`/api/profiles/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        state.profiles = res.profiles;
        if (state.activeProfileId === btn.dataset.id) {
          state.activeProfileId = state.profiles[0]?.id || null;
        }
        renderProfileSelect();
        renderSettingsView();
        await loadActiveChart();
        showToast('已刪除命盤資料');
      });
    });
  }
}

// --- Ask Drawer (Streaming SSE) ---

function openAskDrawer(palaceName = '命宮') {
  if (!state.chart) return;
  state.drawerPalaceName = palaceName;
  const palace = state.chart.palaces.find((p) => p.name === palaceName) || state.chart.palaces[0];

  $('drawer-kicker').textContent = `${state.activeYear} 年 · ${palace.name}（${palace.heavenlyStem}${palace.earthlyBranch}）`;
  $('drawer-title').textContent = palace.domain;
  $('drawer-focus-summary').innerHTML = `
    <strong>本宮主星：</strong>${palace.majorStars.map((s) => `${escapeHtml(s.name)}${s.brightness ? `(${escapeHtml(s.brightness)})` : ''}`).join('、') || '無主星（參考對宮）'}
    ｜<strong>流年角色：</strong>流年${escapeHtml(palace.yearlyRole)}
  `;

  const quickWrap = $('drawer-quick-prompts');
  quickWrap.innerHTML = (palace.samplePrompts || [])
    .map((q) => `<button type="button" class="quick-chip">${escapeHtml(q)}</button>`)
    .join('');
  quickWrap.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      $('ask-input').value = chip.textContent;
      $('ask-input').focus();
    });
  });

  $('ask-status').classList.add('hidden');
  $('ask-suggestions').classList.add('hidden');
  $('ask-suggestions').innerHTML = '';
  $('ask-drawer').classList.remove('hidden');
}

function closeAskDrawer() {
  if (state.askController) {
    state.askController.abort();
    state.askController = null;
  }
  $('ask-drawer').classList.add('hidden');
}

async function submitAsk(e) {
  e.preventDefault();
  const question = $('ask-input').value.trim();
  if (!question || !state.activeProfileId) return;

  if (state.askController) state.askController.abort();
  const controller = new AbortController();
  state.askController = controller;

  const statusEl = $('ask-status');
  const outputEl = $('ask-output');
  const suggEl = $('ask-suggestions');
  const submitBtn = $('btn-submit-ask');
  const stopBtn = $('btn-stop-ask');

  statusEl.textContent = '正在連線 Gemini 並分析命盤…';
  statusEl.classList.remove('hidden');
  outputEl.innerHTML = '';
  suggEl.classList.add('hidden');
  suggEl.innerHTML = '';
  submitBtn.disabled = true;
  stopBtn.classList.remove('hidden');

  let streamedRaw = '';

  try {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId: state.activeProfileId,
        year: state.activeYear,
        palaceName: state.drawerPalaceName,
        question,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || `請求失敗 (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let splitIdx;
      while ((splitIdx = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, splitIdx);
        buffer = buffer.slice(splitIdx + 2);

        let eventName = 'message';
        let dataStr = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        const payload = JSON.parse(dataStr);

        if (eventName === 'status') {
          statusEl.textContent = payload.message || '分析中…';
        } else if (eventName === 'delta') {
          statusEl.classList.add('hidden');
          streamedRaw += payload.text || '';
          // Hide trailing ```prep-json block while streaming
          const visible = streamedRaw.split('```prep-json')[0];
          outputEl.innerHTML = renderMarkdown(visible);
        } else if (eventName === 'done') {
          statusEl.classList.add('hidden');
          outputEl.innerHTML = renderMarkdown(payload.text || streamedRaw);
          if (payload.memory) {
            state.memories.unshift(payload.memory);
            renderJournal();
          }
          renderSuggestions(payload.suggestions || []);
        } else if (eventName === 'error') {
          statusEl.textContent = payload.error || '分析失敗';
          statusEl.classList.remove('hidden');
        }
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      statusEl.textContent = err.message || '連線中斷，請稍後再試。';
      statusEl.classList.remove('hidden');
    } else {
      statusEl.textContent = '已停止本次分析。';
      statusEl.classList.remove('hidden');
    }
  } finally {
    state.askController = null;
    submitBtn.disabled = false;
    stopBtn.classList.add('hidden');
  }
}

function renderSuggestions(suggestions) {
  const wrap = $('ask-suggestions');
  if (!suggestions.length) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  wrap.innerHTML = `
    <h4 style="margin:4px 0;">建議加入「我的準備」</h4>
    ${suggestions
      .map(
        (s, idx) => `
          <div class="suggestion-card">
            <div class="suggestion-top">
              <strong>${escapeHtml(s.title)}</strong>
              <button class="btn btn-secondary btn-sm btn-add-sugg" data-idx="${idx}">＋ 加入我的準備</button>
            </div>
            <div class="prep-meta">${s.year} 年 · ${escapeHtml(s.domain)}</div>
            ${s.reason ? `<p><strong>理由：</strong>${escapeHtml(s.reason)}</p>` : ''}
            ${s.steps ? `<p><strong>做法：</strong>${escapeHtml(s.steps)}</p>` : ''}
            ${s.benefit ? `<p><strong>幫助：</strong>${escapeHtml(s.benefit)}</p>` : ''}
          </div>
        `
      )
      .join('')}
  `;

  wrap.querySelectorAll('.btn-add-sugg').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = suggestions[Number(btn.dataset.idx)];
      const res = await api(`/api/preps/${encodeURIComponent(state.activeProfileId)}`, {
        method: 'POST',
        body: JSON.stringify(item),
      });
      state.preps = res.preps;
      btn.textContent = '✓ 已加入';
      btn.disabled = true;
      renderJournal();
      renderOverview();
      renderTimeline();
      showToast(`已加入「${item.title}」到我的準備`);
    });
  });
}

// --- Modals ---

function openProfileModal() {
  $('profile-form-error').classList.add('hidden');
  $('profile-modal').classList.remove('hidden');
}

function closeProfileModal() {
  $('profile-modal').classList.add('hidden');
}

function populatePrepDomainSelect() {
  const select = $('p-domain');
  if (!state.chart) return;
  select.innerHTML = state.domainOrder
    .map((name) => {
      const p = state.chart.palaces.find((x) => x.name === name);
      return p ? `<option value="${escapeHtml(p.domain)}">${escapeHtml(p.domain)}</option>` : '';
    })
    .join('');
}

// --- Event Listeners ---

function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('gemini-status-chip').addEventListener('click', () => switchView('settings'));
  $('btn-empty-settings').addEventListener('click', () => switchView('settings'));
  $('btn-empty-create').addEventListener('click', openProfileModal);
  $('btn-new-profile').addEventListener('click', openProfileModal);
  $('btn-close-modal').addEventListener('click', closeProfileModal);
  $('btn-cancel-modal').addEventListener('click', closeProfileModal);
  $('modal-backdrop').addEventListener('click', closeProfileModal);

  $('f-calendar').addEventListener('change', (e) => {
    $('row-leap-month').classList.toggle('hidden', e.target.value !== 'lunar');
  });

  $('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('profile-form-error');
    errEl.classList.add('hidden');
    try {
      const res = await api('/api/profiles', {
        method: 'POST',
        body: JSON.stringify({
          name: $('f-name').value.trim(),
          relation: $('f-relation').value,
          calendar: $('f-calendar').value,
          gender: $('f-gender').value,
          birthDate: $('f-date').value,
          birthTimeIndex: Number($('f-time').value),
          isLeapMonth: $('f-leap').checked,
        }),
      });
      state.profiles = res.profiles;
      state.activeProfileId = res.profile.id;
      state.selectedPalaceIndex = null;
      renderProfileSelect();
      renderSettingsView();
      closeProfileModal();
      await loadActiveChart();
      switchView('overview');
      showToast(`已建立 ${res.profile.name} 的命盤`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  $('profile-select').addEventListener('change', async (e) => {
    state.activeProfileId = e.target.value || null;
    state.selectedPalaceIndex = null;
    await loadActiveChart();
  });

  // Year navigation
  $('btn-prev-year').addEventListener('click', async () => {
    state.activeYear -= 1;
    await loadActiveChart();
  });
  $('btn-next-year').addEventListener('click', async () => {
    state.activeYear += 1;
    await loadActiveChart();
  });
  $('btn-this-year').addEventListener('click', async () => {
    state.activeYear = state.currentYear;
    await loadActiveChart();
  });

  // Mode toggle
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.overviewMode = btn.dataset.mode;
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderOverview();
    });
  });

  $('btn-open-ask-general').addEventListener('click', () => openAskDrawer('命宮'));
  $('btn-close-drawer').addEventListener('click', closeAskDrawer);
  $('drawer-backdrop').addEventListener('click', closeAskDrawer);
  $('ask-form').addEventListener('submit', submitAsk);
  $('btn-stop-ask').addEventListener('click', () => {
    if (state.askController) state.askController.abort();
  });

  // Settings
  $('btn-recheck-gemini').addEventListener('click', async () => {
    const res = await api('/api/gemini/status');
    state.gemini = res.gemini;
    state.settings = res.settings;
    renderGeminiStatus();
    renderSettingsView();
    showToast('已更新 Gemini 狀態');
  });

  const bindModelSelect = (selectId, customId) => {
    $(selectId).addEventListener('change', (e) => {
      const isCustom = e.target.value === '__custom__';
      $(customId).classList.toggle('hidden', !isCustom);
      if (isCustom) $(customId).focus();
    });
  };
  bindModelSelect('input-cli-model', 'input-cli-model-custom');
  bindModelSelect('input-api-model', 'input-api-model-custom');

  const readModelValue = (selectId, customId) => {
    const val = $(selectId).value;
    return val === '__custom__' ? $(customId).value.trim() : val;
  };

  $('btn-save-settings').addEventListener('click', async () => {
    const provider = document.querySelector('input[name="provider"]:checked')?.value || 'gemini-cli';
    const res = await api('/api/settings', {
      method: 'POST',
      body: JSON.stringify({
        provider,
        cliModel: readModelValue('input-cli-model', 'input-cli-model-custom'),
        apiModel: readModelValue('input-api-model', 'input-api-model-custom'),
        apiKey: $('input-api-key').value.trim(),
      }),
    });
    state.settings = res.settings;
    state.gemini = res.gemini;
    $('input-api-key').value = '';
    renderGeminiStatus();
    renderSettingsView();
    $('settings-save-msg').textContent = '✓ 已儲存設定';
    setTimeout(() => ($('settings-save-msg').textContent = ''), 2500);
  });

  $('btn-clear-apikey').addEventListener('click', async () => {
    const res = await api('/api/settings', {
      method: 'POST',
      body: JSON.stringify({ clearApiKey: true }),
    });
    state.settings = res.settings;
    state.gemini = res.gemini;
    renderGeminiStatus();
    renderSettingsView();
    showToast('已清除本機儲存的 API Key');
  });

  // Manual prep modal
  const closePrepModal = () => $('prep-modal').classList.add('hidden');
  $('btn-add-prep-manual').addEventListener('click', () => {
    $('p-year').value = state.activeYear;
    $('p-title').value = '';
    $('p-reason').value = '';
    $('p-steps').value = '';
    $('p-benefit').value = '';
    $('prep-modal').classList.remove('hidden');
  });
  $('btn-close-prep-modal').addEventListener('click', closePrepModal);
  $('btn-cancel-prep-modal').addEventListener('click', closePrepModal);
  $('prep-modal-backdrop').addEventListener('click', closePrepModal);

  $('prep-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api(`/api/preps/${encodeURIComponent(state.activeProfileId)}`, {
      method: 'POST',
      body: JSON.stringify({
        title: $('p-title').value.trim(),
        year: Number($('p-year').value),
        domain: $('p-domain').value,
        reason: $('p-reason').value.trim(),
        steps: $('p-steps').value.trim(),
        benefit: $('p-benefit').value.trim(),
      }),
    });
    state.preps = res.preps;
    closePrepModal();
    renderJournal();
    renderOverview();
    renderTimeline();
    showToast('已新增準備項目');
  });

  // Export Markdown
  $('btn-export-md').addEventListener('click', () => {
    if (!state.activeProfileId) return;
    window.open(
      `/api/export/${encodeURIComponent(state.activeProfileId)}?year=${state.activeYear}`,
      '_blank'
    );
  });
}

bindEvents();
bootstrap().catch((err) => {
  console.error(err);
  showToast(`載入失敗：${err.message}`);
});

/* =============================================================
   GitHub Copilot ROI Leadership Dashboard — dashboard.js
   All data fetching, processing, chart rendering, and UI logic
   ============================================================= */

'use strict';

// ── Global State ─────────────────────────────────────────────
const state = {
  charts:   {},
  useMock:  false,
  kpiView:  'daily',
  chartViews: {
    'chart-acceptance-rate': 'daily',
    'chart-active-users': 'daily',
    'chart-suggestions': 'daily',
    'chart-chat-completions': 'daily',
    'chart-active-seats': 'daily',
    'chart-peak-seats': 'daily',
  },
  settings: {
    hourlyRate:            75,
    secondsPerSuggestion:  55,
    seatsLicensed:         250,
    costPerSeat:           19,
    dateRangeDays:         28,
    goalAcceptanceRate:    45,
    goalAdoptionPct:       90,
    wasteAlertPct:         20,
  },
};

// ─────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────

function formatDateISO(d) {
  return d.toISOString().split('T')[0];
}

function formatDisplayDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getDateRange(days) {
  const end   = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { start: formatDateISO(start), end: formatDateISO(end) };
}

function fmt(n, decimals = 0) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'K';
  return Number(n).toFixed(decimals);
}

function fmtCurrency(n) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1_000_000) return '$' + (n / 1_000_000).toFixed(2) + 'M';
  if (n >= 1_000)     return '$' + (n / 1_000).toFixed(1) + 'K';
  return '$' + Math.round(n).toLocaleString();
}

function pct(curr, prev) {
  if (!prev || prev === 0) return { val: 0, up: true };
  const v = ((curr - prev) / Math.abs(prev)) * 100;
  return { val: Math.abs(v).toFixed(1), up: v >= 0 };
}

// ─────────────────────────────────────────────────────────────
// Config Validation
// ─────────────────────────────────────────────────────────────

function getConfig() {
  if (typeof CONFIG === 'undefined')                  return null;
  if (!CONFIG.token || CONFIG.token.startsWith('ghp_your')) return null;
  if (!CONFIG.org   || CONFIG.org === 'your-org-name')      return null;
  return CONFIG;
}

function maskToken(token) {
  if (!token) return '(missing)';
  if (token.length <= 10) return '***';
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

function inspectConfig() {
  const hasConfigObject = typeof CONFIG !== 'undefined';
  const org = hasConfigObject ? (CONFIG.org || '') : '';
  const token = hasConfigObject ? (CONFIG.token || '') : '';
  const tokenLooksPlaceholder = !token || token.startsWith('ghp_your');
  const orgLooksPlaceholder = !org || org === 'your-org-name';

  const issues = [];
  if (!hasConfigObject) issues.push('CONFIG object is missing');
  if (orgLooksPlaceholder) issues.push('org is missing or placeholder');
  if (tokenLooksPlaceholder) issues.push('token is missing or placeholder');

  console.group('[Dashboard] Startup config check');
  console.log('config.js loaded:', hasConfigObject);
  console.log('org:', org || '(missing)');
  console.log('token:', maskToken(token));
  if (issues.length === 0) {
    console.log('Result: configuration looks valid for live API attempt.');
  } else {
    console.warn('Result: configuration invalid for live API attempt.');
    console.warn('Issues:', issues.join(' | '));
  }
  console.groupEnd();

  return {
    isValid: issues.length === 0,
    issues,
    config: issues.length === 0 ? CONFIG : null,
  };
}

function confirmMockFallback(reason) {
  const modal = document.getElementById('confirm-modal');
  const backdrop = document.querySelector('.confirm-backdrop');
  const okBtn = document.getElementById('confirm-ok');
  const cancelBtn = document.getElementById('confirm-cancel');
  const messageEl = document.getElementById('confirm-message');

  messageEl.textContent = [
    'Live GitHub Copilot data is unavailable.',
    `Reason: ${reason}`,
    '',
    'Would you like to use demo/mock data for this session instead?',
  ].join('\n');

  return new Promise((resolve) => {
    const handleOk = () => {
      cleanup();
      modal.classList.remove('open');
      resolve(true);
    };

    const handleCancel = () => {
      cleanup();
      modal.classList.remove('open');
      resolve(false);
    };

    const cleanup = () => {
      okBtn.removeEventListener('click', handleOk);
      cancelBtn.removeEventListener('click', handleCancel);
      backdrop.removeEventListener('click', handleCancel);
    };

    okBtn.addEventListener('click', handleOk);
    cancelBtn.addEventListener('click', handleCancel);
    backdrop.addEventListener('click', handleCancel);

    modal.classList.add('open');
    console.log(`[Dashboard] Mock data confirmation: showing dialog for reason: ${reason}`);
  });
}

function mergeConfigSettings(config) {
  if (!config) return;
  const r = config.roi || {};
  if (r.hourlyRate)           state.settings.hourlyRate           = r.hourlyRate;
  if (r.secondsPerSuggestion) state.settings.secondsPerSuggestion = r.secondsPerSuggestion;
  if (r.seatsLicensed)        state.settings.seatsLicensed        = r.seatsLicensed;
  if (r.costPerSeatPerMonth)  state.settings.costPerSeat          = r.costPerSeatPerMonth;
  if (config.dateRangeDays)   state.settings.dateRangeDays        = config.dateRangeDays;
  const g = config.goals || {};
  if (g.acceptanceRatePct != null) state.settings.goalAcceptanceRate = g.acceptanceRatePct;
  if (g.adoptionPct        != null) state.settings.goalAdoptionPct    = g.adoptionPct;
  if (g.wasteAlertPct      != null) state.settings.wasteAlertPct      = g.wasteAlertPct;
}

// ─────────────────────────────────────────────────────────────
// GitHub API Fetcher
// ─────────────────────────────────────────────────────────────

async function githubFetch(url, token) {
  const res = await fetch(url, {
    headers: {
      'Authorization':       `Bearer ${token}`,
      'Accept':              'application/vnd.github+json',
      'X-GitHub-Api-Version':'2022-11-28',
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

async function githubFetchDetailed(url, token) {
  const res = await fetch(url, {
    headers: {
      'Authorization':       `Bearer ${token}`,
      'Accept':              'application/vnd.github+json',
      'X-GitHub-Api-Version':'2022-11-28',
    },
  });

  const text = await res.text().catch(() => '');
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  return { ok: res.ok, status: res.status, text, data };
}

async function fetchAllPages(baseUrl, token) {
  let results = [];
  let page = 1;
  while (true) {
    const separator = baseUrl.includes('?') ? '&' : '?';
    const url = `${baseUrl}${separator}per_page=100&page=${page}`;
    const data = await githubFetch(url, token);
    if (!Array.isArray(data) || data.length === 0) break;
    results = results.concat(data);
    if (data.length < 100) break;
    page++;
  }
  return results;
}

function parseUsageEndpointPayload(payload) {
  if (!Array.isArray(payload) || payload.length === 0) return null;
  return payload;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function firstPositive(candidates) {
  for (const c of candidates) {
    const n = num(c);
    if (n > 0) return n;
  }
  return 0;
}

function findObjectsWithCountFields(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (
    Object.prototype.hasOwnProperty.call(node, 'suggestions_count') ||
    Object.prototype.hasOwnProperty.call(node, 'acceptances_count') ||
    Object.prototype.hasOwnProperty.call(node, 'active_users')
  ) {
    out.push(node);
  }
  if (Array.isArray(node)) {
    for (const it of node) findObjectsWithCountFields(it, out);
  } else {
    for (const v of Object.values(node)) findObjectsWithCountFields(v, out);
  }
  return out;
}

function normalizeMetricsEndpointPayload(payload) {
  if (!Array.isArray(payload) || payload.length === 0) return null;

  const usage = payload
    .map((m) => {
      const day = m?.day || m?.date || m?.timestamp?.slice?.(0, 10);
      if (!day) return null;

      const breakdownNodes = findObjectsWithCountFields(m, []);
      const breakdown = breakdownNodes
        .map((b) => ({
          language: b.language || b.programming_language || b.lang || 'other',
          editor: b.editor || b.ide || b.client || 'unknown',
          suggestions_count: num(b.suggestions_count),
          acceptances_count: num(b.acceptances_count),
          active_users: num(b.active_users),
        }))
        .filter((b) => b.suggestions_count > 0 || b.acceptances_count > 0 || b.active_users > 0);

      const totalSuggestions = firstPositive([
        m.total_suggestions_count,
        m.total_suggestions,
        m.total_code_suggestions,
        m.suggestions_count,
        breakdown.reduce((s, b) => s + b.suggestions_count, 0),
      ]);

      const totalAcceptances = firstPositive([
        m.total_acceptances_count,
        m.total_acceptances,
        m.total_code_acceptances,
        m.acceptances_count,
        breakdown.reduce((s, b) => s + b.acceptances_count, 0),
      ]);

      const totalActiveUsers = firstPositive([
        m.total_active_users,
        m.total_engaged_users,
        m.active_users,
        breakdown.reduce((s, b) => s + b.active_users, 0),
      ]);

      const chatAcceptances = firstPositive([
        m.chat_acceptances,
        m.total_chat_acceptances,
      ]);

      const completionAcceptances = firstPositive([
        m.completion_acceptances,
        m.total_completion_acceptances,
        totalAcceptances - chatAcceptances,
      ]);

      return {
        day,
        total_suggestions_count: totalSuggestions,
        total_acceptances_count: totalAcceptances,
        total_lines_suggested: num(m.total_lines_suggested),
        total_lines_accepted: num(m.total_lines_accepted),
        total_active_users: totalActiveUsers,
        active_users: Array.isArray(m.active_users) ? m.active_users : [],
        chat_acceptances: chatAcceptances,
        completion_acceptances: completionAcceptances,
        breakdown,
      };
    })
    .filter(Boolean);

  return usage.length > 0 ? usage : null;
}

async function fetchCopilotUsageOrMetrics(org, token, start, end) {
  const usageUrl = `https://api.github.com/orgs/${org}/copilot/usage?since=${start}&until=${end}`;
  const metricsUrl = `https://api.github.com/orgs/${org}/copilot/metrics?since=${start}&until=${end}`;

  const attempts = [];

  try {
    const usageData = await fetchAllPages(usageUrl, token);
    const parsedUsage = parseUsageEndpointPayload(usageData);
    if (parsedUsage) {
      return { usage: parsedUsage, source: 'usage', attempts };
    }
    attempts.push({ endpoint: 'usage', status: 200, message: 'Empty payload' });
  } catch (err) {
    attempts.push({ endpoint: 'usage', status: null, message: err.message });
  }

  const metricsRes = await githubFetchDetailed(metricsUrl, token);
  if (metricsRes.ok) {
    const parsedMetrics = normalizeMetricsEndpointPayload(metricsRes.data);
    if (parsedMetrics) {
      return { usage: parsedMetrics, source: 'metrics', attempts };
    }
    attempts.push({ endpoint: 'metrics', status: 200, message: 'Empty or unrecognized metrics payload' });
  } else {
    const msg = metricsRes.data?.message || metricsRes.text || `HTTP ${metricsRes.status}`;
    attempts.push({ endpoint: 'metrics', status: metricsRes.status, message: msg.slice(0, 220) });
  }

  const details = attempts.map(a => `${a.endpoint}:${a.status ?? 'error'} ${a.message}`).join(' | ');
  throw new Error(`No supported live usage endpoint returned data. ${details}`);
}

async function fetchLiveData(config, settings) {
  const { start, end } = getDateRange(settings.dateRangeDays);
  const org   = config.org;
  const token = config.token;
  const billingUrl = `https://api.github.com/orgs/${org}/copilot/billing`;

  const [usageResult, billingData] = await Promise.all([
    fetchCopilotUsageOrMetrics(org, token, start, end),
    githubFetch(billingUrl, token).catch((e) => {
      console.warn('[Dashboard] Billing API unavailable:', e.message);
      return null;
    }),
  ]);

  return {
    usage: usageResult.usage,
    usageSource: usageResult.source,
    billing: billingData,
  };
}

// ─────────────────────────────────────────────────────────────
// Mock Data Generator
// ─────────────────────────────────────────────────────────────

const MOCK_FIRST_NAMES = [
  'Ava', 'Noah', 'Mia', 'Liam', 'Emma', 'Lucas', 'Zoe', 'Ethan', 'Nora', 'Mason',
  'Ivy', 'Logan', 'Luna', 'Owen', 'Mila', 'Leo', 'Aria', 'Elijah', 'Ruby', 'James',
  'Iris', 'Henry', 'Ella', 'Wyatt', 'Alan', 'Sofia', 'Chloe', 'Daniel', 'Grace', 'Caleb',
];

const MOCK_LAST_NAMES = [
  'Kim', 'Garcia', 'Nguyen', 'Patel', 'Johnson', 'Lee', 'Martinez', 'Brown', 'Singh', 'Anderson',
  'Clark', 'Hall', 'Kim', 'Lopez', 'Davis', 'Walker', 'Baker', 'Scott', 'Rivera', 'Young',
  'Allen', 'Turner', 'Wright', 'Adams', 'Hill', 'Campbell', 'Mitchell', 'Roberts', 'Carter', 'Evans',
];

const MOCK_EDITORS = ['vscode', 'jetbrains', 'neovim', 'visual studio'];
const MOCK_LANGUAGES = ['typescript', 'python', 'javascript', 'go', 'java', 'rust', 'c#'];

function buildMockUserPool(seats) {
  const size = Math.max(15, seats);
  const users = [];

  for (let i = 0; i < size; i++) {
    const first = MOCK_FIRST_NAMES[i % MOCK_FIRST_NAMES.length];
    const last = MOCK_LAST_NAMES[(i * 3) % MOCK_LAST_NAMES.length];
    const suffix = i >= 26 ? Math.floor(i / 26) + 1 : '';
    const login = `${first}.${last}${suffix}`.toLowerCase();

    users.push({
      login,
      display_name: `${first} ${last}`,
      editor: MOCK_EDITORS[i % MOCK_EDITORS.length],
      primary_language: MOCK_LANGUAGES[i % MOCK_LANGUAGES.length],
    });
  }

  return users;
}

function pickActiveUsers(userPool, count) {
  if (!Array.isArray(userPool) || userPool.length === 0 || count <= 0) return [];
  const target = Math.min(count, userPool.length);
  const selected = [];
  const used = new Set();

  while (selected.length < target) {
    const idx = Math.floor(Math.random() * userPool.length);
    if (used.has(idx)) continue;
    used.add(idx);
    selected.push(userPool[idx]);
  }

  return selected.sort((a, b) => a.login.localeCompare(b.login));
}

function generateMockData(settings) {
  const days   = settings.dateRangeDays;
  const seats  = settings.seatsLicensed;
  const usage  = [];
  const today  = new Date();
  const userPool = buildMockUserPool(seats);

  // Trend: gently improving acceptance rate over the period
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dow       = d.getDay();
    const isWeekend = dow === 0 || dow === 6;

    const progressFactor = 1 + ((days - i) / days) * 0.12; // ~12% improvement
    const baseUsers      = isWeekend ? Math.round(seats * 0.28) : Math.round(seats * 0.76);
    const activeUsers    = Math.max(1, Math.round(baseUsers + (Math.random() - 0.5) * (seats * 0.06)));
    const activeUserList = pickActiveUsers(userPool, activeUsers);

    const suggestionsPerUser = 78 + Math.random() * 38;
    const totalSuggestions   = Math.round(activeUsers * suggestionsPerUser);
    const acceptanceRate     = Math.min(0.70, (0.36 + (Math.random() * 0.10)) * progressFactor);
    const totalAcceptances   = Math.round(totalSuggestions * acceptanceRate);

    const linesPerSugg = 3.1 + Math.random() * 1.8;
    // Chat grows over time as teams mature — starts ~20%, grows to ~38%
    const chatShare = 0.20 + ((days - i) / days) * 0.18 + (Math.random() - 0.5) * 0.06;

    usage.push({
      day:                     formatDateISO(d),
      total_suggestions_count: totalSuggestions,
      total_acceptances_count: totalAcceptances,
      total_lines_suggested:   Math.round(totalSuggestions * linesPerSugg),
      total_lines_accepted:    Math.round(totalAcceptances * linesPerSugg * (0.33 + Math.random() * 0.1)),
      total_active_users:      activeUsers,
      active_users:            activeUserList,
      chat_acceptances:        Math.round(totalAcceptances * chatShare),
      completion_acceptances:  Math.round(totalAcceptances * (1 - chatShare)),
      breakdown: [
        { language: 'typescript',  editor: 'vscode',    suggestions_count: Math.round(totalSuggestions * 0.29), acceptances_count: Math.round(totalAcceptances * 0.31), active_users: Math.round(activeUsers * 0.48) },
        { language: 'python',      editor: 'vscode',    suggestions_count: Math.round(totalSuggestions * 0.22), acceptances_count: Math.round(totalAcceptances * 0.23), active_users: Math.round(activeUsers * 0.36) },
        { language: 'javascript',  editor: 'vscode',    suggestions_count: Math.round(totalSuggestions * 0.17), acceptances_count: Math.round(totalAcceptances * 0.16), active_users: Math.round(activeUsers * 0.28) },
        { language: 'go',          editor: 'vscode',    suggestions_count: Math.round(totalSuggestions * 0.12), acceptances_count: Math.round(totalAcceptances * 0.12), active_users: Math.round(activeUsers * 0.20) },
        { language: 'java',        editor: 'jetbrains', suggestions_count: Math.round(totalSuggestions * 0.09), acceptances_count: Math.round(totalAcceptances * 0.09), active_users: Math.round(activeUsers * 0.15) },
        { language: 'rust',        editor: 'neovim',    suggestions_count: Math.round(totalSuggestions * 0.05), acceptances_count: Math.round(totalAcceptances * 0.05), active_users: Math.round(activeUsers * 0.07) },
        { language: 'c#',          editor: 'jetbrains', suggestions_count: Math.round(totalSuggestions * 0.04), acceptances_count: Math.round(totalAcceptances * 0.03), active_users: Math.round(activeUsers * 0.06) },
        { language: 'other',       editor: 'vscode',    suggestions_count: Math.round(totalSuggestions * 0.02), acceptances_count: Math.round(totalAcceptances * 0.01), active_users: Math.round(activeUsers * 0.03) },
      ],
    });
  }

  const activeSeats = Math.round(seats * 0.81);
  const billing = {
    seat_breakdown: {
      total:                seats,
      added_this_cycle:     Math.round(seats * 0.05),
      pending_invitation:   Math.round(seats * 0.01),
      pending_cancellation: 0,
      active_this_cycle:    activeSeats,
      inactive_this_cycle:  seats - activeSeats,
    },
    public_code_suggestions: 'block',
    seat_management_setting: 'assigned',
  };

  return { usage, billing };
}

function normalizeUserRecord(userLike) {
  if (!userLike) return null;
  if (typeof userLike === 'string') {
    return { login: userLike, displayName: userLike, editor: null, primaryLanguage: null };
  }

  const login = userLike.login || userLike.username || userLike.user || userLike.name;
  if (!login) return null;

  return {
    login,
    displayName: userLike.display_name || userLike.name || login,
    editor: userLike.editor || userLike.ide || null,
    primaryLanguage: userLike.primary_language || userLike.language || null,
  };
}

function extractActiveUsersFromUsageDay(day) {
  const maybeUsers = day?.active_users || day?.users || [];
  if (!Array.isArray(maybeUsers)) return [];
  return maybeUsers.map(normalizeUserRecord).filter(Boolean);
}

async function tryLoadMockDataFromFile() {
  try {
    if (window.location.protocol === 'file:') return null;
    const res = await fetch(`mock-data.json?ts=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data?.usage) || !data?.billing) return null;
    return data;
  } catch {
    return null;
  }
}

async function getMockData(settings) {
  const fromFile = await tryLoadMockDataFromFile();
  if (fromFile) return { mock: fromFile, source: 'file' };
  return { mock: generateMockData(settings), source: 'runtime' };
}

// ─────────────────────────────────────────────────────────────
// Data Processing
// ─────────────────────────────────────────────────────────────

function processData(rawUsage, billing, settings) {
  if (!rawUsage || rawUsage.length === 0) return null;

  const usageSorted = [...rawUsage].sort((a, b) => new Date(a.day) - new Date(b.day));
  // Always respect UI-configured date window, regardless of live/mock source payload length.
  const usage = usageSorted.slice(-Math.max(1, settings.dateRangeDays));

  // ── Time-series aggregation
  let totalSuggestions = 0;
  let totalAcceptances = 0;
  const datesLabels        = [];
  const suggestionsPerDay  = [];
  const acceptancesPerDay  = [];
  const acceptRatePerDay   = [];
  const activeUsersPerDay  = [];
  const chatPerDay         = [];
  const completionsPerDay  = [];
  const activeUsersByDay   = [];
  const langMap   = {};
  const editorMap = {};

  for (const day of usage) {
    const sugg = day.total_suggestions_count || 0;
    const acc  = day.total_acceptances_count || 0;
    totalSuggestions += sugg;
    totalAcceptances += acc;

    datesLabels.push(formatDisplayDate(day.day));
    suggestionsPerDay.push(sugg);
    acceptancesPerDay.push(acc);
    acceptRatePerDay.push(sugg > 0 ? parseFloat((acc / sugg * 100).toFixed(2)) : 0);
    activeUsersPerDay.push(day.total_active_users || 0);
    chatPerDay.push(day.chat_acceptances || Math.round(acc * 0.28));
    completionsPerDay.push(day.completion_acceptances || Math.round(acc * 0.72));
    activeUsersByDay.push(extractActiveUsersFromUsageDay(day));

    for (const b of (day.breakdown || [])) {
      const lang   = (b.language || 'other').toLowerCase();
      const editor = (b.editor   || 'unknown').toLowerCase();

      if (!langMap[lang]) langMap[lang] = { suggestions: 0, acceptances: 0 };
      langMap[lang].suggestions += (b.suggestions_count || 0);
      langMap[lang].acceptances += (b.acceptances_count || 0);

      if (!editorMap[editor]) editorMap[editor] = 0;
      editorMap[editor] += (b.active_users || 0);
    }
  }

  // ── Top languages / editors
  const languages = Object.entries(langMap)
    .map(([name, d]) => ({ name, ...d }))
    .sort((a, b) => b.acceptances - a.acceptances)
    .slice(0, 8);

  const editors = Object.entries(editorMap)
    .map(([name, users]) => ({ name, users }))
    .sort((a, b) => b.users - a.users);

  // ── ROI
  const { hourlyRate, secondsPerSuggestion, seatsLicensed, costPerSeat, dateRangeDays } = settings;
  const hoursSaved  = (totalAcceptances * secondsPerSuggestion) / 3600;
  const costSaved   = hoursSaved * hourlyRate;
  // Monthly cost prorated to analysis window
  const periodCost  = seatsLicensed * costPerSeat * (dateRangeDays / 30);
  const roiRatio    = periodCost > 0 ? costSaved / periodCost : 0;

  // ── Seat metrics
  // Treat configured seats as the effective licensed total for calculations.
  const seatsFromBilling = seatsLicensed || billing?.seat_breakdown?.total || 0;
  const activeSeatsRaw   = billing?.seat_breakdown?.active_this_cycle
    || Math.round(seatsFromBilling * 0.80);
  const activeSeats      = Math.min(seatsFromBilling, activeSeatsRaw);
  const avgActiveUsers   = activeUsersPerDay.reduce((a, b) => a + b, 0) / (activeUsersPerDay.length || 1);
  const peakActiveUsers  = Math.max(...activeUsersPerDay);
  const adoptionRate     = (activeSeats / seatsFromBilling) * 100;
  const engagementScore  = (avgActiveUsers / seatsFromBilling) * 100;
  const overallAcceptRate = totalSuggestions > 0 ? (totalAcceptances / totalSuggestions * 100) : 0;

  // ── Period-over-period trend (first half vs second half of window)
  const mid   = Math.floor(usage.length / 2);
  const first = usage.slice(0, mid);
  const second = usage.slice(mid);

  const sumStats = (days) => ({
    suggestions: days.reduce((s, d) => s + (d.total_suggestions_count || 0), 0),
    acceptances: days.reduce((s, d) => s + (d.total_acceptances_count || 0), 0),
    avgUsers:    days.reduce((s, d) => s + (d.total_active_users || 0), 0) / (days.length || 1),
  });

  const prev = sumStats(first);
  const curr = sumStats(second);

  // ── Annual projections
  const projectionFactor = 365 / (dateRangeDays || 28);
  const annualHoursSaved  = Math.round(hoursSaved  * projectionFactor);
  const annualCostSaved   = Math.round(costSaved   * projectionFactor);
  const annualROI         = parseFloat((annualCostSaved / (seatsFromBilling * costPerSeat * 12)).toFixed(1));
  const annualSuggestions = Math.round(totalSuggestions * projectionFactor);
  const paybackDays       = costSaved > 0 ? Math.ceil(periodCost / (costSaved / dateRangeDays)) : 0;

  // ── Seat waste
  const inactiveSeats    = seatsFromBilling - activeSeats;
  const inactivePct      = (inactiveSeats / seatsFromBilling) * 100;
  const wasteCostPeriod  = Math.round(inactiveSeats * costPerSeat * (dateRangeDays / 30));

  return {
    // Summary KPIs
    totalSuggestions,
    totalAcceptances,
    hoursSaved:         Math.round(hoursSaved),
    costSaved:          Math.round(costSaved),
    roiRatio:           parseFloat(roiRatio.toFixed(1)),
    overallAcceptRate:  parseFloat(overallAcceptRate.toFixed(1)),
    seatsLicensed:      seatsFromBilling,
    activeSeats,
    inactiveSeats,
    inactivePct:        parseFloat(inactivePct.toFixed(1)),
    wasteCostPeriod,
    peakActiveUsers,
    avgActiveUsers:     Math.round(avgActiveUsers),
    adoptionRate:       parseFloat(adoptionRate.toFixed(1)),
    engagementScore:    parseFloat(engagementScore.toFixed(1)),
    periodCopilotCost:  Math.round(periodCost),
    // Annual projections
    annualHoursSaved,
    annualCostSaved,
    annualROI,
    annualSuggestions,
    paybackDays,
    // Trends
    trends: {
      acceptances:  pct(curr.acceptances, prev.acceptances),
      acceptRate:   pct(curr.acceptances / (curr.suggestions || 1), prev.acceptances / (prev.suggestions || 1)),
      activeUsers:  pct(curr.avgUsers, prev.avgUsers),
    },
    // Time series
    datesLabels,
    datesISO: usage.map((u) => u.day),
    suggestionsPerDay,
    acceptancesPerDay,
    acceptRatePerDay,
    activeUsersPerDay,
    chatPerDay,
    completionsPerDay,
    activeUsersByDay,
    // Breakdowns
    languages,
    editors,
  };
}

// ─────────────────────────────────────────────────────────────
// SVG Sparklines (lightweight inline trend visuals)
// ─────────────────────────────────────────────────────────────

function sparklineSVG(data, color) {
  if (!data || data.length < 2) return '';
  const pts = data.slice(-10); // last 10 points
  const W = 88, H = 28, PAD = 2;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = max - min || 1;
  const coords = pts.map((v, i) => {
    const x = PAD + (i / (pts.length - 1)) * (W - PAD * 2);
    const y = H - PAD - ((v - min) / range) * (H - PAD * 2 - 2);
    return [x.toFixed(1), y.toFixed(1)];
  });
  const polyline = coords.map(([x, y]) => `${x},${y}`).join(' ');
  const [lx, ly] = coords[coords.length - 1];
  // Area fill path
  const areaPath = `M${coords[0][0]},${H} ` +
    coords.map(([x, y]) => `L${x},${y}`).join(' ') +
    ` L${lx},${H} Z`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sg_${color.replace('#','')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <path d="${areaPath}" fill="url(#sg_${color.replace('#','')})" />
    <polyline points="${polyline}" stroke="${color}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${lx}" cy="${ly}" r="2.5" fill="${color}" opacity="0.9"/>
  </svg>`;
}

// ─────────────────────────────────────────────────────────────
// KPI Cards
// ─────────────────────────────────────────────────────────────

function trendBadge(t) {
  if (!t) return '';
  const arrow = t.up ? '↑' : '↓';
  const cls   = t.up ? 'trend-up' : 'trend-down';
  return `<span class="trend-badge ${cls}">${arrow}&thinsp;${t.val}%</span>`;
}

const KPI_COLORS = { green:'#3fb950', amber:'#f0a328', purple:'#c397fd', blue:'#58a6ff', teal:'#2dd4bf', pink:'#f472b6' };

function trendFromSeries(series) {
  if (!Array.isArray(series) || series.length < 2) return { val: '0.0', up: true };
  const curr = series[series.length - 1];
  const prev = series[series.length - 2];
  const t = pct(curr, prev);
  return { val: t.val, up: t.up };
}

function latestOrZero(series) {
  if (!Array.isArray(series) || series.length === 0) return 0;
  return series[series.length - 1] ?? 0;
}

function getKpiPeriodData(d) {
  const s = state.settings;
  const view = state.kpiView || 'daily';

  const acceptsAgg = aggregateSeriesByView(d, view, [
    { data: d.acceptancesPerDay, aggregate: 'sum' },
  ]);
  const suggAgg = aggregateSeriesByView(d, view, [
    { data: d.suggestionsPerDay, aggregate: 'sum' },
  ]);
  const rateAgg = aggregateSeriesByView(d, view, [
    { data: d.acceptRatePerDay, aggregate: 'avg' },
  ]);
  const usersAgg = aggregateSeriesByView(d, view, [
    { data: d.activeUsersPerDay, aggregate: 'avg' },
  ]);

  const acceptedNow = latestOrZero(acceptsAgg.series[0]);
  const suggestedNow = latestOrZero(suggAgg.series[0]);
  const usersNow = latestOrZero(usersAgg.series[0]);
  const rateNow = latestOrZero(rateAgg.series[0]);

  const hoursSavedNow = (acceptedNow * s.secondsPerSuggestion) / 3600;
  const costSavedNow = hoursSavedNow * s.hourlyRate;
  const bucketDays = view === 'daily' ? 1 : (view === 'weekly' ? 7 : 30);
  const periodCostNow = d.seatsLicensed * s.costPerSeat * (bucketDays / 30);
  const roiNow = periodCostNow > 0 ? costSavedNow / periodCostNow : 0;
  const adoptionNow = d.seatsLicensed > 0 ? (usersNow / d.seatsLicensed) * 100 : 0;
  const engagementNow = adoptionNow;

  const hoursSeries = acceptsAgg.series[0].map(v => (v * s.secondsPerSuggestion) / 3600);
  const costSeries = hoursSeries.map(v => v * s.hourlyRate);
  const roiSeries = costSeries.map(v => periodCostNow > 0 ? v / periodCostNow : 0);
  const adoptionSeries = usersAgg.series[0].map(v => d.seatsLicensed > 0 ? (v / d.seatsLicensed) * 100 : 0);

  return {
    view,
    labels: acceptsAgg.labels,
    acceptedNow,
    suggestedNow,
    usersNow,
    hoursSavedNow,
    costSavedNow,
    roiNow,
    rateNow,
    adoptionNow,
    engagementNow,
    trends: {
      acceptances: trendFromSeries(acceptsAgg.series[0]),
      acceptRate: trendFromSeries(rateAgg.series[0]),
      users: trendFromSeries(usersAgg.series[0]),
      hours: trendFromSeries(hoursSeries),
      cost: trendFromSeries(costSeries),
      roi: trendFromSeries(roiSeries),
      adoption: trendFromSeries(adoptionSeries),
      engagement: trendFromSeries(adoptionSeries),
    },
    spark: {
      acceptances: acceptsAgg.series[0],
      suggestions: suggAgg.series[0],
      acceptRate: rateAgg.series[0],
      usersPct: adoptionSeries,
      hours: hoursSeries,
      cost: costSeries,
      roi: roiSeries,
    },
  };
}

function renderKPICards(d) {
  const s = state.settings;
  const k = getKpiPeriodData(d);
  const periodLabel = k.view === 'daily' ? 'today' : (k.view === 'weekly' ? 'this week' : 'this month');
  const cards = [
    {
      color: 'green', icon: '⏱', label: 'Hours Saved',
      value: fmt(k.hoursSavedNow), unit: 'hrs',
      sub: `${fmt(k.acceptedNow)} accepted suggestions ${periodLabel}`,
      trend: k.trends.hours,
      sparkData: k.spark.hours,
      formula: {
        label:  'Hours Saved Formula',
        expr:   `Accepted Suggestions\n  × Seconds Per Suggestion\n  ÷ 3,600`,
        result: `${fmt(k.acceptedNow)} × ${s.secondsPerSuggestion}s ÷ 3,600 = ${fmt(k.hoursSavedNow)} hrs`,
      },
    },
    {
      color: 'amber', icon: '💰', label: 'Cost Saved ($)',
      value: fmtCurrency(k.costSavedNow), unit: '',
      sub: `@ $${s.hourlyRate}/hr fully-loaded rate`,
      trend: k.trends.cost,
      sparkData: k.spark.cost,
      formula: {
        label:  'Cost Saved Formula',
        expr:   `Hours Saved\n  × Fully-Loaded Hourly Rate`,
        result: `${fmt(k.hoursSavedNow)} hrs × $${s.hourlyRate}/hr = ${fmtCurrency(k.costSavedNow)}`,
      },
    },
    {
      color: 'purple', icon: '📈', label: 'ROI Ratio',
      value: k.roiNow.toFixed(1) + '×', unit: '',
      sub: `period-selected ROI view (${periodLabel})`,
      trend: k.trends.roi,
      sparkData: k.spark.roi,
      formula: {
        label:  'ROI Ratio Formula',
        expr:   `Cost Saved\n  ÷ (Seats × Cost/Seat × Days ÷ 30)`,
        result: `${fmtCurrency(k.costSavedNow)} ÷ (${d.seatsLicensed} × $${s.costPerSeat} × ${k.view === 'daily' ? 1 : (k.view === 'weekly' ? 7 : 30)}/30) = ${k.roiNow.toFixed(1)}×`,
      },
    },
    {
      color: 'blue', icon: '✓', label: 'Acceptance Rate',
      value: k.rateNow.toFixed(1) + '%', unit: '',
      sub: `${fmt(k.acceptedNow)} of ${fmt(k.suggestedNow)} suggestions ${periodLabel}`,
      trend: k.trends.acceptRate,
      sparkData: k.spark.acceptRate,
      formula: {
        label:  'Acceptance Rate Formula',
        expr:   `Total Acceptances\n  ÷ Total Suggestions\n  × 100`,
        result: `${fmt(k.acceptedNow)} ÷ ${fmt(k.suggestedNow)} × 100 = ${k.rateNow.toFixed(1)}%`,
      },
    },
    {
      color: 'teal', icon: '👥', label: 'Seat Adoption',
      value: k.adoptionNow.toFixed(1) + '%', unit: '',
      sub: `${Math.round(k.usersNow)} avg active of ${d.seatsLicensed} seats ${periodLabel}`,
      trend: k.trends.adoption,
      sparkData: k.spark.usersPct,
      formula: {
        label:  'Seat Adoption Formula',
        expr:   `Active Seats This Period\n  ÷ Total Licensed Seats\n  × 100`,
        result: `${Math.round(k.usersNow)} ÷ ${d.seatsLicensed} × 100 = ${k.adoptionNow.toFixed(1)}%`,
      },
    },
    {
      color: 'pink', icon: '⚡', label: 'Engagement Score',
      value: k.engagementNow.toFixed(1) + '%', unit: '',
      sub: `Avg ${Math.round(k.usersNow)} active / ${d.seatsLicensed} seats ${periodLabel}`,
      trend: k.trends.engagement,
      sparkData: k.spark.usersPct,
      formula: {
        label:  'Engagement Score Formula',
        expr:   `Avg Daily Active Users\n  ÷ Total Licensed Seats\n  × 100`,
        result: `${Math.round(k.usersNow)} ÷ ${d.seatsLicensed} × 100 = ${k.engagementNow.toFixed(1)}%`,
      },
    },
  ];

  document.getElementById('kpi-cards').innerHTML = cards.map((c, i) => `
    <div class="kpi-card kpi-${c.color}" data-kpi-index="${i}">
      <div class="kpi-header">
        <span class="kpi-icon">${c.icon}</span>
        <span class="kpi-label">${c.label}</span>
        ${trendBadge(c.trend)}
      </div>
      <div class="kpi-value">${c.value}<span class="kpi-unit">${c.unit}</span></div>
      <div class="kpi-sparkline">${sparklineSVG(c.sparkData, KPI_COLORS[c.color])}</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>
  `).join('');

  state._kpiCards = cards;
  document.querySelectorAll('.kpi-card[data-kpi-index]').forEach(el => {
    el.addEventListener('mouseenter', onKpiMouseEnter);
    el.addEventListener('mousemove',  onKpiMouseMove);
    el.addEventListener('mouseleave', onKpiMouseLeave);
  });
}

// ─────────────────────────────────────────────────────────────
// Formula Tooltip
// ─────────────────────────────────────────────────────────────

const _tt = {
  el:     null,
  label:  null,
  expr:   null,
  result: null,
  init() {
    this.el     = document.getElementById('formula-tooltip');
    this.label  = document.getElementById('formula-tooltip-label');
    this.expr   = document.getElementById('formula-tooltip-expr');
    this.result = document.getElementById('formula-tooltip-result');
  },
};

function onKpiMouseEnter(e) {
  if (!_tt.el) _tt.init();
  const idx  = parseInt(e.currentTarget.dataset.kpiIndex, 10);
  const card = state._kpiCards[idx];
  if (!card?.formula) return;

  _tt.label.textContent  = card.formula.label;
  _tt.expr.textContent   = card.formula.expr;
  _tt.result.textContent = '= ' + card.formula.result;
  _tt.el.classList.add('visible');
  positionTooltip(e);
}

function onKpiMouseMove(e) {
  positionTooltip(e);
}

function onKpiMouseLeave() {
  if (_tt.el) _tt.el.classList.remove('visible');
}

function positionTooltip(e) {
  if (!_tt.el) return;
  const TW = _tt.el.offsetWidth  || 280;
  const TH = _tt.el.offsetHeight || 120;
  const VW = window.innerWidth;
  const VH = window.innerHeight;
  const GAP = 14;
  let x = e.clientX + GAP;
  let y = e.clientY - TH / 2;
  if (x + TW > VW - 10) x = e.clientX - TW - GAP;
  if (y < 10)           y = 10;
  if (y + TH > VH - 10) y = VH - TH - 10;
  _tt.el.style.left = x + 'px';
  _tt.el.style.top  = y + 'px';
}

// ─────────────────────────────────────────────────────────────
// Drill-Down Modal
// ─────────────────────────────────────────────────────────────

let _drillData = null; // full processed dataset, set on each render

function openDrillDown(dateLabel, index) {
  if (!_drillData) return;
  const d = _drillData;
  const s = state.settings;

  const sugg  = d.suggestionsPerDay[index]  ?? 0;
  const acc   = d.acceptancesPerDay[index]  ?? 0;
  const users = d.activeUsersPerDay[index]  ?? 0;
  const activeUsers = d.activeUsersByDay?.[index] || [];
  const rate  = sugg > 0 ? (acc / sugg * 100).toFixed(1) : '0.0';
  const hrs   = parseFloat(((acc * s.secondsPerSuggestion) / 3600).toFixed(1));
  const cost  = Math.round(hrs * s.hourlyRate);
  const linesAcc = d.linesAcceptedPerDay?.[index] ?? '—';

  const cells = [
    { label: 'Date',                value: dateLabel,          color: '',       sub: 'Selected data point' },
    { label: 'Active Users',        value: users.toLocaleString(), color: 'blue',   sub: `Click to view users (${activeUsers.length} named)`, action: 'show-active-users' },
    { label: 'Suggestions',         value: fmt(sugg),          color: '',       sub: 'total Copilot suggestions' },
    { label: 'Acceptances',         value: fmt(acc),           color: 'green',  sub: 'suggestions accepted' },
    { label: 'Acceptance Rate',     value: rate + '%',         color: rate >= 40 ? 'green' : 'amber', sub: 'accepted ÷ suggested' },
    { label: 'Hours Saved',         value: hrs + ' hrs',       color: 'green',  sub: `${acc} acc × ${s.secondsPerSuggestion}s ÷ 3600` },
    { label: 'Cost Saved',          value: fmtCurrency(cost),  color: 'amber',  sub: `${hrs} hrs × $${s.hourlyRate}/hr` },
    { label: 'Suggestions/User',    value: users > 0 ? (sugg / users).toFixed(0) : '—', color: 'purple', sub: 'avg suggestions per active user' },
  ];

  document.getElementById('drilldown-eyebrow').textContent = 'Daily Breakdown';
  document.getElementById('drilldown-title').textContent   = dateLabel;
  const usersPanel = document.getElementById('drilldown-active-users-panel');
  usersPanel.classList.remove('open');

  document.getElementById('drilldown-grid').innerHTML = cells.map(c => `
    <div class="drilldown-cell ${c.action ? 'is-clickable' : ''}" ${c.action ? `data-drill-action="${c.action}"` : ''}>
      <div class="drilldown-cell-label">${c.label}</div>
      <div class="drilldown-cell-value ${c.color ? 'color-' + c.color : ''}">${c.value}</div>
      <div class="drilldown-cell-sub">${c.sub}</div>
    </div>
  `).join('');

  const activeUsersCell = document.querySelector('[data-drill-action="show-active-users"]');
  if (activeUsersCell) {
    activeUsersCell.addEventListener('click', () => {
      renderActiveUsersList(dateLabel, activeUsers, users, d.seatsLicensed);
    });
  }

  document.getElementById('drilldown-note').textContent =
    `Click a metric for details, or click outside to close · Data from GitHub Copilot Usage API`;

  document.getElementById('drilldown-modal').classList.add('open');
}

function renderActiveUsersList(dateLabel, users, totalActiveUsers, totalSeats, opts = {}) {
  const panel = document.getElementById('drilldown-active-users-panel');
  const title = document.getElementById('drilldown-active-users-title');
  const meta = document.getElementById('drilldown-active-users-meta');
  const list = document.getElementById('drilldown-active-users-list');
  if (!panel || !title || !meta || !list) return;

  title.textContent = opts.title || `Active Users on ${dateLabel}`;
  meta.textContent = opts.meta || `${totalActiveUsers.toLocaleString()} active of ${totalSeats.toLocaleString()} licensed seats`;

  if (!Array.isArray(users) || users.length === 0) {
    list.innerHTML = '<div class="drilldown-user-empty">No user-level identities returned for this date. When connected to GitHub data, map per-day active users from the usage endpoint payload.</div>';
    panel.classList.add('open');
    return;
  }

  const maxUsersToRender = 80;
  const renderUsers = users.slice(0, maxUsersToRender);
  const hiddenCount = users.length - renderUsers.length;

  list.innerHTML = renderUsers.map(u => `
    <div class="drilldown-user-row">
      <div class="drilldown-user-main">
        <div class="drilldown-user-name">${u.displayName || u.login}</div>
        <div class="drilldown-user-login">@${u.login}</div>
      </div>
      <div class="drilldown-user-tags">
        ${u.editor ? `<span class="drilldown-user-tag">${u.editor}</span>` : ''}
        ${u.primaryLanguage ? `<span class="drilldown-user-tag">${u.primaryLanguage}</span>` : ''}
      </div>
    </div>
  `).join('') + (hiddenCount > 0
    ? `<div class="drilldown-user-more">+${hiddenCount} more users not shown in this preview</div>`
    : '');

  panel.classList.add('open');
}

function getKnownUsersAcrossPeriod(d) {
  const map = new Map();
  (d.activeUsersByDay || []).forEach((users) => {
    (users || []).forEach((u) => {
      if (!u?.login) return;
      if (!map.has(u.login)) {
        map.set(u.login, { ...u, activeDays: 0 });
      }
      map.get(u.login).activeDays += 1;
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    if (b.activeDays !== a.activeDays) return b.activeDays - a.activeDays;
    return (a.login || '').localeCompare(b.login || '');
  });
}

function getInactiveUsers(d) {
  // Users seen earlier in the window but absent from the last 7 days
  const tail = Math.min(7, (d.activeUsersByDay || []).length);
  const totalDays = (d.activeUsersByDay || []).length;
  const recentSeen = new Set();
  for (let i = totalDays - tail; i < totalDays; i++) {
    (d.activeUsersByDay[i] || []).forEach(u => { if (u?.login) recentSeen.add(u.login); });
  }
  const allUsers = getKnownUsersAcrossPeriod(d);
  return allUsers.filter(u => !recentSeen.has(u.login));
}

function openInactiveSeatsDrillDown() {
  if (!_drillData) return;
  const d = _drillData;
  const inactiveUsers = getInactiveUsers(d);

  document.getElementById('drilldown-eyebrow').textContent = 'Inactive Seat Analysis';
  document.getElementById('drilldown-title').textContent = 'Inactive / Recently Quiet Users';
  document.getElementById('drilldown-grid').innerHTML = `
    <div class="drilldown-cell">
      <div class="drilldown-cell-label">Inactive Seats (Billing)</div>
      <div class="drilldown-cell-value" style="color:var(--amber)">${d.inactiveSeats.toLocaleString()}</div>
      <div class="drilldown-cell-sub">${d.inactivePct.toFixed(0)}% of licensed total</div>
    </div>
    <div class="drilldown-cell">
      <div class="drilldown-cell-label">Recently Quiet</div>
      <div class="drilldown-cell-value" style="color:var(--amber)">${inactiveUsers.length.toLocaleString()}</div>
      <div class="drilldown-cell-sub">no activity in last 7 days</div>
    </div>
  `;
  renderActiveUsersList('Recently Quiet Users', inactiveUsers, inactiveUsers.length, d.seatsLicensed, {
    title: 'Recently Quiet Users',
    meta: `${inactiveUsers.length} users active earlier in the window but absent in the last 7 days`,
  });
  document.getElementById('drilldown-note').textContent =
    'These users had activity earlier in the current window but none in the last 7 days. Additional inactive seats may belong to users with no telemetry at all in this period.';
  document.getElementById('drilldown-modal').classList.add('open');
}

function openAdoptionUsersDrillDown(barIndex) {
  if (!_drillData) return;
  const d = _drillData;

  const knownUsers = getKnownUsersAcrossPeriod(d);
  const peakCount = Math.max(...(d.activeUsersPerDay || [0]));
  const peakIdx = (d.activeUsersPerDay || []).findIndex(v => v === peakCount);
  const peakUsers = peakIdx >= 0 ? (d.activeUsersByDay?.[peakIdx] || []) : [];
  const peakLabel = peakIdx >= 0 ? (d.datesLabels?.[peakIdx] || 'N/A') : 'N/A';

  let title = '';
  let users = [];
  let meta = '';
  let subNote = '';

  if (barIndex === 0) {
    title = 'Users Active This Period';
    users = knownUsers;
    meta = `${users.length.toLocaleString()} unique users active at least once in selected window`;
    subNote = 'Interpretation: Active This Period = users with activity in this date range.';
  } else if (barIndex === 1) {
    title = `Users at Peak Daily Active (${peakLabel})`;
    users = peakUsers;
    meta = `${users.length.toLocaleString()} users active on peak day`;
    subNote = `Peak Daily Active selected day: ${peakLabel}.`;
  } else {
    title = 'Licensed Seat Users (Known Identities)';
    users = knownUsers;
    meta = `${users.length.toLocaleString()} identifiable users from telemetry, vs ${d.seatsLicensed.toLocaleString()} licensed seats`;
    subNote = 'Live APIs may not expose all assigned seat identities without user-level seat endpoints.';
  }

  document.getElementById('drilldown-eyebrow').textContent = 'Seat Coverage Breakdown';
  document.getElementById('drilldown-title').textContent = title;
  document.getElementById('drilldown-grid').innerHTML = `
    <div class="drilldown-cell">
      <div class="drilldown-cell-label">Selected Bar</div>
      <div class="drilldown-cell-value color-blue">${barIndex === 0 ? 'Active This Period' : (barIndex === 1 ? 'Peak Daily Active' : 'Licensed Seats')}</div>
      <div class="drilldown-cell-sub">Click another bar to compare user sets</div>
    </div>
    <div class="drilldown-cell">
      <div class="drilldown-cell-label">Users Listed</div>
      <div class="drilldown-cell-value color-green">${users.length.toLocaleString()}</div>
      <div class="drilldown-cell-sub">Selected cohort identities</div>
    </div>
  `;

  renderActiveUsersList(title, users, users.length, d.seatsLicensed, { title, meta });
  document.getElementById('drilldown-note').textContent = subNote;
  document.getElementById('drilldown-modal').classList.add('open');
}

function closeDrillDown() {
  document.getElementById('drilldown-modal').classList.remove('open');
  document.getElementById('drilldown-active-users-panel').classList.remove('open');
}

function initDrillDownModal() {
  document.getElementById('drilldown-close').addEventListener('click', closeDrillDown);
  document.querySelector('.drilldown-backdrop').addEventListener('click', closeDrillDown);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrillDown();
  });
}

// ─────────────────────────────────────────────────────────────
// Chart.js Helpers
// ─────────────────────────────────────────────────────────────

function setupChartDefaults() {
  Chart.defaults.color       = '#8aabcc';
  Chart.defaults.borderColor = '#13243a';
  Chart.defaults.font.family = "'Outfit', sans-serif";
  Chart.defaults.font.size   = 11;
}

function destroyChart(id) {
  if (state.charts[id]) { state.charts[id].destroy(); delete state.charts[id]; }
}

function tickFmt(v) { return fmt(v); }

function avg(arr) {
  if (!arr || arr.length === 0) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function startOfWeekISO(dateISO) {
  const d = new Date(`${dateISO}T00:00:00`);
  const day = d.getDay();
  const diffToMonday = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMonday);
  return formatDateISO(d);
}

function startOfMonthISO(dateISO) {
  const d = new Date(`${dateISO}T00:00:00`);
  d.setDate(1);
  return formatDateISO(d);
}

function bucketLabel(bucketISO, granularity) {
  if (granularity === 'weekly') return `Week of ${formatDisplayDate(bucketISO)}`;
  if (granularity === 'monthly') {
    const d = new Date(`${bucketISO}T00:00:00`);
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  }
  return formatDisplayDate(bucketISO);
}

function getChartSeriesForView(d, chartId, defs) {
  const view = state.chartViews[chartId] || 'daily';
  return aggregateSeriesByView(d, view, defs);
}

// ─────────────────────────────────────────────────────────────
// Seat Metrics: compute rolling window aggregates
// ─────────────────────────────────────────────────────────────

function getSeatMetricsForPeriod(d, view, aggregateType = 'avg') {
  const view_ = view || 'daily';

  if (view_ === 'daily') {
    // Latest day's value
    const val = d.activeUsersPerDay[d.activeUsersPerDay.length - 1] || 0;
    return val;
  }

  const windowSize = view_ === 'weekly' ? 7 : 30; // days
  const allData = d.activeUsersPerDay;

  if (allData.length < windowSize) {
    // Not enough data, use what we have
    if (aggregateType === 'avg') return avg(allData);
    if (aggregateType === 'max') return Math.max(...allData, 0);
    return allData.reduce((s, v) => s + v, 0);
  }

  // Get the last N days
  const windowData = allData.slice(-windowSize);

  if (aggregateType === 'avg') return avg(windowData);
  if (aggregateType === 'max') return Math.max(...windowData, 0);
  return windowData.reduce((s, v) => s + v, 0); // sum
}
  function aggregateSeriesByView(d, view, defs) {
    if (view === 'daily') {
    return {
      labels: d.datesLabels,
      series: defs.map(def => def.data),
      view,
    };
  }

  const bucketMap = new Map();
  d.datesISO.forEach((dateISO, idx) => {
    const bucketISO = view === 'weekly' ? startOfWeekISO(dateISO) : startOfMonthISO(dateISO);
    if (!bucketMap.has(bucketISO)) bucketMap.set(bucketISO, []);
    bucketMap.get(bucketISO).push(idx);
  });

  const bucketKeys = Array.from(bucketMap.keys()).sort();
  const labels = bucketKeys.map(k => bucketLabel(k, view));
  const series = defs.map(def => {
    return bucketKeys.map((k) => {
      const idxs = bucketMap.get(k);
      const vals = idxs.map(i => def.data[i] ?? 0);
      if (def.aggregate === 'avg') return avg(vals);
      if (def.aggregate === 'max') return Math.max(...vals, 0);
      return vals.reduce((s, v) => s + v, 0);
    });
  });

  return { labels, series, view };
}

function pctDelta(curr, prev) {
  if (!isFinite(curr) || !isFinite(prev)) return null;
  if (prev === 0 && curr === 0) return 0;
  if (prev === 0) return null;
  return ((curr - prev) / Math.abs(prev)) * 100;
}

function windowDelta(series, windowSize) {
  if (!Array.isArray(series) || series.length < windowSize * 2) return null;
  const prevSlice = series.slice(-(windowSize * 2), -windowSize);
  const currSlice = series.slice(-windowSize);
  return pctDelta(avg(currSlice), avg(prevSlice));
}

function halfDelta(series) {
  if (!Array.isArray(series) || series.length < 8) return null;
  const half = Math.floor(series.length / 2);
  if (half < 3) return null;
  const prevSlice = series.slice(0, half);
  const currSlice = series.slice(half);
  return pctDelta(avg(currSlice), avg(prevSlice));
}

function periodDeltas(series) {
  const day = windowDelta(series, 1);
  const week = windowDelta(series, 7) ?? halfDelta(series);
  const month = windowDelta(series, 28) ?? halfDelta(series);
  return { day, week, month };
}

function describeDelta(v) {
  if (v == null || !isFinite(v)) return 'insufficient signal';
  if (Math.abs(v) < 1) return 'flat';
  return `${v > 0 ? 'up' : 'down'} ${Math.abs(v).toFixed(1)}%`;
}

function oneSentenceInsight(metricLabel, series, extra = '') {
  const delta = periodDeltas(series);
  const tail = extra ? `<span class="insight-line">${extra}</span>` : '';
  return [
    '<span class="insight-source">Generated by Copilot</span>',
    `<span class="insight-line"><span class="insight-label">Daily:</span>${metricLabel} is ${describeDelta(delta.day)} day-over-day.</span>`,
    `<span class="insight-line"><span class="insight-label">Weekly:</span>${metricLabel} is ${describeDelta(delta.week)} week-over-week.</span>`,
    `<span class="insight-line"><span class="insight-label">Monthly:</span>${metricLabel} is ${describeDelta(delta.month)} month-over-month.</span>`,
    tail,
  ].join('');
}

function renderChartInsights(d) {
  const chatShareSeries = d.chatPerDay.map((c, i) => {
    const total = c + (d.completionsPerDay[i] || 0);
    return total > 0 ? (c / total) * 100 : 0;
  });
  const topLanguage = d.languages?.[0]?.name ? d.languages[0].name : 'n/a';
  const topEditor = d.editors?.[0]?.name ? (EDITOR_LABELS[d.editors[0].name] || d.editors[0].name) : 'n/a';

  const insightMap = {
    'chart-acceptance-rate': oneSentenceInsight('Acceptance rate', d.acceptRatePerDay),
    'chart-active-users': oneSentenceInsight('Active user volume', d.activeUsersPerDay),
    'chart-suggestions': oneSentenceInsight('Suggestion volume', d.suggestionsPerDay),
    'chart-chat-completions': oneSentenceInsight('Chat share of acceptances', chatShareSeries),
    'chart-languages': oneSentenceInsight('Accepted language activity', d.acceptancesPerDay, `Top language this run is ${topLanguage}.`),
    'chart-active-seats': oneSentenceInsight('Active seats volume', d.activeUsersPerDay),
    'chart-peak-seats': oneSentenceInsight('Peak active seats', d.activeUsersPerDay),
    'chart-editors': oneSentenceInsight('IDE engagement proxy', d.activeUsersPerDay, `Top IDE this run is ${topEditor}.`),
  };

  document.querySelectorAll('[data-insight-for]').forEach((el) => {
    const key = el.getAttribute('data-insight-for');
    el.innerHTML = insightMap[key]
      || '<span class="insight-source">Generated by Copilot</span><span class="insight-line">No summary available yet for this chart.</span>';
  });
}

const GRID_COLOR  = 'rgba(19,36,58,0.8)';
const GRID_ZERO   = 'rgba(28,51,80,0.9)';

function baseScaleOpts(axis = 'y') {
  return {
    grid:  { color: GRID_COLOR, zeroLineColor: GRID_ZERO },
    ticks: axis === 'x'
      ? { maxTicksLimit: 9, maxRotation: 0, color: '#4d6b88' }
      : { callback: tickFmt, color: '#4d6b88' },
  };
}

// ─────────────────────────────────────────────────────────────
// Chart 1 — Acceptance Rate Trend
// ─────────────────────────────────────────────────────────────

function renderAcceptanceRateChart(d) {
  destroyChart('accRate');
  const ctx = document.getElementById('chart-acceptance-rate').getContext('2d');
  const viewData = getChartSeriesForView(d, 'chart-acceptance-rate', [
    { data: d.acceptRatePerDay, aggregate: 'avg' },
  ]);

  const grad = ctx.createLinearGradient(0, 0, 0, 200);
  grad.addColorStop(0,   'rgba(63,185,80,0.22)');
  grad.addColorStop(0.7, 'rgba(63,185,80,0.04)');
  grad.addColorStop(1,   'rgba(63,185,80,0)');

  const goalRate = state.settings.goalAcceptanceRate;

  state.charts.accRate = new Chart(ctx, {
    type: 'line',
    data: {
      labels: viewData.labels,
      datasets: [
        {
          label:           'Acceptance %',
          data:            viewData.series[0],
          borderColor:     '#3fb950',
          backgroundColor: grad,
          borderWidth:     2,
          pointRadius:     2.5,
          pointHoverRadius:6,
          pointBackgroundColor: '#3fb950',
          tension:         0.4,
          fill:            true,
          order:           2,
        },
        {
          label:           `Goal (${goalRate}%)`,
          data:            new Array(viewData.labels.length).fill(goalRate),
          borderColor:     'rgba(195,151,253,0.55)',
          backgroundColor: 'transparent',
          borderWidth:     1.5,
          borderDash:      [6, 4],
          pointRadius:     0,
          tension:         0,
          order:           1,
        },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true, position: 'top', align: 'end',
          labels: { boxWidth: 10, padding: 14, color: '#8aabcc', font: { size: 11 } },
        },
        tooltip: {
          backgroundColor: '#0c1829',
          borderColor:     '#1c3350',
          borderWidth:     1,
          titleColor:      '#ddeeff',
          bodyColor:       '#8aabcc',
          callbacks: { label: (c) => ` ${Number(c.parsed.y).toFixed(1)}%` },
        },
      },
      onClick: (evt, elements) => {
        if (elements.length > 0) openDrillDown(d.datesLabels[elements[0].index], elements[0].index);
      },
      onHover: (evt, elements) => {
        evt.native.target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      scales: {
        x: { ...baseScaleOpts('x') },
        y: {
          ...baseScaleOpts('y'),
          min: 0, max: 80,
          ticks: { callback: (v) => v + '%', color: '#4d6b88' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Chart 2 — Daily Active Users (Area)
// ─────────────────────────────────────────────────────────────

function renderActiveUsersChart(d) {
  destroyChart('dau');
  const ctx = document.getElementById('chart-active-users').getContext('2d');
  const viewData = getChartSeriesForView(d, 'chart-active-users', [
    { data: d.activeUsersPerDay, aggregate: 'avg' },
  ]);

  const grad = ctx.createLinearGradient(0, 0, 0, 200);
  grad.addColorStop(0,   'rgba(88,166,255,0.20)');
  grad.addColorStop(0.8, 'rgba(88,166,255,0.03)');
  grad.addColorStop(1,   'rgba(88,166,255,0)');

  const goalUsers = Math.round((state.settings.goalAdoptionPct / 100) * d.seatsLicensed);

  state.charts.dau = new Chart(ctx, {
    type: 'line',
    data: {
      labels: viewData.labels,
      datasets: [
        {
          label:           'Active Users',
          data:            viewData.series[0],
          borderColor:     '#58a6ff',
          backgroundColor: grad,
          borderWidth:     2,
          pointRadius:     2,
          pointHoverRadius:5,
          tension:         0.4,
          fill:            true,
          order:           3,
        },
        {
          label:           'Licensed Seats',
          data:            new Array(viewData.labels.length).fill(d.seatsLicensed),
          borderColor:     '#254568',
          backgroundColor: 'transparent',
          borderWidth:     1.5,
          borderDash:      [5, 4],
          pointRadius:     0,
          tension:         0,
          order:           1,
        },
        {
          label:           `Adoption Goal (${state.settings.goalAdoptionPct}%)`,
          data:            new Array(viewData.labels.length).fill(goalUsers),
          borderColor:     'rgba(45,212,191,0.5)',
          backgroundColor: 'transparent',
          borderWidth:     1.5,
          borderDash:      [6, 4],
          pointRadius:     0,
          tension:         0,
          order:           2,
        },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true, position: 'top', align: 'end',
          labels: { boxWidth: 10, padding: 14, color: '#8aabcc', font: { size: 11 } },
        },
        tooltip: {
          backgroundColor: '#0c1829', borderColor: '#1c3350', borderWidth: 1,
          titleColor: '#ddeeff', bodyColor: '#8aabcc',
        },
      },
      onClick: (evt, elements) => {
        if (elements.length > 0) openDrillDown(d.datesLabels[elements[0].index], elements[0].index);
      },
      onHover: (evt, elements) => {
        evt.native.target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      scales: {
        x: { ...baseScaleOpts('x') },
        y: {
          ...baseScaleOpts('y'),
          min: 0,
          max: Math.ceil(d.seatsLicensed * 1.08),
          ticks: { callback: tickFmt, color: '#4d6b88' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Chart 3 — Suggestions vs Acceptances (Dual Line)
// ─────────────────────────────────────────────────────────────

function renderSuggestionsChart(d) {
  destroyChart('sugg');
  const ctx = document.getElementById('chart-suggestions').getContext('2d');
  const viewData = getChartSeriesForView(d, 'chart-suggestions', [
    { data: d.suggestionsPerDay, aggregate: 'sum' },
    { data: d.acceptancesPerDay, aggregate: 'sum' },
  ]);

  const gradAmber = ctx.createLinearGradient(0, 0, 0, 240);
  gradAmber.addColorStop(0,   'rgba(240,163,40,0.14)');
  gradAmber.addColorStop(1,   'rgba(240,163,40,0)');

  const gradGreen = ctx.createLinearGradient(0, 0, 0, 240);
  gradGreen.addColorStop(0,   'rgba(63,185,80,0.14)');
  gradGreen.addColorStop(1,   'rgba(63,185,80,0)');

  state.charts.sugg = new Chart(ctx, {
    type: 'line',
    data: {
      labels: viewData.labels,
      datasets: [
        {
          label:           'Suggestions',
          data:            viewData.series[0],
          borderColor:     '#f0a328',
          backgroundColor: gradAmber,
          borderWidth:     2,
          pointRadius:     1.5,
          pointHoverRadius:5,
          tension:         0.4,
          fill:            true,
        },
        {
          label:           'Acceptances',
          data:            viewData.series[1],
          borderColor:     '#3fb950',
          backgroundColor: gradGreen,
          borderWidth:     2,
          pointRadius:     1.5,
          pointHoverRadius:5,
          tension:         0.4,
          fill:            true,
        },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true, position: 'top', align: 'end',
          labels: { boxWidth: 10, padding: 14, color: '#8aabcc', font: { size: 11 } },
        },
        tooltip: {
          backgroundColor: '#0c1829', borderColor: '#1c3350', borderWidth: 1,
          titleColor: '#ddeeff', bodyColor: '#8aabcc',
          callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y)}` },
        },
      },
      onClick: (evt, elements) => {
        if (elements.length > 0) openDrillDown(d.datesLabels[elements[0].index], elements[0].index);
      },
      onHover: (evt, elements) => {
        evt.native.target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      scales: {
        x: { ...baseScaleOpts('x') },
        y: {
          ...baseScaleOpts('y'),
          ticks: { callback: tickFmt, color: '#4d6b88' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Chart 4 — Top Languages (Horizontal Bar)
// ─────────────────────────────────────────────────────────────

const LANG_COLORS = {
  typescript:      '#3178c6',
  python:          '#4b8bbe',
  javascript:      '#e8c53a',
  go:              '#00add8',
  java:            '#b07219',
  rust:            '#dea584',
  'c#':            '#178600',
  cpp:             '#f34b7d',
  ruby:            '#cc342d',
  php:             '#4f5d95',
  kotlin:          '#a97bff',
  swift:           '#f05138',
  scala:           '#dc322f',
  other:           '#4d6b88',
};

function renderLanguagesChart(d) {
  destroyChart('langs');
  const ctx = document.getElementById('chart-languages').getContext('2d');

  const names  = d.languages.map(l => l.name);
  const values = d.languages.map(l => l.acceptances);
  const colors = names.map(n => LANG_COLORS[n] || LANG_COLORS.other);

  state.charts.langs = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: names.map(n => n.charAt(0).toUpperCase() + n.slice(1)),
      datasets: [{
        label:           'Accepted Suggestions',
        data:            values,
        backgroundColor: colors.map(c => c + 'bb'),
        borderColor:     colors,
        borderWidth:     1,
        borderRadius:    4,
        borderSkipped:   false,
      }],
    },
    options: {
      indexAxis:  'y',
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0c1829', borderColor: '#1c3350', borderWidth: 1,
          titleColor: '#ddeeff', bodyColor: '#8aabcc',
          callbacks: { label: (c) => ` ${fmt(c.parsed.x)} accepted suggestions` },
        },
      },
      scales: {
        x: {
          grid: { color: GRID_COLOR },
          ticks: { callback: tickFmt, color: '#4d6b88' },
        },
        y: { grid: { display: false }, ticks: { color: '#8aabcc' } },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Chart 5 — Editor Doughnut
// ─────────────────────────────────────────────────────────────

const EDITOR_COLORS = {
  vscode:          '#007acc',
  jetbrains:       '#fe315d',
  neovim:          '#57a143',
  vim:             '#019833',
  'visual studio': '#5c2d91',
  emacs:           '#7f5ab6',
  xcode:           '#1575f9',
  unknown:         '#4d6b88',
};

const EDITOR_LABELS = {
  vscode: 'VS Code', jetbrains: 'JetBrains', neovim: 'Neovim',
  vim: 'Vim', 'visual studio': 'Visual Studio', emacs: 'Emacs',
  xcode: 'Xcode', unknown: 'Other',
};

function renderEditorsChart(d) {
  destroyChart('editors');
  const ctx = document.getElementById('chart-editors').getContext('2d');

  const total  = d.editors.reduce((s, e) => s + e.users, 0) || 1;
  const names  = d.editors.map(e => EDITOR_LABELS[e.name] || e.name);
  const values = d.editors.map(e => e.users);
  const colors = d.editors.map(e => EDITOR_COLORS[e.name] || EDITOR_COLORS.unknown);

  state.charts.editors = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: names,
      datasets: [{
        data:            values,
        backgroundColor: colors.map(c => c + 'cc'),
        borderColor:     colors,
        borderWidth:     2,
        hoverOffset:     10,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '66%',
      plugins: {
        legend: {
          position: 'right',
          labels: {
            padding: 14, color: '#8aabcc', font: { size: 11 },
            generateLabels: (chart) => {
              return chart.data.labels.map((label, i) => ({
                text:        `${label}  ${((values[i] / total) * 100).toFixed(0)}%`,
                fillStyle:   chart.data.datasets[0].backgroundColor[i],
                strokeStyle: chart.data.datasets[0].borderColor[i],
                lineWidth:   1, index: i,
              }));
            },
          },
        },
        tooltip: {
          backgroundColor: '#0c1829', borderColor: '#1c3350', borderWidth: 1,
          titleColor: '#ddeeff', bodyColor: '#8aabcc',
          callbacks: {
            label: (c) => ` ${c.label}: ${fmt(c.parsed)} users (${((c.parsed / total) * 100).toFixed(1)}%)`,
          },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Chart 6 — Active Seats Bar
// ─────────────────────────────────────────────────────────────

function renderActiveSeatChart(d) {
  destroyChart('active-seats');
  const ctx = document.getElementById('chart-active-seats').getContext('2d');
  const view = state.chartViews['chart-active-seats'] || 'daily';

  const activeSeats = getSeatMetricsForPeriod(d, view, 'avg');

  state.charts['active-seats'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Active Seats', 'Licensed Seats'],
      datasets: [{
        label: 'Seats',
        data: [activeSeats, d.seatsLicensed],
        backgroundColor: [
          'rgba(63,185,80,0.65)',
          'rgba(37,69,104,0.50)',
        ],
        borderColor: ['#3fb950', '#254568'],
        borderWidth: 2,
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0c1829',
          borderColor: '#1c3350',
          borderWidth: 1,
          titleColor: '#ddeeff',
          bodyColor: '#8aabcc',
          callbacks: { label: (c) => ` ${c.parsed.y.toLocaleString()} seats` },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#8aabcc', font: { size: 10 } } },
        y: {
          grid: { color: GRID_COLOR },
          ticks: { callback: tickFmt, color: '#4d6b88' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Chart 7 — Peak Active Seats Bar
// ─────────────────────────────────────────────────────────────

function renderPeakSeatsChart(d) {
  destroyChart('peak-seats');
  const ctx = document.getElementById('chart-peak-seats').getContext('2d');
  const view = state.chartViews['chart-peak-seats'] || 'daily';

  const peakSeats = getSeatMetricsForPeriod(d, view, 'max');

  state.charts['peak-seats'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Peak Active Seats', 'Licensed Seats'],
      datasets: [{
        label: 'Seats',
        data: [peakSeats, d.seatsLicensed],
        backgroundColor: [
          'rgba(88,166,255,0.65)',
          'rgba(37,69,104,0.50)',
        ],
        borderColor: ['#58a6ff', '#254568'],
        borderWidth: 2,
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0c1829',
          borderColor: '#1c3350',
          borderWidth: 1,
          titleColor: '#ddeeff',
          bodyColor: '#8aabcc',
          callbacks: { label: (c) => ` ${c.parsed.y.toLocaleString()} seats` },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#8aabcc', font: { size: 10 } } },
        y: {
          grid: { color: GRID_COLOR },
          ticks: { callback: tickFmt, color: '#4d6b88' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Status Banner
// ─────────────────────────────────────────────────────────────

function setStatus(type, text) {
  const el    = document.getElementById('data-status');
  const txtEl = document.getElementById('status-text');
  el.className  = `data-status status-${type}`;
  txtEl.textContent = text;
}

// ─────────────────────────────────────────────────────────────
// Annual Savings Banner
// ─────────────────────────────────────────────────────────────

function renderAnnualBanner(d) {
  const banner = document.getElementById('annual-banner');
  const stats  = document.getElementById('annual-banner-stats');
  if (!banner || !stats) return;

  const s = state.settings;
  const costSeries  = d.acceptancesPerDay.map(v => (v * s.secondsPerSuggestion / 3600) * s.hourlyRate);
  const hoursSeries = d.acceptancesPerDay.map(v => v * s.secondsPerSuggestion / 3600);

  const items = [
    {
      label: 'Projected Annual Savings',
      value: fmtCurrency(d.annualCostSaved),
      sub:   `extrapolated from ${state.settings.dateRangeDays}-day window`,
      cls:   'highlight',
      trend: halfDelta(costSeries),
    },
    {
      label: 'Annual Hours Recovered',
      value: fmt(d.annualHoursSaved) + ' hrs',
      sub:   `≈ ${Math.round(d.annualHoursSaved / 2080)} FTE-years of capacity`,
      cls:   'highlight',
      trend: halfDelta(hoursSeries),
    },
    {
      label: 'Annual ROI Multiple',
      value: d.annualROI + '×',
      sub:   `vs. ${fmtCurrency(d.seatsLicensed * state.settings.costPerSeat * 12)}/yr seat cost`,
      cls:   'highlight-purple',
      trend: halfDelta(d.acceptRatePerDay),
    },
    {
      label: 'Annual Suggestions (proj.)',
      value: fmt(d.annualSuggestions),
      sub:   `at current ${d.overallAcceptRate}% acceptance rate`,
      cls:   '',
      trend: halfDelta(d.suggestionsPerDay),
    },
  ];

  stats.innerHTML = items.map(item => `
    <div class="ab-stat">
      <div class="ab-stat-label-row">
        <span class="ab-stat-label">${item.label}</span>
        ${item.trend != null ? trendBadge({ val: Math.abs(item.trend).toFixed(1), up: item.trend >= 0 }) : ''}
      </div>
      <div class="ab-stat-value ${item.cls}">${item.value}</div>
      <div class="ab-stat-sub">${item.sub}</div>
    </div>
  `).join('');

  banner.style.display = 'block';
}

// ─────────────────────────────────────────────────────────────
// Seat Waste Alert
// ─────────────────────────────────────────────────────────────

function renderSeatWasteAlert(d) {
  const alertEl = document.getElementById('seat-waste-alert');
  if (!alertEl) return;

  const threshold = state.settings.wasteAlertPct;
  if (d.inactivePct >= threshold) {
    document.getElementById('waste-alert-headline').textContent =
      `${d.inactiveSeats} inactive seats (${d.inactivePct.toFixed(0)}% of licensed total)`;
    document.getElementById('waste-alert-detail').innerHTML =
      `≈ ${fmtCurrency(d.wasteCostPeriod)} in unused Copilot spend this period · ` +
      `<span class="waste-see-users" onclick="openInactiveSeatsDrillDown()" role="button" tabindex="0">See inactive users →</span>`;
    alertEl.style.display = 'flex';
  } else {
    alertEl.style.display = 'none';
  }
}

// ─────────────────────────────────────────────────────────────
// Chat vs Code Completions Chart
// ─────────────────────────────────────────────────────────────

function renderChatCompletionsChart(d) {
  destroyChart('chatComp');
  const ctx = document.getElementById('chart-chat-completions').getContext('2d');
  const viewData = getChartSeriesForView(d, 'chart-chat-completions', [
    { data: d.completionsPerDay, aggregate: 'sum' },
    { data: d.chatPerDay, aggregate: 'sum' },
  ]);

  const gradChat = ctx.createLinearGradient(0, 0, 0, 240);
  gradChat.addColorStop(0,   'rgba(195,151,253,0.22)');
  gradChat.addColorStop(1,   'rgba(195,151,253,0.02)');

  const gradComp = ctx.createLinearGradient(0, 0, 0, 240);
  gradComp.addColorStop(0,   'rgba(63,185,80,0.18)');
  gradComp.addColorStop(1,   'rgba(63,185,80,0.02)');

  state.charts.chatComp = new Chart(ctx, {
    type: 'line',
    data: {
      labels: viewData.labels,
      datasets: [
        {
          label:           'Code Completions',
          data:            viewData.series[0],
          borderColor:     '#3fb950',
          backgroundColor: gradComp,
          borderWidth:     2,
          pointRadius:     1.5,
          pointHoverRadius:5,
          tension:         0.4,
          fill:            true,
          order:           2,
        },
        {
          label:           'Copilot Chat',
          data:            viewData.series[1],
          borderColor:     '#c397fd',
          backgroundColor: gradChat,
          borderWidth:     2,
          pointRadius:     1.5,
          pointHoverRadius:5,
          tension:         0.4,
          fill:            true,
          order:           1,
        },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true, position: 'top', align: 'end',
          labels: { boxWidth: 10, padding: 14, color: '#8aabcc', font: { size: 11 } },
        },
        tooltip: {
          backgroundColor: '#0c1829', borderColor: '#1c3350', borderWidth: 1,
          titleColor: '#ddeeff', bodyColor: '#8aabcc',
          callbacks: {
            label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y)}`,
            afterBody: (items) => {
              const total = items.reduce((s, i) => s + i.parsed.y, 0);
              if (total === 0) return '';
              const chatPct = ((items.find(i => i.dataset.label === 'Copilot Chat')?.parsed.y ?? 0) / total * 100).toFixed(0);
              return [``, `Chat share: ${chatPct}% of acceptances`];
            },
          },
        },
      },
      onClick: (evt, elements) => {
        if (elements.length > 0) openDrillDown(d.datesLabels[elements[0].index], elements[0].index);
      },
      onHover: (evt, elements) => {
        evt.native.target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      scales: {
        x: { ...baseScaleOpts('x') },
        y: {
          ...baseScaleOpts('y'),
          stacked: false,
          ticks: { callback: tickFmt, color: '#4d6b88' },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Export Functions
// ─────────────────────────────────────────────────────────────

function initExportMenu() {
  const toggle = document.getElementById('export-toggle');
  const menu   = document.getElementById('export-menu');
  if (!toggle || !menu) return;

  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.classList.toggle('open');
  });
  document.addEventListener('click', () => menu.classList.remove('open'));
}

function exportPDF() {
  document.getElementById('export-menu').classList.remove('open');
  // Close any open panels so they don't appear in print
  document.getElementById('settings-panel').classList.remove('open');
  document.getElementById('settings-overlay').classList.remove('active');
  setTimeout(() => window.print(), 100);
}

// ─────────────────────────────────────────────────────────────
// Settings Panel
// ─────────────────────────────────────────────────────────────

function initSettingsPanel() {
  const panel   = document.getElementById('settings-panel');
  const overlay = document.getElementById('settings-overlay');

  const openPanel = () => {
    panel.classList.add('open');
    overlay.classList.add('active');
  };
  const closePanel = () => {
    panel.classList.remove('open');
    overlay.classList.remove('active');
  };

  document.getElementById('settings-toggle').addEventListener('click', openPanel);
  document.getElementById('settings-close').addEventListener('click', closePanel);
  overlay.addEventListener('click', closePanel);

  document.getElementById('settings-apply').addEventListener('click', async () => {
    const val = (id, fallback) => parseFloat(document.getElementById(id).value) || fallback;
    state.settings = {
      hourlyRate:           val('setting-hourly-rate',      75),
      secondsPerSuggestion: val('setting-seconds',          55),
      seatsLicensed:        Math.round(val('setting-seats', 250)),
      costPerSeat:          val('setting-cost-seat',        19),
      dateRangeDays:        Math.round(val('setting-date-range', 28)),
      goalAcceptanceRate:   val('setting-goal-acceptance',  45),
      goalAdoptionPct:      val('setting-goal-adoption',    90),
      wasteAlertPct:        val('setting-waste-alert',      20),
    };
    closePanel();
    await loadAndRender();
  });
}

function syncSettingsUI() {
  const s = state.settings;
  document.getElementById('setting-hourly-rate').value    = s.hourlyRate;
  document.getElementById('setting-seconds').value        = s.secondsPerSuggestion;
  document.getElementById('setting-seats').value          = s.seatsLicensed;
  document.getElementById('setting-cost-seat').value      = s.costPerSeat;
  document.getElementById('setting-date-range').value     = s.dateRangeDays;
  document.getElementById('setting-goal-acceptance').value = s.goalAcceptanceRate;
  document.getElementById('setting-goal-adoption').value   = s.goalAdoptionPct;
  document.getElementById('setting-waste-alert').value     = s.wasteAlertPct;
}

function rerenderTimeSeriesCharts() {
  if (!_drillData) return;
  renderAcceptanceRateChart(_drillData);
  renderActiveUsersChart(_drillData);
  renderSuggestionsChart(_drillData);
  renderChatCompletionsChart(_drillData);
  renderActiveSeatChart(_drillData);
  renderPeakSeatsChart(_drillData);
  renderChartInsights(_drillData);
}

function initChartViewControls() {
  document.querySelectorAll('.chart-view-select[data-chart-view]').forEach((el) => {
    const chartId = el.getAttribute('data-chart-view');
    if (state.chartViews[chartId]) el.value = state.chartViews[chartId];
    el.addEventListener('change', (e) => {
      state.chartViews[chartId] = e.target.value;
      rerenderTimeSeriesCharts();
    });
  });
}

function initKpiViewControl() {
  const el = document.getElementById('kpi-view-select');
  if (!el) return;
  el.value = state.kpiView;
  el.addEventListener('change', (e) => {
    state.kpiView = e.target.value;
    if (_drillData) renderKPICards(_drillData);
  });
}

// ─────────────────────────────────────────────────────────────
// Main Load & Render
// ─────────────────────────────────────────────────────────────

async function loadAndRender() {
  document.getElementById('loading-overlay').style.display = 'flex';
  setStatus('loading', 'Fetching data…');

  let rawUsage = null;
  let billing  = null;
  let usageSource = null;
  let fallbackReason = '';
  state.useMock = false;

  const cfgCheck = inspectConfig();

  const config = cfgCheck.config;

  if (config) {
    try {
      setStatus('loading', `Connecting to GitHub API · ${config.org}…`);
      const result = await fetchLiveData(config, state.settings);
      rawUsage = result.usage;
      billing  = result.billing;
      usageSource = result.usageSource;

      if (!rawUsage || rawUsage.length === 0) {
        throw new Error('API returned no usage data for this date range');
      }
    } catch (err) {
      console.warn('[Dashboard] Live API failed, falling back to mock data:', err.message);
      fallbackReason = err?.message || 'Live API unavailable';
      state.useMock = await confirmMockFallback(fallbackReason);
    }
  } else {
    fallbackReason = cfgCheck.issues.join(' | ') || 'Missing or placeholder config';
    state.useMock = await confirmMockFallback(fallbackReason);
  }

  if (state.useMock) {
    const { mock, source } = await getMockData(state.settings);
    rawUsage = mock.usage;
    billing  = mock.billing;
    setStatus('mock', source === 'file'
      ? `Demo data from mock-data.json — ${fallbackReason || 'run mock generator to refresh'}`
      : `Demo runtime data — ${fallbackReason || 'configure config.js to connect live data'}`);
  } else if (!rawUsage) {
    setStatus('error', 'Live data unavailable and mock mode was declined');
    document.getElementById('loading-overlay').style.display = 'none';
    return;
  }

  const data = processData(rawUsage, billing, state.settings);

  if (!data) {
    setStatus('error', 'Failed to process data');
    document.getElementById('loading-overlay').style.display = 'none';
    return;
  }

  if (!state.useMock) {
    const sourceLabel = usageSource === 'metrics' ? 'Copilot Metrics API' : 'Copilot Usage API';
    setStatus('live', `Live · ${getConfig()?.org} · ${sourceLabel}`);
  }

  // Render all widgets
  // Store for drill-down access
  _drillData = data;

  setupChartDefaults();
  renderAnnualBanner(data);
  renderSeatWasteAlert(data);
  renderKPICards(data);
  renderAcceptanceRateChart(data);
  renderActiveUsersChart(data);
  renderSuggestionsChart(data);
  renderChatCompletionsChart(data);
  renderLanguagesChart(data);
  renderEditorsChart(data);
  renderActiveSeatChart(data);
  renderPeakSeatsChart(data);
  renderChartInsights(data);

  document.getElementById('last-updated').textContent =
    'Refreshed ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  document.getElementById('loading-overlay').style.display = 'none';
}

// ─────────────────────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  // Pull defaults from config.js if present (before settings panel init)
  const cfg = getConfig();
  if (cfg) mergeConfigSettings(cfg);

  initSettingsPanel();
  initKpiViewControl();
  initChartViewControls();
  initDrillDownModal();
  initExportMenu();
  syncSettingsUI();
  loadAndRender();
});

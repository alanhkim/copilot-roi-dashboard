#!/usr/bin/env node

'use strict';

const fs = require('fs');
const path = require('path');

const FIRST_NAMES = [
  'Ava', 'Noah', 'Mia', 'Liam', 'Emma', 'Lucas', 'Zoe', 'Ethan', 'Nora', 'Mason',
  'Ivy', 'Logan', 'Luna', 'Owen', 'Mila', 'Leo', 'Aria', 'Elijah', 'Ruby', 'James',
  'Iris', 'Henry', 'Ella', 'Wyatt', 'Alan', 'Sofia', 'Chloe', 'Daniel', 'Grace', 'Caleb',
];

const LAST_NAMES = [
  'Kim', 'Garcia', 'Nguyen', 'Patel', 'Johnson', 'Lee', 'Martinez', 'Brown', 'Singh', 'Anderson',
  'Clark', 'Hall', 'Kim', 'Lopez', 'Davis', 'Walker', 'Baker', 'Scott', 'Rivera', 'Young',
  'Allen', 'Turner', 'Wright', 'Adams', 'Hill', 'Campbell', 'Mitchell', 'Roberts', 'Carter', 'Evans',
];

const EDITORS = ['vscode', 'jetbrains', 'neovim', 'visual studio'];
const LANGUAGES = ['typescript', 'python', 'javascript', 'go', 'java', 'rust', 'c#'];

function parseArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx < 0 || idx + 1 >= process.argv.length) return fallback;
  const value = Number(process.argv[idx + 1]);
  return Number.isFinite(value) ? value : fallback;
}

function formatDateISO(d) {
  return d.toISOString().split('T')[0];
}

function buildUserPool(seats) {
  const size = Math.max(15, seats);
  const users = [];

  for (let i = 0; i < size; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const suffix = i >= 26 ? Math.floor(i / 26) + 1 : '';
    const login = `${first}.${last}${suffix}`.toLowerCase();

    users.push({
      login,
      display_name: `${first} ${last}`,
      editor: EDITORS[i % EDITORS.length],
      primary_language: LANGUAGES[i % LANGUAGES.length],
    });
  }

  return users;
}

function pickUsers(pool, count) {
  const target = Math.max(1, Math.min(count, pool.length));
  const selected = [];
  const used = new Set();

  while (selected.length < target) {
    const idx = Math.floor(Math.random() * pool.length);
    if (used.has(idx)) continue;
    used.add(idx);
    selected.push(pool[idx]);
  }

  return selected.sort((a, b) => a.login.localeCompare(b.login));
}

function generateMockData({ days, seats, costPerSeat }) {
  const usage = [];
  const userPool = buildUserPool(seats);
  const today = new Date();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dow = d.getDay();
    const isWeekend = dow === 0 || dow === 6;

    const progressFactor = 1 + ((days - i) / days) * 0.12;
    const baseUsers = isWeekend ? Math.round(seats * 0.28) : Math.round(seats * 0.76);
    const activeUsers = Math.max(1, Math.round(baseUsers + (Math.random() - 0.5) * (seats * 0.06)));
    const activeUserList = pickUsers(userPool, activeUsers);

    const suggestionsPerUser = 78 + Math.random() * 38;
    const totalSuggestions = Math.round(activeUsers * suggestionsPerUser);
    const acceptanceRate = Math.min(0.70, (0.36 + (Math.random() * 0.10)) * progressFactor);
    const totalAcceptances = Math.round(totalSuggestions * acceptanceRate);

    const linesPerSugg = 3.1 + Math.random() * 1.8;
    const chatShare = 0.20 + ((days - i) / days) * 0.18 + (Math.random() - 0.5) * 0.06;

    usage.push({
      day: formatDateISO(d),
      total_suggestions_count: totalSuggestions,
      total_acceptances_count: totalAcceptances,
      total_lines_suggested: Math.round(totalSuggestions * linesPerSugg),
      total_lines_accepted: Math.round(totalAcceptances * linesPerSugg * (0.33 + Math.random() * 0.1)),
      total_active_users: activeUsers,
      active_users: activeUserList,
      chat_acceptances: Math.round(totalAcceptances * chatShare),
      completion_acceptances: Math.round(totalAcceptances * (1 - chatShare)),
      breakdown: [
        { language: 'typescript', editor: 'vscode', suggestions_count: Math.round(totalSuggestions * 0.29), acceptances_count: Math.round(totalAcceptances * 0.31), active_users: Math.round(activeUsers * 0.48) },
        { language: 'python', editor: 'vscode', suggestions_count: Math.round(totalSuggestions * 0.22), acceptances_count: Math.round(totalAcceptances * 0.23), active_users: Math.round(activeUsers * 0.36) },
        { language: 'javascript', editor: 'vscode', suggestions_count: Math.round(totalSuggestions * 0.17), acceptances_count: Math.round(totalAcceptances * 0.16), active_users: Math.round(activeUsers * 0.28) },
        { language: 'go', editor: 'vscode', suggestions_count: Math.round(totalSuggestions * 0.12), acceptances_count: Math.round(totalAcceptances * 0.12), active_users: Math.round(activeUsers * 0.20) },
        { language: 'java', editor: 'jetbrains', suggestions_count: Math.round(totalSuggestions * 0.09), acceptances_count: Math.round(totalAcceptances * 0.09), active_users: Math.round(activeUsers * 0.15) },
        { language: 'rust', editor: 'neovim', suggestions_count: Math.round(totalSuggestions * 0.05), acceptances_count: Math.round(totalAcceptances * 0.05), active_users: Math.round(activeUsers * 0.07) },
        { language: 'c#', editor: 'jetbrains', suggestions_count: Math.round(totalSuggestions * 0.04), acceptances_count: Math.round(totalAcceptances * 0.03), active_users: Math.round(activeUsers * 0.06) },
        { language: 'other', editor: 'vscode', suggestions_count: Math.round(totalSuggestions * 0.02), acceptances_count: Math.round(totalAcceptances * 0.01), active_users: Math.round(activeUsers * 0.03) },
      ],
    });
  }

  const activeSeats = Math.round(seats * 0.81);
  const billing = {
    seat_breakdown: {
      total: seats,
      added_this_cycle: Math.round(seats * 0.05),
      pending_invitation: Math.round(seats * 0.01),
      pending_cancellation: 0,
      active_this_cycle: activeSeats,
      inactive_this_cycle: seats - activeSeats,
    },
    public_code_suggestions: 'block',
    seat_management_setting: 'assigned',
    cost_per_seat_monthly: costPerSeat,
  };

  return {
    generatedAt: new Date().toISOString(),
    source: 'mock-data.js',
    usage,
    billing,
  };
}

function main() {
  const days = Math.max(7, Math.min(90, Math.round(parseArg('--days', 28))));
  const seats = Math.max(25, Math.round(parseArg('--seats', 250)));
  const costPerSeat = Math.max(1, parseArg('--cost-per-seat', 19));

  const payload = generateMockData({ days, seats, costPerSeat });
  const outPath = path.join(process.cwd(), 'mock-data.json');
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');

  console.log(`Generated ${payload.usage.length} days of mock data at ${outPath}`);
  console.log(`Sample day: ${payload.usage[payload.usage.length - 1].day} with ${payload.usage[payload.usage.length - 1].total_active_users} active users`);
}

main();

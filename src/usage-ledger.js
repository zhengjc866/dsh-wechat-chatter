import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_TZ_OFFSET_MIN,
  getDayKey,
  formatFullClock,
  formatTimezoneLabel,
  normalizeTimezoneOffsetMin,
} from './timezone.js';

const MAX_RECORDS = 5000;

/**
 * Reference list prices in USD per 1M tokens (and per generated image for Vertex image models).
 * Aligned with dsh-vertex reference pricing + DeepSeek official API pricing.
 */
const PRICING_RULES = [
  // Vertex AI image models
  { test: (id) => id.includes('gemini-3-pro-image'), rate: { inputPerM: 2, outputPerM: 12, cacheReadPerM: 0.2, perImageUsd: 0.134 } },
  { test: (id) => id.includes('gemini-nano-banana'), rate: { inputPerM: 1.5, outputPerM: 7.5, cacheReadPerM: 0.15, perImageUsd: 0.039 } },
  { test: (id) => id.includes('gemini-3.1-flash-lite-image'), rate: { inputPerM: 0.25, outputPerM: 1.5, perImageUsd: 0.02 } },
  { test: (id) => id.includes('gemini-3.1-flash-image'), rate: { inputPerM: 1.5, outputPerM: 7.5, cacheReadPerM: 0.15, perImageUsd: 0.039 } },
  { test: (id) => id.includes('vertex-image'), rate: { inputPerM: 1.5, outputPerM: 7.5, perImageUsd: 0.039 } },

  // Vertex AI Gemini text/multimodal models
  { test: (id) => id.includes('gemini-4-carbon'), rate: { inputPerM: 2, outputPerM: 10, cacheReadPerM: 0.1 } },
  { test: (id) => id.includes('gemini-4-argon'), rate: { inputPerM: 4, outputPerM: 20 } },
  { test: (id) => id.includes('gemini-4-hydrogen'), rate: { inputPerM: 1.5, outputPerM: 7.5, cacheReadPerM: 0.075 } },
  { test: (id) => id.includes('gemini-4-neon'), rate: { inputPerM: 3, outputPerM: 15, cacheReadPerM: 0.15 } },
  { test: (id) => id.includes('gemini-3.8-flash'), rate: { inputPerM: 0.75, outputPerM: 3.75, cacheReadPerM: 0.075 } },
  { test: (id) => id.includes('gemini-3.1-pro'), rate: { inputPerM: 2, outputPerM: 12, cacheReadPerM: 0.2 } },
  { test: (id) => id.includes('gemini-3.1-flash-lite'), rate: { inputPerM: 0.25, outputPerM: 1.5 } },
  { test: (id) => id.includes('gemini-2.5-flash-lite'), rate: { inputPerM: 0.1, outputPerM: 0.4, cacheReadPerM: 0.025 } },
  { test: (id) => id.includes('gemini-2.5-flash'), rate: { inputPerM: 0.3, outputPerM: 2.5, cacheReadPerM: 0.075 } },
  { test: (id) => id.includes('gemini-2.5-pro'), rate: { inputPerM: 1.25, outputPerM: 10, cacheReadPerM: 0.3125 } },
  { test: (id) => id.includes('gemini-3-flash'), rate: { inputPerM: 0.5, outputPerM: 3, cacheReadPerM: 0.125 } },
  { test: (id) => id.includes('gemini-3-pro'), rate: { inputPerM: 2, outputPerM: 12, cacheReadPerM: 0.5 } },
  { test: (id) => id.includes('gemini-2.0-flash-lite'), rate: { inputPerM: 0.075, outputPerM: 0.3, cacheReadPerM: 0.01875 } },
  { test: (id) => id.includes('gemini-2.0-flash'), rate: { inputPerM: 0.1, outputPerM: 0.4, cacheReadPerM: 0.025 } },

  // DeepSeek official models
  { test: (id) => id.includes('deepseek-flash'), rate: { inputPerM: 0.28, outputPerM: 0.42, cacheReadPerM: 0.028 } },
  { test: (id) => id.includes('deepseek-v4-pro'), rate: { inputPerM: 0.55, outputPerM: 2.19, cacheReadPerM: 0.14 } },
  { test: (id) => id.includes('deepseek-r1') || id.includes('deepseek-reasoner'), rate: { inputPerM: 0.55, outputPerM: 2.19, cacheReadPerM: 0.14 } },
  { test: (id) => id.includes('deepseek'), rate: { inputPerM: 0.28, outputPerM: 0.42, cacheReadPerM: 0.028 } },

  // OpenAI / Claude fallbacks if user adds custom providers
  { test: (id) => id.includes('gpt-4o-mini'), rate: { inputPerM: 0.15, outputPerM: 0.6, cacheReadPerM: 0.075 } },
  { test: (id) => id.includes('gpt-4o'), rate: { inputPerM: 2.5, outputPerM: 10, cacheReadPerM: 1.25 } },
  { test: (id) => id.includes('claude-sonnet'), rate: { inputPerM: 3, outputPerM: 15, cacheReadPerM: 0.3 } },
  { test: (id) => id.includes('claude-haiku'), rate: { inputPerM: 0.8, outputPerM: 4, cacheReadPerM: 0.08 } },
];

export function resolvePricingRate(modelId = '') {
  const lower = String(modelId || '').toLowerCase();
  if (!lower) return null;
  for (const rule of PRICING_RULES) {
    if (rule.test(lower)) return rule.rate;
  }
  return null;
}

/**
 * Estimate cost in USD for one usage record (tokens + generated images).
 */
export function estimateUsageCostUsd(record = {}) {
  const kind = record.kind || 'chat';
  const model = record.model || '';
  const rate = resolvePricingRate(model);

  const imageCount = toNonNegInt(record.imageCount);
  if (kind === 'image_gen') {
    const perImg = rate?.perImageUsd ?? 0.039;
    return roundCost(imageCount * perImg);
  }
  if (kind === 'web_search') {
    return 0;
  }
  if (!rate) return 0;

  const inputTokens = toNonNegInt(record.inputTokens);
  const outputTokens = toNonNegInt(record.outputTokens);
  const cacheReadTokens = toNonNegInt(record.cacheReadTokens);
  const cacheRate = rate.cacheReadPerM ?? rate.inputPerM * 0.25;

  // Input tokens on Vertex/DeepSeek may or may not include cacheReadTokens;
  // guard against negative billable uncached input.
  const uncachedInput = Math.max(0, inputTokens - cacheReadTokens);
  const cost =
    (uncachedInput / 1e6) * rate.inputPerM +
    (cacheReadTokens / 1e6) * cacheRate +
    (outputTokens / 1e6) * rate.outputPerM;

  return roundCost(cost);
}

function roundCost(n) {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 1e6) / 1e6;
}

function toNonNegInt(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

async function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

export class UsageLedger {
  constructor(options = {}) {
    this.dataDir = options.dataDir || '';
    this.now = options.now || (() => Date.now());
    this.getUsdToCnyRate = options.getUsdToCnyRate || (() => 7.25);
    this.getTimezoneOffsetMin = options.getTimezoneOffsetMin || (() => DEFAULT_TZ_OFFSET_MIN);
    this.records = [];
    this._saveTimer = null;
    this._disposed = false;
  }

  get tzOffsetMin() {
    return normalizeTimezoneOffsetMin(this.getTimezoneOffsetMin?.(), DEFAULT_TZ_OFFSET_MIN);
  }

  get filePath() {
    return this.dataDir ? path.join(this.dataDir, 'usage.json') : '';
  }

  async init() {
    if (!this.filePath) return;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.records)) {
        this.records = parsed.records.slice(-MAX_RECORDS);
      }
    } catch {
      // No existing usage file yet
    }
  }

  dispose() {
    this._disposed = true;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
  }

  record(entry = {}) {
    const ts = typeof entry.ts === 'number' ? entry.ts : this.now();
    const inputTokens = toNonNegInt(entry.inputTokens);
    const outputTokens = toNonNegInt(entry.outputTokens);
    const cacheReadTokens = toNonNegInt(entry.cacheReadTokens);
    const cacheWriteTokens = toNonNegInt(entry.cacheWriteTokens);
    const reasoningTokens = toNonNegInt(entry.reasoningTokens);
    const totalTokens = toNonNegInt(entry.totalTokens) || inputTokens + outputTokens;
    const imageCount = toNonNegInt(entry.imageCount);
    const durationMs = toNonNegInt(entry.durationMs);

    const baseItem = {
      id: `${ts.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ts,
      day: getDayKey(ts, this.tzOffsetMin),
      kind: String(entry.kind || 'chat'), // 'chat' | 'memory' | 'vision' | 'sender_vision' | 'web_search' | 'image_gen'
      chat: String(entry.chat || '').trim(),
      provider: String(entry.provider || '').trim(),
      model: String(entry.model || '').trim(),
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      totalTokens,
      imageCount,
      durationMs,
      ok: entry.ok !== false,
      error: entry.error ? String(entry.error).slice(0, 120) : '',
    };

    const costUsd =
      typeof entry.costUsd === 'number' && Number.isFinite(entry.costUsd) && entry.costUsd >= 0
        ? roundCost(entry.costUsd)
        : estimateUsageCostUsd(baseItem);

    const item = { ...baseItem, costUsd };

    this.records.push(item);
    if (this.records.length > MAX_RECORDS) {
      this.records.splice(0, this.records.length - MAX_RECORDS);
    }
    this._scheduleSave();
    return item;
  }

  _scheduleSave() {
    if (!this.filePath || this._disposed || this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      void this.saveNow();
    }, 1000);
  }

  async saveNow() {
    if (!this.filePath) return;
    try {
      await atomicWriteJson(this.filePath, {
        version: 2,
        savedAt: this.now(),
        records: this.records.slice(-MAX_RECORDS),
      });
    } catch {
      // non-fatal
    }
  }

  async clear() {
    this.records = [];
    await this.saveNow();
    return { ok: true };
  }

  _filterByRange(range = 'today', tzOff = this.tzOffsetMin) {
    const nowTs = this.now();
    if (range === 'all') return this.records;
    if (range === 'today') {
      const todayKey = getDayKey(nowTs, tzOff);
      return this.records.filter((r) => getDayKey(r.ts, tzOff) === todayKey);
    }
    const days = range === '30d' ? 30 : 7;
    const cutoff = nowTs - days * 24 * 3600_000;
    return this.records.filter((r) => r.ts >= cutoff);
  }

  summarize(range = 'today', usdToCnyOverride = null) {
    const safeRange = ['today', '7d', '30d', 'all'].includes(range) ? range : 'today';
    const tzOff = this.tzOffsetMin;
    const fxRaw = usdToCnyOverride ?? this.getUsdToCnyRate();
    const usdToCny = Number.isFinite(Number(fxRaw)) && Number(fxRaw) > 0 ? Number(fxRaw) : 7.25;
    const items = this._filterByRange(safeRange, tzOff);

    const totals = {
      calls: 0,
      okCalls: 0,
      errorCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
      imageCount: 0,
      searchCount: 0,
      costUsd: 0,
      costCny: 0,
      avgLatencyMs: 0,
    };

    let latencySum = 0;
    let latencyCount = 0;
    const byKindMap = new Map();
    const byModelMap = new Map();
    const byChatMap = new Map();
    const byDayMap = new Map();

    const effectiveCost = (r) =>
      typeof r.costUsd === 'number' && r.costUsd > 0 ? r.costUsd : estimateUsageCostUsd(r);

    const bump = (map, key, extra, r, costUsd) => {
      let row = map.get(key);
      if (!row) {
        row = {
          ...extra,
          calls: 0,
          okCalls: 0,
          errorCalls: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          reasoningTokens: 0,
          totalTokens: 0,
          imageCount: 0,
          costUsd: 0,
          costCny: 0,
        };
        map.set(key, row);
      }
      row.calls += 1;
      if (r.ok) row.okCalls += 1;
      else row.errorCalls += 1;
      row.inputTokens += r.inputTokens;
      row.outputTokens += r.outputTokens;
      row.cacheReadTokens += r.cacheReadTokens;
      row.reasoningTokens += r.reasoningTokens;
      row.totalTokens += r.totalTokens;
      row.imageCount += r.imageCount;
      row.costUsd = roundCost(row.costUsd + costUsd);
      row.costCny = roundCost(row.costUsd * usdToCny);
    };

    for (const r of items) {
      const costUsd = effectiveCost(r);
      totals.calls += 1;
      if (r.ok) totals.okCalls += 1;
      else totals.errorCalls += 1;
      totals.inputTokens += r.inputTokens;
      totals.outputTokens += r.outputTokens;
      totals.cacheReadTokens += r.cacheReadTokens;
      totals.cacheWriteTokens += r.cacheWriteTokens;
      totals.reasoningTokens += r.reasoningTokens;
      totals.totalTokens += r.totalTokens;
      totals.imageCount += r.imageCount;
      if (r.kind === 'web_search') totals.searchCount += 1;
      totals.costUsd = roundCost(totals.costUsd + costUsd);

      if (r.durationMs > 0) {
        latencySum += r.durationMs;
        latencyCount += 1;
      }

      bump(byKindMap, r.kind, { kind: r.kind }, r, costUsd);
      const route = r.provider && r.model ? `${r.provider}/${r.model}` : r.model || r.provider || 'unknown';
      bump(byModelMap, route, { route, provider: r.provider, model: r.model }, r, costUsd);
      const chatKey = r.chat || '（未归属）';
      bump(byChatMap, chatKey, { chat: chatKey }, r, costUsd);
      bump(byDayMap, getDayKey(r.ts, tzOff), { day: getDayKey(r.ts, tzOff) }, r, costUsd);
    }

    totals.costCny = roundCost(totals.costUsd * usdToCny);
    totals.avgLatencyMs = latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0;

    const byKind = [...byKindMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens || b.calls - a.calls);
    const byModel = [...byModelMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens || b.calls - a.calls);
    const byChat = [...byChatMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens || b.calls - a.calls);
    const byDay = [...byDayMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
    const recent = items
      .slice(-30)
      .reverse()
      .map((r) => {
        const costUsd = effectiveCost(r);
        return {
          id: r.id,
          ts: r.ts,
          time: formatFullClock(r.ts, tzOff),
          kind: r.kind,
          chat: r.chat,
          route: r.provider && r.model ? `${r.provider}/${r.model}` : r.model || r.provider || '',
          inputTokens: r.inputTokens,
          outputTokens: r.outputTokens,
          cacheReadTokens: r.cacheReadTokens,
          reasoningTokens: r.reasoningTokens,
          totalTokens: r.totalTokens,
          imageCount: r.imageCount,
          costUsd,
          costCny: roundCost(costUsd * usdToCny),
          durationMs: r.durationMs,
          ok: r.ok,
          error: r.error,
        };
      });

    return {
      range: safeRange,
      timezoneLabel: formatTimezoneLabel(tzOff),
      usdToCny,
      pricingNote: '按 Vertex AI / DeepSeek 公开参考单价及单张生图参考价估算（仅供参考，以实际账单为准）。',
      totals,
      byKind,
      byModel,
      byChat,
      byDay,
      recent,
    };
  }
}

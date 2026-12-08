import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_SETTINGS,
  STYLE_PRESETS,
  FREQUENCY_PROFILES,
  normalizeSettings,
  normalizeChatProfile,
  resolveEffectiveSettings,
} from './defaults.js';
import { diffVisibleMessages, isPatMeMessage } from './wechat-client.js';
import { humanizeReply, calculateTypingDelayMs, extractSearchQuery } from './humanizer.js';
import { buildSystemPrompt, buildUserPrompt } from './prompt-builder.js';
import {
  createEmptyMemory,
  hydrateMemory,
  addMemoryFact,
  deleteMemoryFact,
  buildMemoryConsolidationPrompt,
  parseConsolidationOutput,
  applyConsolidationPatch,
} from './memory.js';
import {
  extractQuotedSender,
  detectQuotingSelf,
  rememberMember,
  matchesSessionPreview,
  applySenderAttribution,
} from './sender-attribution.js';
import {
  DEFAULT_TZ_OFFSET_MIN,
  formatClockTime,
  getDayKey,
  formatTimezoneLabel,
  isWithinActiveHours,
} from './timezone.js';

const SYSTEM_CHATS = new Set(['微信团队', '文件传输助手', '微信支付', '微信运动', '订阅号消息', '服务通知']);

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chatFileId(name) {
  return crypto.createHash('sha256').update(String(name)).digest('hex').slice(0, 16);
}

const RAW_SCENE_PREFIX_RE = /^(?:无角色|scene|raw)\s*[:：]\s*/i;

/**
 * Combine an image prompt with the persona's fixed visual appearance prompt,
 * unless explicitly bypassed via `useAppearance: false` or a `无角色:` / `scene:` prefix.
 */
export function composeImagePrompt(rawPrompt, appearancePrompt = '', useAppearance = true) {
  const cleanRaw = String(rawPrompt || '').trim();
  if (!cleanRaw) return '';
  if (RAW_SCENE_PREFIX_RE.test(cleanRaw)) {
    return cleanRaw.replace(RAW_SCENE_PREFIX_RE, '').trim();
  }
  const cleanAppearance = String(appearancePrompt || '').trim();
  if (!useAppearance || !cleanAppearance) {
    return cleanRaw;
  }
  return `Character appearance (keep consistent): ${cleanAppearance}\nScene, expression, and action: ${cleanRaw}`;
}

async function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

export class GroupChatEngine {
  constructor(options = {}) {
    this.dataDir = options.dataDir || '';
    this.initialSettings = options.initialSettings || {};
    this.wechat = options.wechat;
    this.callLlm = options.callLlm;
    this.generateImage = options.generateImage || null;
    this.isImageGenAvailable = options.isImageGenAvailable || (() => Boolean(this.generateImage));
    this.describeImage = options.describeImage || null;
    this.identifySenders = options.identifySenders || null;
    this.webSearch = options.webSearch || null;
    this.isWebSearchAvailable = options.isWebSearchAvailable || (() => Boolean(this.webSearch));
    this.getUsageSummary = options.getUsageSummary || null;
    this.isVisionAvailable = options.isVisionAvailable || (() => Boolean(this.wechat?.captureWindowScreenshot));
    this.listProvidersAndModels =
      options.listProvidersAndModels || (async () => ({ providers: [], defaultSelection: null }));
    this.now = options.now || (() => Date.now());
    this.rng = options.rng || (() => Math.random());
    this.sleep = options.sleep || defaultSleep;
    this.logger = options.logger || { info() {}, warn() {}, error() {} };

    this.settings = normalizeSettings(this.initialSettings, DEFAULT_SETTINGS);
    this.groups = new Map(); // exactChatName -> isolated per-chat runtime state (group OR private)
    this.logs = [];
    this.imageGenDayKey = '';
    this.imageGenTodayCount = 0;
    this.webSearchDayKey = '';
    this.webSearchTodayCount = 0;
    this.lastSnapshot = null;
    this.lastPollAt = 0;
    this.lastError = null;
    this.sessionPreviewCache = new Map();
    this.pendingUnreadSessions = new Set();
    this.disposed = false;

    this._pollTimer = null;
    this._polling = false;
    this._sendChain = Promise.resolve();
    this._saveTimer = null;
    this._dirtyChats = new Set();
    this._proactiveTimer = null;
    this._logCounter = 0;
  }

  get settingsPath() {
    return this.dataDir ? path.join(this.dataDir, 'settings.json') : '';
  }

  get statePath() {
    return this.dataDir ? path.join(this.dataDir, 'state.json') : '';
  }

  get chatsDir() {
    return this.dataDir ? path.join(this.dataDir, 'chats') : '';
  }

  _chatFilePath(chatName) {
    if (!this.chatsDir) return '';
    return path.join(this.chatsDir, `${chatFileId(chatName)}.json`);
  }

  async init() {
    if (this.settingsPath) {
      try {
        const raw = await fs.readFile(this.settingsPath, 'utf8');
        const saved = JSON.parse(raw);
        this.settings = normalizeSettings({ ...this.initialSettings, ...saved }, DEFAULT_SETTINGS);
      } catch {
        // First run
      }
    }

    // Load global logs and migrate any legacy combined state.json chat entries
    if (this.statePath) {
      try {
        const raw = await fs.readFile(this.statePath, 'utf8');
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          if (saved.groups && typeof saved.groups === 'object') {
            for (const [name, g] of Object.entries(saved.groups)) {
              this.groups.set(name, this._hydrateChatState(name, g));
            }
          }
          if (Array.isArray(saved.logs)) {
            const tzOff = this.tzOffsetMin;
            this.logs = saved.logs.slice(0, 120).map((entry) =>
              entry && typeof entry.ts === 'number'
                ? { ...entry, time: formatClockTime(entry.ts, tzOff) }
                : entry
            );
          }
        }
      } catch {
        // Ignore missing/corrupt legacy state
      }
    }

    // Load isolated per-chat JSON files (takes precedence over legacy state.json)
    if (this.chatsDir) {
      try {
        const entries = await fs.readdir(this.chatsDir);
        for (const file of entries) {
          if (!file.endsWith('.json')) continue;
          try {
            const raw = await fs.readFile(path.join(this.chatsDir, file), 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.name === 'string' && parsed.name.trim()) {
              const chat = this._hydrateChatState(parsed.name, parsed);
              const eff = this.getEffectiveSettings(parsed.name, chat.kind);
              for (const m of chat.context) {
                if (m?.fromSelf && m.text) {
                  this._recordSelfIdentityAndText(chat, { text: m.text });
                }
              }
              for (const m of chat.context) {
                if (!m?.fromSelf && m?.text) {
                  this._checkQuotingSelf(chat, eff, m.text);
                }
              }
              this.groups.set(parsed.name, chat);
            }
          } catch {
            // Skip malformed chat file
          }
        }
      } catch {
        // chats/ directory not created yet
      }
    }

    if (this.settings.enabled) {
      this._startTimers();
    }
  }

  dispose() {
    this.disposed = true;
    this._stopTimers();
    for (const g of this.groups.values()) {
      if (g.batchTimer) {
        clearTimeout(g.batchTimer);
        g.batchTimer = null;
      }
    }
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
  }

  _hydrateChatState(name, saved = {}) {
    const profileKind = this.settings.chatProfiles?.[name]?.kind;
    const kind =
      saved.kind === 'private' || saved.kind === 'group'
        ? saved.kind
        : profileKind || 'group';

    return {
      name,
      kind, // 'group' | 'private'
      seeded: false, // Re-seed visible baseline on boot
      visibleBaseline: [],
      context: Array.isArray(saved.context) ? saved.context.slice(-40) : [],
      recentSelfSent: Array.isArray(saved.recentSelfSent) ? saved.recentSelfSent.slice(-20) : [],
      selfSentArchive: Array.isArray(saved.selfSentArchive) ? saved.selfSentArchive.slice(-80) : [],
      selfNames: Array.isArray(saved.selfNames) ? saved.selfNames.slice(0, 12) : [],
      knownMembers: Array.isArray(saved.knownMembers) ? saved.knownMembers.slice(0, 36) : [],
      memory: hydrateMemory(saved.memory),
      energy: typeof saved.energy === 'number' ? Math.min(1, Math.max(0, saved.energy)) : 1.0,
      energyUpdatedAt: typeof saved.energyUpdatedAt === 'number' ? saved.energyUpdatedAt : this.now(),
      skippedStreak: 0,
      lastBotReplyAt: typeof saved.lastBotReplyAt === 'number' ? saved.lastBotReplyAt : 0,
      lastMessageAt: typeof saved.lastMessageAt === 'number' ? saved.lastMessageAt : 0,
      consecutiveBotReplies: 0,
      hourlyReplyTimestamps: Array.isArray(saved.hourlyReplyTimestamps) ? saved.hourlyReplyTimestamps : [],
      proactiveDayKey: typeof saved.proactiveDayKey === 'string' ? saved.proactiveDayKey : '',
      proactiveTodayCount: typeof saved.proactiveTodayCount === 'number' ? saved.proactiveTodayCount : 0,
      lastProactiveAt: typeof saved.lastProactiveAt === 'number' ? saved.lastProactiveAt : 0,
      totalObserved: typeof saved.totalObserved === 'number' ? saved.totalObserved : 0,
      totalReplied: typeof saved.totalReplied === 'number' ? saved.totalReplied : 0,
      totalSkipped: typeof saved.totalSkipped === 'number' ? saved.totalSkipped : 0,
      pendingBatch: [],
      batchFirstAt: 0,
      batchTimer: null,
      inFlight: false,
      consolidating: false,
    };
  }

  getOrCreateGroup(name, detectedKind = null) {
    let g = this.groups.get(name);
    const profileKind = this.settings.chatProfiles?.[name]?.kind;
    const resolvedKind = profileKind || detectedKind || g?.kind || 'group';
    if (!g) {
      g = this._hydrateChatState(name, { kind: resolvedKind });
      this.groups.set(name, g);
    } else if (profileKind) {
      g.kind = profileKind;
    } else if (detectedKind) {
      g.kind = detectedKind;
    }
    return g;
  }

  getEffectiveSettings(chatName, detectedKind = 'group') {
    const profile = this.settings.chatProfiles?.[chatName] || null;
    return resolveEffectiveSettings(this.settings, profile, detectedKind);
  }

  _updateEnergy(chat, effSettings, nowTs = this.now()) {
    if (!effSettings.energyEnabled) {
      chat.energy = 1.0;
      chat.energyUpdatedAt = nowTs;
      return chat.energy;
    }
    const elapsedMin = Math.max(0, (nowTs - chat.energyUpdatedAt) / 60000);
    if (elapsedMin > 0) {
      chat.energy = Math.min(1.0, chat.energy + elapsedMin * effSettings.energyRecoverPerMin);
      chat.energyUpdatedAt = nowTs;
    }
    return chat.energy;
  }

  get tzOffsetMin() {
    return typeof this.settings?.timezoneOffsetMin === 'number'
      ? this.settings.timezoneOffsetMin
      : DEFAULT_TZ_OFFSET_MIN;
  }

  _log(kind, chatName, summary, details = {}) {
    const ts = this.now();
    const entry = {
      id: `${ts}-${++this._logCounter}`,
      ts,
      time: formatClockTime(ts, this.tzOffsetMin),
      kind,
      group: chatName || '',
      summary,
      details,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 120) {
      this.logs.length = 120;
    }
    this._scheduleSaveState(chatName || null);
    return entry;
  }

  _scheduleSaveState(chatName = null) {
    if (chatName) this._dirtyChats.add(chatName);
    if (!this.dataDir || this.disposed) return;
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      void this.saveStateNow();
    }, 1000);
  }

  _serializeChat(g) {
    return {
      version: 2,
      name: g.name,
      kind: g.kind,
      context: g.context.slice(-40),
      recentSelfSent: g.recentSelfSent.slice(-20),
      selfSentArchive: (g.selfSentArchive || []).slice(-80),
      selfNames: (g.selfNames || []).slice(0, 12),
      knownMembers: (g.knownMembers || []).slice(0, 36),
      memory: {
        summary: g.memory.summary,
        facts: g.memory.facts.slice(-30),
        pendingSinceSummary: g.memory.pendingSinceSummary,
        lastConsolidatedAt: g.memory.lastConsolidatedAt,
      },
      energy: Number(g.energy.toFixed(3)),
      energyUpdatedAt: g.energyUpdatedAt,
      lastBotReplyAt: g.lastBotReplyAt,
      lastMessageAt: g.lastMessageAt,
      hourlyReplyTimestamps: g.hourlyReplyTimestamps.slice(-100),
      proactiveDayKey: g.proactiveDayKey,
      proactiveTodayCount: g.proactiveTodayCount,
      lastProactiveAt: g.lastProactiveAt,
      totalObserved: g.totalObserved,
      totalReplied: g.totalReplied,
      totalSkipped: g.totalSkipped,
    };
  }

  async saveChatNow(chatName) {
    const filePath = this._chatFilePath(chatName);
    const g = this.groups.get(chatName);
    if (!filePath || !g) return;
    try {
      await atomicWriteJson(filePath, this._serializeChat(g));
    } catch (err) {
      this.logger.warn?.(`Failed to save chat state for ${chatName}:`, err?.message);
    }
  }

  async saveStateNow() {
    if (!this.dataDir) return;
    const toSave = this._dirtyChats.size > 0 ? [...this._dirtyChats] : [...this.groups.keys()];
    this._dirtyChats.clear();
    for (const chatName of toSave) {
      await this.saveChatNow(chatName);
    }
    if (this.statePath) {
      try {
        await atomicWriteJson(this.statePath, {
          version: 2,
          savedAt: this.now(),
          logs: this.logs.slice(0, 120),
        });
      } catch (err) {
        this.logger.warn?.('Failed to save wechat-chatter logs:', err?.message);
      }
    }
  }

  async saveSettingsNow() {
    if (!this.settingsPath) return;
    await atomicWriteJson(this.settingsPath, this.settings);
  }

  async updateSettings(patch = {}) {
    const prevEnabled = this.settings.enabled;
    const prevPollMs = this.settings.pollIntervalMs;

    const nextRaw = { ...this.settings, ...patch };
    // If legacy `groups` array was explicitly passed without `chatProfiles`, sync removals/additions cleanly
    if (Array.isArray(patch.groups) && !patch.chatProfiles) {
      const nextProfiles = { ...(this.settings.chatProfiles || {}) };
      const groupSet = new Set(patch.groups.map((s) => String(s).trim()).filter(Boolean));
      for (const [k, v] of Object.entries(nextProfiles)) {
        if (v.kind === 'group' && !groupSet.has(k)) {
          delete nextProfiles[k];
        }
      }
      for (const name of groupSet) {
        if (!nextProfiles[name]) {
          nextProfiles[name] = normalizeChatProfile(name, { kind: 'group', enabled: true });
        }
      }
      nextRaw.chatProfiles = nextProfiles;
    }

    if (
      patch.preset &&
      patch.preset !== this.settings.preset &&
      STYLE_PRESETS[patch.preset] &&
      patch.preset !== 'custom' &&
      patch.applyPresetDefaults !== false
    ) {
      const p = STYLE_PRESETS[patch.preset];
      if (patch.persona === undefined) nextRaw.persona = p.persona;
      if (patch.styleRules === undefined) nextRaw.styleRules = p.styleRules;
      if (patch.slangWords === undefined) nextRaw.slangWords = [...p.slangWords];
      if (patch.appearancePrompt === undefined) nextRaw.appearancePrompt = p.appearancePrompt || '';
      if (patch.maxReplyChars === undefined) nextRaw.maxReplyChars = p.maxReplyChars;
      if (patch.maxBubbles === undefined) nextRaw.maxBubbles = p.maxBubbles;
      if (patch.baseReplyProb === undefined) nextRaw.baseReplyProb = p.baseReplyProb;
      if (patch.probStep === undefined) nextRaw.probStep = p.probStep;
      if (patch.probMax === undefined) nextRaw.probMax = p.probMax;
      if (patch.repeatProb === undefined) nextRaw.repeatProb = p.repeatProb;
    }

    this.settings = normalizeSettings(nextRaw, DEFAULT_SETTINGS);
    // Keep stored log timestamps formatted in the configured timezone
    const tzOff = this.tzOffsetMin;
    this.logs = this.logs.map((entry) =>
      entry && typeof entry.ts === 'number'
        ? { ...entry, time: formatClockTime(entry.ts, tzOff) }
        : entry
    );
    await this.saveSettingsNow();

    if (this.settings.enabled && (!prevEnabled || prevPollMs !== this.settings.pollIntervalMs)) {
      this._startTimers();
      this._log(
        'system',
        '',
        this.settings.dryRun ? '已启动微信自动聊天（演练模式：只生成不发送）' : '已启动微信自动聊天（真实发送模式）'
      );
      void this.pollOnce();
    } else if (!this.settings.enabled && prevEnabled) {
      this._stopTimers();
      this._log('system', '', '已暂停微信自动聊天轮询');
    }

    return this.settings;
  }

  /**
   * Create or update a per-chat (group or private) isolated profile.
   */
  async upsertChatProfile(name, patch = {}) {
    const cleanName = String(name || patch?.name || '').trim();
    if (!cleanName) throw new Error('会话名称不能为空');

    const existing = this.settings.chatProfiles?.[cleanName] || null;
    const inferredKind =
      patch.kind ||
      existing?.kind ||
      this.groups.get(cleanName)?.kind ||
      this.lastSnapshot?.parsed?.sessions?.find((s) => s.name === cleanName)?.inferredKind ||
      'group';

    const merged = {
      ...(existing || {}),
      ...patch,
      name: cleanName,
      kind: inferredKind,
    };

    const normalized = normalizeChatProfile(cleanName, merged);
    const nextProfiles = {
      ...(this.settings.chatProfiles || {}),
      [cleanName]: normalized,
    };

    this.settings = normalizeSettings({ ...this.settings, chatProfiles: nextProfiles }, DEFAULT_SETTINGS);
    // Sync runtime kind
    const runtimeChat = this.getOrCreateGroup(cleanName, normalized.kind);
    runtimeChat.kind = normalized.kind;
    await this.saveSettingsNow();
    await this.saveChatNow(cleanName);

    return normalized;
  }

  async deleteChatProfile(name, options = {}) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return false;

    const nextProfiles = { ...(this.settings.chatProfiles || {}) };
    const existedInProfiles = Boolean(nextProfiles[cleanName]);
    delete nextProfiles[cleanName];
    const nextGroups = (this.settings.groups || []).filter((g) => g !== cleanName);

    this.settings = normalizeSettings(
      { ...this.settings, chatProfiles: nextProfiles, groups: nextGroups },
      DEFAULT_SETTINGS
    );
    await this.saveSettingsNow();

    const runtimeChat = this.groups.get(cleanName);
    const hasNoSavedMemory =
      !runtimeChat ||
      ((runtimeChat.memory?.facts?.length || 0) === 0 && !runtimeChat.memory?.summary);
    const shouldPurge = Boolean(options.purgeData) || (!existedInProfiles && Boolean(runtimeChat)) || hasNoSavedMemory;

    let existedInRuntime = false;
    if (shouldPurge) {
      if (runtimeChat) {
        existedInRuntime = true;
        if (runtimeChat.batchTimer) {
          clearTimeout(runtimeChat.batchTimer);
          runtimeChat.batchTimer = null;
        }
        this.groups.delete(cleanName);
      }
      this._dirtyChats.delete(cleanName);
      const filePath = this._chatFilePath(cleanName);
      if (filePath) {
        try {
          await fs.unlink(filePath);
          existedInRuntime = true;
        } catch {
          // File may not exist
        }
      }
      await this.saveStateNow();
    }

    return existedInProfiles || existedInRuntime;
  }

  /**
   * Per-chat isolated memory operations.
   */
  getChatMemory(chatName) {
    const cleanName = String(chatName || '').trim();
    if (!cleanName) throw new Error('未指定会话名称');
    const g = this.getOrCreateGroup(cleanName);
    return {
      name: g.name,
      kind: g.kind,
      summary: g.memory.summary,
      facts: g.memory.facts.map((f) => ({ ...f })),
      pendingSinceSummary: g.memory.pendingSinceSummary,
      lastConsolidatedAt: g.memory.lastConsolidatedAt,
    };
  }

  async addChatMemoryFact(chatName, text, options = {}) {
    const cleanName = String(chatName || '').trim();
    if (!cleanName) throw new Error('未指定会话名称');
    const g = this.getOrCreateGroup(cleanName);
    const fact = addMemoryFact(g.memory, text, {
      now: this.now(),
      maxFacts: this.settings.memoryMaxFacts,
      pinned: options.pinned !== false,
      category: options.category || 'manual',
    });
    if (!fact) throw new Error('记忆内容不能为空');
    await this.saveChatNow(cleanName);
    this._log('system', cleanName, `手动添加记忆：${fact.text}`);
    return this.getChatMemory(cleanName);
  }

  async deleteChatMemoryFact(chatName, factId) {
    const cleanName = String(chatName || '').trim();
    if (!cleanName) throw new Error('未指定会话名称');
    const g = this.getOrCreateGroup(cleanName);
    const removed = deleteMemoryFact(g.memory, factId);
    if (removed) await this.saveChatNow(cleanName);
    return { removed, memory: this.getChatMemory(cleanName) };
  }

  async clearChatMemory(chatName, options = {}) {
    const cleanName = String(chatName || '').trim();
    if (!cleanName) throw new Error('未指定会话名称');
    const g = this.getOrCreateGroup(cleanName);
    g.memory = createEmptyMemory();
    if (options.clearContext) {
      g.context = [];
    }
    await this.saveChatNow(cleanName);
    this._log('system', cleanName, options.clearContext ? '已清空该会话记忆与上下文' : '已清空该会话长期记忆');
    return this.getChatMemory(cleanName);
  }

  async consolidateMemory(chatName, options = {}) {
    const cleanName = String(chatName || '').trim();
    if (!cleanName) throw new Error('未指定会话名称');
    const g = this.getOrCreateGroup(cleanName);
    const eff = this.getEffectiveSettings(cleanName, g.kind);

    if (!options.force && !eff.memoryEnabled) {
      return { skipped: true, reason: 'memory-disabled', memory: this.getChatMemory(cleanName) };
    }
    if (g.consolidating) {
      return { skipped: true, reason: 'already-running', memory: this.getChatMemory(cleanName) };
    }
    if (g.context.length < 3) {
      return { skipped: true, reason: 'not-enough-context', memory: this.getChatMemory(cleanName) };
    }

    g.consolidating = true;
    try {
      const { system, user } = buildMemoryConsolidationPrompt({
        chatName: cleanName,
        kind: g.kind,
        memory: g.memory,
        recentMessages: g.context,
      });

      const raw = await this.callLlm({
        provider: eff.provider || undefined,
        model: eff.model || undefined,
        purpose: 'memory',
        chatName: cleanName,
        system,
        user,
        temperature: 0.3,
        maxTokens: Math.max(512, eff.maxTokens || 1024),
      });

      const patch = parseConsolidationOutput(raw);
      if (!patch) {
        return { skipped: true, reason: 'invalid-json', raw, memory: this.getChatMemory(cleanName) };
      }

      const applied = applyConsolidationPatch(g.memory, patch, {
        now: this.now(),
        maxFacts: this.settings.memoryMaxFacts,
      });
      await this.saveChatNow(cleanName);

      if (applied.added > 0 || applied.removed > 0 || applied.summaryUpdated) {
        this._log(
          'system',
          cleanName,
          `记忆已整理（+${applied.added} / -${applied.removed}${applied.summaryUpdated ? '，已更新摘要' : ''}）`
        );
      }
      return { skipped: false, applied, memory: this.getChatMemory(cleanName) };
    } catch (err) {
      this._log('error', cleanName, `记忆整理失败：${err?.message || String(err)}`);
      throw err;
    } finally {
      g.consolidating = false;
    }
  }

  _startTimers() {
    this._stopTimers();
    if (this.disposed) return;
    this._pollTimer = setInterval(() => {
      void this.pollOnce();
    }, this.settings.pollIntervalMs);
    this._proactiveTimer = setInterval(() => {
      void this.checkProactive();
    }, 60_000);
  }

  _stopTimers() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    if (this._proactiveTimer) {
      clearInterval(this._proactiveTimer);
      this._proactiveTimer = null;
    }
  }

  /**
   * Determine whether a chat (group or private) should be monitored.
   * Group whitelists and private-chat whitelists are evaluated independently so
   * selecting a group chat never disables private chat monitoring (and vice versa).
   */
  isTargetGroup(chatInfo) {
    if (!chatInfo || !chatInfo.name) return false;
    const profiles = this.settings.chatProfiles || {};
    const explicit = profiles[chatInfo.name];
    if (explicit) {
      return explicit.enabled !== false;
    }

    if (SYSTEM_CHATS.has(chatInfo.name)) return false;

    const allProfiles = Object.values(profiles);
    if (chatInfo.isGroup) {
      const hasGroupProfiles = allProfiles.some((p) => p.kind === 'group');
      if (hasGroupProfiles) return false;
      return Boolean(this.settings.watchCurrentGroupWhenEmpty);
    }

    const hasPrivateProfiles = allProfiles.some((p) => p.kind === 'private');
    if (hasPrivateProfiles) return false;
    return Boolean(this.settings.watchCurrentPrivateWhenEmpty);
  }

  _isPreviewFromSelf(chatName, lastPreview, nowTs = this.now()) {
    const clean = String(lastPreview || '').trim();
    if (!clean) return false;
    const chat = this.groups.get(chatName);
    if (!chat) return false;

    const cutoff = nowTs - 10 * 60_000;
    const recentSelf = (chat.recentSelfSent || []).filter((i) => i.ts >= cutoff).map((i) => i.text);
    const lastCtxSelf = [...(chat.context || [])]
      .reverse()
      .find((m) => m?.fromSelf && typeof m.text === 'string')?.text;

    const candidates = new Set(recentSelf);
    if (lastCtxSelf) candidates.add(lastCtxSelf.trim());

    const previewPrefix = clean.replace(/(?:\.\.\.|…)+$/, '').trim();
    for (const s of candidates) {
      if (!s) continue;
      if (s === clean) return true;
      if (previewPrefix.length >= 2 && s.startsWith(previewPrefix)) return true;
    }
    return false;
  }

  _scanBackgroundSessions(parsed, activeName) {
    const profiles = this.settings.chatProfiles || {};
    const sessions = Array.isArray(parsed?.sessions) ? parsed.sessions : [];
    const nowTs = this.now();

    for (const s of sessions) {
      if (!s || !s.name) continue;
      const sig = `${s.timeText || ''}\n${s.rawPreview || ''}`;
      const prev = this.sessionPreviewCache.get(s.name);
      this.sessionPreviewCache.set(s.name, {
        sig,
        unreadCount: s.unreadCount || 0,
        mentionedMe: Boolean(s.mentionedMe),
        pattedMe: Boolean(s.pattedMe),
      });

      if (s.name === activeName) {
        this.pendingUnreadSessions.delete(s.name);
        continue;
      }

      const prof = profiles[s.name];
      if (!prof || prof.enabled === false) continue;

      const hasBadge = Boolean(s.mentionedMe || s.pattedMe || (s.unreadCount || 0) > 0);
      const previewChanged = Boolean(prev && prev.sig !== sig);
      if (hasBadge) {
        this.pendingUnreadSessions.add(s.name);
      } else if (previewChanged && !this._isPreviewFromSelf(s.name, s.lastPreview, nowTs)) {
        // Unmuted DMs/groups in WeChat Linux don't put "[1条]" in accessibility text;
        // detect new incoming messages directly from preview/timestamp change!
        this.pendingUnreadSessions.add(s.name);
      }
    }
  }

  _pickNextSwitchCandidate(parsed, activeName) {
    if (this.pendingUnreadSessions.size === 0) return null;
    const profiles = this.settings.chatProfiles || {};
    const sessions = Array.isArray(parsed?.sessions) ? parsed.sessions : [];

    const candidates = sessions.filter((s) => {
      if (!s || !s.name || s.name === activeName) return false;
      if (!this.pendingUnreadSessions.has(s.name)) return false;
      const prof = profiles[s.name];
      return Boolean(prof && prof.enabled !== false);
    });
    if (candidates.length === 0) return null;

    // Priority: @mention / pat > private DM > unread group > other
    candidates.sort((a, b) => {
      const score = (s) => {
        if (s.mentionedMe || s.pattedMe) return 400;
        const kind = profiles[s.name]?.kind || s.inferredKind || 'group';
        if (kind === 'private') return 300;
        if ((s.unreadCount || 0) > 0) return 200;
        return 100;
      };
      return score(b) - score(a);
    });
    return candidates[0];
  }

  _ingestSwitchedSnapshot(activeChat, visibleMessages, triggerSession = null) {
    if (!activeChat || !activeChat.name) return;
    this.pendingUnreadSessions.delete(activeChat.name);

    const chat = this.groups.get(activeChat.name);
    if (chat?.seeded) {
      this._ingestActiveSnapshot(activeChat, visibleMessages);
      return;
    }

    // First time opening this background chat in this runtime: seed earlier history and
    // deliver the newly arrived tail message(s) so switching to an unseeded DM doesn't swallow it!
    const chatName = activeChat.name;
    const detectedKind = activeChat.isGroup ? 'group' : 'private';
    const targetChat = this.getOrCreateGroup(chatName, detectedKind);
    const eff = this.getEffectiveSettings(chatName, targetChat.kind);
    const nowTs = this.now();
    const msgs = Array.isArray(visibleMessages) ? visibleMessages : [];

    targetChat.seeded = true;
    targetChat.visibleBaseline = msgs.map((m) => m.text);

    if (msgs.length === 0) {
      this._scheduleSaveState(chatName);
      return;
    }

    // Determine where the new message tail begins by matching triggerSession.lastPreview or taking the last 1 item
    let tailStartIdx = msgs.length - 1;
    if (triggerSession?.unreadCount > 1 && triggerSession.unreadCount < msgs.length) {
      tailStartIdx = Math.max(0, msgs.length - Math.min(triggerSession.unreadCount, 5));
    } else if (triggerSession?.lastPreview) {
      for (let idx = msgs.length - 1; idx >= Math.max(0, msgs.length - 4); idx--) {
        if (matchesSessionPreview(msgs[idx].text, msgs[idx].isMedia, triggerSession.lastPreview)) {
          tailStartIdx = idx;
          break;
        }
      }
    }

    const historyPart = msgs.slice(Math.max(0, msgs.length - eff.contextMessages), tailStartIdx);
    const newPart = msgs.slice(tailStartIdx);

    if (targetChat.context.length === 0) {
      for (const msg of historyPart) {
        targetChat.context.push({
          ts: nowTs,
          timeLabel: msg.timeLabel || formatClockTime(nowTs, this.tzOffsetMin),
          sender: targetChat.kind === 'private' ? chatName : '',
          text: msg.text,
          isMedia: msg.isMedia,
          hasVisualMedia: Boolean(msg.hasVisualMedia || msg.isMedia || msg.hasQuotedImage),
          fromSelf: false,
        });
      }
    }

    const externalIncoming = [];
    for (let i = 0; i < newPart.length; i++) {
      const msg = newPart[i];
      const fromSelf = this._isSelfSentText(targetChat, msg.text, nowTs);
      const quoteCheck = !fromSelf ? this._checkQuotingSelf(targetChat, eff, msg.text) : { isQuotingSelf: false };
      let sender = targetChat.kind === 'private' && !fromSelf ? chatName : '';
      if (!fromSelf && targetChat.kind === 'group' && i === newPart.length - 1 && activeChat.lastSender) {
        if (matchesSessionPreview(msg.text, msg.isMedia, activeChat.lastPreview)) {
          sender = activeChat.lastSender;
        }
      }
      const item = {
        ts: nowTs,
        timeLabel: msg.timeLabel || formatClockTime(nowTs, this.tzOffsetMin),
        sender,
        text: msg.text,
        isMedia: msg.isMedia,
        hasVisualMedia: Boolean(msg.hasVisualMedia || msg.isMedia || msg.hasQuotedImage),
        fromSelf,
        mentionedMe: !fromSelf && i === newPart.length - 1 && Boolean(activeChat.mentionedMe || triggerSession?.mentionedMe),
        quotedMe: !fromSelf && Boolean(quoteCheck.isQuotingSelf),
        pattedMe:
          !fromSelf &&
          (isPatMeMessage(msg.text, eff.botNames) ||
            (i === newPart.length - 1 && Boolean(activeChat.pattedMe || triggerSession?.pattedMe))),
      };
      targetChat.context.push(item);
      if (targetChat.context.length > 40) {
        targetChat.context.splice(0, targetChat.context.length - 40);
      }
      if (!fromSelf) {
        targetChat.lastMessageAt = nowTs;
        targetChat.consecutiveBotReplies = 0;
        targetChat.totalObserved += 1;
        targetChat.memory.pendingSinceSummary += 1;
        externalIncoming.push(item);
      }
    }

    this._scheduleSaveState(chatName);
    if (this.settings.enabled && externalIncoming.length > 0) {
      this._enqueueBatch(targetChat, externalIncoming);
    }
  }

  _isSelfSentText(chat, text, nowTs = this.now()) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    const cutoff = nowTs - 10 * 60_000;
    chat.recentSelfSent = chat.recentSelfSent.filter((item) => item.ts >= cutoff);
    const idx = chat.recentSelfSent.findIndex((item) => item.text === clean);
    if (idx !== -1) {
      chat.recentSelfSent.splice(idx, 1);
      return true;
    }
    return false;
  }

  async refreshSnapshot() {
    const snap = await this.wechat.getSnapshot();
    this.lastSnapshot = snap;
    this.lastPollAt = this.now();
    this.lastError = snap.connected ? null : snap.error;
    return snap;
  }

  async pollOnce() {
    if (this.disposed || this._polling) return null;
    this._polling = true;
    try {
      const snap = await this.refreshSnapshot();
      if (!snap.connected || !snap.parsed) {
        return snap;
      }

      const parsed = snap.parsed;
      const active = parsed.activeChat;

      if (active && this.isTargetGroup(active)) {
        this._ingestActiveSnapshot(active, parsed.messages);
      }

      // Always scan sidebar sessions for unread / preview changes in OTHER monitored groups & DMs
      this._scanBackgroundSessions(parsed, active?.name || '');

      if (this.settings.enabled && this.settings.autoSwitchGroups) {
        const activeRuntime = active?.name ? this.groups.get(active.name) : null;
        const activeBusy = Boolean(
          activeRuntime && (activeRuntime.inFlight || (activeRuntime.pendingBatch?.length || 0) > 0)
        );
        if (!activeBusy) {
          const candidate = this._pickNextSwitchCandidate(parsed, active?.name || '');
          if (candidate) {
            await this._enqueueSend(async () => {
              try {
                const switched = await this.wechat.ensureChatOpen(candidate.name, true);
                if (switched?.parsed?.activeChat) {
                  this._ingestSwitchedSnapshot(
                    switched.parsed.activeChat,
                    switched.parsed.messages,
                    candidate
                  );
                }
              } catch (err) {
                this.pendingUnreadSessions.delete(candidate.name);
                this._log('error', candidate.name, `切换会话失败：${err.message}`);
              }
            });
          }
        }
      }

      return snap;
    } catch (err) {
      this.lastError = err?.message || String(err);
      this._log('error', '', `读取微信状态失败：${this.lastError}`);
      return null;
    } finally {
      this._polling = false;
    }
  }

  _recordSelfIdentityAndText(chat, { text = '', selfName = '' } = {}) {
    if (text && typeof text === 'string') {
      const clean = text.trim();
      if (clean && clean !== '图片') {
        if (!Array.isArray(chat.selfSentArchive)) chat.selfSentArchive = [];
        const existingIdx = chat.selfSentArchive.indexOf(clean);
        if (existingIdx !== -1) chat.selfSentArchive.splice(existingIdx, 1);
        chat.selfSentArchive.push(clean);
        if (chat.selfSentArchive.length > 80) {
          chat.selfSentArchive.splice(0, chat.selfSentArchive.length - 80);
        }
      }
    }
    if (selfName && typeof selfName === 'string') {
      const cleanName = selfName.trim();
      if (cleanName && cleanName !== '我' && cleanName !== '群友') {
        if (!Array.isArray(chat.selfNames)) chat.selfNames = [];
        if (!chat.selfNames.includes(cleanName)) {
          chat.selfNames.unshift(cleanName);
          if (chat.selfNames.length > 12) chat.selfNames.length = 12;
        }
        // Never keep our own nickname inside other members list
        if (Array.isArray(chat.knownMembers)) {
          const mIdx = chat.knownMembers.indexOf(cleanName);
          if (mIdx !== -1) chat.knownMembers.splice(mIdx, 1);
        }
      }
    }
  }

  _checkQuotingSelf(chat, eff, text) {
    const res = detectQuotingSelf(text, {
      botNames: eff.botNames,
      selfNames: chat.selfNames,
      contextMessages: chat.context,
      recentSelfSent: chat.recentSelfSent,
      selfSentArchive: chat.selfSentArchive,
    });
    if (res.isQuotingSelf && res.learnedSelfName) {
      this._recordSelfIdentityAndText(chat, { selfName: res.learnedSelfName });
    }
    return res;
  }

  _ingestActiveSnapshot(activeChat, visibleMessages) {
    const chatName = activeChat.name;
    const detectedKind = activeChat.isGroup ? 'group' : 'private';
    const chat = this.getOrCreateGroup(chatName, detectedKind);
    const eff = this.getEffectiveSettings(chatName, chat.kind);
    const nowTs = this.now();
    const visibleTexts = visibleMessages.map((m) => m.text);

    if (!chat.seeded) {
      chat.seeded = true;
      chat.visibleBaseline = visibleTexts;
      if (chat.kind === 'group' && activeChat.lastSender) {
        rememberMember(chat.knownMembers, activeChat.lastSender);
      }
      if (chat.context.length === 0) {
        const sliced = visibleMessages.slice(-eff.contextMessages);
        for (let idx = 0; idx < sliced.length; idx++) {
          const msg = sliced[idx];
          const quoteCheck = this._checkQuotingSelf(chat, eff, msg.text);
          const quotedWho = chat.kind === 'group' ? extractQuotedSender(msg.text) : '';
          const isSelfQuoteSender =
            quoteCheck.isQuotingSelf ||
            (quotedWho && [...(eff.botNames || []), ...(chat.selfNames || [])].some((n) => n && n.toLowerCase() === quotedWho.toLowerCase()));
          if (quotedWho && !isSelfQuoteSender) rememberMember(chat.knownMembers, quotedWho);
          let sender = chat.kind === 'private' ? chatName : '';
          if (
            chat.kind === 'group' &&
            idx === sliced.length - 1 &&
            activeChat.lastSender &&
            matchesSessionPreview(msg.text, msg.isMedia, activeChat.lastPreview)
          ) {
            sender = activeChat.lastSender;
          }
          chat.context.push({
            ts: nowTs,
            timeLabel: msg.timeLabel || formatClockTime(nowTs, this.tzOffsetMin),
            sender,
            text: msg.text,
            isMedia: msg.isMedia,
            hasVisualMedia: Boolean(msg.hasVisualMedia || msg.isMedia || msg.hasQuotedImage),
            fromSelf: false,
          });
        }
      }
      this._scheduleSaveState(chatName);
      return;
    }

    // Do not diff/ingest while we are actively typing or sending a burst into this exact chat
    if (chat.inFlight) {
      return;
    }

    const added = diffVisibleMessages(chat.visibleBaseline, visibleMessages);
    chat.visibleBaseline = visibleTexts;

    if (added.length === 0) return;

    if (chat.kind === 'group' && activeChat.lastSender) {
      const isKnownSelf = [...(eff.botNames || []), ...(chat.selfNames || [])].some(
        (n) => n && n.toLowerCase() === activeChat.lastSender.toLowerCase()
      );
      if (!isKnownSelf) rememberMember(chat.knownMembers, activeChat.lastSender);
    }

    const externalIncoming = [];
    for (let i = 0; i < added.length; i++) {
      const msg = added[i];
      const fromSelf = this._isSelfSentText(chat, msg.text, nowTs);
      const quoteCheck = !fromSelf ? this._checkQuotingSelf(chat, eff, msg.text) : { isQuotingSelf: false };
      const quotedWho = chat.kind === 'group' ? extractQuotedSender(msg.text) : '';
      const isSelfQuoteSender =
        quoteCheck.isQuotingSelf ||
        (quotedWho && [...(eff.botNames || []), ...(chat.selfNames || [])].some((n) => n && n.toLowerCase() === quotedWho.toLowerCase()));
      if (quotedWho && !isSelfQuoteSender) rememberMember(chat.knownMembers, quotedWho);

      let sender = chat.kind === 'private' && !fromSelf ? chatName : '';
      if (!fromSelf && chat.kind === 'group' && i === added.length - 1 && activeChat.lastSender) {
        if (matchesSessionPreview(msg.text, msg.isMedia, activeChat.lastPreview)) {
          sender = activeChat.lastSender;
        }
      }

      const item = {
        ts: nowTs,
        timeLabel: msg.timeLabel || formatClockTime(nowTs, this.tzOffsetMin),
        sender,
        text: msg.text,
        isMedia: msg.isMedia,
        hasVisualMedia: Boolean(msg.hasVisualMedia || msg.isMedia || msg.hasQuotedImage),
        fromSelf,
        mentionedMe: !fromSelf && i === added.length - 1 && Boolean(activeChat.mentionedMe),
        quotedMe: !fromSelf && Boolean(quoteCheck.isQuotingSelf),
        pattedMe:
          !fromSelf &&
          (isPatMeMessage(msg.text, eff.botNames) || (i === added.length - 1 && Boolean(activeChat.pattedMe))),
      };

      chat.context.push(item);
      if (chat.context.length > 40) {
        chat.context.splice(0, chat.context.length - 40);
      }

      if (!fromSelf) {
        chat.lastMessageAt = nowTs;
        chat.consecutiveBotReplies = 0;
        chat.totalObserved += 1;
        chat.memory.pendingSinceSummary += 1;
        externalIncoming.push(item);
      }
    }

    if (externalIncoming.length === 0) return;

    this._scheduleSaveState(chatName);

    // Trigger non-blocking isolated memory consolidation when threshold reached
    if (
      eff.memoryEnabled &&
      !chat.consolidating &&
      chat.memory.pendingSinceSummary >= eff.memorySummaryEvery
    ) {
      void this.consolidateMemory(chatName).catch(() => {});
    }

    if (!this.settings.enabled) return;

    this._enqueueBatch(chat, externalIncoming);
  }

  _enqueueBatch(chat, incomingItems) {
    const nowTs = this.now();
    const eff = this.getEffectiveSettings(chat.name, chat.kind);
    if (chat.pendingBatch.length === 0) {
      chat.batchFirstAt = nowTs;
    }
    chat.pendingBatch.push(...incomingItems);

    const windowMs = eff.batchWindowMs;
    const maxWaitMs = eff.batchMaxWaitMs;

    if (windowMs <= 0) {
      void this._flushBatch(chat);
      return;
    }

    if (chat.batchTimer) {
      clearTimeout(chat.batchTimer);
      chat.batchTimer = null;
    }

    const elapsed = nowTs - chat.batchFirstAt;
    const remainingMax = Math.max(50, maxWaitMs - elapsed);
    const delay = Math.min(windowMs, remainingMax);

    chat.batchTimer = setTimeout(() => {
      chat.batchTimer = null;
      void this._flushBatch(chat);
    }, delay);
  }

  async _flushBatch(chat) {
    if (this.disposed || chat.inFlight) return;
    const batch = chat.pendingBatch.splice(0, chat.pendingBatch.length);
    chat.batchFirstAt = 0;
    if (batch.length === 0) return;

    chat.inFlight = true;
    try {
      await this.evaluateAndHandleBatch(chat, batch);
    } catch (err) {
      this._log('error', chat.name, `处理消息出错：${err?.message || String(err)}`);
    } finally {
      chat.inFlight = false;
      if (chat.pendingBatch.length > 0 && !chat.batchTimer && !this.disposed) {
        this._enqueueBatch(chat, []);
      }
    }
  }

  /**
   * Per-chat decision logic using THIS chat's own resolved settings, kind (group vs private),
   * isolated energy, isolated cooldown, and isolated rate limits.
   */
  decideBatchAction(chat, batch, nowTs = this.now()) {
    const s = this.getEffectiveSettings(chat.name, chat.kind);
    const isPrivate = chat.kind === 'private';
    const energy = this._updateEnergy(chat, s, nowTs);

    // 1. Mention, pat (拍一拍), quoted-self & keyword detection
    const combinedText = batch.map((m) => m.text).join('\n');
    const lowerCombined = combinedText.toLowerCase();
    const hasMentionBadge = batch.some((m) => m.mentionedMe);
    const mentionsBotName = s.botNames.some((n) => n && lowerCombined.includes(n.toLowerCase()));
    const isMentioned = hasMentionBadge || mentionsBotName;
    const isPatted = batch.some((m) => m.pattedMe || isPatMeMessage(m.text, s.botNames));
    const isQuotedMe = batch.some(
      (m) => Boolean(m.quotedMe) || this._checkQuotingSelf(chat, s, m.text).isQuotingSelf
    );
    const hasKeyword = s.triggerKeywords.some((k) => k && lowerCombined.includes(k.toLowerCase()));

    // Guaranteed reply on @mention, pat (拍一拍), or quote of our own message
    if ((isMentioned || isPatted || isQuotedMe) && s.alwaysReplyOnMentionOrPat) {
      if (s.energyEnabled) {
        chat.energy = Math.min(1.0, chat.energy + 0.35);
      }
      const triggerReason = isPatted && !isMentioned
        ? 'patted'
        : isQuotedMe && !isMentioned
          ? 'quoted'
          : 'mentioned';
      return {
        action: 'llm',
        triggerReason,
        mustReply: true,
        prob: 1,
        roll: 0,
        detail:
          triggerReason === 'patted'
            ? '被拍一拍，必定回复'
            : triggerReason === 'quoted'
              ? '消息被引用，必定回复'
              : '被 @/点名，必定回复',
      };
    }

    // 2. Quiet hours (evaluated in configured timezone, default UTC+8)
    const tzOff = this.tzOffsetMin;
    if (s.quietHoursEnabled && !isWithinActiveHours(nowTs, s.activeHourStart, s.activeHourEnd, tzOff)) {
      return {
        action: 'skip',
        reason: 'quiet-hours',
        detail: `当前处于免打扰时段（${formatTimezoneLabel(tzOff)} ${formatClockTime(nowTs, tzOff)}）`,
      };
    }

    // 3. Consecutive bot reply guard
    if (chat.consecutiveBotReplies >= s.maxConsecutiveBotReplies && !isMentioned && !isPatted && !isQuotedMe && !isPrivate) {
      return { action: 'skip', reason: 'max-consecutive', detail: '刚说完还没人接，先闭嘴' };
    }

    // 4. Cooldown check (isolated per chat)
    const sinceLastReplySec = (nowTs - chat.lastBotReplyAt) / 1000;
    const effectiveCooldown = isMentioned ? Math.min(s.cooldownSec, 6) : s.cooldownSec;
    if (chat.lastBotReplyAt > 0 && sinceLastReplySec < effectiveCooldown) {
      return {
        action: 'skip',
        reason: 'cooldown',
        detail: `冷却中（剩余 ${Math.ceil(effectiveCooldown - sinceLastReplySec)}s）`,
      };
    }

    // 5. Hourly rate cap (isolated per chat)
    const oneHourAgo = nowTs - 3600_000;
    chat.hourlyReplyTimestamps = chat.hourlyReplyTimestamps.filter((t) => t >= oneHourAgo);
    if (chat.hourlyReplyTimestamps.length >= s.maxRepliesPerHour) {
      return { action: 'skip', reason: 'hourly-limit', detail: `已达本会话每小时上限 ${s.maxRepliesPerHour} 条` };
    }

    // 6. Media-only burst without mention (if vision is off, keep low interest; if vision is on, react naturally!)
    const allMedia = batch.every((m) => m.isMedia);
    const visionReady = Boolean(s.visionEnabled && this.isVisionAvailable());
    if (allMedia && !isMentioned && !visionReady) {
      const mediaChance = isPrivate ? 0.35 : 0.08;
      if (this.rng() > mediaChance) {
        return { action: 'skip', reason: 'media-only', detail: '纯图片/表情消息（未开启识图），暂不回复' };
      }
    }

    // 7. +1 Repeat detection (groups ONLY — never in private DMs)
    if (!isPrivate && !isMentioned && s.repeatProb > 0 && chat.context.length >= s.repeatMinCount) {
      const recent = chat.context.slice(-s.repeatMinCount);
      const targetText = recent[recent.length - 1]?.text || '';
      const canRepeat =
        targetText.length >= 1 &&
        targetText.length <= 18 &&
        !recent.some((m) => m.isMedia || m.fromSelf) &&
        recent.every((m) => m.text === targetText);
      if (canRepeat && this.rng() < s.repeatProb * Math.max(0.4, energy)) {
        return {
          action: 'repeat',
          reason: 'repeat-plus-one',
          repeatText: targetText,
          detail: `群友复读「${targetText}」，顺手 +1`,
        };
      }
    }

    // 8. Mention boosts energy immediately
    if (isMentioned && s.energyEnabled) {
      chat.energy = Math.min(1.0, chat.energy + 0.35);
    }

    // 9. Low energy lurk (groups mainly; DMs use low threshold 0.05)
    if (s.energyEnabled && !isMentioned && chat.energy < s.energyMinToChime) {
      return {
        action: 'skip',
        reason: 'low-energy',
        detail: `精力值偏低（${Math.round(chat.energy * 100)}%），摸鱼潜水`,
      };
    }

    // 10. Compute reply probability
    const inActiveWindow = chat.lastBotReplyAt > 0 && nowTs - chat.lastBotReplyAt <= s.activeWindowSec * 1000;
    let triggerReason = isPrivate ? 'private_msg' : 'chime';
    let prob = Math.min(s.probMax, s.baseReplyProb + chat.skippedStreak * s.probStep);

    if (isPrivate) {
      if (inActiveWindow) {
        triggerReason = 'active';
        prob = Math.max(prob, s.activeBoostProb);
      }
    } else if (isMentioned) {
      triggerReason = 'mentioned';
      prob = s.mentionReplyProb;
    } else if (hasKeyword) {
      triggerReason = 'keyword';
      prob = Math.max(prob, Math.min(0.85, s.activeBoostProb + 0.18));
    } else if (inActiveWindow) {
      triggerReason = 'active';
      prob = Math.max(prob, Math.min(s.probMax, s.activeBoostProb + chat.skippedStreak * (s.probStep * 0.5)));
    }

    const energyFactor = isMentioned || isPrivate || !s.energyEnabled ? 1 : 0.45 + 0.55 * chat.energy;
    const finalProb = Math.min(1, Math.max(0, prob * energyFactor));
    const roll = this.rng();

    if (roll > finalProb) {
      return {
        action: 'skip',
        reason: 'prob-miss',
        prob: finalProb,
        roll,
        detail: `概率未中（${Math.round(roll * 100)}% > ${Math.round(finalProb * 100)}%），继续潜水`,
      };
    }

    return {
      action: 'llm',
      triggerReason,
      prob: finalProb,
      roll,
      detail: `触发回复判定（${triggerReason}, 概率 ${Math.round(finalProb * 100)}%）`,
    };
  }

  /**
   * Layer 2 cached visual group speaker attribution:
   * When recent messages in a group chat lack a known sender, captures one main-window
   * screenshot, asks a fast multimodal model to map each visible bubble to its sender
   * nickname (or self green bubble), and caches the result onto chat.context.
   */
  async resolveGroupSendersIfNeeded(chat, options = {}) {
    if (!chat || chat.kind !== 'group') return { updated: 0, skipped: true };
    const eff = this.getEffectiveSettings(chat.name, chat.kind);
    if (!options.force && !eff.groupSenderVision) return { updated: 0, skipped: true };
    if (!this.identifySenders || typeof this.wechat?.captureWindowScreenshot !== 'function') {
      return { updated: 0, skipped: true };
    }

    const recentSlice = chat.context.slice(-12);
    const hasUnknown = recentSlice.some((m) => !m.fromSelf && (!m.sender || m.sender === '群友'));
    if (!options.force && !hasUnknown) {
      return { updated: 0, skipped: true };
    }

    const snap = options.snapshot?.parsed ? options.snapshot : this.lastSnapshot;
    const parsed = snap?.parsed;
    if (!parsed || parsed.activeChat?.name !== chat.name || !Array.isArray(parsed.messages) || parsed.messages.length === 0) {
      return { updated: 0, skipped: true };
    }

    try {
      const shot = await this.wechat.captureWindowScreenshot(parsed.windowId);
      if (!shot?.base64) return { updated: 0, skipped: true };
      const visible = parsed.messages.slice(-14);
      const res = await this.identifySenders({
        screenshot: shot,
        visibleMessages: visible,
        knownMembers: chat.knownMembers,
        chatName: chat.name,
        provider: eff.visionProvider || eff.provider || undefined,
        model: eff.visionModel || eff.model || undefined,
      });
      const items = Array.isArray(res?.items) ? res.items : [];
      const updated = applySenderAttribution(chat.context, visible, items, chat.knownMembers);
      if (updated > 0) {
        this._scheduleSaveState(chat.name);
      }
      return {
        updated,
        skipped: false,
        items,
        route: res?.route || '',
      };
    } catch (err) {
      this.logger.warn?.('Group sender visual attribution failed:', err?.message);
      return { updated: 0, skipped: true, error: err?.message };
    }
  }

  async identifyCurrentGroupSenders() {
    const snap = await this.refreshSnapshot();
    if (!snap.connected || !snap.parsed) {
      throw new Error(snap.error || '微信未连接');
    }
    const active = snap.parsed.activeChat;
    if (!active || !active.name) {
      throw new Error('当前微信未打开聊天窗口');
    }
    if (!active.isGroup) {
      return {
        ok: true,
        group: active.name,
        isGroup: false,
        updated: 0,
        knownMembers: [],
        note: '当前为私聊，无需区分多名发言人',
      };
    }
    const chat = this.getOrCreateGroup(active.name, 'group');
    // Seed context if empty
    if (chat.context.length === 0) {
      const nowTs = this.now();
      for (const msg of snap.parsed.messages.slice(-22)) {
        chat.context.push({
          ts: nowTs,
          timeLabel: msg.timeLabel || formatClockTime(nowTs, this.tzOffsetMin),
          sender: '',
          text: msg.text,
          isMedia: msg.isMedia,
          hasVisualMedia: Boolean(msg.hasVisualMedia || msg.isMedia || msg.hasQuotedImage),
          fromSelf: false,
        });
      }
      chat.seeded = true;
      chat.visibleBaseline = snap.parsed.messages.map((m) => m.text);
    }

    const res = await this.resolveGroupSendersIfNeeded(chat, { force: true, snapshot: snap });
    if (res.error) throw new Error(res.error);
    this._log(
      'system',
      active.name,
      `已识别本群发言人（补全 ${res.updated} 条，已知群友：${chat.knownMembers.slice(0, 6).join('、') || '无'}）`,
      { route: res.route, updated: res.updated }
    );
    return {
      ok: true,
      group: active.name,
      isGroup: true,
      updated: res.updated,
      route: res.route,
      knownMembers: [...chat.knownMembers],
      attributed: chat.context.slice(-12).map((m) => ({
        timeLabel: m.timeLabel,
        sender: m.fromSelf ? '我' : m.sender || '群友',
        fromSelf: Boolean(m.fromSelf),
        text: m.text,
      })),
    };
  }

  async evaluateAndHandleBatch(chat, batch) {
    const nowTs = this.now();
    const eff = this.getEffectiveSettings(chat.name, chat.kind);
    const decision = this.decideBatchAction(chat, batch, nowTs);
    const preview = batch.map((m) => `${m.sender ? `${m.sender}: ` : ''}${m.text}`).join(' / ');

    if (decision.action === 'skip') {
      chat.skippedStreak += batch.length;
      chat.totalSkipped += 1;
      this._log('skip', chat.name, `${decision.detail} ← ${preview.slice(0, 48)}`, {
        reason: decision.reason,
        kind: chat.kind,
        energy: Number(chat.energy.toFixed(2)),
        skippedStreak: chat.skippedStreak,
      });
      return { status: 'skipped', decision };
    }

    if (decision.action === 'repeat') {
      chat.skippedStreak = 0;
      const bubbles = [decision.repeatText];
      return this._deliverBubbles(chat, bubbles, eff, {
        mode: 'repeat',
        triggerReason: 'repeat',
        incomingPreview: preview,
        dryRun: eff.dryRun,
      });
    }

    // Before calling the reply LLM in a group chat, visually attribute any unknown speakers
    // (also filters out manual messages the user sent from their phone!)
    if (chat.kind === 'group') {
      await this.resolveGroupSendersIfNeeded(chat);
      const externalBatch = batch.filter((m) => !m.fromSelf);
      if (externalBatch.length === 0) {
        this._log('skip', chat.name, '识图确认新消息均为自己所发，跳过回复');
        return { status: 'skipped', decision: { action: 'skip', reason: 'self-bubble' } };
      }
      batch = externalBatch;
    }

    const updatedPreview = batch.map((m) => `${m.sender ? `${m.sender}: ` : ''}${m.text}`).join(' / ');
    const result = await this._generateBubbles(chat, eff, {
      triggerReason: decision.triggerReason,
      newBatch: batch,
      isProactive: false,
      mustReply: Boolean(decision.mustReply),
    });

    if (result.skipped) {
      if (decision.mustReply) {
        // Safety fallback: even if the model stubbornly returned SKIP on @mention, pat, or quote, guarantee a short reply
        const isCatgirl = /本喵|猫娘|哈Gemi|喵/.test(eff.persona || '');
        const fallbackBubble =
          decision.triggerReason === 'patted'
            ? isCatgirl
              ? '干嘛拍本喵呀喵？'
              : '？'
            : decision.triggerReason === 'quoted'
              ? isCatgirl
                ? '咋啦喵？'
                : '咋了'
              : isCatgirl
                ? '在呢喵~'
                : '在';
        chat.skippedStreak = 0;
        return this._deliverBubbles(chat, [fallbackBubble], eff, {
          mode: 'reply',
          triggerReason: decision.triggerReason,
          incomingPreview: updatedPreview,
          dryRun: eff.dryRun,
          imagePrompts: [],
        });
      }
      chat.skippedStreak = Math.max(0, Math.floor(chat.skippedStreak / 2));
      chat.totalSkipped += 1;
      this._log('model-skip', chat.name, `模型选择闭嘴（${result.reason}） ← ${updatedPreview.slice(0, 48)}`, {
        raw: result.rawText,
        triggerReason: decision.triggerReason,
        kind: chat.kind,
      });
      return { status: 'model-skip', decision, result };
    }

    chat.skippedStreak = 0;
    return this._deliverBubbles(chat, result.bubbles, eff, {
      mode: 'reply',
      triggerReason: decision.triggerReason,
      incomingPreview: updatedPreview,
      dryRun: eff.dryRun,
      imagePrompts: result.imagePrompts || [],
    });
  }

  _consumeSearchQuota(nowTs = this.now()) {
    const dayKey = getDayKey(nowTs, this.tzOffsetMin);
    if (this.webSearchDayKey !== dayKey) {
      this.webSearchDayKey = dayKey;
      this.webSearchTodayCount = 0;
    }
    if (this.webSearchTodayCount >= this.settings.webSearchDailyMax) {
      return false;
    }
    this.webSearchTodayCount += 1;
    return true;
  }

  async _generateBubbles(chat, eff, { triggerReason, newBatch = [], isProactive = false, mustReply = false }) {
    const canGenerateImage = Boolean(eff.imageGenEnabled && this.isImageGenAvailable());
    const canWebSearch = Boolean(!isProactive && eff.webSearchEnabled && this.isWebSearchAvailable() && this.webSearch);
    const hasVisualCue = (m) =>
      Boolean(
        m?.hasVisualMedia ||
          m?.isMedia ||
          m?.hasQuotedImage ||
          /引用\s+.+?\s+的消息\s*[:：]\s*\[?(?:图片|动画表情|视频)\]?/.test(String(m?.text || ''))
      );
    const hasRecentMedia =
      newBatch.some(hasVisualCue) ||
      chat.context.slice(-3).some((m) => hasVisualCue(m) && !m.fromSelf);
    const canCapture =
      typeof this.wechat?.captureBestChatImage === 'function' ||
      typeof this.wechat?.captureWindowScreenshot === 'function';
    const shouldCaptureVision = Boolean(
      !isProactive &&
        eff.visionEnabled &&
        this.isVisionAvailable() &&
        canCapture &&
        (eff.visionMode === 'always' || hasRecentMedia)
    );

    let attachedImages = [];
    let isFullViewerImage = false;
    if (shouldCaptureVision) {
      const activeName = this.lastSnapshot?.parsed?.activeChat?.name || '';
      const activeWinId = this.lastSnapshot?.parsed?.windowId || null;
      if (!activeName || activeName === chat.name) {
        try {
          const shot =
            typeof this.wechat?.captureBestChatImage === 'function'
              ? await this._enqueueSend(() => this.wechat.captureBestChatImage(this.lastSnapshot))
              : await this.wechat.captureWindowScreenshot(activeWinId);
          if (shot?.base64) {
            isFullViewerImage = Boolean(shot.isFullViewer);
            attachedImages = [
              {
                base64: shot.base64,
                mediaType: shot.mediaType || 'image/png',
                name: isFullViewerImage ? 'wechat-full-image.png' : 'wechat-chat.png',
                isFullViewer: isFullViewerImage,
              },
            ];
          }
        } catch (err) {
          this.logger.warn?.('WeChat vision screenshot failed:', err?.message);
        }
      }
    }

    const system = buildSystemPrompt(eff, chat.name, {
      kind: chat.kind,
      memory: chat.memory,
      canGenerateImage,
      canWebSearch,
    });
    const user = buildUserPrompt({
      groupName: chat.name,
      kind: chat.kind,
      contextMessages: chat.context.slice(-eff.contextMessages),
      triggerReason,
      newBatch,
      isProactive,
      hasAttachedScreenshot: attachedImages.length > 0,
      isFullViewerImage,
      mustReply,
      nowText: `${formatClockTime(this.now(), this.tzOffsetMin)} (${formatTimezoneLabel(this.tzOffsetMin)})`,
    });

    let rawText = await this.callLlm({
      provider: eff.provider || undefined,
      model: eff.model || undefined,
      reasoningEffort: eff.reasoningEffort || 'auto',
      visionProvider: eff.visionProvider || undefined,
      visionModel: eff.visionModel || undefined,
      purpose: 'chat',
      chatName: chat.name,
      system,
      user,
      images: attachedImages,
      temperature: eff.temperature,
      maxTokens: eff.maxTokens,
    });

    let searchedQuery = '';
    const requestedQuery = canWebSearch ? extractSearchQuery(rawText) : '';
    if (requestedQuery && this._consumeSearchQuota(this.now())) {
      searchedQuery = requestedQuery;
      try {
        const searchRes = await this.webSearch({
          query: requestedQuery,
          maxResults: 5,
          llmProvider: eff.provider || undefined,
          chatName: chat.name,
        });
        const snippetLines = [];
        if (searchRes?.content) {
          snippetLines.push(String(searchRes.content).trim().slice(0, 700));
        }
        for (const src of (searchRes?.sources || []).slice(0, 4)) {
          const line = [src.title, src.snippet || src.summary].filter(Boolean).join('：');
          if (line) snippetLines.push(`- ${line.slice(0, 180)}`);
        }
        const searchDigest = snippetLines.join('\n').slice(0, 1200) || '（未查到明确结果）';
        this._log('system', chat.name, `[联网搜索] ${requestedQuery}`, {
          query: requestedQuery,
          sources: (searchRes?.sources || []).length,
        });

        const systemNoSearch = buildSystemPrompt(eff, chat.name, {
          kind: chat.kind,
          memory: chat.memory,
          canGenerateImage,
          canWebSearch: false,
        });
        const userWithSearch = [
          user,
          '',
          `【联网搜索「${requestedQuery}」结果（仅供提炼要点，禁止照搬长文或贴链接）】：`,
          searchDigest,
          '',
          '请基于上述查到的信息，严格按你的人设与极简短口语风格直接回复（不要再输出 [[搜索:...]]，不要写小作文或分点）。',
        ].join('\n');

        rawText = await this.callLlm({
          provider: eff.provider || undefined,
          model: eff.model || undefined,
          reasoningEffort: eff.reasoningEffort || 'auto',
          visionProvider: eff.visionProvider || undefined,
          visionModel: eff.visionModel || undefined,
          purpose: 'chat',
          chatName: chat.name,
          system: systemNoSearch,
          user: userWithSearch,
          temperature: eff.temperature,
          maxTokens: eff.maxTokens,
        });
      } catch (err) {
        this._log('error', chat.name, `联网搜索「${requestedQuery}」失败：${err?.message || String(err)}`);
      }
    }

    const humanized = humanizeReply(rawText, { ...eff, imageGenEnabled: canGenerateImage });
    return {
      ...humanized,
      rawText,
      usedVision: attachedImages.length > 0,
      searchedQuery,
      memoryUsedCount: eff.memoryEnabled ? chat.memory.facts.length : 0,
      chatKind: chat.kind,
    };
  }

  _enqueueSend(task) {
    const run = this._sendChain.then(task, task);
    this._sendChain = run.catch(() => {});
    return run;
  }

  _consumeImageQuota(nowTs = this.now()) {
    const dayKey = getDayKey(nowTs, this.tzOffsetMin);
    if (this.imageGenDayKey !== dayKey) {
      this.imageGenDayKey = dayKey;
      this.imageGenTodayCount = 0;
    }
    if (this.imageGenTodayCount >= this.settings.imageGenDailyMax) {
      return false;
    }
    this.imageGenTodayCount += 1;
    return true;
  }

  async _deliverBubbles(chat, bubbles, eff, meta = {}) {
    const dryRun = Boolean(meta.dryRun);
    const imagePrompts = Array.isArray(meta.imagePrompts) ? meta.imagePrompts.filter(Boolean).slice(0, 1) : [];
    const delays = bubbles.map((b, i) => calculateTypingDelayMs(b, i, eff, this.rng));

    if (dryRun) {
      const nowTs = this.now();
      chat.lastBotReplyAt = nowTs;
      const parts = [...bubbles, ...imagePrompts.map((p) => `[Vertex生图: ${p}]`)];
      this._log('dry-run', chat.name, `[演练不发送] 打算回：${parts.join(' | ')}`, {
        bubbles,
        imagePrompts,
        delaysMs: delays,
        triggerReason: meta.triggerReason,
        kind: chat.kind,
        incoming: meta.incomingPreview || '',
      });
      return { status: 'dry-run', bubbles, imagePrompts, delaysMs: delays };
    }

    return this._enqueueSend(async () => {
      const sentBubbles = [];
      const sentImages = [];
      let baselineTail = chat.visibleBaseline.slice();

      for (let i = 0; i < bubbles.length; i++) {
        if (this.disposed) break;
        const text = bubbles[i];
        const delayMs = delays[i];
        if (delayMs > 0) {
          await this.sleep(delayMs);
        }
        if (this.disposed) break;

        if (i > 0 && eff.abortBurstOnNewMessage) {
          try {
            const checkSnap = await this.wechat.getSnapshot();
            if (checkSnap?.connected && checkSnap.parsed?.activeChat?.name === chat.name) {
              const incoming = diffVisibleMessages(baselineTail, checkSnap.parsed.messages);
              const hasExternal = incoming.some((m) => !sentBubbles.includes(m.text));
              if (hasExternal) {
                this._log('system', chat.name, '对话有新消息插话，提前收住后续气泡', {
                  sentBubbles,
                  droppedBubbles: bubbles.slice(i),
                });
                break;
              }
            }
          } catch {
            // Proceed cautiously
          }
        }

        const sendRes = await this.wechat.sendMessage(chat.name, text, {
          allowSwitch: this.settings.autoSwitchGroups,
        });

        if (!sendRes.sent) {
          this._log('error', chat.name, `未发送（${sendRes.reason}）：${text}`);
          break;
        }

        const nowTs = this.now();
        sentBubbles.push(text);
        chat.recentSelfSent.push({ text, ts: nowTs });
        this._recordSelfIdentityAndText(chat, { text });
        chat.context.push({
          ts: nowTs,
          timeLabel: formatClockTime(nowTs, this.tzOffsetMin),
          sender: '我',
          text,
          isMedia: false,
          fromSelf: true,
        });
        if (chat.context.length > 40) {
          chat.context.splice(0, chat.context.length - 40);
        }
        if (sendRes.afterSnapshot?.parsed?.activeChat?.name === chat.name) {
          baselineTail = sendRes.afterSnapshot.parsed.messages.map((m) => m.text);
          chat.visibleBaseline = baselineTail;
        }
      }

      // Optional Vertex AI image generation & delivery for [[生图: ...]]
      for (const imgPrompt of imagePrompts) {
        if (this.disposed) break;
        if (!this.generateImage || !this.isImageGenAvailable()) {
          this._log('error', chat.name, 'Vertex AI 生图工具不可用，跳过生图');
          break;
        }
        if (!this._consumeImageQuota(this.now())) {
          this._log('skip', chat.name, `已达今日 Vertex AI 生图上限（${this.settings.imageGenDailyMax} 张）`);
          break;
        }
        try {
          const finalImgPrompt = composeImagePrompt(imgPrompt, eff.appearancePrompt, true);
          const generated = await this.generateImage({
            prompt: finalImgPrompt,
            chatName: chat.name,
            modelId: this.settings.imageGenModel || undefined,
            aspectRatio: this.settings.imageGenAspectRatio || undefined,
            imageSize: this.settings.imageGenSize || undefined,
          });
          if (!generated?.filePath) {
            throw new Error('Vertex AI 未返回图片文件路径');
          }
          const imgRes = await this.wechat.sendImageFile(chat.name, generated.filePath, {
            allowSwitch: this.settings.autoSwitchGroups,
          });
          if (!imgRes.sent) {
            this._log('error', chat.name, `图片未发送（${imgRes.reason}）`);
            break;
          }
          const nowTs = this.now();
          sentImages.push({ prompt: imgPrompt, filePath: generated.filePath, fileName: generated.fileName });
          chat.recentSelfSent.push({ text: '图片', ts: nowTs });
          chat.context.push({
            ts: nowTs,
            timeLabel: formatClockTime(nowTs, this.tzOffsetMin),
            sender: '我',
            text: `[已发送生成图片: ${imgPrompt.slice(0, 40)}]`,
            isMedia: true,
            fromSelf: true,
          });
          if (imgRes.afterSnapshot?.parsed?.activeChat?.name === chat.name) {
            baselineTail = imgRes.afterSnapshot.parsed.messages.map((m) => m.text);
            chat.visibleBaseline = baselineTail;
          }
        } catch (err) {
          this._log('error', chat.name, `Vertex AI 生图/发图失败：${err?.message || String(err)}`);
        }
      }

      if (sentBubbles.length > 0 || sentImages.length > 0) {
        const nowTs = this.now();
        chat.lastBotReplyAt = nowTs;
        chat.consecutiveBotReplies += 1;
        chat.totalReplied += 1;
        chat.hourlyReplyTimestamps.push(nowTs);
        if (eff.energyEnabled) {
          this._updateEnergy(chat, eff, nowTs);
          chat.energy = Math.max(0, chat.energy - eff.energyReplyCost);
        }
        const kind =
          sentImages.length > 0 && sentBubbles.length === 0
            ? 'image'
            : meta.mode === 'repeat'
              ? 'repeat'
              : meta.mode === 'proactive'
                ? 'proactive'
                : 'reply';
        const summaryParts = [...sentBubbles, ...sentImages.map((im) => `[图片: ${im.prompt.slice(0, 28)}]`)];
        this._log(kind, chat.name, `已发送：${summaryParts.join(' | ')}`, {
          bubbles: sentBubbles,
          images: sentImages,
          delaysMs: delays.slice(0, sentBubbles.length),
          triggerReason: meta.triggerReason,
          kind: chat.kind,
          energy: Number(chat.energy.toFixed(2)),
        });
      }

      this._scheduleSaveState(chat.name);
      // Final settle snapshot so visibleBaseline includes every bubble/image we just sent
      if (sentBubbles.length > 0 || sentImages.length > 0) {
        try {
          const finalSnap = await this.wechat.getSnapshot();
          if (finalSnap?.connected && finalSnap.parsed?.activeChat?.name === chat.name) {
            chat.visibleBaseline = finalSnap.parsed.messages.map((m) => m.text);
          }
        } catch {
          // ignore
        }
      }
      return {
        status: sentBubbles.length > 0 || sentImages.length > 0 ? 'sent' : 'aborted',
        bubbles: sentBubbles,
        images: sentImages,
        delaysMs: delays,
      };
    });
  }

  /**
   * Explicitly generate an image with Vertex AI and optionally send it to a WeChat chat.
   * Shared by Web UI and Agent tool.
   */
  async generateAndSendImage(targetChatName, options = {}) {
    const prompt = String(options.prompt || '').trim();
    if (!prompt) throw new Error('生图提示词不能为空');
    if (!this.generateImage || !this.isImageGenAvailable()) {
      throw new Error('未检测到已启用的 Vertex AI 生图工具（请先在 dsh-vertex 中开启生图）');
    }

    const dryRun = Boolean(options.dryRun);
    const snap = await this.refreshSnapshot();
    const chatName = targetChatName || snap.parsed?.activeChat?.name || '';
    if (!dryRun && (!snap.connected || !snap.parsed || !chatName)) {
      throw new Error('微信未连接或未打开目标聊天窗口，无法发送图片');
    }

    if (!this._consumeImageQuota(this.now())) {
      throw new Error(`已达到今日 Vertex AI 生图上限（${this.settings.imageGenDailyMax} 张），可在全局设置中调大`);
    }

    const detectedKindForEff =
      snap.parsed?.activeChat?.name === chatName
        ? snap.parsed.activeChat.isGroup
          ? 'group'
          : 'private'
        : 'group';
    const effForImage = chatName
      ? this.getEffectiveSettings(chatName, detectedKindForEff)
      : this.settings;
    const useAppearance = options.useAppearance !== false;
    const finalPrompt = composeImagePrompt(prompt, effForImage.appearancePrompt, useAppearance);

    const generated = await this.generateImage({
      prompt: finalPrompt,
      chatName,
      modelId: options.modelId || this.settings.imageGenModel || undefined,
      aspectRatio: options.aspectRatio || this.settings.imageGenAspectRatio || undefined,
      imageSize: options.imageSize || this.settings.imageGenSize || undefined,
    });

    if (!generated?.filePath) {
      throw new Error('Vertex AI 未返回有效图片');
    }

    if (dryRun) {
      this._log('dry-run', chatName, `[仅生图预览] Vertex AI 已生成：${generated.fileName}（未发进微信）`, {
        prompt,
        filePath: generated.filePath,
        fileName: generated.fileName,
      });
      return {
        ok: true,
        sent: false,
        dryRun: true,
        group: chatName,
        image: generated,
      };
    }

    const detectedKind =
      snap.parsed?.activeChat?.name === chatName
        ? snap.parsed.activeChat.isGroup
          ? 'group'
          : 'private'
        : 'group';
    const chat = this.getOrCreateGroup(chatName, detectedKind);

    const sendRes = await this._enqueueSend(() =>
      this.wechat.sendImageFile(chatName, generated.filePath, {
        allowSwitch: this.settings.autoSwitchGroups,
      })
    );

    if (!sendRes.sent) {
      throw new Error(`图片已生成但未能发送（${sendRes.reason}）`);
    }

    const nowTs = this.now();
    chat.recentSelfSent.push({ text: '图片', ts: nowTs });
    chat.context.push({
      ts: nowTs,
      timeLabel: formatClockTime(nowTs, this.tzOffsetMin),
      sender: '我',
      text: `[已发送生成图片: ${prompt.slice(0, 40)}]`,
      isMedia: true,
      fromSelf: true,
    });
    if (sendRes.afterSnapshot?.parsed?.activeChat?.name === chatName) {
      chat.visibleBaseline = sendRes.afterSnapshot.parsed.messages.map((m) => m.text);
    }
    this._log('image', chatName, `已通过 Vertex AI 生图并发送：${prompt.slice(0, 48)}`, {
      fileName: generated.fileName,
      filePath: generated.filePath,
      verified: sendRes.verified,
    });
    this._scheduleSaveState(chatName);

    return {
      ok: true,
      sent: true,
      verified: sendRes.verified,
      dryRun: false,
      group: chatName,
      image: generated,
    };
  }

  /**
   * Optional proactive idle chime, evaluated per chat with each chat's own settings.
   * Private chats default to proactiveEnabled = false so DMs are never randomly disturbed.
   */
  async checkProactive() {
    if (this.disposed || !this.settings.enabled) return;
    const nowTs = this.now();
    const tzOff = this.tzOffsetMin;
    const dayKey = getDayKey(nowTs, tzOff);
    const activeName = this.lastSnapshot?.parsed?.activeChat?.name || '';

    for (const chat of this.groups.values()) {
      if (chat.inFlight || !chat.seeded) continue;
      if (!this.settings.autoSwitchGroups && chat.name !== activeName) continue;

      const profile = this.settings.chatProfiles?.[chat.name];
      if (Object.keys(this.settings.chatProfiles || {}).length > 0 && (!profile || profile.enabled === false)) {
        continue;
      }

      const eff = this.getEffectiveSettings(chat.name, chat.kind);
      if (!eff.proactiveEnabled) continue;
      if (eff.quietHoursEnabled && !isWithinActiveHours(nowTs, eff.activeHourStart, eff.activeHourEnd, tzOff)) {
        continue;
      }

      const idleMs = eff.proactiveIdleMin * 60_000;
      if (chat.proactiveDayKey !== dayKey) {
        chat.proactiveDayKey = dayKey;
        chat.proactiveTodayCount = 0;
      }
      if (chat.proactiveTodayCount >= eff.proactiveDailyMax) continue;
      if (chat.lastMessageAt <= 0) continue;
      if (chat.consecutiveBotReplies > 0) continue;
      if (nowTs - chat.lastMessageAt < idleMs) continue;
      if (nowTs - chat.lastMessageAt > 8 * 3600_000) continue;
      if (nowTs - chat.lastProactiveAt < idleMs) continue;
      if (this.rng() > eff.proactiveChance) continue;

      chat.inFlight = true;
      chat.lastProactiveAt = nowTs;
      chat.proactiveTodayCount += 1;
      try {
        const result = await this._generateBubbles(chat, eff, {
          triggerReason: 'proactive',
          isProactive: true,
        });
        if (result.skipped) {
          this._log('model-skip', chat.name, '冷场检查：模型决定继续安静（SKIP）');
        } else {
          await this._deliverBubbles(chat, result.bubbles, eff, {
            mode: 'proactive',
            triggerReason: 'proactive',
            dryRun: eff.dryRun,
          });
        }
      } catch (err) {
        this._log('error', chat.name, `冷场冒泡失败：${err?.message || String(err)}`);
      } finally {
        chat.inFlight = false;
      }
      break;
    }
  }

  /**
   * Capture current WeChat window screenshot and recognize visible chat images/stickers.
   */
  async inspectCurrentChatImage(options = {}) {
    const snap = await this.refreshSnapshot();
    if (!snap.connected || !snap.parsed) {
      throw new Error(snap.error || '微信未连接');
    }
    if (typeof this.wechat?.captureWindowScreenshot !== 'function') {
      throw new Error('当前微信客户端适配器不支持截屏识图');
    }
    if (!this.describeImage) {
      throw new Error('未检测到可用的视觉识图服务');
    }
    const chatName = snap.parsed.activeChat?.name || '';
    const shot =
      typeof this.wechat?.captureBestChatImage === 'function'
        ? await this._enqueueSend(() => this.wechat.captureBestChatImage(snap))
        : await this.wechat.captureWindowScreenshot(snap.parsed.windowId);
    const res = await this.describeImage({
      screenshot: shot,
      isFullViewer: Boolean(shot.isFullViewer),
      chatName,
      provider: options.provider || this.settings.visionProvider || this.settings.provider || undefined,
      model: options.model || this.settings.visionModel || this.settings.model || undefined,
      prompt: options.prompt || undefined,
    });
    this._log('system', chatName, `[识图${shot.isFullViewer ? '·高清大图' : ''}] ${String(res.description || '').slice(0, 90)}`, {
      model: res.route,
      isFullViewer: Boolean(shot.isFullViewer),
    });
    return {
      ok: true,
      group: chatName,
      isFullViewer: Boolean(shot.isFullViewer),
      description: res.description,
      route: res.route,
    };
  }

  async runOnceForGroup(targetChatName, options = {}) {
    const snap = await this.refreshSnapshot();
    if (!snap.connected || !snap.parsed) {
      throw new Error(snap.error || '微信未连接');
    }

    const chatName = targetChatName || snap.parsed.activeChat?.name;
    if (!chatName) {
      throw new Error('未指定会话且当前微信未打开任何聊天窗口');
    }

    const detectedKind =
      snap.parsed.activeChat?.name === chatName
        ? snap.parsed.activeChat.isGroup
          ? 'group'
          : 'private'
        : snap.parsed.sessions.find((s) => s.name === chatName)?.inferredKind || 'group';

    const chat = this.getOrCreateGroup(chatName, detectedKind);
    const eff = this.getEffectiveSettings(chatName, chat.kind);

    if (snap.parsed.activeChat?.name === chatName) {
      if (!chat.seeded || chat.context.length === 0) {
        chat.seeded = true;
        chat.visibleBaseline = snap.parsed.messages.map((m) => m.text);
        const nowTs = this.now();
        chat.context = snap.parsed.messages.slice(-eff.contextMessages).map((m, idx, arr) => ({
          ts: nowTs,
          timeLabel: m.timeLabel || formatClockTime(nowTs, this.tzOffsetMin),
          sender:
            chat.kind === 'private'
              ? chatName
              : idx === arr.length - 1
                ? snap.parsed.activeChat.lastSender || ''
                : '',
          text: m.text,
          isMedia: m.isMedia,
          fromSelf: false,
        }));
      }
    }

    if (chat.kind === 'group') {
      await this.resolveGroupSendersIfNeeded(chat, { snapshot: snap });
    }

    const latestTail = chat.context.filter((m) => !m.fromSelf).slice(-3);
    const result = await this._generateBubbles(chat, eff, {
      triggerReason: options.triggerReason || 'manual',
      newBatch: latestTail,
      isProactive: Boolean(options.isProactive),
    });

    const dryRun = options.dryRun !== undefined ? Boolean(options.dryRun) : true;
    if (result.skipped) {
      this._log('model-skip', chatName, `[手动试跑] 模型建议保持安静（${result.reason}）`, {
        raw: result.rawText,
        kind: chat.kind,
      });
      return {
        group: chatName,
        chatKind: chat.kind,
        hasCustomProfile: eff.hasCustomProfile,
        memoryUsedCount: result.memoryUsedCount,
        skipped: true,
        reason: result.reason,
        rawText: result.rawText,
        bubbles: [],
        delaysMs: [],
        dryRun,
      };
    }

    const delivery = await this._deliverBubbles(chat, result.bubbles, eff, {
      mode: 'reply',
      triggerReason: 'manual',
      incomingPreview: latestTail.map((m) => m.text).join(' / '),
      dryRun,
      imagePrompts: result.imagePrompts || [],
    });

    return {
      group: chatName,
      chatKind: chat.kind,
      hasCustomProfile: eff.hasCustomProfile,
      memoryUsedCount: result.memoryUsedCount,
      usedVision: Boolean(result.usedVision),
      searchedQuery: result.searchedQuery || '',
      skipped: false,
      rawText: result.rawText,
      bubbles: delivery.bubbles,
      imagePrompts: result.imagePrompts || [],
      delaysMs: delivery.delaysMs,
      status: delivery.status,
      dryRun,
    };
  }

  async sendManualMessage(targetChatName, text, options = {}) {
    const snap = await this.refreshSnapshot();
    if (!snap.connected || !snap.parsed) {
      throw new Error(snap.error || '微信未连接');
    }
    const chatName = targetChatName || snap.parsed.activeChat?.name;
    if (!chatName) {
      throw new Error('未指定目标会话');
    }
    const detectedKind =
      snap.parsed.activeChat?.name === chatName
        ? snap.parsed.activeChat.isGroup
          ? 'group'
          : 'private'
        : 'group';
    const chat = this.getOrCreateGroup(chatName, detectedKind);
    const eff = this.getEffectiveSettings(chatName, chat.kind);
    const useHumanize = options.humanize !== false;
    const bubbles = useHumanize
      ? humanizeReply(text, eff).bubbles
      : [String(text || '').trim()].filter(Boolean);

    if (bubbles.length === 0) {
      throw new Error('消息内容为空');
    }

    return this._deliverBubbles(chat, bubbles, eff, {
      mode: 'reply',
      triggerReason: 'manual-send',
      dryRun: Boolean(options.dryRun),
    });
  }

  async clearLogs() {
    this.logs = [];
    await this.saveStateNow();
    return { ok: true };
  }

  async getStatusState() {
    const modelsMeta = await this.listProvidersAndModels();
    const nowTs = this.now();
    const groupStats = {};
    const chatMemories = {};

    // Include all runtime chats AND all configured chatProfiles
    const allNames = new Set([
      ...this.groups.keys(),
      ...Object.keys(this.settings.chatProfiles || {}),
    ]);

    for (const name of allNames) {
      const g = this.groups.get(name) || this._hydrateChatState(name);
      const eff = this.getEffectiveSettings(name, g.kind);
      this._updateEnergy(g, eff, nowTs);
      groupStats[name] = {
        name,
        kind: eff.chatKind,
        hasCustomProfile: eff.hasCustomProfile,
        seeded: g.seeded,
        energy: Number(g.energy.toFixed(2)),
        skippedStreak: g.skippedStreak,
        contextCount: g.context.length,
        knownMembers: (g.knownMembers || []).slice(0, 24),
        selfNames: (g.selfNames || []).slice(0, 8),
        memoryCount: g.memory.facts.length,
        pendingSinceSummary: g.memory.pendingSinceSummary,
        totalObserved: g.totalObserved,
        totalReplied: g.totalReplied,
        totalSkipped: g.totalSkipped,
        lastBotReplyAt: g.lastBotReplyAt,
        lastMessageAt: g.lastMessageAt,
        hourlyCount: g.hourlyReplyTimestamps.filter((t) => t >= nowTs - 3600_000).length,
        effective: {
          dryRun: eff.dryRun,
          baseReplyProb: eff.baseReplyProb,
          probMax: eff.probMax,
          cooldownSec: eff.cooldownSec,
          maxRepliesPerHour: eff.maxRepliesPerHour,
          repeatProb: eff.repeatProb,
          memoryEnabled: eff.memoryEnabled,
          proactiveEnabled: eff.proactiveEnabled,
        },
      };
      chatMemories[name] = {
        summary: g.memory.summary,
        facts: g.memory.facts.map((f) => ({ ...f })),
        pendingSinceSummary: g.memory.pendingSinceSummary,
        lastConsolidatedAt: g.memory.lastConsolidatedAt,
      };
    }

    const parsed = this.lastSnapshot?.parsed || null;
    const activeRuntimeChat = parsed?.activeChat?.name ? this.groups.get(parsed.activeChat.name) : null;
    // Enrich visibleMessages with cached sender / fromSelf labels from runtime context
    const enrichedVisible = parsed
      ? (() => {
          const vis = parsed.messages.slice(-25);
          const ctxTail = activeRuntimeChat?.context || [];
          let cursor = ctxTail.length - 1;
          const out = new Array(vis.length);
          for (let i = vis.length - 1; i >= 0; i--) {
            const m = vis[i];
            let sender = '';
            let fromSelf = false;
            const minSearch = Math.max(0, cursor - 6);
            for (let c = cursor; c >= minSearch; c--) {
              if (ctxTail[c]?.text === m.text) {
                sender = ctxTail[c].sender || '';
                fromSelf = Boolean(ctxTail[c].fromSelf);
                cursor = c - 1;
                break;
              }
            }
            out[i] = {
              text: m.text,
              timeLabel: m.timeLabel,
              isMedia: m.isMedia,
              sender,
              fromSelf,
            };
          }
          return out;
        })()
      : [];

    return {
      settings: this.settings,
      presets: Object.values(STYLE_PRESETS),
      frequencyProfiles: Object.values(FREQUENCY_PROFILES),
      connection: {
        connected: Boolean(this.lastSnapshot?.connected),
        error: this.lastError,
        windowId: parsed?.windowId ?? null,
        windowTitle: parsed?.windowTitle ?? '',
        lastPollAt: this.lastPollAt,
      },
      wechat: parsed
        ? {
            activeChat: parsed.activeChat,
            sessions: parsed.sessions.map((s) => ({
              name: s.name,
              inferredKind: s.inferredKind || 'group',
              unreadCount: s.unreadCount,
              mentionedMe: s.mentionedMe,
              muted: s.muted,
              timeText: s.timeText,
              lastSender: s.lastSender,
              lastPreview: s.lastPreview,
              selected: s.selected,
            })),
            visibleMessages: enrichedVisible,
            hasDraft: Boolean(parsed.inputBox?.text && parsed.inputBox.text.trim()),
          }
        : null,
      groupStats,
      chatMemories,
      timezoneLabel: formatTimezoneLabel(this.tzOffsetMin),
      currentClock: formatClockTime(nowTs, this.tzOffsetMin),
      logs: this.logs.slice(0, 80).map((entry) =>
        entry && typeof entry.ts === 'number'
          ? { ...entry, time: formatClockTime(entry.ts, this.tzOffsetMin) }
          : entry
      ),
      models: modelsMeta,
      imageGen: {
        available: Boolean(this.isImageGenAvailable()),
        todayCount: this.imageGenDayKey === getDayKey(nowTs, this.tzOffsetMin) ? this.imageGenTodayCount : 0,
        dailyMax: this.settings.imageGenDailyMax,
      },
      vision: {
        available: Boolean(this.isVisionAvailable()),
        enabled: Boolean(this.settings.visionEnabled),
        mode: this.settings.visionMode,
      },
      webSearch: {
        available: Boolean(this.isWebSearchAvailable()),
        enabled: Boolean(this.settings.webSearchEnabled),
        todayCount: this.webSearchDayKey === getDayKey(nowTs, this.tzOffsetMin) ? this.webSearchTodayCount : 0,
        dailyMax: this.settings.webSearchDailyMax,
      },
      usageToday: this.getUsageSummary ? this.getUsageSummary('today').totals : null,
    };
  }
}

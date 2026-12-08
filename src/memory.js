/**
 * Per-chat isolated long-term memory cards (facts + rolling topic summary).
 * Inspired by dsh-onebot-channel, qq-companion-bot, and MaiBot memory isolation.
 *
 * Each group or private chat owns its own isolated memory card.
 * Private chat memories are NEVER shared with groups, and Group A memories never leak to Group B.
 */

export function createEmptyMemory() {
  return {
    summary: '',
    facts: [], // Array<{ id: string, text: string, category: string, pinned: boolean, updatedAt: number }>
    pendingSinceSummary: 0,
    lastConsolidatedAt: 0,
  };
}

export function hydrateMemory(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyMemory();
  const facts = Array.isArray(raw.facts)
    ? raw.facts
        .filter((f) => f && typeof f.text === 'string' && f.text.trim())
        .map((f, idx) => ({
          id: String(f.id || `m-${idx + 1}`),
          text: f.text.trim().slice(0, 100),
          category: String(f.category || 'fact').trim(),
          pinned: Boolean(f.pinned),
          updatedAt: typeof f.updatedAt === 'number' ? f.updatedAt : Date.now(),
        }))
    : [];
  return {
    summary: typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 220) : '',
    facts,
    pendingSinceSummary: typeof raw.pendingSinceSummary === 'number' ? raw.pendingSinceSummary : 0,
    lastConsolidatedAt: typeof raw.lastConsolidatedAt === 'number' ? raw.lastConsolidatedAt : 0,
  };
}

export function addMemoryFact(memory, text, options = {}) {
  const clean = String(text || '').trim().slice(0, 100);
  if (!clean) return null;

  const nowTs = options.now || Date.now();
  const maxFacts = Math.max(3, Number(options.maxFacts) || 12);
  const category = String(options.category || (options.pinned ? 'manual' : 'fact')).trim();
  const pinned = Boolean(options.pinned);

  // Deduplicate exact or near-identical fact
  const norm = clean.toLowerCase();
  const existing = memory.facts.find((f) => f.text.toLowerCase() === norm);
  if (existing) {
    existing.updatedAt = nowTs;
    if (pinned) existing.pinned = true;
    return existing;
  }

  const item = {
    id: `m-${nowTs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: clean,
    category,
    pinned,
    updatedAt: nowTs,
  };
  memory.facts.push(item);

  // Enforce cap by pruning oldest unpinned facts first
  while (memory.facts.length > maxFacts) {
    const unpinnedIdx = memory.facts.findIndex((f) => !f.pinned);
    if (unpinnedIdx === -1) {
      memory.facts.shift();
    } else {
      memory.facts.splice(unpinnedIdx, 1);
    }
  }
  return item;
}

export function deleteMemoryFact(memory, factId) {
  const idx = memory.facts.findIndex((f) => f.id === factId);
  if (idx === -1) return false;
  memory.facts.splice(idx, 1);
  return true;
}

/**
 * Format an isolated memory card into a compact prompt block (~260 chars max)
 * so it adds context without burning tokens.
 */
export function formatMemoryForPrompt(memory, kind = 'group', relationNote = '') {
  const lines = [];
  if (relationNote && relationNote.trim()) {
    lines.push(`关系备注：${relationNote.trim()}`);
  }
  if (memory?.summary) {
    lines.push(`近期聊过：${memory.summary}`);
  }
  if (Array.isArray(memory?.facts) && memory.facts.length > 0) {
    const compactFacts = memory.facts
      .slice(-10)
      .map((f) => f.text)
      .join('；');
    lines.push(
      kind === 'private'
        ? `记得关于对方和你们的事：${compactFacts}`
        : `记得这个群的梗/话题/群友印象：${compactFacts}`
    );
  }
  if (lines.length === 0) return '';
  return lines.join('\n').slice(0, 320);
}

/**
 * Build prompt for background LLM memory consolidation (strictly single-chat scoped).
 */
export function buildMemoryConsolidationPrompt({ chatName, kind, memory, recentMessages }) {
  const existingFacts = (memory?.facts || [])
    .map((f) => `[${f.id}]${f.pinned ? '(固定)' : ''} ${f.text}`)
    .join('\n');

  const transcript = (recentMessages || [])
    .slice(-24)
    .map((m) => {
      const who = m.fromSelf ? '我' : m.sender || (kind === 'private' ? chatName : '群友');
      return `${who}: ${m.text}`;
    })
    .join('\n');

  const scopeDesc =
    kind === 'private'
      ? `这是你和「${chatName}」的私聊。提取关于对方的长期偏好、称呼、近况、约定或你们之间的共同话题。`
      : `这是微信群「${chatName}」。提取这个群常聊的话题、群内黑话/梗、固定活动或某位群友的明显特征。`;

  const system = [
    '你是一个极简聊天记忆整理器，只输出严格 JSON，不要输出 Markdown 代码块或任何多余文字。',
    scopeDesc,
    '规则：',
    '1. 只记有长期价值的事实（偏好、常玩游戏、身份、近期计划、群梗），忽略“笑死”“嗯”“图片”等无意义水话。',
    '2. 每条事实控制在 6~24 字，不要重复已有记忆。',
    '3. 不要删除标有 (固定) 的记忆；只有在已有记忆明显过时或被更正时才放进 remove。',
    '4. summary 用一句话（<=60字）概括最近聊了什么；如果没有值得新增的，add 留空数组 []。',
    '输出格式：{"summary":"...","add":["新事实1"],"remove":["旧id"]}',
  ].join('\n');

  const user = [
    `当前摘要：${memory?.summary || '（无）'}`,
    `已有记忆：\n${existingFacts || '（无）'}`,
    '',
    `最近聊天记录：\n${transcript || '（无）'}`,
    '',
    '请输出更新后的 JSON：',
  ].join('\n');

  return { system, user };
}

/**
 * Safely parse LLM JSON output for memory consolidation.
 */
export function parseConsolidationOutput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 140) : null,
      add: Array.isArray(parsed.add)
        ? parsed.add.map((s) => String(s || '').trim()).filter((s) => s.length >= 2)
        : [],
      remove: Array.isArray(parsed.remove)
        ? parsed.remove.map((s) => String(s || '').trim()).filter(Boolean)
        : [],
    };
  } catch {
    return null;
  }
}

export function applyConsolidationPatch(memory, patch, options = {}) {
  if (!patch) return { added: 0, removed: 0, summaryUpdated: false };
  const nowTs = options.now || Date.now();
  const maxFacts = Math.max(3, Number(options.maxFacts) || 12);

  let removed = 0;
  for (const id of patch.remove || []) {
    const target = memory.facts.find((f) => f.id === id);
    if (target && !target.pinned) {
      deleteMemoryFact(memory, id);
      removed += 1;
    }
  }

  let added = 0;
  for (const factText of (patch.add || []).slice(0, 4)) {
    const beforeLen = memory.facts.length;
    const item = addMemoryFact(memory, factText, { now: nowTs, maxFacts, pinned: false, category: 'auto' });
    if (item && memory.facts.length >= beforeLen) {
      added += 1;
    }
  }

  let summaryUpdated = false;
  if (patch.summary) {
    memory.summary = patch.summary;
    summaryUpdated = true;
  }
  memory.pendingSinceSummary = 0;
  memory.lastConsolidatedAt = nowTs;

  return { added, removed, summaryUpdated };
}

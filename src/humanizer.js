/**
 * Anti-AI cleaner, SKIP detector, burst splitter, and human typing delay calculator.
 * Inspired by MaiBot, dsh-qq-bridge, dsh-huoren, and astrbot_plugin_human_reply.
 */

const SKIP_RE = /^(?:\[?\s*SKIP\s*\]?|<\s*skip\s*\/?>|SKIP\s*[（(].*[）)]|不回复|跳过)$/i;

const ROBOTIC_OPENER_RE = /^(?:好的[，,。！!]?\s*|当然可以[，,。！!]?\s*|没问题[，,。！!]?\s*|明白了[，,。！!]?\s*|收到[，,。！!]?\s*|作为(?:一个)?AI[，,。]?\s*)/i;

const SELF_DENY_AI_RE = /(?:作为一个(?:人工智能|AI|语言模型)|我是(?:一个)?(?:AI|机器人|大模型|语言模型)|很高兴为你(?:解答|服务)|有什么我可以帮)/i;

const IMAGE_TAG_LINE_RE = /^\[\[(?:生图|画图|图片|image)\s*[:：]\s*(.+?)\]\]$/i;
const IMAGE_TAG_INLINE_RE = /\[\[(?:生图|画图|图片|image)\s*[:：]\s*(.+?)\]\]/gi;
const SEARCH_TAG_RE = /\[\[(?:搜索|联网搜索|查一下|search)\s*[:：]\s*(.+?)\]\]/i;
const SEARCH_TAG_GLOBAL_RE = /\[\[(?:搜索|联网搜索|查一下|search)\s*[:：]\s*(.+?)\]\]/gi;

/**
 * Extract an on-demand web search query if the model requested [[搜索: ...]].
 */
export function extractSearchQuery(rawText) {
  const m = SEARCH_TAG_RE.exec(String(rawText || '').trim());
  return m ? m[1].trim().slice(0, 120) : '';
}

/**
 * Detect whether the LLM decided to stay silent.
 */
export function isSkipDecision(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return true;
  if (SKIP_RE.test(trimmed)) return true;
  // Also catch "SKIP\n..." where first line is explicitly SKIP
  const firstLine = trimmed.split(/\r?\n/)[0].trim();
  if (/^\[?SKIP\]?$/i.test(firstLine)) return true;
  return false;
}

/**
 * Strip markdown formatting and accidental AI-style artifacts.
 */
export function cleanSingleBubble(text, options = {}) {
  let s = String(text || '').trim();
  if (!s) return '';

  // Remove wrapping quotes the model occasionally adds around a reply
  if ((s.startsWith('「') && s.endsWith('」')) || (s.startsWith('"') && s.endsWith('"'))) {
    const inner = s.slice(1, -1).trim();
    if (inner && !inner.includes('」') && !inner.includes('"')) {
      s = inner;
    }
  }

  // Strip Markdown bold/italic/code/headings/list bullets
  s = s.replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z0-9_-]*\n?|```/g, '').trim());
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  s = s.replace(/__([^_]+)__/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  s = s.replace(/^#{1,6}\s+/gm, '');
  s = s.replace(/^\s*[-*•]\s+/gm, '');
  s = s.replace(/^\s*\d+\.\s+/gm, '');

  // Optional robotic opener removal (only when something remains after it)
  if (options.stripRoboticOpener !== false) {
    const stripped = s.replace(ROBOTIC_OPENER_RE, '').trim();
    if (stripped.length >= 2) {
      s = stripped;
    }
  }

  // Strip single trailing Chinese period on short chat bubbles ("笑死了。" -> "笑死了")
  // Never touch "?", "？", "!", "！", "~", "...", "……"
  if (options.stripTrailingPeriod !== false) {
    if (s.endsWith('。') && !s.endsWith('。。') && s.length <= 45) {
      s = s.slice(0, -1).trim();
    }
  }

  // Collapse excess internal spaces (preserve single space between Latin words)
  s = s.replace(/[ \t]{2,}/g, ' ').trim();
  return s;
}

/**
 * Split a long single line by sentence punctuation when it exceeds threshold.
 */
function splitLongLine(line, thresholdChars, maxParts) {
  if (!line || line.length <= thresholdChars || maxParts <= 1) {
    return [line];
  }
  const parts = [];
  const regex = /[^。！？!?~…\n]+[。！？!?~…]*\s*/g;
  const sentences = (line.match(regex) || [line]).map((x) => x.trim()).filter(Boolean);

  if (sentences.length <= 1) {
    // Try splitting on a Chinese comma near the middle
    const commaIdx = line.indexOf('，', Math.floor(line.length * 0.35));
    if (commaIdx > 2 && commaIdx < line.length - 3) {
      return [line.slice(0, commaIdx).trim(), line.slice(commaIdx + 1).trim()];
    }
    return [line];
  }

  let current = '';
  for (const seg of sentences) {
    if (!current) {
      current = seg;
    } else if ((current + seg).length <= thresholdChars) {
      current += seg;
    } else {
      parts.push(current);
      current = seg;
    }
  }
  if (current) parts.push(current);

  if (parts.length <= maxParts) return parts;
  const kept = parts.slice(0, maxParts - 1);
  kept.push(parts.slice(maxParts - 1).join(' '));
  return kept;
}

/**
 * Turn raw LLM output into clean, human-like WeChat bubbles and optional Vertex AI image prompts.
 * Returns { skipped: boolean, reason?: string, bubbles: string[], imagePrompts: string[] }
 */
export function humanizeReply(rawText, settings = {}) {
  if (isSkipDecision(rawText)) {
    return { skipped: true, reason: 'model-skip', bubbles: [], imagePrompts: [] };
  }

  const text = String(rawText || '').trim();
  if (SELF_DENY_AI_RE.test(text)) {
    return { skipped: true, reason: 'blocked-ai-phrase', bubbles: [], imagePrompts: [] };
  }

  const maxBubbles = Math.max(1, Number(settings.maxBubbles) || 2);
  const splitThreshold = Math.max(15, Number(settings.splitThresholdChars) || 36);
  const maxChars = Math.max(10, Number(settings.maxReplyChars) || 45);
  const allowImageGen = settings.imageGenEnabled !== false;

  // Split by explicit newlines first (model's own bubble cadence)
  const rawLines = text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const imagePrompts = [];
  let chunks = [];

  for (const line of rawLines) {
    // Full-line [[生图: ...]] tag
    const exactImg = IMAGE_TAG_LINE_RE.exec(line);
    if (exactImg) {
      const promptText = exactImg[1].trim();
      if (allowImageGen && promptText && imagePrompts.length < 1) {
        imagePrompts.push(promptText);
      }
      continue;
    }

    // Inline [[生图: ...]] or stray [[搜索: ...]] tags mixed with text
    let textOnly = line
      .replace(IMAGE_TAG_INLINE_RE, (_full, inner) => {
        const promptText = String(inner || '').trim();
        if (allowImageGen && promptText && imagePrompts.length < 1) {
          imagePrompts.push(promptText);
        }
        return '';
      })
      .replace(SEARCH_TAG_GLOBAL_RE, '')
      .trim();

    const cleaned = cleanSingleBubble(textOnly, settings);
    if (!cleaned || isSkipDecision(cleaned)) continue;
    const subParts = splitLongLine(cleaned, splitThreshold, maxBubbles);
    for (const part of subParts) {
      const p = cleanSingleBubble(part, settings);
      if (p) chunks.push(p);
    }
  }

  if (chunks.length === 0 && imagePrompts.length === 0) {
    return { skipped: true, reason: 'empty-after-clean', bubbles: [], imagePrompts: [] };
  }

  if (chunks.length > maxBubbles) {
    chunks = chunks.slice(0, maxBubbles);
  }

  chunks = chunks.map((chunk) => {
    const limit = Math.max(maxChars * 2, 120);
    if (chunk.length <= limit) return chunk;
    const cut = chunk.slice(0, limit);
    const lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'), cut.lastIndexOf('，'));
    return (lastStop >= limit * 0.5 ? cut.slice(0, lastStop) : cut).trim();
  });

  return {
    skipped: false,
    bubbles: chunks.filter(Boolean),
    imagePrompts,
  };
}

/**
 * Calculate human-like reading + typing delay (ms) for a bubble.
 * Aligned with MaiBot / dsh-huoren / dsh-qq-bridge timing curves.
 */
export function calculateTypingDelayMs(text, index, settings = {}, rng = Math.random) {
  const s = String(text || '');
  const charMs = Number(settings.charDelayMs ?? 110);
  const readMs = index === 0 ? Number(settings.readDelayMs ?? 1200) : 250;
  const minMs = Number(settings.minDelayMs ?? 700);
  const maxMs = Number(settings.maxDelayMs ?? 5000);
  const jitter = Number(settings.delayJitter ?? 0.3);

  let typingMs = 0;
  for (const ch of s) {
    if (/\s/.test(ch)) {
      typingMs += charMs * 0.2;
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      typingMs += charMs * 0.55;
    } else if (/[，,。！？!?~…]/.test(ch)) {
      typingMs += charMs * 1.1;
    } else {
      // Chinese / CJK character
      typingMs += charMs;
    }
  }

  // Single-character hesitation ("？", "6", "草" still takes a tiny reaction pause)
  if (s.length <= 2) {
    typingMs += 300;
  }

  const raw = readMs + typingMs;
  const factor = 1 + (rng() * 2 - 1) * jitter;
  return Math.round(Math.min(maxMs, Math.max(minMs, raw * factor)));
}

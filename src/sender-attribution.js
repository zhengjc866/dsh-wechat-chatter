/**
 * Group chat speaker attribution helpers.
 *
 * Layer 1 (0 tokens): correlates incoming messages with WeChat's session list preview
 * ("sender: preview") and quoted message headers ("引用 <name> 的消息").
 * Layer 2 (cached vision): when multiple group members speak in a single poll or when
 * seeding visible group history, runs a single compact multimodal call against the
 * WeChat window screenshot to read the exact nickname above each bubble and detect
 * self-sent green bubbles on the right, caching results onto chat.context.
 */

const QUOTE_SENDER_RE = /引用\s+([^\n:：]{1,36}?)\s+的消息\s*[:：]/;
const QUOTE_FULL_RE = /^([\s\S]*?)\n?引用\s+([^\n:：]{1,36}?)\s+的消息\s*[:：]\s*([\s\S]*)$/;

export function extractQuotedSender(text) {
  const m = QUOTE_SENDER_RE.exec(String(text || ''));
  return m ? m[1].trim() : '';
}

export function parseQuotedMessage(text) {
  const m = QUOTE_FULL_RE.exec(String(text || '').trim());
  if (!m) return null;
  return {
    replyText: m[1].trim(),
    quotedSender: m[2].trim(),
    quotedContent: m[3].trim(),
  };
}

/**
 * Determine whether an incoming WeChat message is quoting one of our own previously sent messages.
 * Matches either by nickname (botNames / learned selfNames) OR by exact/truncated match against
 * messages we actually sent in this chat (auto-learning the self nickname for future quotes).
 */
export function detectQuotingSelf(
  msgText,
  { botNames = [], selfNames = [], contextMessages = [], recentSelfSent = [], selfSentArchive = [] } = {}
) {
  const parsed = parseQuotedMessage(msgText);
  if (!parsed || !parsed.quotedSender) {
    return { isQuotingSelf: false, quotedSender: '', quotedContent: '', reason: '' };
  }

  const { quotedSender, quotedContent } = parsed;
  const senderLower = quotedSender.toLowerCase();

  // 1. Check explicit botNames or previously learned selfNames for this chat
  const knownSelf = [...(botNames || []), ...(selfNames || [])]
    .map((n) => String(n || '').trim())
    .filter(Boolean);
  if (knownSelf.some((n) => n.toLowerCase() === senderLower)) {
    return {
      isQuotingSelf: true,
      quotedSender,
      quotedContent,
      learnedSelfName: '',
      reason: 'quoted-sender',
    };
  }

  // 2. Match quotedContent against our own previously sent messages in this chat
  const cleanQuoted = quotedContent.replace(/\s+/g, ' ').trim();
  const cleanPrefix = cleanQuoted.replace(/(?:\.\.\.|…)+$/, '').trim();
  const isGenericMedia = /^(?:\[?(?:图片|动画表情|表情|语音|视频|文件|链接)\]?)$/.test(cleanQuoted);

  if (cleanQuoted && !isGenericMedia) {
    const candidates = new Set();
    for (const m of contextMessages || []) {
      if (m?.fromSelf && typeof m.text === 'string') {
        const t = m.text.replace(/\s+/g, ' ').trim();
        if (t) candidates.add(t);
      }
    }
    for (const s of recentSelfSent || []) {
      if (s?.text) {
        const t = String(s.text).replace(/\s+/g, ' ').trim();
        if (t) candidates.add(t);
      }
    }
    for (const s of selfSentArchive || []) {
      if (s) {
        const t = String(s).replace(/\s+/g, ' ').trim();
        if (t) candidates.add(t);
      }
    }

    for (const sent of candidates) {
      if (sent.length < 2) continue; // Avoid false positives on single-char "？" / "1"
      if (
        sent === cleanQuoted ||
        (cleanPrefix.length >= 6 && cleanQuoted !== cleanPrefix && sent.startsWith(cleanPrefix))
      ) {
        return {
          isQuotingSelf: true,
          quotedSender,
          quotedContent,
          learnedSelfName: quotedSender,
          reason: 'quoted-content',
        };
      }
    }
  }

  return {
    isQuotingSelf: false,
    quotedSender,
    quotedContent,
    learnedSelfName: '',
    reason: '',
  };
}

export function rememberMember(memberList, name, maxMembers = 36) {
  const clean = String(name || '').trim();
  if (!clean || clean === '我' || clean === '群友') return memberList;
  const idx = memberList.indexOf(clean);
  if (idx !== -1) memberList.splice(idx, 1);
  memberList.unshift(clean);
  if (memberList.length > maxMembers) {
    memberList.length = maxMembers;
  }
  return memberList;
}

/**
 * Check whether an incoming group message matches the session list's latest preview text.
 */
export function matchesSessionPreview(msgText, isMedia, lastPreview) {
  const cleanText = String(msgText || '').trim();
  const cleanPreview = String(lastPreview || '').trim();
  if (!cleanPreview) return true; // Empty preview often happens when WeChat hasn't updated preview yet

  if (cleanText === cleanPreview) return true;

  // Truncated preview ending in "..." or "…"
  const previewPrefix = cleanPreview.replace(/(?:\.\.\.|…)+$/, '').trim();
  if (previewPrefix.length >= 2 && cleanText.startsWith(previewPrefix)) {
    return true;
  }

  // First line of a quoted message matches preview
  const firstLine = cleanText.split(/\r?\n/)[0].trim();
  if (firstLine && (firstLine === cleanPreview || (previewPrefix.length >= 2 && firstLine.startsWith(previewPrefix)))) {
    return true;
  }

  // Media placeholders: "[图片]" vs "图片", "[动画表情]" vs "动画表情"
  if (isMedia && /^\[?(?:图片|动画表情|表情|语音|视频|链接|文件)\]?$/.test(cleanPreview)) {
    return true;
  }

  return false;
}

/**
 * Build a compact prompt asking a multimodal vision model to identify the exact sender
 * nickname (or self green bubble on the right) for each visible group message on screen.
 */
export function buildSenderAttributionPrompt(visibleMessages, knownMembers = []) {
  const numbered = (visibleMessages || [])
    .map((m, idx) => {
      const oneLine = String(m.text || '').replace(/\s+/g, ' ').slice(0, 80);
      return `${idx}: ${oneLine}`;
    })
    .join('\n');

  const knownHint =
    Array.isArray(knownMembers) && knownMembers.length > 0
      ? `本群已知群友昵称参考（拼写优先对齐）：${knownMembers.slice(0, 20).join('、')}`
      : '';

  const system = [
    '你是微信群聊发言人识别助手，只输出严格 JSON，不要输出 Markdown 代码块或多余解释。',
    '请查看微信窗口截图右侧的聊天消息区：',
    '- 左侧深色/浅色气泡是群友发的消息，气泡正上方的小字就是该群友的昵称；',
    '- 如果同一人连续发了多条，昵称通常显示在气泡上方，请准确识别；',
    '- 右侧绿色气泡（头像在最右侧）是“我”自己发的消息，请标记 isSelf: true, sender: "我"；',
    '- 忽略左侧会话列表，只对照下面编号的右侧消息条目返回发言人。',
    '严格输出格式：{"items":[{"index":0,"sender":"群友昵称","isSelf":false}]}',
  ].join('\n');

  const user = [
    knownHint,
    '请按编号识别右侧聊天区每条可见消息的发言人：',
    numbered,
    '只返回能从截图中看清的条目 JSON：',
  ]
    .filter(Boolean)
    .join('\n');

  return { system, user };
}

/**
 * Safely parse JSON output from the visual sender attribution model.
 */
export function parseSenderAttributionOutput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return [];

  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return [];

  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!parsed || !Array.isArray(parsed.items)) return [];
    const results = [];
    for (const item of parsed.items) {
      if (!item || typeof item !== 'object') continue;
      const index = Number(item.index);
      if (!Number.isInteger(index) || index < 0) continue;
      const isSelf = Boolean(item.isSelf) || item.sender === '我' || item.sender === '[我]';
      const sender = isSelf ? '我' : String(item.sender || '').trim().slice(0, 40);
      if (!isSelf && (!sender || sender === '群友' || sender === '未知')) continue;
      results.push({ index, sender, isSelf });
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Apply visual attribution results back onto `chat.context` (matching from the tail
 * by visible message text) and update `knownMembers`.
 * Returns number of context messages updated.
 */
export function applySenderAttribution(contextMessages, visibleMessages, attributedItems, knownMembers = []) {
  if (!Array.isArray(attributedItems) || attributedItems.length === 0) return 0;

  const byIndex = new Map();
  for (const item of attributedItems) {
    byIndex.set(item.index, item);
  }

  let updated = 0;
  // Walk backwards through visibleMessages and align against the tail of contextMessages
  let ctxCursor = contextMessages.length - 1;
  for (let vIdx = visibleMessages.length - 1; vIdx >= 0 && ctxCursor >= 0; vIdx--) {
    const vis = visibleMessages[vIdx];
    const attr = byIndex.get(vIdx);
    if (!vis) continue;

    // Find matching context message at or slightly before ctxCursor
    let matchIdx = -1;
    const minSearch = Math.max(0, ctxCursor - 6);
    for (let c = ctxCursor; c >= minSearch; c--) {
      if (contextMessages[c]?.text === vis.text) {
        matchIdx = c;
        break;
      }
    }
    if (matchIdx === -1) continue;
    ctxCursor = matchIdx - 1;

    if (!attr) continue;
    const target = contextMessages[matchIdx];
    if (attr.isSelf) {
      if (!target.fromSelf || target.sender !== '我') {
        target.fromSelf = true;
        target.sender = '我';
        updated += 1;
      }
    } else if (attr.sender) {
      rememberMember(knownMembers, attr.sender);
      if (!target.sender || target.sender === '群友') {
        target.sender = attr.sender;
        target.fromSelf = false;
        updated += 1;
      }
    }
  }

  return updated;
}

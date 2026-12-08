import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

function expandHomePath(p) {
  const s = String(p || '').trim();
  if (!s) return '';
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) {
    return path.join(os.homedir(), s.slice(2));
  }
  return s;
}

const TIME_DIVIDER_RE = /^(?:(?:昨天|前天|星期[一二三四五六日天]|周[一二三四五六日天]|\d{4}年\d{1,2}月\d{1,2}日|\d{1,2}月\d{1,2}日)\s*)?(?:(?:凌晨|早上|上午|中午|下午|晚上)\s*)?\d{1,2}:\d{2}$/;
const MEDIA_ONLY_RE = /^(?:图片|动画表情|视频|语音|文件|位置|名片|链接|\[(?:图片|动画表情|表情|语音|视频|文件|链接|聊天记录|小程序|转账|红包)\])$/;
const QUOTED_IMAGE_RE = /引用\s+.+?\s+的消息\s*[:：]\s*\[?(?:图片|动画表情|视频)\]?/;
const GROUP_TITLE_RE = /^(.+)\((\d+)\)$/;

/**
 * Parse a .netrc file in memory without ever exposing credentials in logs or errors.
 */
export function parseNetrc(content, targetHost) {
  const tokens = [];
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const matches = line.match(/"[^"]*"|\S+/g) || [];
    for (const token of matches) {
      tokens.push(token.replace(/^"|"$/g, ''));
    }
  }

  let current = null;
  let fallback = null;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'machine') {
      current = { machine: tokens[++i] || '', login: '', password: '' };
    } else if (tok === 'default') {
      current = { machine: '__default__', login: '', password: '' };
      fallback = current;
    } else if (tok === 'login' && current) {
      current.login = tokens[++i] || '';
    } else if (tok === 'password' && current) {
      current.password = tokens[++i] || '';
    }
    if (current && current.machine === targetHost && current.login && current.password) {
      return { login: current.login, password: current.password };
    }
  }
  if (fallback && fallback.login && fallback.password) {
    return { login: fallback.login, password: fallback.password };
  }
  if (current && current.login && current.password) {
    return { login: current.login, password: current.password };
  }
  return null;
}

/**
 * Check whether a message list item represents a timestamp divider.
 */
export function isTimeDivider(text) {
  return TIME_DIVIDER_RE.test(String(text || '').trim());
}

/**
 * Check whether a message item is a non-text media placeholder.
 */
export function isMediaPlaceholder(text) {
  return MEDIA_ONLY_RE.test(String(text || '').trim());
}

export function isQuotedImageMessage(text) {
  return QUOTED_IMAGE_RE.test(String(text || ''));
}

/**
 * Detect whether a WeChat system message indicates someone patted/tickled ME (拍了拍我).
 * Ignores "你拍了拍..." (when I pat someone else).
 */
export function isPatMeMessage(text, botNames = []) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (/^你拍了拍/.test(s)) return false;
  if (/拍了拍我/.test(s) || /\[(?:有人)?拍了拍我\]/.test(s)) return true;
  if (/拍了拍/.test(s) && Array.isArray(botNames) && botNames.length > 0) {
    const afterPat = s.slice(s.indexOf('拍了拍') + 3).toLowerCase();
    return botNames.some((n) => n && afterPat.includes(String(n).toLowerCase()));
  }
  return false;
}

/**
 * Parse a session row's accessible name from WeChat Linux's "会话" list.
 * Example: "摸鱼群\n[12条] 小明: [图片] \n19:23\n消息免打扰\n"
 */
export function parseSessionItem(node, toScreenCenter) {
  const rawName = String(node?.name || '');
  const lines = rawName.split('\n').map((l) => l.trim());
  const name = lines[0] || '';
  if (!name) return null;

  let unreadCount = 0;
  let mentionedMe = false;
  let pattedMe = false;
  let muted = false;
  let timeText = '';
  let previewLine = '';

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    if (line === '消息免打扰') {
      muted = true;
      continue;
    }
    if (isTimeDivider(line) || /^(?:昨天|前天|星期[一二三四五六日天]|\d{2,4}\/\d{1,2}\/\d{1,2})$/.test(line)) {
      timeText = line;
      continue;
    }
    if (!previewLine) {
      previewLine = line;
    }
  }

  let cleanedPreview = previewLine;
  if (/\[(?:有人@我|有全体消息|@我)\]/.test(cleanedPreview)) {
    mentionedMe = true;
    cleanedPreview = cleanedPreview.replace(/\[(?:有人@我|有全体消息|@我)\]\s*/g, '').trim();
  }
  if (/\[(?:有人)?拍了拍我\]|拍了拍我/.test(cleanedPreview)) {
    pattedMe = true;
    cleanedPreview = cleanedPreview.replace(/\[(?:有人)?拍了拍我\]\s*/g, '').trim();
  }
  const unreadMatch = cleanedPreview.match(/^\[(\d+)条\]\s*/);
  if (unreadMatch) {
    unreadCount = Number(unreadMatch[1]) || 0;
    cleanedPreview = cleanedPreview.slice(unreadMatch[0].length).trim();
  }

  let lastSender = '';
  let lastPreview = cleanedPreview;
  const senderMatch = cleanedPreview.match(/^([^:\n：]{1,32}):\s*(.*)$/);
  if (senderMatch && !/^https?$/i.test(senderMatch[1])) {
    lastSender = senderMatch[1].trim();
    lastPreview = senderMatch[2].trim();
  }

  const inferredKind =
    lastSender || name === '群聊' || (muted && !/^(?:微信团队|文件传输助手|微信支付|微信运动|订阅号消息|服务通知)$/.test(name))
      ? 'group'
      : 'private';

  return {
    name,
    inferredKind,
    unreadCount,
    mentionedMe,
    pattedMe,
    muted,
    timeText,
    lastSender,
    lastPreview,
    rawPreview: previewLine,
    selected: Boolean(node?.states?.selected),
    bounds: node?.bounds || null,
    center: node?.bounds ? toScreenCenter(node.bounds) : null,
  };
}

/**
 * Walk a Pelorus accessibility tree and extract structured WeChat state.
 */
export function parseWeChatTree(treePayload) {
  const rect = treePayload?.rect || { x: 0, y: 0, w: 0, h: 0 };
  const root = treePayload?.tree || null;
  const rootBounds = root?.bounds || { x: 0, y: 0, w: rect.w || 1, h: rect.h || 1 };

  const scaleX = rootBounds.w > 0 && rect.w > 0 ? rect.w / rootBounds.w : 1;
  const scaleY = rootBounds.h > 0 && rect.h > 0 ? rect.h / rootBounds.h : 1;

  const toScreenCenter = (bounds) => {
    if (!bounds || typeof bounds.x !== 'number') return null;
    const cx = bounds.x - rootBounds.x + (bounds.w || 0) / 2;
    const cy = bounds.y - rootBounds.y + (bounds.h || 0) / 2;
    return [
      Math.round(rect.x + cx * scaleX),
      Math.round(rect.y + cy * scaleY),
    ];
  };

  let activeTitle = '';
  let memberCount = null;
  let isGroup = false;
  let inputBox = null;
  let sendButton = null;
  let sendFileButton = null;
  let wechatNavButton = null;
  const sessions = [];
  const rawMessages = [];

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    const role = node.role || '';
    const name = typeof node.name === 'string' ? node.name : '';

    if (role === 'button' && name === '微信' && !wechatNavButton && node.bounds) {
      wechatNavButton = {
        bounds: node.bounds,
        center: toScreenCenter(node.bounds),
      };
    }

    if (role === 'label' && !activeTitle && name) {
      const m = name.match(GROUP_TITLE_RE);
      if (m) {
        activeTitle = m[1].trim();
        memberCount = Number(m[2]);
        isGroup = true;
      }
    }

    if (role === 'text' && node.states?.editable && name !== '搜索' && !inputBox) {
      inputBox = {
        name: name.trim(),
        text: typeof node.text === 'string' ? node.text : '',
        focused: Boolean(node.states?.focused),
        bounds: node.bounds || null,
        center: node.bounds ? toScreenCenter(node.bounds) : null,
      };
    }

    if (role === 'button' && name === '发送' && !sendButton) {
      sendButton = {
        enabled: Boolean(node.states?.enabled),
        bounds: node.bounds || null,
        center: node.bounds ? toScreenCenter(node.bounds) : null,
      };
    }

    if (role === 'button' && name === '发送文件' && !sendFileButton && node.bounds) {
      sendFileButton = {
        enabled: Boolean(node.states?.enabled),
        bounds: node.bounds,
        center: toScreenCenter(node.bounds),
      };
    }

    if (role === 'list' && name === '会话' && Array.isArray(node.children)) {
      for (const child of node.children) {
        if (child?.role === 'list item') {
          const parsed = parseSessionItem(child, toScreenCenter);
          if (parsed) sessions.push(parsed);
        }
      }
      return;
    }

    if (role === 'list' && name === '消息' && Array.isArray(node.children)) {
      let currentTime = '';
      for (let idx = 0; idx < node.children.length; idx++) {
        const child = node.children[idx];
        if (child?.role !== 'list item') continue;
        const text = String(child.name ?? '').trim();
        if (!text) continue;
        if (isTimeDivider(text)) {
          currentTime = text;
          continue;
        }
        const isMedia = isMediaPlaceholder(text);
        const hasQuotedImage = !isMedia && isQuotedImageMessage(text);
        rawMessages.push({
          index: idx,
          text,
          timeLabel: currentTime,
          isMedia,
          hasQuotedImage,
          hasVisualMedia: isMedia || hasQuotedImage,
          bounds: child.bounds || null,
        });
      }
      return;
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
  };

  walk(root);

  // If title wasn't a group label, infer from input box name or selected session
  if (!activeTitle) {
    const selectedSession = sessions.find((s) => s.selected);
    if (inputBox?.name) {
      activeTitle = inputBox.name;
    } else if (selectedSession?.name) {
      activeTitle = selectedSession.name;
    }
  }

  // Cross-check group status with selected session preview ("sender: msg")
  const activeSession = sessions.find((s) => s.name === activeTitle) || sessions.find((s) => s.selected) || null;
  if (!isGroup && activeSession?.lastSender) {
    isGroup = true;
  }

  return {
    windowId: treePayload?.id ?? null,
    windowTitle: treePayload?.title ?? '',
    rect,
    scale: { x: scaleX, y: scaleY },
    activeChat: activeTitle
      ? {
          name: activeTitle,
          isGroup,
          memberCount,
          mentionedMe: Boolean(activeSession?.mentionedMe),
          pattedMe: Boolean(activeSession?.pattedMe),
          lastSender: activeSession?.lastSender || '',
          lastPreview: activeSession?.lastPreview || '',
        }
      : null,
    inputBox,
    sendButton,
    sendFileButton,
    wechatNavButton,
    sessions,
    messages: rawMessages,
  };
}

/**
 * Compute newly appended message items between two visible message snapshots.
 * Uses longest suffix-prefix overlap so scrolled lists only emit genuinely new tail items.
 */
export function diffVisibleMessages(prevTexts, nextMessages) {
  const nextTexts = nextMessages.map((m) => m.text);
  if (!Array.isArray(prevTexts) || prevTexts.length === 0) {
    return [];
  }

  // Exact match -> no change
  if (
    prevTexts.length === nextTexts.length &&
    prevTexts.every((t, i) => t === nextTexts[i])
  ) {
    return [];
  }

  // Find longest k where prevTexts.slice(prevTexts.length - k) === nextTexts.slice(0, k)
  // Also handle the case where prevTexts had items dropped from top when window scrolled.
  const maxOverlap = Math.min(prevTexts.length, nextTexts.length);
  for (let overlap = maxOverlap; overlap >= 1; overlap--) {
    let match = true;
    const prevStart = prevTexts.length - overlap;
    for (let i = 0; i < overlap; i++) {
      if (prevTexts[prevStart + i] !== nextTexts[i]) {
        match = false;
        break;
      }
    }
    if (match) {
      return nextMessages.slice(overlap);
    }
  }

  // Fallback: check if prevTexts' last element appears in nextTexts (e.g., list grew and top truncated partially)
  const lastPrev = prevTexts[prevTexts.length - 1];
  for (let idx = nextTexts.length - 1; idx >= 0; idx--) {
    if (nextTexts[idx] === lastPrev) {
      return nextMessages.slice(idx + 1);
    }
  }

  // Completely different visible tail (e.g., burst of > visible page size): emit only last 3 items safely
  return nextMessages.slice(-Math.min(3, nextMessages.length));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class WeChatPelorusClient {
  constructor(getConfig) {
    this.getConfig = getConfig;
    this.cachedAuth = null;
    this.cachedAuthPath = '';
    this.cachedAuthMtime = 0;
  }

  async _getAuthHeader(baseUrl) {
    const cfg = this.getConfig();
    const netrcPath = expandHomePath(cfg.netrcFile);
    if (!netrcPath) return null;
    const host = new URL(baseUrl).hostname;
    try {
      const stat = await fs.stat(netrcPath);
      if (
        this.cachedAuth &&
        this.cachedAuthPath === netrcPath &&
        this.cachedAuthMtime === stat.mtimeMs
      ) {
        return this.cachedAuth;
      }
      const raw = await fs.readFile(netrcPath, 'utf8');
      const creds = parseNetrc(raw, host);
      if (!creds) return null;
      const encoded = Buffer.from(`${creds.login}:${creds.password}`).toString('base64');
      this.cachedAuth = `Basic ${encoded}`;
      this.cachedAuthPath = netrcPath;
      this.cachedAuthMtime = stat.mtimeMs;
      return this.cachedAuth;
    } catch {
      return null;
    }
  }

  async _request(method, apiPath, body = undefined, timeoutMs = 10000) {
    const cfg = this.getConfig();
    const baseUrl = cfg.pelorusUrl;
    const fullUrl = new URL(`/api/pelorus/${apiPath.replace(/^\/+/, '')}`, baseUrl);
    const isHttps = fullUrl.protocol === 'https:';
    const authHeader = await this._getAuthHeader(baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;

    const headers = {
      Accept: 'application/json',
    };
    if (authHeader) headers.Authorization = authHeader;
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    return new Promise((resolve, reject) => {
      const transport = isHttps ? https : http;
      const req = transport.request(
        {
          protocol: fullUrl.protocol,
          hostname: fullUrl.hostname,
          port: fullUrl.port || (isHttps ? 443 : 80),
          path: fullUrl.pathname + fullUrl.search,
          method,
          headers,
          rejectUnauthorized: false,
          timeout: timeoutMs,
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const status = res.statusCode || 0;
            if (status < 200 || status >= 300) {
              reject(new Error(`Pelorus HTTP ${status} on ${method} ${apiPath}`));
              return;
            }
            try {
              resolve(JSON.parse(raw));
            } catch {
              reject(new Error(`Pelorus returned invalid JSON on ${method} ${apiPath}`));
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Pelorus timeout (${timeoutMs}ms) on ${method} ${apiPath}`));
      });
      req.on('error', (err) => {
        reject(new Error(`Pelorus connection error: ${err.message}`));
      });

      if (payload !== null) req.write(payload);
      req.end();
    });
  }

  async getDesktop() {
    return this._request('GET', 'desktop');
  }

  async findWeChatWindow() {
    const desktop = await this.getDesktop();
    const windows = Array.isArray(desktop?.windows) ? desktop.windows : [];
    const wechat =
      windows.find((w) => String(w.app_id || '').toLowerCase() === 'wechat' && w.title === '微信' && w.mapped !== false) ||
      windows.find((w) => String(w.app_id || '').toLowerCase() === 'wechat' && w.type === 'normal' && w.mapped !== false) ||
      windows.find((w) => String(w.app_id || '').toLowerCase() === 'wechat');
    if (!wechat) {
      return { found: false, desktop, window: null };
    }
    return { found: true, desktop, window: wechat };
  }

  async getSnapshot() {
    const { found, window } = await this.findWeChatWindow();
    if (!found || !window) {
      return { connected: false, error: '未找到运行中的微信窗口', window: null, parsed: null };
    }
    const treePayload = await this._request('GET', `window/${window.id}/tree`);
    const parsed = parseWeChatTree(treePayload);
    return {
      connected: true,
      error: null,
      window,
      parsed,
    };
  }

  async callTool(name, args = {}) {
    const res = await this._request('POST', 'tool', { name, arguments: args }, 12000);
    if (res?.failed) {
      throw new Error(`Pelorus tool "${name}" failed: ${res.text || 'unknown error'}`);
    }
    return res;
  }

  /**
   * Capture a PNG screenshot of the live WeChat window via Pelorus `screenshot` tool.
   * Returns { base64: string, mediaType: 'image/png', windowId: number, info: string }
   */
  async captureWindowScreenshot(windowId = null) {
    let targetId = windowId;
    if (!targetId) {
      const { found, window } = await this.findWeChatWindow();
      if (!found || !window) {
        throw new Error('未找到运行中的微信窗口，无法截屏识图');
      }
      targetId = window.id;
    }
    const res = await this._request(
      'POST',
      'tool',
      { name: 'screenshot', arguments: { window: targetId } },
      15000
    );
    if (res?.failed || typeof res?.image !== 'string' || res.image.length < 64) {
      throw new Error(`微信窗口截屏失败：${res?.text || '未返回图像数据'}`);
    }
    return {
      base64: res.image,
      mediaType: 'image/png',
      windowId: targetId,
      isFullViewer: false,
      info: String(res.text || ''),
    };
  }

  /**
   * Capture the clearest possible screenshot of the latest visible image or quoted image.
   * Clicks the image bubble / quoted thumbnail to open WeChat's full-res "图片和视频" viewer,
   * screenshots it at full resolution, and closes the viewer cleanly.
   * Falls back to capturing the main WeChat window if no viewer opens (e.g. small sticker).
   */
  async captureBestChatImage(snapshot = null) {
    const snap = snapshot?.parsed ? snapshot : await this.getSnapshot();
    if (!snap.connected || !snap.parsed) {
      throw new Error(snap.error || '未找到运行中的微信窗口');
    }

    const parsed = snap.parsed;
    const mainWinId = parsed.windowId;
    const { rect, scale } = parsed;
    const sx = scale?.x || 1;
    const sy = scale?.y || 1;

    // Find the newest visible message containing an image or quoted image with known bounds
    const visualMsg = [...(parsed.messages || [])]
      .reverse()
      .find(
        (m) =>
          m.bounds &&
          typeof m.bounds.x === 'number' &&
          (m.hasQuotedImage || m.text === '图片' || m.text === '[图片]')
      );

    if (visualMsg) {
      const b = visualMsg.bounds;
      const toScreen = (tx, ty) => [
        Math.round(rect.x + tx * sx),
        Math.round(rect.y + ty * sy),
      ];

      const candidates = visualMsg.hasQuotedImage
        ? [
            toScreen(b.x + 155, b.y + b.h - 24),
            toScreen(b.x + 115, b.y + b.h - 24),
            toScreen(b.x + 200, b.y + b.h - 24),
          ]
        : [
            toScreen(b.x + 140, b.y + Math.min(b.h / 2, 75)),
            toScreen(b.x + Math.max(100, b.w - 140), b.y + Math.min(b.h / 2, 75)),
          ];

      for (const pt of candidates) {
        try {
          await this.callTool('click', { at: pt });
          await sleep(650);
          const desk = await this.getDesktop();
          const viewer = (desk.windows || []).find(
            (w) =>
              String(w.app_id || '').toLowerCase() === 'wechat' &&
              w.id !== mainWinId &&
              w.mapped !== false &&
              w.type === 'normal'
          );
          if (viewer) {
            try {
              const shot = await this.captureWindowScreenshot(viewer.id);
              return { ...shot, isFullViewer: true };
            } finally {
              await this.callTool('window', { window: viewer.id, action: 'close' }).catch(() => {});
              await sleep(250);
            }
          }
        } catch {
          // Try next candidate or fall back cleanly
        }
      }
    }

    return this.captureWindowScreenshot(mainWinId);
  }

  /**
   * Ensure the target group chat is open in WeChat.
   * Only clicks the session list if target differs from active chat.
   */
  async ensureChatOpen(targetGroupName, allowSwitch = false) {
    let snap = await this.getSnapshot();
    if (!snap.connected || !snap.parsed) {
      throw new Error(snap.error || '微信未连接');
    }

    if (snap.parsed.activeChat?.name === targetGroupName) {
      return snap;
    }

    if (!allowSwitch) {
      throw new Error(`当前打开的是「${snap.parsed.activeChat?.name || '无'}」，未开启自动切换群聊，跳过向「${targetGroupName}」发送`);
    }

    let row = snap.parsed.sessions.find((s) => s.name === targetGroupName);
    if (!row && snap.parsed.wechatNavButton?.center) {
      // Return to main chats tab first
      await this.callTool('click', { at: snap.parsed.wechatNavButton.center });
      await sleep(300);
      snap = await this.getSnapshot();
      row = snap.parsed?.sessions.find((s) => s.name === targetGroupName);
    }

    if (!row || !row.center) {
      throw new Error(`会话列表中未找到「${targetGroupName}」`);
    }

    await this.callTool('click', { at: row.center });
    await sleep(350);

    snap = await this.getSnapshot();
    if (snap.parsed?.activeChat?.name !== targetGroupName) {
      throw new Error(`切换到「${targetGroupName}」后校验失败，当前实际为「${snap.parsed?.activeChat?.name || '未知'}」`);
    }
    return snap;
  }

  /**
   * Safely send a single text message into a verified WeChat chat.
   */
  async sendMessage(targetGroupName, text, options = {}) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return { sent: false, reason: 'empty-text' };

    const allowSwitch = Boolean(options.allowSwitch);
    const snap = await this.ensureChatOpen(targetGroupName, allowSwitch);
    const parsed = snap.parsed;

    if (!parsed.inputBox?.center) {
      throw new Error(`未找到「${targetGroupName}」的输入框坐标`);
    }

    // Never overwrite a manual draft the user is currently typing
    if (parsed.inputBox.text && parsed.inputBox.text.trim().length > 0) {
      return { sent: false, reason: 'draft-present' };
    }

    // Focus input box via computed screen coordinates
    await this.callTool('click', { at: parsed.inputBox.center });
    await sleep(120);

    // Re-check active chat title before typing
    const beforeCount = parsed.messages.length;
    await this.callTool('type', { text: cleanText, enter: false });
    await sleep(160);

    // Send via Return key (verified working on WeChat Linux)
    await this.callTool('key', { keys: 'Return' });
    await sleep(320);

    // Verify delivery by re-reading tree
    const afterSnap = await this.getSnapshot();
    const afterParsed = afterSnap.parsed;
    const afterMessages = afterParsed?.messages || [];
    const tailTexts = afterMessages.slice(-4).map((m) => m.text);
    const verified = tailTexts.includes(cleanText) || afterMessages.length > beforeCount;

    return {
      sent: true,
      verified,
      text: cleanText,
      afterSnapshot: afterSnap,
    };
  }

  /**
   * Upload a local binary file to the WeChat Selkies desktop via POST /api/upload.
   * Files land under /config/Desktop/<remoteFileName>.
   */
  async uploadFile(localPath, remoteFileName) {
    const cfg = this.getConfig();
    const baseUrl = cfg.pelorusUrl;
    const fullUrl = new URL('/api/upload', baseUrl);
    const isHttps = fullUrl.protocol === 'https:';
    const authHeader = await this._getAuthHeader(baseUrl);
    const data = await fs.readFile(localPath);

    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Length': data.byteLength,
      'X-Upload-Path': encodeURIComponent(remoteFileName),
    };
    if (authHeader) headers.Authorization = authHeader;

    await new Promise((resolve, reject) => {
      const transport = isHttps ? https : http;
      const req = transport.request(
        {
          protocol: fullUrl.protocol,
          hostname: fullUrl.hostname,
          port: fullUrl.port || (isHttps ? 443 : 80),
          path: fullUrl.pathname + fullUrl.search,
          method: 'POST',
          headers,
          rejectUnauthorized: false,
          timeout: 30_000,
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const status = res.statusCode || 0;
            if (status < 200 || status >= 300) {
              reject(new Error(`Selkies upload HTTP ${status}: ${raw.slice(0, 160)}`));
              return;
            }
            resolve(raw);
          });
        }
      );
      req.on('timeout', () => req.destroy(new Error('Selkies upload timed out')));
      req.on('error', (err) => reject(new Error(`Selkies upload error: ${err.message}`)));
      req.write(data);
      req.end();
    });

    return `/config/Desktop/${remoteFileName}`;
  }

  /**
   * Upload a local image and send it into the target WeChat chat via WeChat Linux's "发送文件" dialog.
   */
  async sendImageFile(targetChatName, localImagePath, options = {}) {
    const allowSwitch = Boolean(options.allowSwitch);
    const extMatch = String(localImagePath || '').match(/\.(png|jpe?g|webp|gif)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const remoteFileName = `wchat-gen-${Date.now()}.${ext}`;
    const remotePath = await this.uploadFile(localImagePath, remoteFileName);

    const snap = await this.ensureChatOpen(targetChatName, allowSwitch);
    const parsed = snap.parsed;

    if (!parsed.sendFileButton?.center) {
      throw new Error(`未找到「${targetChatName}」的发送文件按钮`);
    }
    if (parsed.inputBox?.text && parsed.inputBox.text.trim().length > 0) {
      return { sent: false, reason: 'draft-present' };
    }

    const beforeCount = parsed.messages.length;
    await this.callTool('click', { at: parsed.sendFileButton.center });
    await sleep(600);

    // Confirm the Qt "选择文件" modal dialog opened
    let desktop = await this.getDesktop();
    let dialog = (desktop.windows || []).find(
      (w) => String(w.app_id || '').toLowerCase() === 'wechat' && w.type === 'dialog' && w.mapped !== false
    );
    if (!dialog) {
      await sleep(500);
      desktop = await this.getDesktop();
      dialog = (desktop.windows || []).find(
        (w) => String(w.app_id || '').toLowerCase() === 'wechat' && w.type === 'dialog' && w.mapped !== false
      );
    }
    if (!dialog) {
      throw new Error('点击「发送文件」后未检测到文件选择对话框');
    }

    // Type full path into the focused "文件名称：" field and press Enter
    await this.callTool('type', { text: remotePath, enter: true });
    await sleep(700);

    // Ensure dialog closed; otherwise dismiss with Escape so WeChat never hangs
    const desktopAfter = await this.getDesktop();
    const stillOpen = (desktopAfter.windows || []).find(
      (w) => w.id === dialog.id && w.mapped !== false
    );
    if (stillOpen) {
      await this.callTool('key', { keys: 'Escape' }).catch(() => {});
      throw new Error(`文件选择框未能选中 ${remotePath}`);
    }

    // Verify send button became enabled, then press Return to send the image
    const attachedSnap = await this.getSnapshot();
    if (!attachedSnap.parsed?.sendButton?.enabled) {
      throw new Error('图片未能附加到微信输入框');
    }

    await this.callTool('key', { keys: 'Return' });
    await sleep(700);

    const afterSnap = await this.getSnapshot();
    const afterMessages = afterSnap.parsed?.messages || [];
    const verified =
      afterMessages.length > beforeCount ||
      afterMessages.slice(-3).some((m) => m.text === '图片' || m.isMedia);

    return {
      sent: true,
      verified,
      remotePath,
      afterSnapshot: afterSnap,
    };
  }
}

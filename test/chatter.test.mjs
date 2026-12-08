import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNetrc,
  parseWeChatTree,
  diffVisibleMessages,
  isTimeDivider,
  isPatMeMessage,
} from '../src/wechat-client.js';
import {
  isSkipDecision,
  humanizeReply,
  calculateTypingDelayMs,
  extractSearchQuery,
} from '../src/humanizer.js';
import {
  DEFAULT_SETTINGS,
  STYLE_PRESETS,
  normalizeSettings,
  normalizeChatProfile,
  resolveEffectiveSettings,
} from '../src/defaults.js';
import { pickSupportedEffort } from '../index.js';
import {
  formatClockTime,
  formatFullClock,
  getDayKey,
  isWithinActiveHours,
  formatTimezoneLabel,
} from '../src/timezone.js';
import {
  createEmptyMemory,
  addMemoryFact,
  deleteMemoryFact,
  formatMemoryForPrompt,
  parseConsolidationOutput,
  applyConsolidationPatch,
} from '../src/memory.js';
import { buildSystemPrompt, buildUserPrompt } from '../src/prompt-builder.js';
import {
  extractQuotedSender,
  parseQuotedMessage,
  detectQuotingSelf,
  matchesSessionPreview,
  parseSenderAttributionOutput,
  applySenderAttribution,
} from '../src/sender-attribution.js';
import { UsageLedger, estimateUsageCostUsd } from '../src/usage-ledger.js';
import { GroupChatEngine, composeImagePrompt } from '../src/chat-engine.js';

test('parseNetrc matches host and fallback', () => {
  const sample = `
# comment
machine 127.0.0.1 login abc password secret-pass
default login def password fallback-pass
`;
  assert.deepEqual(parseNetrc(sample, '127.0.0.1'), { login: 'abc', password: 'secret-pass' });
  assert.deepEqual(parseNetrc(sample, 'other.host'), { login: 'def', password: 'fallback-pass' });
});

test('parseWeChatTree extracts active group, sessions, inferredKind, and scaled screen centers', () => {
  const payload = {
    id: 4,
    title: '微信',
    rect: { x: 0, y: 0, w: 2546, h: 1134 },
    tree: {
      bounds: { x: 0, y: 0, w: 1697, h: 756 },
      role: 'frame',
      name: '微信',
      children: [
        { role: 'label', name: '摸鱼群(12)', bounds: null, children: [] },
        {
          role: 'text',
          name: '摸鱼群',
          text: '',
          states: { editable: true, focused: true },
          bounds: { x: 327, y: 624, w: 1353, h: 79 },
          children: [],
        },
        {
          role: 'list',
          name: '消息',
          children: [
            { role: 'list item', name: '19:23', bounds: null },
            { role: 'list item', name: '今晚吃什么', bounds: { x: 307, y: 359, w: 1389, h: 80 } },
            { role: 'list item', name: '图片', bounds: { x: 307, y: 439, w: 1389, h: 176 } },
          ],
        },
        {
          role: 'list',
          name: '会话',
          children: [
            {
              role: 'list item',
              name: '摸鱼群\n[有人@我] [12条] 小明: 今晚吃什么\n19:23\n消息免打扰\n',
              states: { selected: true },
              bounds: { x: 61, y: 81, w: 246, h: 65 },
            },
            {
              role: 'list item',
              name: '测试好友\n在吗\n昨天 23:52\n',
              states: { selected: false },
              bounds: { x: 61, y: 146, w: 246, h: 65 },
            },
          ],
        },
      ],
    },
  };

  const parsed = parseWeChatTree(payload);
  assert.equal(parsed.activeChat.name, '摸鱼群');
  assert.equal(parsed.activeChat.isGroup, true);
  assert.equal(parsed.activeChat.memberCount, 12);
  assert.equal(parsed.activeChat.mentionedMe, true);
  assert.equal(parsed.sessions[0].inferredKind, 'group');
  assert.equal(parsed.sessions[1].inferredKind, 'private');
  assert.equal(isTimeDivider('昨天 23:28'), true);
});

test('diffVisibleMessages handles scrolling overlap and ignores identical snapshots', () => {
  const prev = ['a', 'b', 'c', 'd'];
  assert.deepEqual(diffVisibleMessages(prev, [{ text: 'a' }, { text: 'b' }, { text: 'c' }, { text: 'd' }]), []);
  const scrolled = [{ text: 'b' }, { text: 'c' }, { text: 'd' }, { text: 'e' }, { text: 'f' }];
  assert.deepEqual(
    diffVisibleMessages(prev, scrolled).map((m) => m.text),
    ['e', 'f']
  );
});

test('humanizeReply detects SKIP, strips AI taste & trailing period, and splits bursts', () => {
  assert.equal(isSkipDecision('SKIP'), true);
  assert.equal(isSkipDecision('SKIP（没啥好接的）'), true);
  assert.equal(humanizeReply('SKIP').skipped, true);
  assert.equal(humanizeReply('作为AI助手，我很高兴为你解答').skipped, true);

  const res = humanizeReply('好的，**笑死了**。\n真假的？', {
    maxBubbles: 2,
    stripTrailingPeriod: true,
    stripRoboticOpener: true,
  });
  assert.equal(res.skipped, false);
  assert.deepEqual(res.bubbles, ['笑死了', '真假的？']);

  const delay = calculateTypingDelayMs('笑死了', 0, { readDelayMs: 1000, charDelayMs: 100, delayJitter: 0 });
  assert.equal(delay, 1300);
});

test('resolveEffectiveSettings cleanly separates group vs private defaults and per-chat overrides', () => {
  const dmProfile = normalizeChatProfile('测试好友', {
    kind: 'private',
    frequencyProfile: 'inherit',
    relationNote: '大学死党',
    dryRunMode: 'live',
  });
  const dmEff = resolveEffectiveSettings(DEFAULT_SETTINGS, dmProfile, 'private');
  assert.equal(dmEff.chatKind, 'private');
  assert.equal(dmEff.baseReplyProb, 0.9);
  assert.equal(dmEff.cooldownSec, 5);
  assert.equal(dmEff.repeatProb, 0);
  assert.equal(dmEff.proactiveEnabled, false);
  assert.equal(dmEff.dryRun, false); // overridden to live even though global dryRun=true

  const lurkGroup = normalizeChatProfile('工作群', {
    kind: 'group',
    frequencyProfile: 'lurk',
    persona: '只说收到',
  });
  const groupEff = resolveEffectiveSettings(DEFAULT_SETTINGS, lurkGroup, 'group');
  assert.equal(groupEff.chatKind, 'group');
  assert.equal(groupEff.baseReplyProb, 0.08);
  assert.equal(groupEff.cooldownSec, 60);
  assert.equal(groupEff.persona, '只说收到');
  assert.equal(groupEff.dryRun, true); // inherits global dryRun
});

test('memory consolidation preserves pinned facts, deduplicates, and stays isolated in prompt', () => {
  const mem = createEmptyMemory();
  const pinned = addMemoryFact(mem, '他不吃香菜', { pinned: true, maxFacts: 4 });
  const auto1 = addMemoryFact(mem, '昨晚打游戏到两点', { pinned: false, maxFacts: 4 });

  const parsed = parseConsolidationOutput('```json\n{"summary":"最近聊了宵夜和出差","add":["下周去上海出差"],"remove":["' + pinned.id + '","' + auto1.id + '"]}\n```');
  assert.ok(parsed);
  const res = applyConsolidationPatch(mem, parsed, { maxFacts: 4 });
  assert.equal(res.added, 1);
  assert.equal(res.removed, 1); // pinned fact must NOT be removed
  assert.ok(mem.facts.some((f) => f.text === '他不吃香菜'));
  assert.ok(!mem.facts.some((f) => f.text === '昨晚打游戏到两点'));
  assert.ok(mem.facts.some((f) => f.text === '下周去上海出差'));

  const dmPrompt = buildSystemPrompt(
    { ...DEFAULT_SETTINGS, chatKind: 'private', relationNote: '死党' },
    '测试好友',
    { kind: 'private', memory: mem }
  );
  assert.ok(dmPrompt.includes('一对一私聊'));
  assert.ok(dmPrompt.includes('他不吃香菜'));
  assert.ok(dmPrompt.includes('关系备注：死党'));

  assert.equal(deleteMemoryFact(mem, pinned.id), true);
  assert.equal(formatMemoryForPrompt(createEmptyMemory(), 'group'), '');
});

test('GroupChatEngine isolates memory, frequency, cooldown, and persistence across groups and DMs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wchat-test-'));
  try {
    let fakeNow = new Date('2026-12-07T19:30:00+08:00').getTime();
    const sentCalls = [];
    const seenPrompts = [];

    const mockWechat = {
      async getSnapshot() {
        return { connected: true, error: null, parsed: null };
      },
      async sendMessage(chat, text) {
        sentCalls.push({ chat, text });
        return { sent: true, verified: true, text };
      },
    };

    const engine = new GroupChatEngine({
      dataDir: tmpDir,
      initialSettings: {
        enabled: true,
        dryRun: false,
        quietHoursEnabled: false,
        batchWindowMs: 0,
      },
      wechat: mockWechat,
      callLlm: async ({ system }) => {
        seenPrompts.push(system);
        return '笑死';
      },
      now: () => fakeNow,
      rng: () => 0.15,
      sleep: async () => {},
    });

    await engine.init();

    // Configure Group A as deep lurk (8% prob -> rng 0.15 misses) and DM B as responsive (92% prob -> hits)
    await engine.upsertChatProfile('冷清群A', { kind: 'group', frequencyProfile: 'lurk' });
    await engine.upsertChatProfile('好友B', { kind: 'private', frequencyProfile: 'private_responsive', relationNote: '老朋友' });

    await engine.addChatMemoryFact('冷清群A', 'A群秘密梗');
    await engine.addChatMemoryFact('好友B', 'B好友专属私聊记忆');

    const groupA = engine.getOrCreateGroup('冷清群A', 'group');
    const dmB = engine.getOrCreateGroup('好友B', 'private');
    groupA.seeded = true;
    dmB.seeded = true;

    // Group A skips due to 8% baseReplyProb < 15% roll
    const resA = await engine.evaluateAndHandleBatch(groupA, [{ text: '今天天气不错', isMedia: false, fromSelf: false }]);
    assert.equal(resA.status, 'skipped');
    assert.equal(sentCalls.length, 0);

    // DM B replies AND receives ONLY B's memory (never Group A's memory!)
    dmB.context.push({ ts: fakeNow, text: '晚上吃火锅吗', isMedia: false, fromSelf: false });
    const resB = await engine.evaluateAndHandleBatch(dmB, [{ text: '晚上吃火锅吗', isMedia: false, fromSelf: false }]);
    assert.equal(resB.status, 'sent');
    assert.equal(sentCalls.length, 1);
    assert.equal(sentCalls[0].chat, '好友B');
    assert.ok(seenPrompts[0].includes('B好友专属私聊记忆'));
    assert.ok(!seenPrompts[0].includes('A群秘密梗'));

    // Verify separate chat files were written under chats/
    await engine.saveStateNow();
    const files = await fs.readdir(path.join(tmpDir, 'chats'));
    assert.equal(files.length, 2);

    // Reload fresh engine from disk and confirm isolation survived restart
    const reloaded = new GroupChatEngine({ dataDir: tmpDir, wechat: mockWechat, callLlm: async () => 'SKIP' });
    await reloaded.init();
    assert.equal(reloaded.getChatMemory('冷清群A').facts[0].text, 'A群秘密梗');
    assert.equal(reloaded.getChatMemory('好友B').facts[0].text, 'B好友专属私聊记忆');
    // Verify deleting a group actually removes it from chatProfiles AND legacy groups (no resurrection!)
    const deletedGroup = await reloaded.deleteChatProfile('冷清群A', { purgeData: true });
    assert.equal(deletedGroup, true);
    assert.equal(reloaded.settings.chatProfiles['冷清群A'], undefined);
    assert.equal(reloaded.settings.groups.includes('冷清群A'), false);
    assert.equal(reloaded.groups.has('冷清群A'), false);
    const statusAfterDelete = await reloaded.getStatusState();
    assert.equal(statusAfterDelete.groupStats['冷清群A'], undefined);
    assert.equal(statusAfterDelete.chatMemories['冷清群A'], undefined);

    // Confirm deleted chat stays gone across a full restart
    const reloaded2 = new GroupChatEngine({ dataDir: tmpDir, wechat: mockWechat, callLlm: async () => 'SKIP' });
    await reloaded2.init();
    assert.equal(reloaded2.settings.chatProfiles['冷清群A'], undefined);
    assert.equal(reloaded2.groups.has('冷清群A'), false);
    assert.equal(reloaded2.getChatMemory('好友B').facts[0].text, 'B好友专属私聊记忆');
    reloaded2.dispose();
    reloaded.dispose();
    engine.dispose();
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Hakimi preset and [[生图: ...]] parsing + Vertex image dispatch work cleanly', async () => {
  assert.ok(STYLE_PRESETS.hakimi);
  assert.ok(STYLE_PRESETS.hakimi.persona.includes('哈Gemi'));
  assert.ok(STYLE_PRESETS.hakimi.persona.includes('猫娘'));
  assert.ok(STYLE_PRESETS.hakimi.slangWords.includes('喵~'));
  assert.ok(STYLE_PRESETS.hakimi_tsundere);
  assert.ok(STYLE_PRESETS.hakimi_sweet);
  assert.ok(STYLE_PRESETS.hakimi_boss);
  assert.ok(STYLE_PRESETS.hakimi.appearancePrompt.includes('heterochromia'));
  assert.ok(STYLE_PRESETS.hakimi.appearancePrompt.includes('periwinkle-blue'));

  // Appearance prompt composition & 无角色: bypass
  const withAppearance = composeImagePrompt('举着奶茶自拍', STYLE_PRESETS.hakimi.appearancePrompt, true);
  assert.ok(withAppearance.includes('Character appearance'));
  assert.ok(withAppearance.includes('举着奶茶自拍'));
  const rawScene = composeImagePrompt('无角色: 一碗拉面', STYLE_PRESETS.hakimi.appearancePrompt, true);
  assert.equal(rawScene, '一碗拉面');

  // Standalone image tag + text bubble
  const parsed = humanizeReply('勉为其难给你画一张。\n[[生图: 一只炸毛的橘猫]]', {
    imageGenEnabled: true,
    stripTrailingPeriod: true,
  });
  assert.equal(parsed.skipped, false);
  assert.deepEqual(parsed.bubbles, ['勉为其难给你画一张']);
  assert.deepEqual(parsed.imagePrompts, ['一只炸毛的橘猫']);

  // Image tag stripped cleanly when imageGenEnabled is false
  const stripped = humanizeReply('哈？\n[[生图: 猫猫]]', { imageGenEnabled: false });
  assert.deepEqual(stripped.bubbles, ['哈？']);
  assert.deepEqual(stripped.imagePrompts, []);

  // Engine dispatches text + Vertex AI generated image and enforces daily cap
  const sentTexts = [];
  const sentImages = [];
  let genCount = 0;
  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: false,
      quietHoursEnabled: false,
      batchWindowMs: 0,
      imageGenEnabled: true,
      imageGenDailyMax: 1,
      baseReplyProb: 1,
    },
    wechat: {
      async getSnapshot() {
        return { connected: true, error: null, parsed: { activeChat: { name: '测试群', isGroup: true }, messages: [] } };
      },
      async sendMessage(chat, text) {
        sentTexts.push({ chat, text });
        return { sent: true, verified: true, text };
      },
      async sendImageFile(chat, filePath) {
        sentImages.push({ chat, filePath });
        return { sent: true, verified: true };
      },
    },
    callLlm: async () => '这就画\n[[生图: 可爱赛博猫娘]]',
    generateImage: async ({ prompt }) => {
      genCount += 1;
      return { id: `img-${genCount}`, fileName: 'sample.png', filePath: '/tmp/sample.png', prompt };
    },
    sleep: async () => {},
    rng: () => 0.01,
  });

  const chat = engine.getOrCreateGroup('测试群', 'group');
  chat.seeded = true;
  await engine.evaluateAndHandleBatch(chat, [{ text: '画张自拍', isMedia: false, fromSelf: false }]);
  assert.equal(sentTexts.length, 1);
  assert.equal(sentTexts[0].text, '这就画');
  assert.equal(genCount, 1);
  assert.equal(sentImages.length, 1);
  assert.equal(sentImages[0].filePath, '/tmp/sample.png');
  assert.equal(engine._isSelfSentText(chat, '图片'), true);
});

test('Vision attaches WeChat screenshot only on image/sticker messages in on_image mode', async () => {
  let screenshotCalls = 0;
  const llmPayloads = [];

  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: true,
      quietHoursEnabled: false,
      batchWindowMs: 0,
      visionEnabled: true,
      visionMode: 'on_image',
      baseReplyProb: 1,
    },
    wechat: {
      async getSnapshot() {
        return {
          connected: true,
          error: null,
          parsed: {
            windowId: 4,
            activeChat: { name: '识图群', isGroup: true },
            messages: [],
          },
        };
      },
      async captureWindowScreenshot() {
        screenshotCalls += 1;
        return { base64: 'AAAA', mediaType: 'image/png', windowId: 4, info: 'mock' };
      },
    },
    callLlm: async (opts) => {
      llmPayloads.push(opts);
      return '这猫好肥喵~';
    },
    describeImage: async () => ({ description: '一只胖橘猫趴在键盘上', route: 'vertexai/gemini-3.8-flash' }),
    isVisionAvailable: () => true,
    sleep: async () => {},
    rng: () => 0.01,
  });

  const chat = engine.getOrCreateGroup('识图群', 'group');
  chat.seeded = true;
  engine.lastSnapshot = { connected: true, parsed: { windowId: 4, activeChat: { name: '识图群', isGroup: true } } };

  // Pure text message -> 0 screenshot calls (saves tokens!)
  await engine.evaluateAndHandleBatch(chat, [{ text: '晚上吃啥', isMedia: false, fromSelf: false }]);
  assert.equal(screenshotCalls, 0);
  assert.equal(llmPayloads[0].images.length, 0);

  // Incoming image -> automatically captures screenshot and passes to multimodal callLlm!
  chat.lastBotReplyAt = 0;
  chat.consecutiveBotReplies = 0;
  await engine.evaluateAndHandleBatch(chat, [{ text: '图片', isMedia: true, fromSelf: false }]);
  assert.equal(screenshotCalls, 1);
  assert.equal(llmPayloads[1].images.length, 1);
  assert.ok(llmPayloads[1].user.includes('附图说明'));

  // Incoming quoted image ALSO triggers vision capture in on_image mode!
  chat.lastBotReplyAt = 0;
  chat.consecutiveBotReplies = 0;
  await engine.evaluateAndHandleBatch(chat, [{ text: '现在试试呢\n引用 测试好友 的消息 : 图片', isMedia: false, fromSelf: false }]);
  assert.equal(screenshotCalls, 2);
  assert.equal(llmPayloads[2].images.length, 1);

  // Standalone inspectCurrentChatImage
  const inspected = await engine.inspectCurrentChatImage();
  assert.equal(inspected.ok, true);
  assert.equal(inspected.description, '一只胖橘猫趴在键盘上');
});

test('Group speaker attribution distinguishes multiple members, caches results, and filters self-bubbles', async () => {
  assert.equal(extractQuotedSender('可以可以\n引用 群友甲 的消息 : 晚上开黑吗'), '群友甲');
  assert.equal(matchesSessionPreview('压缩包你赢了', false, '压缩包你...'), true);
  assert.equal(matchesSessionPreview('图片', true, '[图片]'), true);

  const parsedItems = parseSenderAttributionOutput(
    '```json\n{"items":[{"index":0,"sender":"张三","isSelf":false},{"index":1,"sender":"李四","isSelf":false},{"index":2,"sender":"我","isSelf":true}]}\n```'
  );
  assert.equal(parsedItems.length, 3);
  assert.equal(parsedItems[0].sender, '张三');
  assert.equal(parsedItems[1].sender, '李四');
  assert.equal(parsedItems[2].isSelf, true);

  const visible = [{ text: '晚上吃啥' }, { text: '去吃火锅吧' }, { text: '我都行' }];
  const context = [
    { text: '晚上吃啥', sender: '', fromSelf: false },
    { text: '去吃火锅吧', sender: '', fromSelf: false },
    { text: '我都行', sender: '', fromSelf: false },
  ];
  const known = [];
  const updated = applySenderAttribution(context, visible, parsedItems, known);
  assert.equal(updated, 3);
  assert.equal(context[0].sender, '张三');
  assert.equal(context[1].sender, '李四');
  assert.equal(context[2].fromSelf, true);
  assert.ok(known.includes('张三') && known.includes('李四'));

  // Multi-speaker user prompt lists distinct speakers explicitly
  const uPrompt = buildUserPrompt({
    groupName: '测试群',
    kind: 'group',
    contextMessages: context,
    triggerReason: 'chime',
    newBatch: [context[1]],
    nowText: '22:50',
  });
  assert.ok(uPrompt.includes('最近在本群发言的群友：张三、李四'));
  assert.ok(uPrompt.includes('张三: 晚上吃啥'));
  assert.ok(uPrompt.includes('李四: 去吃火锅吧'));
  assert.ok(uPrompt.includes('[我]: 我都行'));

  // Engine uses identifySenders to tag speakers and aborts if new batch turns out to be manual self-bubbles
  let llmCalled = 0;
  let identifyCalled = 0;
  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: true,
      quietHoursEnabled: false,
      batchWindowMs: 0,
      baseReplyProb: 1,
      groupSenderVision: true,
    },
    wechat: {
      async getSnapshot() {
        return {
          connected: true,
          parsed: {
            windowId: 4,
            activeChat: { name: '多人测试群', isGroup: true },
            messages: [{ text: '手动从手机发的话' }],
          },
        };
      },
      async captureWindowScreenshot() {
        return { base64: 'AAAA', mediaType: 'image/png', windowId: 4 };
      },
    },
    identifySenders: async () => {
      identifyCalled += 1;
      return { items: [{ index: 0, sender: '我', isSelf: true }], route: 'mock/vision' };
    },
    callLlm: async () => {
      llmCalled += 1;
      return '不应该触发';
    },
    sleep: async () => {},
    rng: () => 0.01,
  });

  const chat = engine.getOrCreateGroup('多人测试群', 'group');
  chat.seeded = true;
  const selfItem = { text: '手动从手机发的话', sender: '', fromSelf: false, isMedia: false };
  chat.context.push(selfItem);
  engine.lastSnapshot = {
    connected: true,
    parsed: {
      windowId: 4,
      activeChat: { name: '多人测试群', isGroup: true },
      messages: [{ text: '手动从手机发的话' }],
    },
  };

  const res = await engine.evaluateAndHandleBatch(chat, [selfItem]);
  assert.equal(identifyCalled, 1);
  assert.equal(res.status, 'skipped');
  assert.equal(res.decision.reason, 'self-bubble');
  assert.equal(llmCalled, 0);
});

test('UsageLedger aggregates tokens, images, chats, models, ranges, and persists across restart', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wchat-usage-'));
  try {
    const nowTs = new Date('2026-12-07T23:15:00+08:00').getTime();
    const ledger = new UsageLedger({ dataDir: tmpDir, now: () => nowTs });
    await ledger.init();

    // Old record from 10 days ago (excluded from today and 7d, included in 30d & all)
    ledger.record({
      ts: nowTs - 10 * 24 * 3600_000,
      kind: 'chat',
      chat: '老群',
      provider: 'deepseek-official',
      model: 'deepseek-flash',
      inputTokens: 1000,
      outputTokens: 50,
      durationMs: 900,
    });

    // Today's records
    ledger.record({
      ts: nowTs - 60_000,
      kind: 'chat',
      chat: '测试好友',
      provider: 'vertexai',
      model: 'gemini-4-hydrogen',
      inputTokens: 1200,
      outputTokens: 40,
      cacheReadTokens: 600,
      reasoningTokens: 80,
      durationMs: 1400,
    });
    ledger.record({
      ts: nowTs - 30_000,
      kind: 'image_gen',
      chat: '测试好友',
      provider: 'vertexai',
      model: 'gemini-nano-banana-2.1',
      imageCount: 1,
      durationMs: 5200,
    });

    const today = ledger.summarize('today');
    assert.equal(today.totals.calls, 2);
    assert.equal(today.totals.inputTokens, 1200);
    assert.equal(today.totals.outputTokens, 40);
    assert.equal(today.totals.cacheReadTokens, 600);
    assert.equal(today.totals.imageCount, 1);
    assert.ok(today.totals.costUsd > 0.039); // includes token cost + Nano Banana image cost
    assert.ok(today.totals.costCny > today.totals.costUsd * 7);
    assert.equal(today.byChat[0].chat, '测试好友');
    assert.equal(today.byKind.length, 2);

    // Direct cost estimator check
    const dsCost = estimateUsageCostUsd({ kind: 'chat', model: 'deepseek-flash', inputTokens: 1_000_000, outputTokens: 1_000_000 });
    assert.equal(dsCost, 0.7);

    const thirtyDays = ledger.summarize('30d');
    assert.equal(thirtyDays.totals.calls, 3);
    assert.equal(thirtyDays.totals.totalTokens, 2290);

    await ledger.saveNow();
    ledger.dispose();

    // Reload from disk
    const reloaded = new UsageLedger({ dataDir: tmpDir, now: () => nowTs });
    await reloaded.init();
    assert.equal(reloaded.summarize('all').totals.calls, 3);
    await reloaded.clear();
    assert.equal(reloaded.summarize('all').totals.calls, 0);
    reloaded.dispose();
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('On-demand web search executes 1-round [[搜索: ...]] and replies in-character without leaking tags', async () => {
  assert.equal(extractSearchQuery('[[搜索: 北京今天天气]]'), '北京今天天气');
  assert.deepEqual(humanizeReply('[[搜索: 北京天气]]\n晴天喵~').bubbles, ['晴天喵~']);

  let searchQueries = [];
  let llmRound = 0;
  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: true,
      quietHoursEnabled: false,
      batchWindowMs: 0,
      baseReplyProb: 1,
      webSearchEnabled: true,
    },
    wechat: {
      async getSnapshot() {
        return { connected: true, parsed: { activeChat: { name: '测试好友', isGroup: false }, messages: [] } };
      },
    },
    webSearch: async ({ query }) => {
      searchQueries.push(query);
      return {
        content: '北京今天晴转多云，2~11度。',
        sources: [{ title: '北京天气预报', snippet: '晴转多云 2~11℃' }],
      };
    },
    callLlm: async ({ user }) => {
      llmRound += 1;
      if (llmRound === 1) return '[[搜索: 北京今天天气]]';
      assert.ok(user.includes('北京今天晴转多云'));
      return '今天晴天挺冷的喵~';
    },
    sleep: async () => {},
    rng: () => 0.01,
  });

  const chat = engine.getOrCreateGroup('测试好友', 'private');
  chat.seeded = true;
  const res = await engine.evaluateAndHandleBatch(chat, [{ text: '北京今天天气咋样', isMedia: false, fromSelf: false }]);
  assert.deepEqual(searchQueries, ['北京今天天气']);
  assert.equal(llmRound, 2);
  assert.equal(res.status, 'dry-run');
  assert.deepEqual(res.bubbles, ['今天晴天挺冷的喵~']);
});

test('Reasoning effort normalization and nearest-supported mapping work cleanly', () => {
  assert.equal(normalizeSettings({ reasoningEffort: 'medium' }).reasoningEffort, 'medium');
  assert.equal(normalizeSettings({ reasoningEffort: 'invalid' }).reasoningEffort, 'auto');

  const gemini4Efforts = [
    { id: 'off' },
    { id: 'low' },
    { id: 'medium' },
    { id: 'high' },
    { id: 'xhigh' },
  ];
  assert.equal(pickSupportedEffort('auto', gemini4Efforts, false), 'off');
  assert.equal(pickSupportedEffort('auto', gemini4Efforts, true), 'low');
  assert.equal(pickSupportedEffort('high', gemini4Efforts, false), 'high');
  assert.equal(pickSupportedEffort('minimal', gemini4Efforts, false), 'off'); // nearest to minimal when minimal absent
  assert.equal(pickSupportedEffort('high', [], false), undefined); // non-reasoning model
});

test('Guaranteed reply when @-mentioned or patted (拍一拍), bypassing cooldown/energy/SKIP', async () => {
  assert.equal(isPatMeMessage('"测试好友" 拍了拍我'), true);
  assert.equal(isPatMeMessage('"测试好友" 拍了拍我的猫耳朵'), true);
  assert.equal(isPatMeMessage('你拍了拍"测试好友"'), false);
  assert.equal(isPatMeMessage('"张三" 拍了拍 "哈Gemi"', ['哈Gemi']), true);

  const nowTs = new Date('2026-12-08T03:00:00+08:00').getTime(); // quiet hours (3 AM)
  const sent = [];
  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: false,
      quietHoursEnabled: true,
      activeHourStart: 8,
      activeHourEnd: 24,
      cooldownSec: 300,
      baseReplyProb: 0,
      alwaysReplyOnMentionOrPat: true,
      persona: '你是猫娘哈Gemi，自称本喵。',
      batchWindowMs: 0,
    },
    wechat: {
      async getSnapshot() {
        return { connected: true, parsed: { activeChat: { name: '测试群', isGroup: true }, messages: [] } };
      },
      async sendMessage(chat, text) {
        sent.push({ chat, text });
        return { sent: true, verified: true, text };
      },
    },
    // Even if LLM stubbornly returns SKIP, guaranteed reply fallback kicks in!
    callLlm: async () => 'SKIP',
    now: () => nowTs,
    rng: () => 0.99,
    sleep: async () => {},
  });

  const chat = engine.getOrCreateGroup('测试群', 'group');
  chat.seeded = true;
  chat.energy = 0; // zero energy
  chat.lastBotReplyAt = nowTs - 1000; // right inside 300s cooldown

  // 1. Patted -> bypasses quiet hours, cooldown, zero energy, 0% prob, and SKIP!
  const patRes = await engine.evaluateAndHandleBatch(chat, [
    { text: '"测试好友" 拍了拍我的猫耳朵', isMedia: false, fromSelf: false, pattedMe: true },
  ]);
  assert.equal(patRes.status, 'sent');
  assert.equal(sent.length, 1);
  assert.ok(sent[0].text.includes('拍'));

  // 2. @mentioned -> also guaranteed!
  const mentionRes = await engine.evaluateAndHandleBatch(chat, [
    { text: '@我 在吗', isMedia: false, fromSelf: false, mentionedMe: true },
  ]);
  assert.equal(mentionRes.status, 'sent');
  assert.equal(sent.length, 2);
});

test('Logs, usage day boundaries, and active/quiet hours strictly follow UTC+8 regardless of OS TZ', () => {
  // 2026-12-08T00:30:00+08:00 === 2026-12-07T16:30:00Z (sleep time in UTC+8, daytime in UTC!)
  const bjMidnight30 = Date.parse('2026-12-07T16:30:00.000Z');
  // 2026-12-08T08:30:00+08:00 === 2026-12-08T00:30:00Z (awake time in UTC+8, midnight in UTC!)
  const bjMorning830 = Date.parse('2026-12-08T00:30:00.000Z');

  assert.equal(formatTimezoneLabel(480), 'UTC+8');
  assert.equal(formatClockTime(bjMidnight30, 480), '00:30');
  assert.equal(formatFullClock(bjMidnight30, 480), '12-08 00:30:00');
  assert.equal(getDayKey(bjMidnight30, 480), '2026-12-08');
  assert.equal(formatClockTime(bjMorning830, 480), '08:30');
  assert.equal(getDayKey(bjMorning830, 480), '2026-12-08');

  // Quiet hours 08:00 - 24:00 in UTC+8
  assert.equal(isWithinActiveHours(bjMidnight30, 8, 24, 480), false);
  assert.equal(isWithinActiveHours(bjMorning830, 8, 24, 480), true);

  // UsageLedger groups both bjMidnight30 and bjMorning830 into UTC+8 2026-12-08 "today"
  const ledger = new UsageLedger({ now: () => bjMorning830 });
  ledger.record({ ts: bjMidnight30, kind: 'chat', chat: '摸鱼群', model: 'gemini-4-hydrogen', inputTokens: 100, outputTokens: 10 });
  ledger.record({ ts: Date.parse('2026-12-07T15:50:00.000Z'), kind: 'chat', chat: '摸鱼群', model: 'gemini-4-hydrogen', inputTokens: 100, outputTokens: 10 }); // 2026-12-07 23:50 UTC+8 (yesterday!)

  const today = ledger.summarize('today');
  assert.equal(today.timezoneLabel, 'UTC+8');
  assert.equal(today.totals.calls, 1);
  assert.equal(today.recent[0].time, '12-08 00:30:00');
});

test('Quoting one of our own sent messages triggers guaranteed reply and auto-learns self nickname', async () => {
  const parsed = parseQuotedMessage('真假？\n引用 小蓝猫 的消息 : 晚上吃火锅去喵~');
  assert.equal(parsed.replyText, '真假？');
  assert.equal(parsed.quotedSender, '小蓝猫');
  assert.equal(parsed.quotedContent, '晚上吃火锅去喵~');

  // Even without botNames configured, matching our sent text triggers & learns "小蓝猫"
  const q1 = detectQuotingSelf('真假？\n引用 小蓝猫 的消息 : 晚上吃火锅去喵~', {
    botNames: [],
    selfNames: [],
    selfSentArchive: ['晚上吃火锅去喵~'],
  });
  assert.equal(q1.isQuotingSelf, true);
  assert.equal(q1.learnedSelfName, '小蓝猫');

  // Quoting someone else's message must NOT trigger
  const qOther = detectQuotingSelf('笑死\n引用 张三 的消息 : 我先睡了', {
    botNames: [],
    selfNames: ['小蓝猫'],
    selfSentArchive: ['晚上吃火锅去喵~'],
  });
  assert.equal(qOther.isQuotingSelf, false);

  // Full engine flow: bot sends a message -> group member quotes it -> guaranteed reply even at 3AM / 0% prob / cooldown!
  const nowTs = Date.parse('2026-12-07T19:00:00.000Z'); // 2026-12-08 03:00 UTC+8
  const sent = [];
  let llmRound = 0;
  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: false,
      quietHoursEnabled: true,
      activeHourStart: 8,
      activeHourEnd: 24,
      cooldownSec: 300,
      baseReplyProb: 0,
      alwaysReplyOnMentionOrPat: true,
      persona: '你是猫娘哈Gemi，自称本喵。',
      batchWindowMs: 0,
    },
    wechat: {
      async getSnapshot() {
        return { connected: true, parsed: { activeChat: { name: '摸鱼群', isGroup: true }, messages: [] } };
      },
      async sendMessage(chat, text) {
        sent.push({ chat, text });
        return { sent: true, verified: true, text };
      },
    },
    callLlm: async ({ user }) => {
      llmRound += 1;
      assert.ok(user.includes('引用了你之前发出的消息'));
      return '真的呀喵~';
    },
    now: () => nowTs,
    rng: () => 0.99,
    sleep: async () => {},
  });

  const chat = engine.getOrCreateGroup('摸鱼群', 'group');
  chat.seeded = true;
  chat.energy = 0;
  chat.lastBotReplyAt = nowTs - 1000;
  engine._recordSelfIdentityAndText(chat, { text: '晚上吃火锅去喵~' });

  // Member quotes our message by content -> triggers guaranteed reply & learns our nickname "测试小号"
  const res1 = await engine.evaluateAndHandleBatch(chat, [
    { text: '真假？\n引用 测试小号 的消息 : 晚上吃火锅去喵~', isMedia: false, fromSelf: false },
  ]);
  assert.equal(res1.status, 'sent');
  assert.equal(llmRound, 1);
  assert.deepEqual(sent[0], { chat: '摸鱼群', text: '真的呀喵~' });
  assert.ok(chat.selfNames.includes('测试小号'));
  assert.equal(chat.knownMembers.includes('测试小号'), false);

  // Next time someone quotes an IMAGE we sent (no text match possible), learned selfName "测试小号" still matches!
  const res2 = await engine.evaluateAndHandleBatch(chat, [
    { text: '好好看\n引用 测试小号 的消息 : 图片', isMedia: false, fromSelf: false },
  ]);
  assert.equal(res2.status, 'sent');
  assert.equal(llmRound, 2);
});

test('Selecting a monitored group still allows switching to DMs on preview change & keeps group/DM whitelists independent', async () => {
  let currentOpen = '摸鱼群';
  let dmPreview = '上午好';
  let dmTime = '09:00';
  let dmMessages = [{ text: '上午好', timeLabel: '09:00', isMedia: false }];
  const sent = [];

  const engine = new GroupChatEngine({
    initialSettings: {
      enabled: true,
      dryRun: false,
      autoSwitchGroups: true,
      watchCurrentGroupWhenEmpty: true,
      watchCurrentPrivateWhenEmpty: true,
      quietHoursEnabled: false,
      batchWindowMs: 0,
      chatProfiles: {
        摸鱼群: { kind: 'group', enabled: true },
        测试好友: { kind: 'private', enabled: true, frequencyProfile: 'private_responsive' },
      },
    },
    wechat: {
      async getSnapshot() {
        const isDm = currentOpen === '测试好友';
        return {
          connected: true,
          error: null,
          parsed: {
            windowId: 4,
            activeChat: {
              name: currentOpen,
              isGroup: !isDm,
              mentionedMe: false,
              pattedMe: false,
              lastSender: isDm ? '' : '张三',
              lastPreview: isDm ? dmPreview : '吃啥',
            },
            sessions: [
              {
                name: '摸鱼群',
                inferredKind: 'group',
                unreadCount: 0,
                mentionedMe: false,
                pattedMe: false,
                timeText: '17:00',
                lastPreview: '吃啥',
                rawPreview: '张三: 吃啥',
                selected: currentOpen === '摸鱼群',
              },
              {
                name: '测试好友',
                inferredKind: 'private',
                unreadCount: 0, // Unmuted DM in WeChat Linux omits "[N条]" in accessibility name!
                mentionedMe: false,
                pattedMe: false,
                timeText: dmTime,
                lastPreview: dmPreview,
                rawPreview: dmPreview,
                selected: currentOpen === '测试好友',
              },
            ],
            messages: isDm
              ? dmMessages
              : [{ text: '吃啥', timeLabel: '17:00', isMedia: false }],
          },
        };
      },
      async ensureChatOpen(name) {
        currentOpen = name;
        return this.getSnapshot();
      },
      async sendMessage(chatName, text) {
        sent.push({ chatName, text });
        return { sent: true, verified: true, text };
      },
    },
    callLlm: async () => '下午好呀喵~',
    rng: () => 0.01,
    sleep: async () => {},
  });

  // Poll 1: open on monitored group "摸鱼群", seed baseline + session preview cache
  await engine.pollOnce();
  assert.equal(currentOpen, '摸鱼群');
  assert.equal(sent.length, 0);

  // Background unmuted DM "测试好友" receives a new message ("下午好"), unreadCount stays 0!
  dmTime = '17:22';
  dmPreview = '下午好';
  dmMessages = [
    { text: '上午好', timeLabel: '09:00', isMedia: false },
    { text: '下午好', timeLabel: '17:22', isMedia: false },
  ];

  // Poll 2: even though active chat is STILL monitored group "摸鱼群", engine detects DM preview change, switches & replies!
  await engine.pollOnce();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(currentOpen, '测试好友');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { chatName: '测试好友', text: '下午好呀喵~' });

  // Group-only whitelist must not block open DMs when watchCurrentPrivateWhenEmpty is true
  await engine.deleteChatProfile('测试好友', { purgeData: true });
  assert.equal(engine.isTargetGroup({ name: '测试好友', isGroup: false }), true);
  assert.equal(engine.isTargetGroup({ name: '未选群', isGroup: true }), false);
});

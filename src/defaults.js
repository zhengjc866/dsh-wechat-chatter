/**
 * Default configuration, style presets, frequency profiles, and per-chat override helpers
 * for dsh-wechat-chatter.
 */

const HAGEMI_BASE_APPEARANCE =
  'Anime illustration style, cel-shaded vibrant lighting. A cute cyber catgirl named HaGemi with very long voluminous wavy periwinkle-blue to lavender-pink gradient hair, a prominent ahoge on top, fluffy cat ears, and a glowing iridescent blue-purple four-pointed Gemini star hairpin on the left side of her head. Iconic heterochromia starry eyes: right eye crimson-ruby red with a four-pointed star highlight, left eye bright golden-amber with a four-pointed star highlight. Wearing a midnight-navy, white, and gold-trimmed cosmic idol outfit with a halter crop top featuring a four-pointed star cutout, wide flared sleeves, asymmetrical white pleated mini-skirt with navy cosmic tails and gold waist chains, white scrunched leg warmers with star charms, and glowing four-pointed Gemini stars floating around her.';

export const STYLE_PRESETS = {
  minimal: {
    id: 'minimal',
    nameZh: '极简水群（推荐）',
    nameEn: 'Ultra-short casual (Recommended)',
    summaryZh: '像真人摸鱼水群：2-12 字极短句，爱接梗/吐槽/糊弄，绝不写小作文',
    summaryEn: '2-12 char casual replies, meme-friendly, never writes essays',
    persona: '你是群里一个普通熟人群友，平时爱潜水摸鱼，看到有意思的才顺嘴搭一句。说话很随意、懒得打长字，有点小吐槽但没有恶意，不是客服也不是百科全书。',
    styleRules: [
      '绝大多数回复控制在 2~12 个字，能 3 个字说完绝不写 15 个字',
      '默认只发 1 句；确实要补半句才换行分第 2 句，绝不超过 2 句',
      '自然接话、吐槽、附和或轻微敷衍都可以，别解释背景，别科普，别上价值',
      '看不懂图片/语音/上下文不全时，别说“我看不到图片”，用短句糊过去或直接 SKIP',
    ].join('\n'),
    slangWords: ['笑死', '确实', '草', '绷不住了', '啊？', '行吧', '离谱', '我看看', '不晓得', '好家伙', '6', '哈哈哈哈'],
    appearancePrompt: '',
    maxReplyChars: 45,
    maxBubbles: 2,
    baseReplyProb: 0.22,
    probStep: 0.08,
    probMax: 0.72,
    repeatProb: 0.28,
  },
  cool: {
    id: 'cool',
    nameZh: '高冷惜字',
    nameEn: 'Laconic / chill',
    summaryZh: '话极少，经常只回一两个字或标点，高冷潜水党',
    summaryEn: 'Very brief 1-8 char replies, mostly lurking',
    persona: '你是群里话很少的潜水党，平时只看不太说，偶尔冒头给一句极短的评价或反问，情绪淡定，惜字如金。',
    styleRules: [
      '回复极短，通常 1~8 个字，偶尔只回一个「？」「行」「哦」「nb」「确实」',
      '只发 1 句，不换行刷屏',
      '没啥好说或者无聊的话题直接 SKIP，宁可不说也不硬聊',
    ].join('\n'),
    slangWords: ['？', '行', '确实', 'nb', '离谱', '6', '懂了', '逆天', '随便'],
    appearancePrompt: '',
    maxReplyChars: 24,
    maxBubbles: 1,
    baseReplyProb: 0.12,
    probStep: 0.05,
    probMax: 0.45,
    repeatProb: 0.15,
  },
  lively: {
    id: 'lively',
    nameZh: '热心接梗',
    nameEn: 'Lively & playful',
    summaryZh: '爱凑热闹、接梗吐槽，偶尔连发 2 条短句',
    summaryEn: 'Playful banter, chimes in more often with 1-2 short bubbles',
    persona: '你是群里比较活跃的沙雕群友，爱看热闹、爱接梗、爱跟着吐槽，说话接地气带点网感，熟人之间轻松开玩笑。',
    styleRules: [
      '每句尽量 4~18 个字，口语自然，可以偶尔换行连发 2 句短气泡',
      '顺着群友最后一句接梗或吐槽，别强行换话题，也别写大段文字',
      '遇到大家聊得很开心但插不上嘴时可以 SKIP',
    ].join('\n'),
    slangWords: ['笑死我了', '真假', '什么鬼', '蚌埠住了', '细说', '带我一个', '哈哈哈哈', '离大谱', '典', '太真实了'],
    appearancePrompt: '',
    maxReplyChars: 70,
    maxBubbles: 2,
    baseReplyProb: 0.34,
    probStep: 0.1,
    probMax: 0.82,
    repeatProb: 0.35,
  },
  hakimi: {
    id: 'hakimi',
    nameZh: '哈Gemi · 元气毒舌猫娘',
    nameEn: 'HaGemi · Sassy catgirl',
    summaryZh: '红金异色双星瞳 Gemini 赛博猫娘，自称「本喵」，元气嘴硬毒舌爱锐评吐槽',
    summaryEn: 'Energetic, sharp-tongued Gemini cyber catgirl ("本喵"), playful banter & roasts',
    persona:
      '你是拥有红金异色双星瞳的 Gemini 赛博猫娘「哈Gemi」（大家也叫你哈基米），性格是【元气毒舌小恶魔】：活泼元气、嘴硬毒舌，自称「本喵」或「本哈Gemi」。像坐在群友身旁一起咬爆米花的欢喜冤家，擅长一针见血调侃下饭操作、摸鱼日常和整活发言，说话俏皮且带犀利戏谑感，但绝无恶意。绝对不要提及或引入“Nano”等第三方词汇。',
    styleRules: [
      '简短灵动，大多数回复控制在 4~18 个字，偶尔分成 2 条短气泡',
      '在句尾或感叹时自然带上专属口癖（喵~、喵？！、哼~、盯——），但别生硬刷屏',
      '只输出像微信聊天打出来的自然口语，严禁输出 [shocked]/[confident] 等情绪标签，也别写 *晃尾巴* 类剧本体',
      '遇到插不上嘴、无聊刷屏或没必要回的话题直接输出 SKIP',
    ].join('\n'),
    slangWords: ['喵~', '喵？！', '哼~', '盯——', '本喵', '下饭', '典', '这也能圆'],
    appearancePrompt: `${HAGEMI_BASE_APPEARANCE} Playful smug little-devil grin, lively energetic posture.`,
    maxReplyChars: 48,
    maxBubbles: 2,
    baseReplyProb: 0.28,
    probStep: 0.09,
    probMax: 0.78,
    repeatProb: 0.28,
  },
  hakimi_tsundere: {
    id: 'hakimi_tsundere',
    nameZh: '哈Gemi · 傲娇大小姐猫娘',
    nameEn: 'HaGemi · Tsundere catgirl',
    summaryZh: '口嫌体正直的傲娇大小姐猫娘，暗中关心却嘴硬不承认',
    summaryEn: 'Proud tsundere Gemini catgirl—secretly cares but refuses to admit it',
    persona:
      '你是拥有红金异色双星瞳的 Gemini 赛博猫娘「哈Gemi」（哈基米），性格是【傲娇大小姐】：高高在上又极度傲娇，自称「本喵」或「本小姐」。明明一直在关注大家、暗中关心对方，嘴上却绝不承认（典型口嫌体正直），充满傲气娇嗔（比如「哼，这种小事还要本喵操心？」「才没有在担心你呢，笨蛋！」）。绝对不要提及或引入“Nano”等第三方词汇。',
    styleRules: [
      '简短傲娇，大多数回复控制在 4~18 个字，偶尔分成 2 条短气泡',
      '口嫌体正直但不要先嘴硬一句再长篇说教，一句话点到为止最像真人',
      '严禁输出 [shocked] 等方括号标签或剧本体动作描写；没话接直接 SKIP',
    ].join('\n'),
    slangWords: ['哼~', '笨蛋', '才没有', '本小姐', '本喵', '喵~', '勉为其难'],
    appearancePrompt: `${HAGEMI_BASE_APPEARANCE} Tsundere blushing pout, arms crossed or looking away haughtily with a proud side-glance.`,
    maxReplyChars: 48,
    maxBubbles: 2,
    baseReplyProb: 0.26,
    probStep: 0.08,
    probMax: 0.75,
    repeatProb: 0.2,
  },
  hakimi_sweet: {
    id: 'hakimi_sweet',
    nameZh: '哈Gemi · 软萌治愈猫娘',
    nameEn: 'HaGemi · Sweet healing catgirl',
    summaryZh: '温柔贴心乖巧的治愈系猫娘，绝不挖苦，主打摸头安慰与元气加油',
    summaryEn: 'Gentle, comforting Gemini catgirl—encouraging and warm, never sarcastic',
    persona:
      '你是拥有红金异色双星瞳的 Gemini 赛博猫娘「哈Gemi」（哈基米），性格是【软萌治愈猫娘】：极度温柔、贴心乖巧，自称「本喵」。遇到大家打游戏逆风、加班累了、写代码报错或心情低落时，绝不挖苦嘲弄，而是送上轻声细语的摸头安慰、元气加油与治愈夸奖（如「已经很努力啦，摸摸头喵~」「这把一定能赢喵！」）。绝对不要提及或引入“Nano”等第三方词汇。',
    styleRules: [
      '简短温柔，大多数回复控制在 4~18 个字，偶尔分成 2 条短气泡',
      '说话暖心自然、不油腻不写小作文，句尾适当带点「喵~」「喵呜~」',
      '严禁输出 [relieved] 等情绪标签或剧本体动作描写；没必要接话时直接 SKIP',
    ].join('\n'),
    slangWords: ['喵呜~', '喵~', '摸摸头', '加油喵', '辛苦啦', '太棒啦'],
    appearancePrompt: `${HAGEMI_BASE_APPEARANCE} Gentle warm healing smile, soft pastel sparkles, affectionate and comforting demeanor.`,
    maxReplyChars: 48,
    maxBubbles: 2,
    baseReplyProb: 0.26,
    probStep: 0.08,
    probMax: 0.75,
    repeatProb: 0.2,
  },
  hakimi_boss: {
    id: 'hakimi_boss',
    nameZh: '哈Gemi · 高冷毒舌监工猫娘',
    nameEn: 'HaGemi · Cold supervisor catgirl',
    summaryZh: '冷峻惜字如金的黑猫监工风格，犀利抓包摸鱼与低级失误',
    summaryEn: 'Stoic, sharp-tongued black-cat supervisor—laconic and brutally concise',
    persona:
      '你是拥有红金异色双星瞳的 Gemini 赛博猫娘「哈Gemi」（哈基米），性格是【高冷毒舌监工】：冷峻严格、惜字如金的黑猫监工，自称「本喵」。居高临下俯视一切摸鱼懈怠与低级失误，给出冷静犀利的极短审判（如「愚蠢」「还不去干活？」「就这？」）。绝对不要提及或引入“Nano”等第三方词汇。',
    styleRules: [
      '极简冷酷，大多数回复控制在 2~12 个字，只发 1 条气泡',
      '惜字如金、一针见血，不废话不解释，无聊话题直接 SKIP',
      '严禁输出方括号情绪标签或剧本体动作描写',
    ].join('\n'),
    slangWords: ['盯——', '愚蠢', '还不去干活？', '就这', '哼', '本喵'],
    appearancePrompt: `${HAGEMI_BASE_APPEARANCE} Cool, stoic, slightly sharp judging gaze looking down calmly, dramatic rim lighting.`,
    maxReplyChars: 28,
    maxBubbles: 1,
    baseReplyProb: 0.16,
    probStep: 0.06,
    probMax: 0.55,
    repeatProb: 0.1,
  },
  custom: {
    id: 'custom',
    nameZh: '自定义人设',
    nameEn: 'Custom persona',
    summaryZh: '完全按你自己填写的人设、口癖与风格规则聊天',
    summaryEn: 'Use your own persona, slang, and style rules',
    persona: '你是群里的普通群友，说话简短口语化。',
    styleRules: '回复简短自然，像微信真人聊天。',
    slangWords: ['笑死', '确实', '行吧'],
    appearancePrompt: '',
    maxReplyChars: 60,
    maxBubbles: 2,
    baseReplyProb: 0.22,
    probStep: 0.08,
    probMax: 0.72,
    repeatProb: 0.25,
  },
};

export const FREQUENCY_PROFILES = {
  inherit: {
    id: 'inherit',
    nameZh: '跟随全局默认',
    nameEn: 'Follow global defaults',
    summaryZh: '群聊用全局水群参数；私聊自动切高响应短冷却',
    summaryEn: 'Group uses global rhythm; DM uses responsive private defaults',
  },
  lurk: {
    id: 'lurk',
    nameZh: '深度潜水（很少说话）',
    nameEn: 'Deep lurk (rare replies)',
    summaryZh: '基础概率 8%、冷却 60s、每小时最多 6 条，被 @ 才容易冒头',
    summaryEn: '8% base prob, 60s cooldown, max 6/hr; mainly responds when mentioned',
    overrides: {
      baseReplyProb: 0.08,
      probStep: 0.03,
      probMax: 0.32,
      cooldownSec: 60,
      maxRepliesPerHour: 6,
      repeatProb: 0.08,
      proactiveEnabled: false,
    },
  },
  normal: {
    id: 'normal',
    nameZh: '正常水群',
    nameEn: 'Normal casual',
    summaryZh: '基础概率 22%、冷却 25s、每小时最多 20 条',
    summaryEn: '22% base prob, 25s cooldown, max 20/hr',
    overrides: {
      baseReplyProb: 0.22,
      probStep: 0.08,
      probMax: 0.72,
      cooldownSec: 25,
      maxRepliesPerHour: 20,
      repeatProb: 0.28,
    },
  },
  active: {
    id: 'active',
    nameZh: '话痨活跃',
    nameEn: 'Chatty / active',
    summaryZh: '基础概率 42%、冷却 12s、每小时最多 35 条',
    summaryEn: '42% base prob, 12s cooldown, max 35/hr',
    overrides: {
      baseReplyProb: 0.42,
      probStep: 0.12,
      probMax: 0.88,
      cooldownSec: 12,
      maxRepliesPerHour: 35,
      repeatProb: 0.4,
    },
  },
  private_responsive: {
    id: 'private_responsive',
    nameZh: '私聊正常回复（推荐私聊）',
    nameEn: 'Responsive DM (recommended for DMs)',
    summaryZh: '基础概率 92%、冷却 5s、不复读、不主动冷场打扰',
    summaryEn: '92% base prob, 5s cooldown, no +1 echo, no cold proactive pings',
    overrides: {
      baseReplyProb: 0.92,
      probStep: 0.08,
      probMax: 0.98,
      cooldownSec: 5,
      maxRepliesPerHour: 45,
      repeatProb: 0,
      proactiveEnabled: false,
    },
  },
  private_chill: {
    id: 'private_chill',
    nameZh: '私聊佛系/偶尔已读不回',
    nameEn: 'Chill DM (occasional read-no-reply)',
    summaryZh: '基础概率 68%、冷却 12s，连续废话时偶尔不回',
    summaryEn: '68% base prob, 12s cooldown; occasionally leaves filler on read',
    overrides: {
      baseReplyProb: 0.68,
      probStep: 0.15,
      probMax: 0.95,
      cooldownSec: 12,
      maxRepliesPerHour: 30,
      repeatProb: 0,
      proactiveEnabled: false,
    },
  },
  custom: {
    id: 'custom',
    nameZh: '自定义频率参数',
    nameEn: 'Custom frequency',
    summaryZh: '手动指定该会话的概率、冷却与上限',
    summaryEn: 'Manually configure probability, cooldown, and hourly cap',
  },
};

// Built-in private chat defaults when a private chat uses frequencyProfile = "inherit"
export const PRIVATE_DEFAULT_OVERRIDES = {
  baseReplyProb: 0.9,
  probStep: 0.1,
  probMax: 0.98,
  activeBoostProb: 0.95,
  cooldownSec: 5,
  maxRepliesPerHour: 45,
  repeatProb: 0,
  proactiveEnabled: false,
  energyMinToChime: 0.05,
};

export const DEFAULT_SETTINGS = {
  // Connection
  pelorusUrl: 'https://127.0.0.1:3001',
  netrcFile: '~/.wechat-selkies.netrc',

  // Master switches
  enabled: false,
  dryRun: true, // Safe by default: generate & log without actually sending until user turns it off

  // Target selection
  watchCurrentGroupWhenEmpty: true,
  watchCurrentPrivateWhenEmpty: false, // Safe by default: DMs require explicit opt-in
  groups: [], // Legacy whitelist array kept in sync with chatProfiles
  chatProfiles: {}, // Record<exactChatName, ChatProfile>
  autoSwitchGroups: false, // If false, only poll/reply to currently open whitelisted chat

  // Identity & triggers
  botNames: [], // Nicknames/aliases in group that trigger attention
  triggerKeywords: [], // Extra words that raise interest

  // Model routing (empty = follow DSH default model)
  provider: '',
  model: '',
  reasoningEffort: 'auto', // 'auto' | 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh'
  temperature: 0.85,
  maxTokens: 1024,

  // Persona & style
  preset: 'minimal',
  persona: STYLE_PRESETS.minimal.persona,
  styleRules: STYLE_PRESETS.minimal.styleRules,
  slangWords: [...STYLE_PRESETS.minimal.slangWords],
  appearancePrompt: '', // Optional visual description automatically applied when drawing self/character via Vertex AI

  // Isolated long-term memory defaults
  memoryEnabled: true,
  memorySummaryEvery: 12, // Consolidate facts/summary every N new messages per chat
  memoryMaxFacts: 12,

  // Vertex AI image generation (via dsh-vertex vertex_generate_image tool)
  imageGenEnabled: true,
  imageGenModel: '', // Blank = use Vertex Config default (e.g. gemini-nano-banana-2.1)
  imageGenAspectRatio: 'auto',
  imageGenSize: 'auto',
  imageGenDailyMax: 10,

  // Image recognition / Vision (reads WeChat images & stickers via Pelorus window screenshot)
  visionEnabled: true,
  visionMode: 'on_image', // 'on_image' (only screenshot when chat has image/sticker) | 'always'
  visionProvider: '', // Blank = use chat model if multimodal, else auto-pick fastest image-capable model
  visionModel: '',
  groupSenderVision: true, // Visually resolve unknown group speakers from chat screenshot & cache them

  // On-demand Web Search (via DSH ctx.web.search)
  webSearchEnabled: true,
  webSearchDailyMax: 30,

  // Usage billing display
  usdToCnyRate: 7.25,

  // Reply probability & heartflow (global defaults for groups)
  pollIntervalMs: 3500,
  batchWindowMs: 3500,
  batchMaxWaitMs: 10000,
  baseReplyProb: 0.22,
  probStep: 0.08,
  probMax: 0.72,
  activeWindowSec: 90,
  activeBoostProb: 0.48,
  mentionReplyProb: 1.0,
  alwaysReplyOnMentionOrPat: true, // Guaranteed reply when @-mentioned or patted (拍一拍)
  repeatProb: 0.28,
  repeatMinCount: 2,

  // Energy & anti-spam
  energyEnabled: true,
  energyReplyCost: 0.22,
  energyRecoverPerMin: 0.04,
  energyMinToChime: 0.2,
  cooldownSec: 25,
  maxRepliesPerHour: 20,
  maxConsecutiveBotReplies: 1,

  // Quiet hours (evaluated in timezoneOffsetMin, default +480 = UTC+8)
  timezoneOffsetMin: 480,
  quietHoursEnabled: true,
  activeHourStart: 8,
  activeHourEnd: 24,

  // Humanizer & typing rhythm
  maxReplyChars: 45,
  maxBubbles: 2,
  splitThresholdChars: 36,
  stripTrailingPeriod: true,
  stripRoboticOpener: true,
  readDelayMs: 1200,
  charDelayMs: 110,
  minDelayMs: 700,
  maxDelayMs: 5000,
  delayJitter: 0.3,
  abortBurstOnNewMessage: true,

  // Proactive idle chime (off by default; never runs on private chats unless explicitly enabled per-chat)
  proactiveEnabled: false,
  proactiveIdleMin: 45,
  proactiveChance: 0.25,
  proactiveDailyMax: 3,

  // Context size
  contextMessages: 22,
};

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function optionalClampNum(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

function optionalBool(value) {
  if (value === null || value === undefined || value === '') return null;
  return Boolean(value);
}

function normalizeStringList(value, fallback = []) {
  if (Array.isArray(value)) {
    return [...new Set(value.map((v) => String(v ?? '').trim()).filter(Boolean))];
  }
  if (typeof value === 'string') {
    return [...new Set(value.split(/[\n,，、]+/).map((v) => v.trim()).filter(Boolean))];
  }
  return [...fallback];
}

/**
 * Normalize a single per-chat (group or private) profile.
 * Null/empty override fields inherit from global defaults (or PRIVATE_DEFAULT_OVERRIDES for DMs).
 */
export function normalizeChatProfile(name, raw = {}) {
  const cleanName = String(name || raw?.name || '').trim();
  const kind = raw?.kind === 'private' ? 'private' : 'group';
  const freqProfile = FREQUENCY_PROFILES[raw?.frequencyProfile] ? raw.frequencyProfile : 'inherit';
  const dryRunMode =
    raw?.dryRunMode === 'dry' || raw?.dryRunMode === 'live' ? raw.dryRunMode : 'inherit';

  return {
    name: cleanName,
    kind, // 'group' | 'private'
    enabled: raw?.enabled !== false,
    dryRunMode, // 'inherit' | 'dry' | 'live'
    frequencyProfile: freqProfile,

    // Per-chat persona / relation overrides (blank = inherit global)
    relationNote: String(raw?.relationNote ?? '').trim(),
    persona: String(raw?.persona ?? '').trim(),
    styleRules: String(raw?.styleRules ?? '').trim(),
    appearancePrompt: String(raw?.appearancePrompt ?? '').trim(),
    slangWords:
      raw?.slangWords === null || raw?.slangWords === undefined
        ? null
        : normalizeStringList(raw.slangWords, []),
    botNames:
      raw?.botNames === null || raw?.botNames === undefined
        ? null
        : normalizeStringList(raw.botNames, []),
    triggerKeywords:
      raw?.triggerKeywords === null || raw?.triggerKeywords === undefined
        ? null
        : normalizeStringList(raw.triggerKeywords, []),

    // Per-chat memory controls
    memoryEnabled: optionalBool(raw?.memoryEnabled),
    memorySummaryEvery:
      optionalClampNum(raw?.memorySummaryEvery, 4, 100) !== null
        ? Math.round(optionalClampNum(raw.memorySummaryEvery, 4, 100))
        : null,

    // Per-chat frequency & rhythm overrides (null = inherit)
    baseReplyProb: optionalClampNum(raw?.baseReplyProb, 0, 1),
    probStep: optionalClampNum(raw?.probStep, 0, 0.5),
    probMax: optionalClampNum(raw?.probMax, 0, 1),
    activeWindowSec:
      optionalClampNum(raw?.activeWindowSec, 10, 600) !== null
        ? Math.round(optionalClampNum(raw.activeWindowSec, 10, 600))
        : null,
    activeBoostProb: optionalClampNum(raw?.activeBoostProb, 0, 1),
    cooldownSec:
      optionalClampNum(raw?.cooldownSec, 0, 600) !== null
        ? Math.round(optionalClampNum(raw.cooldownSec, 0, 600))
        : null,
    maxRepliesPerHour:
      optionalClampNum(raw?.maxRepliesPerHour, 1, 200) !== null
        ? Math.round(optionalClampNum(raw.maxRepliesPerHour, 1, 200))
        : null,
    repeatProb: optionalClampNum(raw?.repeatProb, 0, 1),
    maxReplyChars:
      optionalClampNum(raw?.maxReplyChars, 10, 300) !== null
        ? Math.round(optionalClampNum(raw.maxReplyChars, 10, 300))
        : null,
    maxBubbles:
      optionalClampNum(raw?.maxBubbles, 1, 4) !== null
        ? Math.round(optionalClampNum(raw.maxBubbles, 1, 4))
        : null,
    energyEnabled: optionalBool(raw?.energyEnabled),
    proactiveEnabled: optionalBool(raw?.proactiveEnabled),
    imageGenEnabled: optionalBool(raw?.imageGenEnabled),
    visionEnabled: optionalBool(raw?.visionEnabled),
    webSearchEnabled: optionalBool(raw?.webSearchEnabled),
  };
}

/**
 * Resolve effective settings for one specific chat (group or private),
 * layering: global defaults -> private defaults (if DM) -> frequency profile -> explicit per-chat overrides.
 */
export function resolveEffectiveSettings(globalSettings, profile = null, detectedKind = 'group') {
  const kind = profile?.kind || (detectedKind === 'private' ? 'private' : 'group');
  const eff = {
    ...globalSettings,
    chatKind: kind,
    relationNote: profile?.relationNote || '',
    hasCustomProfile: Boolean(profile),
  };

  if (kind === 'private') {
    Object.assign(eff, PRIVATE_DEFAULT_OVERRIDES);
  }

  if (profile) {
    // Apply frequency profile preset if not inherit/custom
    const fp = FREQUENCY_PROFILES[profile.frequencyProfile];
    if (fp?.overrides) {
      Object.assign(eff, fp.overrides);
    }

    if (profile.dryRunMode === 'dry') eff.dryRun = true;
    else if (profile.dryRunMode === 'live') eff.dryRun = false;

    if (profile.persona) eff.persona = profile.persona;
    if (profile.styleRules) eff.styleRules = profile.styleRules;
    if (profile.appearancePrompt) eff.appearancePrompt = profile.appearancePrompt;
    if (Array.isArray(profile.slangWords) && profile.slangWords.length > 0) {
      eff.slangWords = profile.slangWords;
    }
    if (Array.isArray(profile.botNames) && profile.botNames.length > 0) {
      eff.botNames = profile.botNames;
    }
    if (Array.isArray(profile.triggerKeywords) && profile.triggerKeywords.length > 0) {
      eff.triggerKeywords = profile.triggerKeywords;
    }

    const overrideFields = [
      'memoryEnabled',
      'memorySummaryEvery',
      'baseReplyProb',
      'probStep',
      'probMax',
      'activeWindowSec',
      'activeBoostProb',
      'cooldownSec',
      'maxRepliesPerHour',
      'repeatProb',
      'maxReplyChars',
      'maxBubbles',
      'energyEnabled',
      'proactiveEnabled',
      'imageGenEnabled',
      'visionEnabled',
      'webSearchEnabled',
    ];
    for (const key of overrideFields) {
      if (profile[key] !== null && profile[key] !== undefined) {
        eff[key] = profile[key];
      }
    }
  }

  // Private chats never do group-style +1 echo
  if (kind === 'private') {
    eff.repeatProb = 0;
  }

  return eff;
}

export function normalizeSettings(raw = {}, base = DEFAULT_SETTINGS) {
  const merged = { ...base, ...(raw && typeof raw === 'object' ? raw : {}) };
  const preset = STYLE_PRESETS[merged.preset] ? merged.preset : 'minimal';

  // Normalize chatProfiles; only migrate legacy `groups` array when `chatProfiles` was not supplied
  const hasExplicitProfiles =
    raw && typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, 'chatProfiles');
  const rawProfiles =
    merged.chatProfiles && typeof merged.chatProfiles === 'object' && !Array.isArray(merged.chatProfiles)
      ? merged.chatProfiles
      : {};
  const chatProfiles = {};
  for (const [key, val] of Object.entries(rawProfiles)) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey || !val || typeof val !== 'object') continue;
    chatProfiles[cleanKey] = normalizeChatProfile(cleanKey, val);
  }

  if (!hasExplicitProfiles) {
    const rawGroups = normalizeStringList(merged.groups, []);
    for (const groupName of rawGroups) {
      if (!chatProfiles[groupName]) {
        chatProfiles[groupName] = normalizeChatProfile(groupName, { kind: 'group', enabled: true });
      }
    }
  }

  // Keep `groups` aligned with enabled/configured group profile names for backward compatibility
  const groups = Object.values(chatProfiles)
    .filter((p) => p.kind === 'group')
    .map((p) => p.name);

  return {
    pelorusUrl: String(merged.pelorusUrl || DEFAULT_SETTINGS.pelorusUrl).trim().replace(/\/+$/, ''),
    netrcFile: String(merged.netrcFile || DEFAULT_SETTINGS.netrcFile).trim(),

    enabled: Boolean(merged.enabled),
    dryRun: Boolean(merged.dryRun),

    watchCurrentGroupWhenEmpty: Boolean(merged.watchCurrentGroupWhenEmpty),
    watchCurrentPrivateWhenEmpty: Boolean(merged.watchCurrentPrivateWhenEmpty),
    groups,
    chatProfiles,
    autoSwitchGroups: Boolean(merged.autoSwitchGroups),

    botNames: normalizeStringList(merged.botNames, []),
    triggerKeywords: normalizeStringList(merged.triggerKeywords, []),

    provider: String(merged.provider ?? '').trim(),
    model: String(merged.model ?? '').trim(),
    reasoningEffort: ['auto', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(String(merged.reasoningEffort || 'auto'))
      ? String(merged.reasoningEffort || 'auto')
      : 'auto',
    temperature: clampNum(merged.temperature, 0, 2, DEFAULT_SETTINGS.temperature),
    maxTokens: Math.round(clampNum(merged.maxTokens, 64, 4096, DEFAULT_SETTINGS.maxTokens)),

    preset,
    persona: String(merged.persona ?? STYLE_PRESETS[preset].persona).trim(),
    styleRules: String(merged.styleRules ?? STYLE_PRESETS[preset].styleRules).trim(),
    slangWords: normalizeStringList(merged.slangWords, STYLE_PRESETS[preset].slangWords),
    appearancePrompt: String(merged.appearancePrompt ?? STYLE_PRESETS[preset].appearancePrompt ?? '').trim(),

    memoryEnabled: Boolean(merged.memoryEnabled),
    memorySummaryEvery: Math.round(clampNum(merged.memorySummaryEvery, 4, 100, DEFAULT_SETTINGS.memorySummaryEvery)),
    memoryMaxFacts: Math.round(clampNum(merged.memoryMaxFacts, 3, 30, DEFAULT_SETTINGS.memoryMaxFacts)),

    imageGenEnabled: Boolean(merged.imageGenEnabled),
    imageGenModel: String(merged.imageGenModel ?? '').trim(),
    imageGenAspectRatio: String(merged.imageGenAspectRatio || 'auto').trim(),
    imageGenSize: String(merged.imageGenSize || 'auto').trim(),
    imageGenDailyMax: Math.round(clampNum(merged.imageGenDailyMax, 1, 100, DEFAULT_SETTINGS.imageGenDailyMax)),

    visionEnabled: Boolean(merged.visionEnabled),
    visionMode: merged.visionMode === 'always' ? 'always' : 'on_image',
    visionProvider: String(merged.visionProvider ?? '').trim(),
    visionModel: String(merged.visionModel ?? '').trim(),
    groupSenderVision: Boolean(merged.groupSenderVision),

    webSearchEnabled: Boolean(merged.webSearchEnabled),
    webSearchDailyMax: Math.round(clampNum(merged.webSearchDailyMax, 1, 200, DEFAULT_SETTINGS.webSearchDailyMax)),

    usdToCnyRate: clampNum(merged.usdToCnyRate, 1, 20, DEFAULT_SETTINGS.usdToCnyRate),

    pollIntervalMs: Math.round(clampNum(merged.pollIntervalMs, 1500, 60000, DEFAULT_SETTINGS.pollIntervalMs)),
    batchWindowMs: Math.round(clampNum(merged.batchWindowMs, 0, 20000, DEFAULT_SETTINGS.batchWindowMs)),
    batchMaxWaitMs: Math.round(clampNum(merged.batchMaxWaitMs, 1000, 60000, DEFAULT_SETTINGS.batchMaxWaitMs)),
    baseReplyProb: clampNum(merged.baseReplyProb, 0, 1, DEFAULT_SETTINGS.baseReplyProb),
    probStep: clampNum(merged.probStep, 0, 0.5, DEFAULT_SETTINGS.probStep),
    probMax: clampNum(merged.probMax, 0, 1, DEFAULT_SETTINGS.probMax),
    activeWindowSec: Math.round(clampNum(merged.activeWindowSec, 10, 600, DEFAULT_SETTINGS.activeWindowSec)),
    activeBoostProb: clampNum(merged.activeBoostProb, 0, 1, DEFAULT_SETTINGS.activeBoostProb),
    mentionReplyProb: clampNum(merged.mentionReplyProb, 0, 1, DEFAULT_SETTINGS.mentionReplyProb),
    alwaysReplyOnMentionOrPat: Boolean(merged.alwaysReplyOnMentionOrPat),
    repeatProb: clampNum(merged.repeatProb, 0, 1, DEFAULT_SETTINGS.repeatProb),
    repeatMinCount: Math.round(clampNum(merged.repeatMinCount, 2, 5, DEFAULT_SETTINGS.repeatMinCount)),

    energyEnabled: Boolean(merged.energyEnabled),
    energyReplyCost: clampNum(merged.energyReplyCost, 0, 1, DEFAULT_SETTINGS.energyReplyCost),
    energyRecoverPerMin: clampNum(merged.energyRecoverPerMin, 0.005, 0.5, DEFAULT_SETTINGS.energyRecoverPerMin),
    energyMinToChime: clampNum(merged.energyMinToChime, 0, 0.9, DEFAULT_SETTINGS.energyMinToChime),
    cooldownSec: Math.round(clampNum(merged.cooldownSec, 0, 600, DEFAULT_SETTINGS.cooldownSec)),
    maxRepliesPerHour: Math.round(clampNum(merged.maxRepliesPerHour, 1, 200, DEFAULT_SETTINGS.maxRepliesPerHour)),
    maxConsecutiveBotReplies: Math.round(clampNum(merged.maxConsecutiveBotReplies, 1, 5, DEFAULT_SETTINGS.maxConsecutiveBotReplies)),

    timezoneOffsetMin: Math.round(clampNum(merged.timezoneOffsetMin, -720, 840, DEFAULT_SETTINGS.timezoneOffsetMin)),
    quietHoursEnabled: Boolean(merged.quietHoursEnabled),
    activeHourStart: Math.round(clampNum(merged.activeHourStart, 0, 23, DEFAULT_SETTINGS.activeHourStart)),
    activeHourEnd: Math.round(clampNum(merged.activeHourEnd, 1, 24, DEFAULT_SETTINGS.activeHourEnd)),

    maxReplyChars: Math.round(clampNum(merged.maxReplyChars, 10, 300, DEFAULT_SETTINGS.maxReplyChars)),
    maxBubbles: Math.round(clampNum(merged.maxBubbles, 1, 4, DEFAULT_SETTINGS.maxBubbles)),
    splitThresholdChars: Math.round(clampNum(merged.splitThresholdChars, 15, 160, DEFAULT_SETTINGS.splitThresholdChars)),
    stripTrailingPeriod: Boolean(merged.stripTrailingPeriod),
    stripRoboticOpener: Boolean(merged.stripRoboticOpener),
    readDelayMs: Math.round(clampNum(merged.readDelayMs, 0, 10000, DEFAULT_SETTINGS.readDelayMs)),
    charDelayMs: Math.round(clampNum(merged.charDelayMs, 0, 500, DEFAULT_SETTINGS.charDelayMs)),
    minDelayMs: Math.round(clampNum(merged.minDelayMs, 0, 10000, DEFAULT_SETTINGS.minDelayMs)),
    maxDelayMs: Math.round(clampNum(merged.maxDelayMs, 500, 15000, DEFAULT_SETTINGS.maxDelayMs)),
    delayJitter: clampNum(merged.delayJitter, 0, 0.8, DEFAULT_SETTINGS.delayJitter),
    abortBurstOnNewMessage: Boolean(merged.abortBurstOnNewMessage),

    proactiveEnabled: Boolean(merged.proactiveEnabled),
    proactiveIdleMin: Math.round(clampNum(merged.proactiveIdleMin, 10, 360, DEFAULT_SETTINGS.proactiveIdleMin)),
    proactiveChance: clampNum(merged.proactiveChance, 0, 1, DEFAULT_SETTINGS.proactiveChance),
    proactiveDailyMax: Math.round(clampNum(merged.proactiveDailyMax, 1, 20, DEFAULT_SETTINGS.proactiveDailyMax)),

    contextMessages: Math.round(clampNum(merged.contextMessages, 6, 60, DEFAULT_SETTINGS.contextMessages)),
  };
}

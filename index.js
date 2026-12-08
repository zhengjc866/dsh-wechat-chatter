import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SETTINGS, STYLE_PRESETS } from './src/defaults.js';
import { WeChatPelorusClient } from './src/wechat-client.js';
import { GroupChatEngine } from './src/chat-engine.js';
import { UsageLedger } from './src/usage-ledger.js';
import {
  buildSenderAttributionPrompt,
  parseSenderAttributionOutput,
} from './src/sender-attribution.js';

export const name = 'wechat-chatter';

const API_PREFIX = '/wechat-chatter/api';

function writeJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

async function readJsonBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

async function resolveDefaultRoute(ctx) {
  const defaultModelSvc = ctx.get('agentDefaultModel');
  const sel = defaultModelSvc?.currentSelection?.();
  if (sel?.provider && sel?.model) {
    return { provider: sel.provider, model: sel.model };
  }
  const llm = ctx.get('llm');
  if (llm) {
    const providers = llm.listProviders?.() || [];
    for (const p of providers) {
      try {
        const models = await llm.listModels(p.id);
        if (models && models.length > 0) {
          return { provider: p.id, model: models[0].id };
        }
      } catch {
        // try next provider
      }
    }
  }
  return null;
}

async function listProvidersAndModels(ctx) {
  const llm = ctx.get('llm');
  const defaultSel = ctx.get('agentDefaultModel')?.currentSelection?.() || null;
  if (!llm) {
    return { providers: [], defaultSelection: defaultSel };
  }
  const providerList = llm.listProviders?.() || [];
  const providers = [];
  for (const p of providerList) {
    let models = [];
    try {
      const list = await llm.listModels(p.id);
      const resolvedList = [];
      for (const m of list || []) {
        let reasoningEfforts = [];
        try {
          const info = await llm.resolveModelInfo?.(p.id, m.id);
          if (Array.isArray(info?.reasoning?.efforts)) {
            reasoningEfforts = info.reasoning.efforts.map((e) => ({
              id: e.id,
              name: e.name || e.id,
            }));
          }
        } catch {
          // model may not expose resolveModelInfo
        }
        resolvedList.push({
          id: m.id,
          name: m.name || m.id,
          description: m.description || '',
          reasoningEfforts,
        });
      }
      models = resolvedList;
    } catch {
      models = [];
    }
    providers.push({
      id: p.id,
      name: p.name || p.id,
      models,
    });
  }
  return {
    providers,
    defaultSelection: defaultSel
      ? { provider: defaultSel.provider, model: defaultSel.model }
      : null,
  };
}

const EFFORT_SCALE = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

export function pickSupportedEffort(requested, efforts, hasImages = false) {
  if (!Array.isArray(efforts) || efforts.length === 0) return undefined;
  const ids = efforts.map((e) => e.id).filter(Boolean);
  if (ids.length === 0) return undefined;

  if (!requested || requested === 'auto') {
    const order = hasImages ? ['low', 'minimal', 'off', 'medium'] : ['off', 'minimal', 'low', 'medium'];
    for (const candidate of order) {
      if (ids.includes(candidate)) return candidate;
    }
    return ids[0];
  }

  if (ids.includes(requested)) return requested;

  // Map unsupported requested tier to nearest supported tier on the effort scale
  const reqIdx = EFFORT_SCALE.indexOf(requested);
  if (reqIdx !== -1) {
    let bestId = ids[0];
    let bestDist = Infinity;
    for (const id of ids) {
      const idx = EFFORT_SCALE.indexOf(id);
      if (idx === -1) continue;
      const dist = Math.abs(idx - reqIdx);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = id;
      }
    }
    return bestId;
  }
  return ids[0];
}

async function saveImageBlocks(ctx, images = []) {
  if (!Array.isArray(images) || images.length === 0) return [];
  const attachments = ctx.get('attachments');
  if (!attachments || typeof attachments.saveImage !== 'function') return [];
  const blocks = [];
  for (const img of images) {
    if (!img?.base64) continue;
    const rawBytes = new Uint8Array(Buffer.from(img.base64, 'base64'));
    if (rawBytes.byteLength === 0) continue;
    const ref = await attachments.saveImage({
      data: rawBytes,
      mediaType: img.mediaType || 'image/png',
      name: img.name || 'wechat-chat.png',
    });
    blocks.push({ type: 'image', attachment: ref });
  }
  return blocks;
}

async function resolveVisionRoute(ctx, preferredProvider, preferredModel) {
  const llm = ctx.get('llm');
  if (!llm) return null;

  // 1. Check explicit preferred route first
  if (preferredProvider && preferredModel) {
    try {
      const info = await llm.resolveModelInfo(preferredProvider, preferredModel);
      if (info?.inputModalities?.includes('image')) {
        return { provider: preferredProvider, model: preferredModel };
      }
    } catch {
      // fall through
    }
  }

  // 2. Scan registered providers for fastest image-capable model
  const providers = llm.listProviders?.() || [];
  const candidates = [];
  for (const p of providers) {
    try {
      const models = await llm.listModels(p.id);
      for (const m of models || []) {
        if (
          m.inputModalities?.includes('image') &&
          !/image$|deep-research/i.test(m.id)
        ) {
          candidates.push({ provider: p.id, model: m.id });
        }
      }
    } catch {
      // skip
    }
  }

  const preferOrder = ['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-4-neon'];
  for (const pref of preferOrder) {
    const hit = candidates.find((c) => c.model === pref);
    if (hit) return hit;
  }
  return candidates[0] || null;
}

async function describeImagesWithVision(
  ctx,
  imageBlocks,
  { visionProvider, visionModel, prompt, isFullViewer = false, chatName = '', usageLedger = null, signal } = {}
) {
  const llm = ctx.get('llm');
  if (!llm || !imageBlocks || imageBlocks.length === 0) {
    throw new Error('视觉识图服务或图片数据不可用');
  }

  const primaryRoute = await resolveVisionRoute(ctx, visionProvider, visionModel);
  const fallbackRoute = await resolveVisionRoute(ctx, '', '');
  const routesToTry = [];
  if (primaryRoute) routesToTry.push(primaryRoute);
  if (
    fallbackRoute &&
    (!primaryRoute || primaryRoute.provider !== fallbackRoute.provider || primaryRoute.model !== fallbackRoute.model)
  ) {
    routesToTry.push(fallbackRoute);
  }
  if (routesToTry.length === 0) {
    throw new Error('未找到支持图片识别（多模态）的模型，请确认 Vertex AI / Gemini 等多模态模型已启用');
  }

  const askText =
    (prompt && String(prompt).trim()) ||
    (isFullViewer
      ? '请直接看这张微信高清大图，用 1~2 句简洁客观的中文描述画面里的主要内容、人物/物品、场景地点或图中文字细节，不超过 90 字。'
      : '请看这张微信窗口截图右侧的聊天消息区，重点描述最新出现的图片、表情包或截图里的画面内容与图中文字（忽略左侧会话列表和底部输入框）。用 1~2 句简洁客观的中文概括，不超过 80 字。');

  let lastErr = null;
  for (const route of routesToTry) {
    const startedAt = Date.now();
    let usage = null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('Vision recognition timed out (180s)')), 180_000);
    const onAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason);
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const prepared = await llm.prepareCall(
        {
          provider: route.provider,
          model: route.model,
          maxTokens: 1536,
          temperature: 0.3,
        },
        controller.signal,
        (controls, modelInfo) => {
          const efforts = modelInfo?.reasoning?.efforts;
          if (Array.isArray(efforts) && efforts.length > 0) {
            const preferred =
              efforts.find((e) => e.id === 'low' || e.id === 'minimal' || e.id === 'off') ||
              efforts[0];
            if (preferred?.id) return { ...controls, reasoningEffort: preferred.id };
          }
          return controls;
        }
      );

      let text = '';
      for await (const chunk of prepared.stream({
        ...prepared.config,
        system: '你是一个精准简洁的聊天图片识别助手，只输出画面和文字内容的简短中文描述，不寒暄不加前缀。',
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: askText }, ...imageBlocks],
          },
        ],
        signal: controller.signal,
      })) {
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
          text += chunk.text;
        } else if (chunk.type === 'usage' && chunk.usage) {
          usage = chunk.usage;
        } else if (chunk.type === 'finish') {
          if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') {
            throw new Error(chunk.reason?.failure?.message || `Vision LLM finished with ${chunk.reason.kind}`);
          }
        }
      }

      if (text.trim()) {
        usageLedger?.record({
          kind: 'vision',
          chat: chatName,
          provider: route.provider,
          model: route.model,
          ...(usage || {}),
          durationMs: Date.now() - startedAt,
          ok: true,
        });
        return {
          description: text.trim(),
          route: `${route.provider}/${route.model}`,
        };
      }
      lastErr = new Error(`${route.provider}/${route.model} returned empty vision output`);
      usageLedger?.record({
        kind: 'vision',
        chat: chatName,
        provider: route.provider,
        model: route.model,
        ...(usage || {}),
        durationMs: Date.now() - startedAt,
        ok: false,
        error: lastErr.message,
      });
    } catch (err) {
      lastErr = err;
      usageLedger?.record({
        kind: 'vision',
        chat: chatName,
        provider: route.provider,
        model: route.model,
        ...(usage || {}),
        durationMs: Date.now() - startedAt,
        ok: false,
        error: err?.message,
      });
    } finally {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  throw lastErr || new Error('识图失败');
}

async function identifyGroupSendersWithVision(
  ctx,
  { screenshot, visibleMessages, knownMembers, chatName = '', provider, model, usageLedger = null, signal } = {}
) {
  const llm = ctx.get('llm');
  if (!llm || !screenshot?.base64 || !Array.isArray(visibleMessages) || visibleMessages.length === 0) {
    return { items: [], route: '' };
  }

  const imageBlocks = await saveImageBlocks(ctx, [
    {
      base64: screenshot.base64,
      mediaType: screenshot.mediaType || 'image/png',
      name: 'wechat-group-senders.png',
    },
  ]);
  if (imageBlocks.length === 0) return { items: [], route: '' };

  const fastRoute = await resolveVisionRoute(ctx, '', '');
  const prefRoute = await resolveVisionRoute(ctx, provider, model);
  const routesToTry = [];
  if (fastRoute) routesToTry.push(fastRoute);
  if (
    prefRoute &&
    (!fastRoute || prefRoute.provider !== fastRoute.provider || prefRoute.model !== fastRoute.model)
  ) {
    routesToTry.push(prefRoute);
  }
  if (routesToTry.length === 0) return { items: [], route: '' };

  const { system, user } = buildSenderAttributionPrompt(visibleMessages, knownMembers);

  let lastErr = null;
  for (const route of routesToTry) {
    const startedAt = Date.now();
    let usage = null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('Sender attribution timed out (120s)')), 120_000);
    const onAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason);
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const prepared = await llm.prepareCall(
        {
          provider: route.provider,
          model: route.model,
          maxTokens: 1536,
          temperature: 0.1,
        },
        controller.signal,
        (controls, modelInfo) => {
          const efforts = modelInfo?.reasoning?.efforts;
          if (Array.isArray(efforts) && efforts.length > 0) {
            const preferred =
              efforts.find((e) => e.id === 'low' || e.id === 'minimal' || e.id === 'off') ||
              efforts[0];
            if (preferred?.id) return { ...controls, reasoningEffort: preferred.id };
          }
          return controls;
        }
      );

      let text = '';
      for await (const chunk of prepared.stream({
        ...prepared.config,
        system,
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: user }, ...imageBlocks],
          },
        ],
        signal: controller.signal,
      })) {
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
          text += chunk.text;
        } else if (chunk.type === 'usage' && chunk.usage) {
          usage = chunk.usage;
        } else if (chunk.type === 'finish') {
          if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') {
            throw new Error(chunk.reason?.failure?.message || `Sender vision LLM finished with ${chunk.reason.kind}`);
          }
        }
      }

      const items = parseSenderAttributionOutput(text);
      if (items.length > 0) {
        usageLedger?.record({
          kind: 'sender_vision',
          chat: chatName,
          provider: route.provider,
          model: route.model,
          ...(usage || {}),
          durationMs: Date.now() - startedAt,
          ok: true,
        });
        return {
          items,
          route: `${route.provider}/${route.model}`,
        };
      }
      lastErr = new Error(`${route.provider}/${route.model} returned empty sender JSON`);
      usageLedger?.record({
        kind: 'sender_vision',
        chat: chatName,
        provider: route.provider,
        model: route.model,
        ...(usage || {}),
        durationMs: Date.now() - startedAt,
        ok: false,
        error: lastErr.message,
      });
    } catch (err) {
      lastErr = err;
      usageLedger?.record({
        kind: 'sender_vision',
        chat: chatName,
        provider: route.provider,
        model: route.model,
        ...(usage || {}),
        durationMs: Date.now() - startedAt,
        ok: false,
        error: err?.message,
      });
    } finally {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  if (lastErr) throw lastErr;
  return { items: [], route: '' };
}

async function invokeLlm(
  ctx,
  {
    provider,
    model,
    reasoningEffort = 'auto',
    visionProvider,
    visionModel,
    purpose = 'chat',
    chatName = '',
    usageLedger = null,
    system,
    user,
    images,
    temperature,
    maxTokens,
    signal,
  }
) {
  const llm = ctx.get('llm');
  if (!llm) {
    throw new Error('DSH LLM 服务未就绪');
  }

  let targetProvider = provider;
  let targetModel = model;
  if (!targetProvider) {
    const fallback = await resolveDefaultRoute(ctx);
    if (!fallback) {
      throw new Error('未找到可用的 LLM 模型，请先在 DSH 模型设置中配置');
    }
    targetProvider = fallback.provider;
    targetModel = targetModel || fallback.model;
  } else if (!targetModel) {
    try {
      const models = await llm.listModels(targetProvider);
      if (models && models.length > 0) {
        targetModel = models[0].id;
      }
    } catch {
      // handled below
    }
    if (!targetModel) {
      throw new Error(`提供方「${targetProvider}」未指定模型 ID，请在「人设与水群风格」中选择具体模型`);
    }
  }

  const startedAt = Date.now();
  let usage = null;
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('LLM request timed out (180s)'));
  }, 180_000);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const hasImages = Array.isArray(images) && images.length > 0;
    const minTokensForEffort =
      reasoningEffort === 'high' || reasoningEffort === 'xhigh' || reasoningEffort === 'max'
        ? 4096
        : reasoningEffort === 'medium'
          ? 2048
          : hasImages
            ? 1536
            : 1024;
    const resolvedMaxTokens = Math.max(maxTokens || 1024, minTokensForEffort);
    const prepared = await llm.prepareCall(
      {
        provider: targetProvider,
        model: targetModel,
        maxTokens: resolvedMaxTokens,
        temperature: typeof temperature === 'number' ? temperature : 0.85,
      },
      controller.signal,
      (controls, modelInfo) => {
        const chosen = pickSupportedEffort(reasoningEffort, modelInfo?.reasoning?.efforts, hasImages);
        return chosen ? { ...controls, reasoningEffort: chosen } : controls;
      }
    );

    const imageBlocks = await saveImageBlocks(ctx, images);
    const supportsNativeImages = Boolean(prepared.inputModalities?.includes('image'));
    let finalUserText = user;
    const contentBlocks = [];

    if (imageBlocks.length > 0 && supportsNativeImages) {
      contentBlocks.push({ type: 'text', text: finalUserText }, ...imageBlocks);
    } else if (imageBlocks.length > 0 && !supportsNativeImages) {
      try {
        const visionRes = await describeImagesWithVision(ctx, imageBlocks, {
          visionProvider,
          visionModel,
          chatName,
          usageLedger,
          isFullViewer: Boolean(images?.[0]?.isFullViewer),
          signal: controller.signal,
        });
        if (visionRes?.description) {
          finalUserText = `${finalUserText}\n\n[聊天窗口最新图片/表情包识图内容]：${visionRes.description}`;
        }
      } catch {
        // Gracefully degrade to text-only if vision fallback fails
      }
      contentBlocks.push({ type: 'text', text: finalUserText });
    } else {
      contentBlocks.push({ type: 'text', text: finalUserText });
    }

    const messages = [
      {
        role: 'user',
        content: contentBlocks,
      },
    ];

    let text = '';
    for await (const chunk of prepared.stream({
      ...prepared.config,
      system,
      messages,
      signal: controller.signal,
    })) {
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
        text += chunk.text;
      } else if (chunk.type === 'usage' && chunk.usage) {
        usage = chunk.usage;
      } else if (chunk.type === 'finish') {
        if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') {
          if (timedOut) {
            throw new Error(`模型响应超时（180s），建议适当降低思考强度或换用更快的模型`);
          }
          throw new Error(chunk.reason?.failure?.message || `LLM finished with ${chunk.reason.kind}`);
        }
      }
    }

    usageLedger?.record({
      kind: purpose || 'chat',
      chat: chatName,
      provider: targetProvider,
      model: targetModel,
      ...(usage || {}),
      durationMs: Date.now() - startedAt,
      ok: true,
    });
    return text.trim();
  } catch (err) {
    usageLedger?.record({
      kind: purpose || 'chat',
      chat: chatName,
      provider: targetProvider,
      model: targetModel,
      ...(usage || {}),
      durationMs: Date.now() - startedAt,
      ok: false,
      error: err?.message,
    });
    if (timedOut) {
      throw new Error(`模型响应超时（180s），建议适当降低思考强度或换用更快的模型`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

async function invokeVertexImageGen(
  ctx,
  generatedAllowlist,
  { prompt, chatName = '', modelId, aspectRatio, imageSize, usageLedger = null, signal }
) {
  const tools = ctx.get('tools');
  const tool = tools?.get?.('vertex_generate_image');
  if (!tool || typeof tool.execute !== 'function') {
    throw new Error('未找到 vertex_generate_image 工具，请确认 dsh-vertex 插件已启用并在 Vertex Config 中开启生图');
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('Vertex AI image generation timed out (120s)')), 120_000);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const args = { prompt: String(prompt || '').trim() };
    if (modelId) args.modelId = modelId;
    if (aspectRatio && aspectRatio !== 'auto') args.aspectRatio = aspectRatio;
    if (imageSize && imageSize !== 'auto') args.imageSize = imageSize;

    const result = await tool.execute(args, { signal: controller.signal });
    const first = Array.isArray(result?.images) ? result.images[0] : null;
    if (!first || !first.filePath) {
      throw new Error('Vertex AI 生图未返回图片文件');
    }

    const usedModel = result?.modelId || modelId || 'vertex-image';
    usageLedger?.record({
      kind: 'image_gen',
      chat: chatName,
      provider: 'vertexai',
      model: usedModel,
      imageCount: Array.isArray(result?.images) ? result.images.length : 1,
      durationMs: Date.now() - startedAt,
      ok: true,
    });

    const previewId = String(first.id || `img-${Date.now()}`);
    generatedAllowlist.set(previewId, {
      filePath: first.filePath,
      mediaType: first.mediaType || 'image/png',
    });
    while (generatedAllowlist.size > 30) {
      const oldestKey = generatedAllowlist.keys().next().value;
      generatedAllowlist.delete(oldestKey);
    }

    return {
      id: previewId,
      fileName: first.fileName || path.basename(first.filePath),
      filePath: first.filePath,
      mediaType: first.mediaType || 'image/png',
      bytes: first.bytes || 0,
      modelId: usedModel,
      previewUrl: `${API_PREFIX}/image/preview?id=${encodeURIComponent(previewId)}`,
    };
  } catch (err) {
    usageLedger?.record({
      kind: 'image_gen',
      chat: chatName,
      provider: 'vertexai',
      model: modelId || 'vertex-image',
      imageCount: 0,
      durationMs: Date.now() - startedAt,
      ok: false,
      error: err?.message,
    });
    throw err;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

async function invokeWebSearch(ctx, { query, maxResults = 5, llmProvider, chatName = '', usageLedger = null, signal }) {
  const web = ctx.get('web');
  if (!web || typeof web.search !== 'function') {
    throw new Error('DSH 联网搜索服务（ctx.web）未启用');
  }
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('Web search timed out (25s)')), 25_000);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const res = await web.search(
      {
        query: String(query || '').trim(),
        maxResults,
        ...(llmProvider ? { llmProvider } : {}),
      },
      controller.signal
    );
    usageLedger?.record({
      kind: 'web_search',
      chat: chatName,
      provider: 'dsh-web',
      model: 'web-search',
      durationMs: Date.now() - startedAt,
      ok: true,
    });
    return res;
  } catch (err) {
    usageLedger?.record({
      kind: 'web_search',
      chat: chatName,
      provider: 'dsh-web',
      model: 'web-search',
      durationMs: Date.now() - startedAt,
      ok: false,
      error: err?.message,
    });
    throw err;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export function apply(ctx, config = {}) {
  const expandHome = (p) => {
    const s = String(p || '').trim();
    if (!s) return '';
    if (s === '~') return os.homedir();
    if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(os.homedir(), s.slice(2));
    return s;
  };

  const dataDir =
    expandHome(config?.dataDir) ||
    expandHome(process.env.WECHAT_CHATTER_DATA_DIR) ||
    path.join(os.homedir(), '.dsh', 'wechat-chatter');

  const envOverrides = {};
  if (process.env.WECHAT_SELKIES_URL) envOverrides.pelorusUrl = process.env.WECHAT_SELKIES_URL;
  if (process.env.WECHAT_SELKIES_NETRC) envOverrides.netrcFile = process.env.WECHAT_SELKIES_NETRC;

  const initialSettings = {
    ...DEFAULT_SETTINGS,
    ...envOverrides,
    ...(config && typeof config === 'object' ? config : {}),
  };

  let engineRef = null;
  const generatedAllowlist = new Map();
  const usageLedger = new UsageLedger({
    dataDir,
    getUsdToCnyRate: () => engineRef?.settings?.usdToCnyRate ?? 7.25,
    getTimezoneOffsetMin: () => engineRef?.settings?.timezoneOffsetMin ?? 480,
  });
  const wechatClient = new WeChatPelorusClient(() => engineRef?.settings || initialSettings);

  const engine = new GroupChatEngine({
    dataDir,
    initialSettings,
    wechat: wechatClient,
    callLlm: (opts) => invokeLlm(ctx, { ...opts, usageLedger }),
    generateImage: (opts) => invokeVertexImageGen(ctx, generatedAllowlist, { ...opts, usageLedger }),
    isImageGenAvailable: () => Boolean(ctx.get('tools')?.get?.('vertex_generate_image')),
    describeImage: async ({ screenshot, isFullViewer, chatName, provider, model, prompt, signal }) => {
      const blocks = await saveImageBlocks(ctx, [
        {
          base64: screenshot.base64,
          mediaType: screenshot.mediaType || 'image/png',
          name: isFullViewer ? 'wechat-full-inspect.png' : 'wechat-inspect.png',
        },
      ]);
      return describeImagesWithVision(ctx, blocks, {
        visionProvider: provider,
        visionModel: model,
        isFullViewer: Boolean(isFullViewer),
        chatName,
        usageLedger,
        prompt,
        signal,
      });
    },
    identifySenders: (opts) => identifyGroupSendersWithVision(ctx, { ...opts, usageLedger }),
    webSearch: (opts) => invokeWebSearch(ctx, { ...opts, usageLedger }),
    isWebSearchAvailable: () => Boolean(ctx.get('web')?.search),
    getUsageSummary: (range) => usageLedger.summarize(range),
    isVisionAvailable: () => Boolean(ctx.get('attachments') && ctx.get('llm')),
    listProvidersAndModels: () => listProvidersAndModels(ctx),
    logger: ctx.logger?.('wechat-chatter') || console,
  });
  engineRef = engine;

  // Boot asynchronously and clean up on plugin unload
  const initPromise = Promise.all([usageLedger.init(), engine.init()])
    .then(() => engine.refreshSnapshot().catch(() => null))
    .catch((err) => {
      ctx.logger?.('wechat-chatter')?.warn?.('Init failed:', err?.message);
    });

  ctx.effect(() => () => {
    engine.dispose();
    usageLedger.dispose();
  });

  // Expose Host HTTP API for the Web UI panel
  ctx.inject(['webServer'], (webCtx) => {
    const webServer = webCtx.webServer;
    webCtx.effect(() =>
      webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        handler: async (req, res) => {
          const connection = webCtx.get('connection');
          const rejected = connection?.requestRejection?.(req);
          if (rejected) {
            writeJson(res, rejected.status ?? 403, {
              ok: false,
              error: rejected.message || 'Forbidden',
            });
            return;
          }

          await initPromise;
          const url = new URL(req.url || '/', 'http://dsh.internal');
          const action = url.pathname.startsWith(`${API_PREFIX}/`)
            ? url.pathname.slice(API_PREFIX.length + 1)
            : '';

          try {
            if (action === 'state' && req.method === 'GET') {
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, state });
              return;
            }

            if (action === 'refresh' && req.method === 'POST') {
              await engine.refreshSnapshot();
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, state });
              return;
            }

            if (action === 'settings' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const settings = await engine.updateSettings(body);
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, settings, state });
              return;
            }

            if (action === 'simulate' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const result = await engine.runOnceForGroup(body.group || undefined, {
                dryRun: body.dryRun !== undefined ? Boolean(body.dryRun) : true,
                triggerReason: body.triggerReason || 'manual',
                isProactive: Boolean(body.isProactive),
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, result, state });
              return;
            }

            if (action === 'send' && req.method === 'POST') {
              const body = await readJsonBody(req);
              if (!body.text || !String(body.text).trim()) {
                writeJson(res, 400, { ok: false, error: '消息内容不能为空' });
                return;
              }
              const result = await engine.sendManualMessage(body.group || undefined, body.text, {
                humanize: body.humanize !== false,
                dryRun: Boolean(body.dryRun),
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, result, state });
              return;
            }

            if (action === 'logs/clear' && req.method === 'POST') {
              await engine.clearLogs();
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, state });
              return;
            }

            if (action === 'chat/upsert' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const nameArg = body.name || body.profile?.name;
              const profile = await engine.upsertChatProfile(nameArg, body.profile || body);
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, profile, state });
              return;
            }

            if (action === 'chat/delete' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const deleted = await engine.deleteChatProfile(body.name, {
                purgeData: Boolean(body.purgeData),
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, deleted, state });
              return;
            }

            if (action === 'memory/add' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const memory = await engine.addChatMemoryFact(body.chat, body.text, {
                pinned: body.pinned !== false,
                category: body.category || 'manual',
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, memory, state });
              return;
            }

            if (action === 'memory/delete' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const resDel = await engine.deleteChatMemoryFact(body.chat, body.factId);
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, ...resDel, state });
              return;
            }

            if (action === 'memory/clear' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const memory = await engine.clearChatMemory(body.chat, {
                clearContext: Boolean(body.clearContext),
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, memory, state });
              return;
            }

            if (action === 'memory/consolidate' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const result = await engine.consolidateMemory(body.chat, {
                force: body.force !== false,
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, result, state });
              return;
            }

            if (action === 'vision/inspect' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const result = await engine.inspectCurrentChatImage({
                prompt: body.prompt || undefined,
                provider: body.provider || undefined,
                model: body.model || undefined,
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, result, state });
              return;
            }

            if (action === 'group/senders' && req.method === 'POST') {
              const result = await engine.identifyCurrentGroupSenders();
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, result, state });
              return;
            }

            if (action === 'usage' && req.method === 'GET') {
              const range = url.searchParams.get('range') || 'today';
              const summary = usageLedger.summarize(range);
              writeJson(res, 200, { ok: true, summary });
              return;
            }

            if (action === 'usage/clear' && req.method === 'POST') {
              await usageLedger.clear();
              const summary = usageLedger.summarize('today');
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, summary, state });
              return;
            }

            if (action === 'image/generate' && req.method === 'POST') {
              const body = await readJsonBody(req);
              const result = await engine.generateAndSendImage(body.group || undefined, {
                prompt: body.prompt,
                modelId: body.modelId || undefined,
                aspectRatio: body.aspectRatio || undefined,
                imageSize: body.imageSize || undefined,
                useAppearance: body.useAppearance !== false,
                dryRun: Boolean(body.dryRun),
              });
              const state = await engine.getStatusState();
              writeJson(res, 200, { ok: true, result, state });
              return;
            }

            if (action === 'image/preview' && req.method === 'GET') {
              const id = url.searchParams.get('id') || '';
              const entry = generatedAllowlist.get(id);
              if (!entry) {
                writeJson(res, 404, { ok: false, error: 'Image preview not found' });
                return;
              }
              const bytes = await fs.readFile(entry.filePath);
              res.statusCode = 200;
              res.setHeader('Content-Type', entry.mediaType || 'image/png');
              res.setHeader('Cache-Control', 'private, max-age=300');
              res.end(bytes);
              return;
            }

            writeJson(res, 404, { ok: false, error: `Unknown endpoint: ${action}` });
          } catch (err) {
            writeJson(res, 500, {
              ok: false,
              error: err?.message || String(err),
            });
          }
        },
      })
    );
  });

  // Expose unified Agent tool ("One operation, two callers")
  ctx.inject(['tools'], (toolCtx) => {
    toolCtx.effect(() =>
      toolCtx.tools.register({
        name: 'wechat_chatter',
        description:
          'Manage and inspect the human-like WeChat group & private chat plugin (dsh-wechat-chatter). Supports reading WeChat chats/messages, toggling auto-chatter or dry-run mode, per-group and per-private chat profiles (isolated reply frequency, persona, dry-run), isolated per-chat long-term memory, dry-run simulation, and humanized sending.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['action'],
          properties: {
            action: {
              type: 'string',
              enum: [
                'status',
                'refresh',
                'update_settings',
                'upsert_chat',
                'delete_chat',
                'get_memory',
                'add_memory',
                'delete_memory',
                'clear_memory',
                'consolidate_memory',
                'generate_image',
                'inspect_image',
                'identify_senders',
                'usage',
                'clear_usage',
                'simulate',
                'send',
                'clear_logs',
              ],
              description:
                'status/refresh: inspect live WeChat state, per-chat stats & memories; update_settings: update global settings; upsert_chat/delete_chat: configure isolated per-group or per-private chat profile; get_memory/add_memory/delete_memory/clear_memory/consolidate_memory: manage isolated memory for one chat; generate_image: generate an image via Vertex AI (dsh-vertex) and optionally send it to WeChat; inspect_image: recognize visible images/stickers; identify_senders: visually attribute group speakers; usage/clear_usage: inspect or reset token & image generation usage statistics; simulate/send/clear_logs.',
            },
            range: {
              type: 'string',
              enum: ['today', '7d', '30d', 'all'],
              description: 'Time range for action=usage (default "today").',
            },
            group: {
              type: 'string',
              description: 'Exact WeChat group or private contact name. Omit on simulate/send/generate_image to use the currently open chat.',
            },
            text: {
              type: 'string',
              description: 'Message text for action=send, memory fact text for action=add_memory, or image prompt for action=generate_image.',
            },
            modelId: {
              type: 'string',
              description: 'Optional Vertex image model override for action=generate_image (e.g. gemini-nano-banana-2.1, gemini-3-pro-image, gemini-3.1-flash-lite-image).',
            },
            aspectRatio: {
              type: 'string',
              description: 'Optional aspect ratio for action=generate_image (e.g. auto, 1:1, 16:9, 9:16, 4:3, 3:4).',
            },
            imageSize: {
              type: 'string',
              description: 'Optional resolution tier for action=generate_image (auto, 1K, 2K, 4K).',
            },
            useAppearance: {
              type: 'boolean',
              description: 'For action=generate_image: automatically prepend the active persona/chat appearancePrompt (default true).',
            },
            factId: {
              type: 'string',
              description: 'Memory fact ID for action=delete_memory.',
            },
            clearContext: {
              type: 'boolean',
              description: 'For action=clear_memory: also clear short-term message context buffer (default false).',
            },
            purgeData: {
              type: 'boolean',
              description: 'For action=delete_chat: also remove the chat from runtime history/memory list and delete its disk file (default false).',
            },
            dryRun: {
              type: 'boolean',
              description: 'For simulate/send: preview bubbles and delays without sending. Defaults to true for simulate and false for send.',
            },
            humanize: {
              type: 'boolean',
              description: 'For action=send: apply anti-AI cleanup, burst splitting, and typing delay (default true).',
            },
            profile: {
              type: 'object',
              description:
                'Per-chat profile patch for action=upsert_chat (e.g. kind: "group"|"private", enabled, dryRunMode: "inherit"|"dry"|"live", frequencyProfile, baseReplyProb, cooldownSec, maxRepliesPerHour, persona, styleRules, relationNote, memoryEnabled).',
            },
            settings: {
              type: 'object',
              description:
                'Partial global settings object for action=update_settings (e.g. enabled, dryRun, preset, persona, styleRules, slangWords, botNames, baseReplyProb, cooldownSec, repeatProb, memoryEnabled, proactiveEnabled).',
            },
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              ok: { type: 'boolean' },
            },
          },
          render: (_args, value) => [
            {
              type: 'text',
              text: JSON.stringify(value, null, 2),
            },
          ],
        },
        async execute(args) {
          await initPromise;
          const action = args?.action;
          if (action === 'status') {
            return { ok: true, state: await engine.getStatusState() };
          }
          if (action === 'refresh') {
            await engine.refreshSnapshot();
            return { ok: true, state: await engine.getStatusState() };
          }
          if (action === 'update_settings') {
            const patch = args?.settings && typeof args.settings === 'object' ? args.settings : {};
            const settings = await engine.updateSettings(patch);
            return { ok: true, settings, presets: Object.keys(STYLE_PRESETS) };
          }
          if (action === 'upsert_chat') {
            const chatName = args?.group || args?.profile?.name;
            if (!chatName) return { ok: false, error: 'group (exact chat name) is required for action=upsert_chat' };
            const profile = await engine.upsertChatProfile(chatName, args?.profile || {});
            return { ok: true, profile };
          }
          if (action === 'delete_chat') {
            if (!args?.group) return { ok: false, error: 'group (exact chat name) is required for action=delete_chat' };
            const deleted = await engine.deleteChatProfile(args.group, {
              purgeData: Boolean(args?.purgeData),
            });
            return { ok: true, deleted };
          }
          if (action === 'get_memory') {
            if (!args?.group) return { ok: false, error: 'group (exact chat name) is required for action=get_memory' };
            return { ok: true, memory: engine.getChatMemory(args.group) };
          }
          if (action === 'add_memory') {
            if (!args?.group || !args?.text) {
              return { ok: false, error: 'group and text are required for action=add_memory' };
            }
            const memory = await engine.addChatMemoryFact(args.group, args.text, { pinned: true });
            return { ok: true, memory };
          }
          if (action === 'delete_memory') {
            if (!args?.group || !args?.factId) {
              return { ok: false, error: 'group and factId are required for action=delete_memory' };
            }
            const resDel = await engine.deleteChatMemoryFact(args.group, args.factId);
            return { ok: true, ...resDel };
          }
          if (action === 'clear_memory') {
            if (!args?.group) return { ok: false, error: 'group (exact chat name) is required for action=clear_memory' };
            const memory = await engine.clearChatMemory(args.group, { clearContext: Boolean(args?.clearContext) });
            return { ok: true, memory };
          }
          if (action === 'consolidate_memory') {
            if (!args?.group) return { ok: false, error: 'group (exact chat name) is required for action=consolidate_memory' };
            const result = await engine.consolidateMemory(args.group, { force: true });
            return { ok: true, result };
          }
          if (action === 'generate_image') {
            if (!args?.text || !String(args.text).trim()) {
              return { ok: false, error: 'text (image prompt) is required for action=generate_image' };
            }
            const result = await engine.generateAndSendImage(args?.group || undefined, {
              prompt: args.text,
              modelId: args?.modelId || undefined,
              aspectRatio: args?.aspectRatio || undefined,
              imageSize: args?.imageSize || undefined,
              useAppearance: args?.useAppearance !== false,
              dryRun: Boolean(args?.dryRun),
            });
            return result;
          }
          if (action === 'inspect_image') {
            const result = await engine.inspectCurrentChatImage({
              prompt: args?.text || undefined,
            });
            return result;
          }
          if (action === 'identify_senders') {
            return engine.identifyCurrentGroupSenders();
          }
          if (action === 'usage') {
            return { ok: true, summary: usageLedger.summarize(args?.range || 'today') };
          }
          if (action === 'clear_usage') {
            await usageLedger.clear();
            return { ok: true, summary: usageLedger.summarize('today') };
          }
          if (action === 'simulate') {
            const result = await engine.runOnceForGroup(args?.group || undefined, {
              dryRun: args?.dryRun !== undefined ? Boolean(args.dryRun) : true,
            });
            return { ok: true, result };
          }
          if (action === 'send') {
            if (!args?.text || !String(args.text).trim()) {
              return { ok: false, error: 'text is required for action=send' };
            }
            const result = await engine.sendManualMessage(args?.group || undefined, args.text, {
              humanize: args?.humanize !== false,
              dryRun: Boolean(args?.dryRun),
            });
            return { ok: true, result };
          }
          if (action === 'clear_logs') {
            await engine.clearLogs();
            return { ok: true };
          }
          return { ok: false, error: `Unsupported action: ${String(action)}` };
        },
      })
    );
  });
}

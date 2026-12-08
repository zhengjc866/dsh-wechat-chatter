window.__ModuleLoader__.load({
  id: 'dsh-wechat-chatter',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;

    const PANEL_ID = 'wechat-chatter';
    const API_BASE = '/wechat-chatter/api';

    const PERSONA_KEYS = [
      'preset',
      'persona',
      'styleRules',
      'slangWords',
      'appearancePrompt',
      'botNames',
      'triggerKeywords',
      'provider',
      'model',
      'reasoningEffort',
      'temperature',
    ];

    const RHYTHM_KEYS = [
      'baseReplyProb',
      'probStep',
      'probMax',
      'activeWindowSec',
      'activeBoostProb',
      'alwaysReplyOnMentionOrPat',
      'repeatProb',
      'batchWindowMs',
      'readDelayMs',
      'charDelayMs',
      'maxBubbles',
      'maxReplyChars',
      'splitThresholdChars',
      'stripTrailingPeriod',
      'stripRoboticOpener',
      'abortBurstOnNewMessage',
      'cooldownSec',
      'maxRepliesPerHour',
      'timezoneOffsetMin',
      'activeHourStart',
      'activeHourEnd',
      'proactiveIdleMin',
      'proactiveDailyMax',
      'energyEnabled',
      'quietHoursEnabled',
      'proactiveEnabled',
      'memoryEnabled',
      'memorySummaryEvery',
      'memoryMaxFacts',
      'imageGenEnabled',
      'imageGenModel',
      'imageGenAspectRatio',
      'imageGenSize',
      'imageGenDailyMax',
      'visionEnabled',
      'visionMode',
      'visionProvider',
      'visionModel',
      'groupSenderVision',
      'webSearchEnabled',
      'webSearchDailyMax',
      'usdToCnyRate',
      'pelorusUrl',
      'netrcFile',
    ];

    const CSS = `
.wchat-root {
  height: 100%;
  overflow-y: auto;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  box-sizing: border-box;
}
.wchat-root *, .wchat-root *::before, .wchat-root *::after {
  box-sizing: border-box;
}
.wchat-container {
  max-width: 1020px;
  margin: 0 auto;
  padding: 20px 24px 44px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
@media (max-width: 520px) {
  .wchat-container {
    padding: 14px 12px 36px;
  }
}
.wchat-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.wchat-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.wchat-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.wchat-sub {
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
}
.wchat-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.wchat-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
}
.wchat-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
  flex-shrink: 0;
}
.wchat-dot-ok { background: var(--dsw-alias-state-success-primary); }
.wchat-dot-warn { background: var(--dsw-alias-state-warn-primary); }
.wchat-dot-err { background: var(--dsw-alias-state-error-primary); }

.wchat-switch-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  user-select: none;
}
.wchat-switch {
  position: relative;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-overlay);
  padding: 0;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
  flex-shrink: 0;
}
.wchat-switch[aria-checked="true"] {
  background: var(--dsw-alias-button-primary-fill);
  border-color: var(--dsw-alias-button-primary-fill);
}
.wchat-switch-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--dsw-alias-switch-thumb);
  border: 1px solid var(--dsw-alias-border-l3);
  transition: transform 0.15s ease;
}
.wchat-switch[aria-checked="true"] .wchat-switch-knob {
  transform: translateX(16px);
  background: var(--dsw-alias-label-primary-foreground);
  border-color: transparent;
}
.wchat-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
  transition: background 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
}
.wchat-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsw-alias-border-l4);
}
.wchat-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.wchat-btn-primary {
  background: var(--dsw-alias-button-primary-fill);
  border-color: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.wchat-btn-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover);
  border-color: var(--dsw-alias-button-primary-hover);
}
.wchat-btn-danger {
  color: var(--dsw-alias-state-error-primary);
  border-color: var(--dsw-alias-state-error-primary);
}
.wchat-btn-sm {
  height: 26px;
  padding: 0 9px;
  font-size: 12px;
}

.wchat-switch:focus-visible,
.wchat-btn:focus-visible,
.wchat-tab:focus-visible,
.wchat-chip:focus-visible,
.wchat-preset-card:focus-visible,
.wchat-chat-row:focus-visible,
.wchat-input:focus-visible,
.wchat-textarea:focus-visible,
.wchat-select:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}

.wchat-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.wchat-tab {
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.wchat-tab-active {
  color: var(--dsw-alias-label-primary);
  border-bottom-color: var(--dsw-alias-brand-primary);
}

.wchat-banner {
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill);
  font-size: 12.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  line-height: 1.45;
}
.wchat-banner-warn {
  border-color: var(--dsw-alias-state-warn-primary);
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-label-primary);
}
.wchat-banner-ok {
  border-color: var(--dsw-alias-state-success-primary);
  background: var(--dsw-alias-state-success-tertiary);
  color: var(--dsw-alias-label-primary);
}
.wchat-banner-err {
  border-color: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary);
}
.wchat-toast {
  padding: 8px 14px;
  border-radius: 8px;
  background: var(--dsw-alias-toast-bg);
  color: var(--dsw-alias-toast-label);
  font-size: 12.5px;
  font-weight: 500;
}

.wchat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
  gap: 14px;
}
.wchat-split {
  display: grid;
  grid-template-columns: minmax(min(220px, 100%), 260px) minmax(min(280px, 100%), 1fr);
  gap: 14px;
  align-items: start;
}
@media (max-width: 920px) {
  .wchat-split {
    grid-template-columns: 1fr;
  }
}
.wchat-card {
  background: var(--dsw-alias-card-fill);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.wchat-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wchat-card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  overflow-wrap: anywhere;
}
.wchat-hint {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.45;
}

.wchat-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.wchat-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  cursor: pointer;
  max-width: 100%;
}
.wchat-chip:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.wchat-chip-selected {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-tertiary);
}

.wchat-chat-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wchat-chat-row {
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wchat-chat-row:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.wchat-chat-row-active {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-tertiary);
}
.wchat-chat-row-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.wchat-chat-name {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.wchat-preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: 10px;
}
.wchat-preset-card {
  text-align: left;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wchat-preset-card:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.wchat-preset-card-active {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-tertiary);
}

.wchat-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.wchat-field-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
  gap: 12px;
}
.wchat-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wchat-input, .wchat-textarea, .wchat-select {
  width: 100%;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-family: inherit;
}
.wchat-textarea {
  min-height: 72px;
  resize: vertical;
  line-height: 1.5;
}

.wchat-msg-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 230px;
  overflow-y: auto;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l2);
  font-size: 12.5px;
}
.wchat-msg-row {
  display: flex;
  gap: 8px;
  line-height: 1.4;
  word-break: break-word;
}
.wchat-msg-time {
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.wchat-log-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 300px;
  overflow-y: auto;
}
.wchat-log-item {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 6px 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l2);
  font-size: 12.5px;
  line-height: 1.4;
}
.wchat-fact-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l2);
  font-size: 12.5px;
}
.wchat-badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
}
.wchat-badge-reply {
  background: var(--dsw-alias-state-success-tertiary);
  color: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-state-success-primary);
}
.wchat-badge-dry {
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsw-alias-state-business-primary);
  border-color: var(--dsw-alias-state-business-primary);
}
.wchat-badge-warn {
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label);
  border-color: var(--dsw-alias-state-warn-primary);
}
.wchat-badge-err {
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-state-error-primary);
  border-color: var(--dsw-alias-state-error-primary);
}

.wchat-energy-bar {
  width: 68px;
  height: 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-overlay);
  overflow: hidden;
  display: inline-block;
  vertical-align: middle;
}
.wchat-energy-fill {
  height: 100%;
  background: var(--dsw-alias-state-success-primary);
  border-radius: 999px;
}

.wchat-sim-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l3);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
}
.wchat-bubble-preview {
  display: inline-block;
  padding: 5px 10px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-state-business-primary);
  margin-right: 6px;
  margin-top: 4px;
}
.wchat-footer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l2);
}
.wchat-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
  gap: 12px;
}
.wchat-stat-card {
  background: var(--dsw-alias-card-fill);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wchat-stat-val {
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}
.wchat-bar-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 0;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.wchat-bar-row:last-child {
  border-bottom: none;
}
.wchat-bar-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}
.wchat-bar-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-overlay);
  overflow: hidden;
}
.wchat-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--dsw-alias-state-business-primary);
}
`;

    async function apiRequest(path, method = 'GET', body = undefined) {
      const opts = {
        method,
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      };
      if (body !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(`${API_BASE}/${path}`, opts);
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data;
    }

    function readLocaleIsZh(ctx) {
      const localeSvc = ctx.get('locale');
      const snap = localeSvc?.getLocale?.() || localeSvc?.getSnapshot?.();
      const active = String(snap?.active || navigator.language || 'zh').toLowerCase();
      return active.startsWith('zh');
    }

    function useIsZh(ctx) {
      const localeSvc = ctx.get('locale');
      const [isZh, setIsZh] = useState(() => readLocaleIsZh(ctx));
      useEffect(() => {
        if (!localeSvc?.subscribe) return;
        return localeSvc.subscribe(() => setIsZh(readLocaleIsZh(ctx)));
      }, [ctx, localeSvc]);
      return isZh;
    }

    function Switch({ checked, onChange, label, disabled, id }) {
      return h(
        'label',
        { className: 'wchat-switch-wrap', htmlFor: id },
        h(
          'button',
          {
            id,
            type: 'button',
            role: 'switch',
            'aria-checked': Boolean(checked),
            disabled: Boolean(disabled),
            className: 'wchat-switch',
            onClick: () => !disabled && onChange(!checked),
          },
          h('span', { className: 'wchat-switch-knob' })
        ),
        label ? h('span', null, label) : null
      );
    }

    function SidebarIcon({ size = 18, active }) {
      const stroke = active ? 'var(--dsw-alias-state-business-primary)' : 'currentColor';
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke,
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', {
          d: 'M14.5 4.5C18.6 4.5 22 7.3 22 10.7C22 12.5 21.1 14.1 19.6 15.2L20.2 17.8L17.6 16.5C16.6 16.8 15.6 16.9 14.5 16.9',
        }),
        h('path', {
          d: 'M9.5 8.5C13.4 8.5 16.5 11.1 16.5 14.2C16.5 17.4 13.4 20 9.5 20C8.4 20 7.4 19.8 6.5 19.4L3.8 20.8L4.5 18.2C3.2 17.2 2.5 15.8 2.5 14.2C2.5 11.1 5.6 8.5 9.5 8.5Z',
        }),
        h('circle', { cx: 7, cy: 14.2, r: 0.9, fill: stroke, stroke: 'none' }),
        h('circle', { cx: 9.5, cy: 14.2, r: 0.9, fill: stroke, stroke: 'none' }),
        h('circle', { cx: 12, cy: 14.2, r: 0.9, fill: stroke, stroke: 'none' })
      );
    }

    function badgeInfo(kind, isZh) {
      switch (kind) {
        case 'reply': return { text: isZh ? '已发送' : 'Sent', cls: 'wchat-badge wchat-badge-reply' };
        case 'image': return { text: isZh ? 'Vertex发图' : 'Image', cls: 'wchat-badge wchat-badge-reply' };
        case 'repeat': return { text: isZh ? '+1复读' : '+1 echo', cls: 'wchat-badge wchat-badge-reply' };
        case 'proactive': return { text: isZh ? '冷场冒泡' : 'Proactive', cls: 'wchat-badge wchat-badge-reply' };
        case 'dry-run': return { text: isZh ? '演练' : 'Dry-run', cls: 'wchat-badge wchat-badge-dry' };
        case 'model-skip': return { text: isZh ? '模型SKIP' : 'SKIP', cls: 'wchat-badge wchat-badge-warn' };
        case 'skip': return { text: isZh ? '潜水跳过' : 'Lurk', cls: 'wchat-badge' };
        case 'error': return { text: isZh ? '错误' : 'Error', cls: 'wchat-badge wchat-badge-err' };
        default: return { text: isZh ? '系统' : 'System', cls: 'wchat-badge' };
      }
    }

    function parseListText(raw) {
      return String(raw || '')
        .split(/[,，、\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }

    function pickKeys(obj, keys) {
      const out = {};
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) {
          out[k] = obj[k];
        }
      }
      return out;
    }

    function triStateToVal(v) {
      if (v === true) return 'true';
      if (v === false) return 'false';
      return 'inherit';
    }

    function valToTriState(s) {
      if (s === 'true') return true;
      if (s === 'false') return false;
      return null;
    }

    function formatTokens(n) {
      const num = Number(n) || 0;
      if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
      if (num >= 10_000) return `${(num / 1000).toFixed(1)}k`;
      if (num >= 1000) return `${(num / 1000).toFixed(2)}k`;
      return String(num);
    }

    function usageKindLabel(kind, isZh) {
      const map = {
        chat: isZh ? '聊天回复' : 'Chat reply',
        memory: isZh ? '记忆整理' : 'Memory',
        vision: isZh ? '图片识别' : 'Image vision',
        sender_vision: isZh ? '群发言人识别' : 'Speaker vision',
        web_search: isZh ? '联网搜索' : 'Web search',
        image_gen: isZh ? 'Vertex 生图' : 'Vertex image gen',
      };
      return map[kind] || kind;
    }

    function formatMoney(val, symbol = '¥') {
      const n = Number(val) || 0;
      if (n === 0) return `${symbol}0.00`;
      if (n < 0.001) return `${symbol}${n.toFixed(5)}`;
      if (n < 0.1) return `${symbol}${n.toFixed(4)}`;
      return `${symbol}${n.toFixed(3)}`;
    }

    function WeChatDashboard({ ctx, compact = false }) {
      const isZh = useIsZh(ctx);
      const [data, setData] = useState(null);
      const [draft, setDraft] = useState(null);
      const [dirtyKeys, setDirtyKeys] = useState({});
      const [rawLists, setRawLists] = useState({ botNames: '', triggerKeywords: '', slangWords: '' });
      const [tab, setTab] = useState('live');
      const [loading, setLoading] = useState(true);
      const [saving, setSaving] = useState(false);
      const [simLoading, setSimLoading] = useState(false);
      const [sendingSim, setSendingSim] = useState(false);
      const [simResult, setSimResult] = useState(null);
      const [confirmLiveSend, setConfirmLiveSend] = useState(false);
      const [manualChatInput, setManualChatInput] = useState('');
      const [manualChatKind, setManualChatKind] = useState('group');

      // Tab 2: Per-chat isolated editor & memory state
      const [selectedChat, setSelectedChat] = useState('');
      const [pendingSwitchChat, setPendingSwitchChat] = useState('');
      const [confirmDeleteChat, setConfirmDeleteChat] = useState(false);
      const [chatDraft, setChatDraft] = useState(null);
      const [chatDraftDirty, setChatDraftDirty] = useState(false);
      const [chatSlangRaw, setChatSlangRaw] = useState('');
      const [newFactText, setNewFactText] = useState('');
      const [memoryBusy, setMemoryBusy] = useState(false);
      const [confirmClearMem, setConfirmClearMem] = useState(false);

      // Vertex AI image studio state
      const [imgPrompt, setImgPrompt] = useState('');
      const [imgModel, setImgModel] = useState('');
      const [imgRatio, setImgRatio] = useState('auto');
      const [imgUseAppearance, setImgUseAppearance] = useState(true);
      const [imgBusy, setImgBusy] = useState(false);
      const [imgResult, setImgResult] = useState(null);

      // Vision inspect state
      const [visionBusy, setVisionBusy] = useState(false);
      const [visionResult, setVisionResult] = useState(null);
      const [senderBusy, setSenderBusy] = useState(false);

      // Usage statistics state
      const [usageRange, setUsageRange] = useState('today');
      const [usageData, setUsageData] = useState(null);
      const [usageLoading, setUsageLoading] = useState(false);
      const [confirmClearUsage, setConfirmClearUsage] = useState(false);

      const [error, setError] = useState('');
      const [toast, setToast] = useState('');

      const dirtyRef = useRef(false);
      const chatDirtyRef = useRef(false);
      const selectedChatRef = useRef('');
      const stateGenRef = useRef(0);
      const mountedRef = useRef(true);
      const pollingRef = useRef(false);
      const toastTimerRef = useRef(null);
      const prevActiveChatRef = useRef('');

      const isDirty = Object.keys(dirtyKeys).length > 0;
      dirtyRef.current = isDirty;
      chatDirtyRef.current = chatDraftDirty;
      selectedChatRef.current = selectedChat;

      const t = useCallback((zh, en) => (isZh ? zh : en), [isZh]);

      const syncRawLists = useCallback((s) => {
        setRawLists({
          botNames: (s?.botNames || []).join(', '),
          triggerKeywords: (s?.triggerKeywords || []).join(', '),
          slangWords: (s?.slangWords || []).join(', '),
        });
      }, []);

      const flashToast = useCallback((msg) => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToast(msg);
        toastTimerRef.current = setTimeout(() => {
          toastTimerRef.current = null;
          if (mountedRef.current) setToast('');
        }, 3200);
      }, []);

      useEffect(() => {
        mountedRef.current = true;
        return () => {
          mountedRef.current = false;
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        };
      }, []);

      const loadChatDraftFromState = useCallback((stateObj, chatName) => {
        if (!chatName || !stateObj) {
          setChatDraft(null);
          setChatSlangRaw('');
          setChatDraftDirty(false);
          return;
        }
        const existing = stateObj.settings?.chatProfiles?.[chatName];
        const statsKind = stateObj.groupStats?.[chatName]?.kind;
        const sessKind = stateObj.wechat?.sessions?.find((s) => s.name === chatName)?.inferredKind;
        const fallbackKind = statsKind || sessKind || 'group';
        const base = existing || {
          name: chatName,
          kind: fallbackKind,
          enabled: true,
          dryRunMode: 'inherit',
          frequencyProfile: 'inherit',
          relationNote: '',
          persona: '',
          styleRules: '',
          appearancePrompt: '',
          slangWords: null,
          memoryEnabled: null,
          memorySummaryEvery: null,
          baseReplyProb: null,
          cooldownSec: null,
          maxRepliesPerHour: null,
          repeatProb: null,
          maxReplyChars: null,
          maxBubbles: null,
          energyEnabled: null,
          proactiveEnabled: null,
        };
        setChatDraft({ ...base });
        setChatSlangRaw(Array.isArray(base.slangWords) ? base.slangWords.join(', ') : '');
        setChatDraftDirty(false);
      }, []);

      const loadState = useCallback(
        async (forceRefresh = false) => {
          if (pollingRef.current && !forceRefresh) return;
          pollingRef.current = true;
          const myGen = ++stateGenRef.current;
          try {
            const res = await apiRequest(forceRefresh ? 'refresh' : 'state', forceRefresh ? 'POST' : 'GET');
            if (!mountedRef.current || myGen !== stateGenRef.current) return;
            setData(res.state);
            const activeName = res.state?.wechat?.activeChat?.name || '';
            if (prevActiveChatRef.current && prevActiveChatRef.current !== activeName) {
              setSimResult(null);
            }
            prevActiveChatRef.current = activeName;
            if (!dirtyRef.current) {
              setDraft(res.state.settings);
              syncRawLists(res.state.settings);
            }
            // Reconcile selectedChat outside React state updater so loadChatDraftFromState never runs inside a pure updater
            const curSel = selectedChatRef.current;
            const profileNames = Object.keys(res.state.settings?.chatProfiles || {});
            const curExists = Boolean(curSel && (profileNames.includes(curSel) || res.state.groupStats?.[curSel] || curSel === activeName));
            if (curExists) {
              if (!chatDirtyRef.current) {
                loadChatDraftFromState(res.state, curSel);
              }
            } else if (!chatDirtyRef.current) {
              const nextSel = profileNames[0] || activeName || '';
              setSelectedChat(nextSel);
              loadChatDraftFromState(res.state, nextSel);
            }
            setError('');
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            pollingRef.current = false;
            if (mountedRef.current) setLoading(false);
          }
        },
        [syncRawLists, loadChatDraftFromState]
      );

      useEffect(() => {
        void loadState(true);
        const id = setInterval(() => {
          void loadState(false);
        }, 4000);
        return () => clearInterval(id);
      }, [loadState]);

      const savePatch = useCallback(
        async (patch, msg, { clearDirty = false } = {}) => {
          setSaving(true);
          try {
            const res = await apiRequest('settings', 'POST', patch);
            if (!mountedRef.current) return;
            setData(res.state);
            if (clearDirty || !dirtyRef.current) {
              setDraft(res.state.settings);
              syncRawLists(res.state.settings);
              setDirtyKeys({});
            } else {
              setDraft((prev) => ({ ...(prev || {}), ...pickKeys(res.state.settings, Object.keys(patch)) }));
            }
            setError('');
            if (msg) flashToast(msg);
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            if (mountedRef.current) setSaving(false);
          }
        },
        [flashToast, syncRawLists]
      );

      const updateDraft = useCallback((patch) => {
        setDraft((prev) => ({ ...(prev || {}), ...patch }));
        setDirtyKeys((prev) => {
          const next = { ...prev };
          for (const k of Object.keys(patch)) next[k] = true;
          return next;
        });
      }, []);

      const discardDraft = useCallback(() => {
        if (!data?.settings) return;
        setDraft(data.settings);
        syncRawLists(data.settings);
        setDirtyKeys({});
      }, [data, syncRawLists]);

      const saveScopedDraft = useCallback(
        async (scopeKeys, msg) => {
          if (!draft) return;
          const payload = { applyPresetDefaults: false };
          for (const k of scopeKeys) {
            if (k === 'botNames') payload.botNames = parseListText(rawLists.botNames);
            else if (k === 'triggerKeywords') payload.triggerKeywords = parseListText(rawLists.triggerKeywords);
            else if (k === 'slangWords') payload.slangWords = parseListText(rawLists.slangWords);
            else if (draft[k] !== '' && draft[k] !== undefined) payload[k] = draft[k];
            else if (k === 'provider' || k === 'model' || k === 'persona' || k === 'styleRules' || k === 'pelorusUrl' || k === 'netrcFile') {
              payload[k] = draft[k] ?? '';
            }
          }
          if (payload.provider && !payload.model) {
            const pObj = (data?.models?.providers || []).find((p) => p.id === payload.provider);
            if (pObj?.models?.length > 0) payload.model = pObj.models[0].id;
          }
          setSaving(true);
          try {
            const res = await apiRequest('settings', 'POST', payload);
            if (!mountedRef.current) return;
            setData(res.state);
            setDirtyKeys((prev) => {
              const next = { ...prev };
              for (const k of scopeKeys) delete next[k];
              return next;
            });
            setDraft((prev) => ({ ...(prev || {}), ...pickKeys(res.state.settings, scopeKeys) }));
            if (scopeKeys.includes('botNames') || scopeKeys.includes('slangWords')) {
              syncRawLists(res.state.settings);
            }
            setError('');
            if (msg) flashToast(msg);
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            if (mountedRef.current) setSaving(false);
          }
        },
        [draft, rawLists, data, flashToast, syncRawLists]
      );

      const handleDryRunToggle = useCallback(
        (nextDryRun) => {
          if (!nextDryRun) {
            setConfirmLiveSend(true);
            return;
          }
          setConfirmLiveSend(false);
          void savePatch({ dryRun: true }, t('已开启演练模式（只生成不发送）', 'Dry-run enabled (preview only)'));
        },
        [savePatch, t]
      );

      // Quick toggle a scanned WeChat session into/out of chatProfiles
      const toggleSessionProfile = useCallback(
        async (session) => {
          if (!data?.settings) return;
          const profiles = data.settings.chatProfiles || {};
          const exists = Boolean(profiles[session.name]);
          setSaving(true);
          stateGenRef.current += 1;
          try {
            const res = exists
              ? await apiRequest('chat/delete', 'POST', { name: session.name })
              : await apiRequest('chat/upsert', 'POST', {
                  name: session.name,
                  profile: {
                    kind: session.inferredKind === 'private' ? 'private' : 'group',
                    enabled: true,
                    frequencyProfile: session.inferredKind === 'private' ? 'private_responsive' : 'inherit',
                  },
                });
            if (!mountedRef.current) return;
            setData(res.state);
            if (!exists && !chatDirtyRef.current) {
              setSelectedChat(session.name);
              setConfirmClearMem(false);
              setConfirmDeleteChat(false);
              setNewFactText('');
              loadChatDraftFromState(res.state, session.name);
            } else if (exists && selectedChatRef.current === session.name && !chatDirtyRef.current) {
              const nextSel = Object.keys(res.state.settings?.chatProfiles || {})[0] || '';
              setSelectedChat(nextSel);
              setConfirmClearMem(false);
              setConfirmDeleteChat(false);
              setNewFactText('');
              loadChatDraftFromState(res.state, nextSel);
            }
            setError('');
            flashToast(
              exists
                ? t(`已移出监控：${session.name}`, `Removed ${session.name}`)
                : t(
                    `已加入${session.inferredKind === 'private' ? '私聊' : '群聊'}监控：${session.name}`,
                    `Added ${session.inferredKind === 'private' ? 'DM' : 'group'}: ${session.name}`
                  )
            );
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            if (mountedRef.current) setSaving(false);
          }
        },
        [data, flashToast, loadChatDraftFromState, t]
      );

      const addManualChat = useCallback(async () => {
        const name = manualChatInput.trim();
        if (!name) return;
        setSaving(true);
        stateGenRef.current += 1;
        try {
          const res = await apiRequest('chat/upsert', 'POST', {
            name,
            profile: {
              kind: manualChatKind,
              enabled: true,
              frequencyProfile: manualChatKind === 'private' ? 'private_responsive' : 'inherit',
            },
          });
          if (!mountedRef.current) return;
          setData(res.state);
          if (!chatDirtyRef.current) {
            setSelectedChat(name);
            setConfirmClearMem(false);
            setConfirmDeleteChat(false);
            setNewFactText('');
            loadChatDraftFromState(res.state, name);
          }
          setManualChatInput('');
          setError('');
          flashToast(
            t(
              `已添加${manualChatKind === 'private' ? '私聊' : '群聊'}：${name}`,
              `Added ${manualChatKind === 'private' ? 'DM' : 'group'}: ${name}`
            )
          );
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setSaving(false);
        }
      }, [manualChatInput, manualChatKind, flashToast, loadChatDraftFromState, t]);

      const selectChatForEdit = useCallback(
        (name, force = false) => {
          if (!name || name === selectedChat) return;
          if (chatDirtyRef.current && !force) {
            setPendingSwitchChat(name);
            return;
          }
          setPendingSwitchChat('');
          setConfirmDeleteChat(false);
          setConfirmClearMem(false);
          setNewFactText('');
          setSelectedChat(name);
          loadChatDraftFromState(data, name);
        },
        [data, selectedChat, loadChatDraftFromState]
      );

      const saveSelectedChatProfile = useCallback(async () => {
        if (!selectedChat || !chatDraft) return null;
        setSaving(true);
        stateGenRef.current += 1;
        try {
          const slangParsed = parseListText(chatSlangRaw);
          const payload = {
            ...chatDraft,
            name: selectedChat,
            slangWords: slangParsed.length > 0 ? slangParsed : null,
          };
          const res = await apiRequest('chat/upsert', 'POST', {
            name: selectedChat,
            profile: payload,
          });
          if (!mountedRef.current) return null;
          setData(res.state);
          loadChatDraftFromState(res.state, selectedChat);
          setError('');
          flashToast(t(`已保存「${selectedChat}」独立配置`, `Saved profile for "${selectedChat}"`));
          return res.state;
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
          return null;
        } finally {
          if (mountedRef.current) setSaving(false);
        }
      }, [selectedChat, chatDraft, chatSlangRaw, flashToast, loadChatDraftFromState, t]);

      const deleteSelectedChatProfile = useCallback(
        async (purgeData = false) => {
          if (!selectedChat) return;
          setSaving(true);
          stateGenRef.current += 1;
          try {
            const removedName = selectedChat;
            const res = await apiRequest('chat/delete', 'POST', {
              name: removedName,
              purgeData: Boolean(purgeData),
            });
            if (!mountedRef.current) return;
            setData(res.state);
            const remaining = [
              ...new Set([
                ...Object.keys(res.state.settings?.chatProfiles || {}),
                ...Object.keys(res.state.groupStats || {}),
              ]),
            ];
            const nextName = remaining[0] || '';
            setConfirmClearMem(false);
            setConfirmDeleteChat(false);
            setPendingSwitchChat('');
            setNewFactText('');
            setSelectedChat(nextName);
            loadChatDraftFromState(res.state, nextName);
            setError('');
            flashToast(
              purgeData
                ? t(`已彻底移除并清除记录：${removedName}`, `Removed chat & data: ${removedName}`)
                : t(`已移出监控列表：${removedName}`, `Removed from monitoring: ${removedName}`)
            );
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            if (mountedRef.current) setSaving(false);
          }
        },
        [selectedChat, flashToast, loadChatDraftFromState, t]
      );

      const addMemoryItem = useCallback(async () => {
        const text = newFactText.trim();
        if (!selectedChat || !text) return;
        setMemoryBusy(true);
        try {
          const res = await apiRequest('memory/add', 'POST', {
            chat: selectedChat,
            text,
            pinned: true,
          });
          if (!mountedRef.current) return;
          setData(res.state);
          setNewFactText('');
          setError('');
          flashToast(t('已添加到本会话记忆', 'Added memory fact'));
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setMemoryBusy(false);
        }
      }, [selectedChat, newFactText, flashToast, t]);

      const removeMemoryItem = useCallback(
        async (factId) => {
          if (!selectedChat || !factId) return;
          setMemoryBusy(true);
          try {
            const res = await apiRequest('memory/delete', 'POST', {
              chat: selectedChat,
              factId,
            });
            if (!mountedRef.current) return;
            setData(res.state);
            setError('');
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            if (mountedRef.current) setMemoryBusy(false);
          }
        },
        [selectedChat]
      );

      const triggerConsolidateMemory = useCallback(async () => {
        if (!selectedChat) return;
        setMemoryBusy(true);
        try {
          const res = await apiRequest('memory/consolidate', 'POST', {
            chat: selectedChat,
            force: true,
          });
          if (!mountedRef.current) return;
          setData(res.state);
          setError('');
          if (res.result?.skipped) {
            const reasonMap = {
              'not-enough-context': t('近期聊天条数不足 3 条，暂不提炼', 'Fewer than 3 messages; skipping consolidation'),
              'already-running': t('正在整理中，请稍候', 'Consolidation already running'),
              'memory-disabled': t('本会话已关闭自动记忆', 'Memory is disabled for this chat'),
              'invalid-json': t('模型未返回有效记忆更新，可稍后重试', 'Model returned no structured updates'),
            };
            flashToast(reasonMap[res.result.reason] || t(`暂无需整理（${res.result.reason}）`, `Skipped (${res.result.reason})`));
          } else {
            flashToast(t(`已整理「${selectedChat}」记忆`, `Consolidated memory for "${selectedChat}"`));
          }
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setMemoryBusy(false);
        }
      }, [selectedChat, flashToast, t]);

      const triggerClearMemory = useCallback(async () => {
        if (!selectedChat) return;
        setMemoryBusy(true);
        try {
          const res = await apiRequest('memory/clear', 'POST', {
            chat: selectedChat,
            clearContext: false,
          });
          if (!mountedRef.current) return;
          setData(res.state);
          setConfirmClearMem(false);
          setError('');
          flashToast(t(`已清空「${selectedChat}」的长期记忆`, `Cleared memory for "${selectedChat}"`));
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setMemoryBusy(false);
        }
      }, [selectedChat, flashToast, t]);

      const runSimulate = useCallback(async () => {
        setSimLoading(true);
        setSimResult(null);
        try {
          const activeName = data?.wechat?.activeChat?.name;
          const res = await apiRequest('simulate', 'POST', {
            group: activeName || undefined,
            dryRun: true,
          });
          if (!mountedRef.current) return;
          setData(res.state);
          setSimResult(res.result);
          setError('');
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setSimLoading(false);
        }
      }, [data]);

      const runInspectImage = useCallback(async () => {
        setVisionBusy(true);
        setVisionResult(null);
        try {
          const res = await apiRequest('vision/inspect', 'POST', {});
          if (!mountedRef.current) return;
          setData(res.state);
          setVisionResult(res.result);
          setError('');
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setVisionBusy(false);
        }
      }, []);

      const runIdentifySenders = useCallback(async () => {
        setSenderBusy(true);
        try {
          const res = await apiRequest('group/senders', 'POST', {});
          if (!mountedRef.current) return;
          setData(res.state);
          setError('');
          flashToast(
            t(
              `已识别群发言人（补全 ${res.result?.updated ?? 0} 条，共 ${res.result?.knownMembers?.length ?? 0} 位群友）`,
              `Attributed ${res.result?.updated ?? 0} messages (${res.result?.knownMembers?.length ?? 0} members)`
            )
          );
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setSenderBusy(false);
        }
      }, [flashToast, t]);

      const loadUsage = useCallback(async (rangeArg) => {
        const r = rangeArg || usageRange || 'today';
        setUsageLoading(true);
        try {
          const res = await apiRequest(`usage?range=${encodeURIComponent(r)}`, 'GET');
          if (!mountedRef.current) return;
          setUsageData(res.summary);
          setError('');
        } catch (err) {
          if (mountedRef.current) setError(err.message || String(err));
        } finally {
          if (mountedRef.current) setUsageLoading(false);
        }
      }, [usageRange]);

      useEffect(() => {
        if (tab === 'usage') {
          void loadUsage(usageRange);
        }
      }, [tab, usageRange, loadUsage]);

      const runGenerateImage = useCallback(
        async (sendToChat = false) => {
          const promptText = imgPrompt.trim();
          if (!promptText) return;
          setImgBusy(true);
          try {
            const activeName = data?.wechat?.activeChat?.name;
            const res = await apiRequest('image/generate', 'POST', {
              group: activeName || undefined,
              prompt: promptText,
              modelId: imgModel || undefined,
              aspectRatio: imgRatio || 'auto',
              useAppearance: imgUseAppearance,
              dryRun: !sendToChat,
            });
            if (!mountedRef.current) return;
            setData(res.state);
            setImgResult(res.result);
            setError('');
            flashToast(
              sendToChat
                ? t(`已生成并发送到「${res.result?.group || activeName}」`, `Generated & sent to "${res.result?.group || activeName}"`)
                : t('Vertex AI 图片已生成（仅预览未发送）', 'Image generated (preview only)')
            );
          } catch (err) {
            if (mountedRef.current) setError(err.message || String(err));
          } finally {
            if (mountedRef.current) setImgBusy(false);
          }
        },
        [imgPrompt, imgModel, imgRatio, data, flashToast, t]
      );

      if (loading && !data) {
        return h(
          'div',
          { className: 'wchat-root' },
          h('style', null, CSS),
          h('div', { className: 'wchat-container' }, h('div', { className: 'wchat-hint' }, t('正在连接微信水群插件…', 'Loading WeChat chatter…')))
        );
      }

      const settings = draft || data?.settings || {};
      const liveSettings = data?.settings || {};
      const conn = data?.connection || {};
      const wechat = data?.wechat || null;
      const activeChat = wechat?.activeChat || null;
      const activeStats = activeChat?.name ? data?.groupStats?.[activeChat.name] : null;
      const presets = data?.presets || [];
      const freqProfiles = data?.frequencyProfiles || [];
      const providers = data?.models?.providers || [];
      const defaultSel = data?.models?.defaultSelection || null;
      const chatProfiles = liveSettings.chatProfiles || {};
      const configuredNames = Object.keys(chatProfiles);
      const zeroTargetWarning =
        configuredNames.length === 0 &&
        !liveSettings.watchCurrentGroupWhenEmpty &&
        !liveSettings.watchCurrentPrivateWhenEmpty;

      const activeChatMatchStatus = (() => {
        if (!activeChat) return null;
        const explicit = chatProfiles[activeChat.name];
        if (explicit) {
          return explicit.enabled !== false
            ? { label: t('独立规则监控中', 'Watched (custom)'), cls: 'wchat-badge wchat-badge-reply' }
            : { label: t('已单独暂停', 'Paused'), cls: 'wchat-badge wchat-badge-warn' };
        }
        const allProfs = Object.values(chatProfiles);
        if (activeChat.isGroup) {
          if (allProfs.some((p) => p.kind === 'group')) {
            return { label: t('未在群白名单', 'Group not selected'), cls: 'wchat-badge' };
          }
          return liveSettings.watchCurrentGroupWhenEmpty
            ? { label: t('监控当前群', 'Watching open group'), cls: 'wchat-badge wchat-badge-reply' }
            : { label: t('未监听群聊', 'Group ignored'), cls: 'wchat-badge' };
        }
        if (allProfs.some((p) => p.kind === 'private')) {
          return { label: t('未在私聊名单', 'DM not selected'), cls: 'wchat-badge' };
        }
        return liveSettings.watchCurrentPrivateWhenEmpty
          ? { label: t('监控当前私聊', 'Watching open DM'), cls: 'wchat-badge wchat-badge-reply' }
          : { label: t('私聊需手动加入', 'DM opt-in required'), cls: 'wchat-badge' };
      })();

      if (compact) {
        const layout = ctx.get('layout');
        return h(
          'div',
          { className: 'wchat-root', style: { height: 'auto', background: 'transparent' } },
          h('style', null, CSS),
          h(
            'div',
            { className: 'wchat-card' },
            h(
              'div',
              { className: 'wchat-card-head' },
              h(
                'div',
                null,
                h('div', { className: 'wchat-card-title' }, t('运行状态与快捷开关', 'Live status & quick controls')),
                h(
                  'div',
                  { className: 'wchat-hint' },
                  conn.connected
                    ? t(
                        `微信已连接（当前聊天：${activeChat?.name || '无'} · 已配 ${configuredNames.length} 个独立会话）`,
                        `WeChat connected (active: ${activeChat?.name || 'none'} · ${configuredNames.length} chat profiles)`
                      )
                    : t(`微信未连接：${conn.error || '请检查微信窗口'}`, `WeChat offline: ${conn.error || 'window not found'}`)
                )
              ),
              layout?.selectPanel
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'wchat-btn wchat-btn-primary',
                      onClick: () => layout.selectPanel(PANEL_ID),
                    },
                    t('打开水群控制台', 'Open chatter console')
                  )
                : null
            ),
            error ? h('div', { className: 'wchat-banner wchat-banner-err', role: 'alert' }, error) : null,
            toast ? h('div', { className: 'wchat-toast', role: 'status' }, toast) : null,
            confirmLiveSend
              ? h(
                  'div',
                  { className: 'wchat-banner wchat-banner-warn', role: 'alert' },
                  h('span', null, t('确认关闭演练模式？关闭后，开启自动聊天时会真实发送消息。', 'Turn off dry-run? Messages will be sent to WeChat while auto-chat is enabled.')),
                  h(
                    'div',
                    { className: 'wchat-controls' },
                    h('button', { type: 'button', className: 'wchat-btn wchat-btn-sm', onClick: () => setConfirmLiveSend(false) }, t('取消', 'Cancel')),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-btn wchat-btn-primary wchat-btn-sm',
                        onClick: () => {
                          setConfirmLiveSend(false);
                          void savePatch({ dryRun: false }, t('已切换为真实发送模式', 'Live send enabled'));
                        },
                      },
                      t('确认开启真发', 'Enable live send')
                    )
                  )
                )
              : null,
            h(
              'div',
              { className: 'wchat-controls' },
              h(Switch, {
                id: 'wchat-compact-enabled',
                checked: liveSettings.enabled,
                disabled: saving,
                label: t('自动水群', 'Auto-chat'),
                onChange: (v) =>
                  void savePatch(
                    { enabled: v },
                    v ? t('已开启自动聊天', 'Auto-chat enabled') : t('已暂停自动聊天', 'Auto-chat paused')
                  ),
              }),
              h(Switch, {
                id: 'wchat-compact-dryrun',
                checked: liveSettings.dryRun,
                disabled: saving,
                label: t('演练模式（只生成不发送）', 'Dry-run mode (preview only)'),
                onChange: handleDryRunToggle,
              })
            )
          )
        );
      }

      const selectedProviderObj = providers.find((p) => p.id === settings.provider) || null;
      const personaDirty = PERSONA_KEYS.some((k) => dirtyKeys[k]);
      const rhythmDirty = RHYTHM_KEYS.some((k) => dirtyKeys[k]);
      const selectedMem = selectedChat ? data?.chatMemories?.[selectedChat] || { summary: '', facts: [], pendingSinceSummary: 0 } : null;
      const selectedStats = selectedChat ? data?.groupStats?.[selectedChat] || null : null;

      const liveOverrideNames = Object.values(chatProfiles)
        .filter((p) => p.enabled !== false && p.dryRunMode === 'live')
        .map((p) => p.name);
      const willLiveSendNames = Object.values(chatProfiles)
        .filter((p) => p.enabled !== false && p.dryRunMode !== 'dry')
        .map((p) => p.name);

      // Union of configured chatProfiles + runtime observed chats for Tab 2 sidebar
      const managedChatNames = [...new Set([...configuredNames, ...Object.keys(data?.groupStats || {})])];

      return h(
        'div',
        { className: 'wchat-root' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'wchat-container' },

          // Top header
          h(
            'div',
            { className: 'wchat-header' },
            h(
              'div',
              { className: 'wchat-title-wrap' },
              h(
                'h1',
                { className: 'wchat-title' },
                t('微信拟人水群 & 私聊', 'WeChat chatter'),
                h(
                  'span',
                  { className: 'wchat-pill' },
                  h('span', { className: `wchat-dot ${conn.connected ? 'wchat-dot-ok' : 'wchat-dot-err'}` }),
                  conn.connected ? t(`微信在线 #${conn.windowId}`, `WeChat #${conn.windowId}`) : t('未找到微信窗口', 'WeChat offline')
                ),
                h(
                  'span',
                  { className: 'wchat-pill' },
                  h('span', { className: `wchat-dot ${liveSettings.enabled ? (liveSettings.dryRun ? 'wchat-dot-warn' : 'wchat-dot-ok') : ''}` }),
                  liveSettings.enabled
                    ? liveSettings.dryRun
                      ? t('演练运行中', 'Dry-run active')
                      : t('真实运行中', 'Live active')
                    : t('已暂停', 'Paused')
                ),
                activeStats
                  ? h(
                      'span',
                      { className: 'wchat-pill' },
                      t(`精力 ${Math.round((activeStats.energy ?? 1) * 100)}%`, `Energy ${Math.round((activeStats.energy ?? 1) * 100)}%`),
                      h(
                        'span',
                        { className: 'wchat-energy-bar' },
                        h('span', {
                          className: 'wchat-energy-fill',
                          style: { width: `${Math.round((activeStats.energy ?? 1) * 100)}%` },
                        })
                      )
                    )
                  : null,
                data?.usageToday
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-pill',
                        style: { cursor: 'pointer' },
                        onClick: () => setTab('usage'),
                        title: t('点击查看详细用量与计费统计', 'Click to view usage & billing breakdown'),
                      },
                      t(
                        `今日 ${formatMoney(data.usageToday.costCny, '¥')} · ${formatTokens(data.usageToday.totalTokens)} tok`,
                        `Today ${formatMoney(data.usageToday.costUsd, '$')} · ${formatTokens(data.usageToday.totalTokens)} tok`
                      )
                    )
                  : null
              ),
              h(
                'div',
                { className: 'wchat-sub' },
                t(
                  '每个群和私聊彻底隔离：独立长期记忆、独立回复频率、独立人设与精力值，绝不串台',
                  'Each group and DM is isolated: separate memory, reply frequency, persona, and energy'
                )
              )
            ),
            h(
              'div',
              { className: 'wchat-controls' },
              h(Switch, {
                id: 'wchat-hdr-dryrun',
                checked: liveSettings.dryRun,
                disabled: saving,
                label: t('演练模式', 'Dry-run'),
                onChange: handleDryRunToggle,
              }),
              h(Switch, {
                id: 'wchat-hdr-enabled',
                checked: liveSettings.enabled,
                disabled: saving,
                label: t('自动聊天', 'Auto-chat'),
                onChange: (v) =>
                  void savePatch(
                    { enabled: v },
                    v ? t('自动聊天已启动', 'Auto-chat started') : t('自动聊天已暂停', 'Auto-chat paused')
                  ),
              }),
              h(
                'button',
                { type: 'button', className: 'wchat-btn', onClick: () => void loadState(true) },
                t('刷新微信', 'Refresh')
              )
            )
          ),

          // Live-send confirmation prompt
          confirmLiveSend
            ? h(
                'div',
                { className: 'wchat-banner wchat-banner-warn', role: 'alert' },
                h(
                  'span',
                  null,
                  willLiveSendNames.length > 0
                    ? t(
                        `确认关闭全局演练模式？关闭后，开启「自动聊天」时会向已启用且未锁演练的会话（${willLiveSendNames.join('、')}）真实发送消息。`,
                        `Turn off global dry-run? Enabled non-dry chats (${willLiveSendNames.join(', ')}) will send real messages.`
                      )
                    : t(
                        '确认关闭全局演练模式？当前未配置独立会话列表，建议先在下方勾选指定群聊或私聊。',
                        'Turn off global dry-run? No specific chats are selected yet; consider adding target chats first.'
                      )
                ),
                h(
                  'div',
                  { className: 'wchat-controls' },
                  h('button', { type: 'button', className: 'wchat-btn wchat-btn-sm', onClick: () => setConfirmLiveSend(false) }, t('保持演练', 'Keep dry-run')),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'wchat-btn wchat-btn-primary wchat-btn-sm',
                      onClick: () => {
                        setConfirmLiveSend(false);
                        void savePatch({ dryRun: false }, t('已切换为真实发送模式', 'Live send enabled'));
                      },
                    },
                    t('确认开启真发', 'Enable live send')
                  )
                )
              )
            : null,

          error ? h('div', { className: 'wchat-banner wchat-banner-err', role: 'alert' }, error) : null,
          toast ? h('div', { className: 'wchat-toast', role: 'status' }, toast) : null,

          zeroTargetWarning
            ? h(
                'div',
                { className: 'wchat-banner wchat-banner-warn', role: 'status' },
                t('提醒：尚未添加任何群聊或私聊，且未开启默认监听，当前不会响应任何聊天。', 'Notice: no target chats configured.')
              )
            : !liveSettings.enabled
              ? h(
                  'div',
                  { className: 'wchat-banner', role: 'status' },
                  t(
                    '已暂停：可先选好群/私聊并在「会话与记忆」里分别调好回复频率与记忆，点击「试跑一轮」确认满意后再打开「自动聊天」。',
                    'Paused: configure per-chat frequency & memory, run Simulate reply to preview, then enable Auto-chat.'
                  )
                )
              : liveSettings.dryRun
                ? h(
                    'div',
                    { className: 'wchat-banner wchat-banner-warn', role: 'status' },
                    liveOverrideNames.length > 0
                      ? t(
                          `全局演练运行中（注意：${liveOverrideNames.join('、')} 已在独立配置中设为「允许真发」，其余会话仅演练不发送）。`,
                          `Global dry-run active (Note: ${liveOverrideNames.join(', ')} set to live override; others are preview-only).`
                        )
                      : t('全局演练运行中：正在后台读消息、整理记忆并记录拟人回复日志，不真发进微信。', 'Global dry-run active: logging replies and memories without sending to WeChat.')
                  )
                : h(
                    'div',
                    { className: 'wchat-banner wchat-banner-ok', role: 'status' },
                    t('真实聊天运行中：各群聊与私聊正按各自独立的频率、人设与记忆运行。', 'Live active: each group and DM is running with its own isolated frequency, persona, and memory.')
                  ),

          // Persistent unsaved global settings warning
          isDirty
            ? h(
                'div',
                { className: 'wchat-banner wchat-banner-warn', role: 'status' },
                h('span', null, t('你有未保存的全局默认修改。', 'You have unsaved global setting changes.')),
                h(
                  'div',
                  { className: 'wchat-controls' },
                  h('button', { type: 'button', className: 'wchat-btn wchat-btn-sm', disabled: saving, onClick: discardDraft }, t('放弃', 'Discard')),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'wchat-btn wchat-btn-primary wchat-btn-sm',
                      disabled: saving,
                      onClick: () => void saveScopedDraft([...PERSONA_KEYS, ...RHYTHM_KEYS], t('全局修改已保存', 'Global changes saved')),
                    },
                    saving ? t('保存中…', 'Saving…') : t('立即保存', 'Save now')
                  )
                )
              )
            : null,

          // Navigation tabs (5 tabs)
          h(
            'div',
            { className: 'wchat-tabs', role: 'tablist' },
            [
              ['live', t('监控与试跑', 'Live & dry-run')],
              [
                'chats',
                chatDraftDirty
                  ? t(`会话与记忆 (${configuredNames.length}) *`, `Chats & memory (${configuredNames.length}) *`)
                  : t(`会话与记忆 (${configuredNames.length})`, `Chats & memory (${configuredNames.length})`),
              ],
              ['persona', personaDirty ? t('全局默认人设 *', 'Global persona *') : t('全局默认人设', 'Global persona')],
              ['rhythm', rhythmDirty ? t('全局节奏与风控 *', 'Global rhythm *') : t('全局节奏与风控', 'Global rhythm')],
              ['usage', t('用量统计', 'Usage')],
            ].map(([id, label]) =>
              h(
                'button',
                {
                  key: id,
                  id: `wchat-tab-${id}`,
                  type: 'button',
                  role: 'tab',
                  'aria-selected': tab === id,
                  'aria-controls': `wchat-panel-${id}`,
                  className: `wchat-tab ${tab === id ? 'wchat-tab-active' : ''}`,
                  onClick: () => setTab(id),
                },
                label
              )
            )
          ),

          // ================= TAB 1: Live & Dry-Run =================
          tab === 'live'
            ? h(
                'div',
                {
                  id: 'wchat-panel-live',
                  role: 'tabpanel',
                  'aria-labelledby': 'wchat-tab-live',
                  style: { display: 'flex', flexDirection: 'column', gap: '16px' },
                },
                h(
                  'div',
                  { className: 'wchat-grid' },
                  h(
                    'div',
                    { className: 'wchat-card' },
                    h(
                      'div',
                      { className: 'wchat-card-head' },
                      h('h2', { className: 'wchat-card-title' }, t('扫描微信会话（一键加入监控）', 'Scanned WeChat chats')),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'wchat-btn wchat-btn-sm',
                          onClick: () => setTab('chats'),
                        },
                        t('去调独立频率/记忆 →', 'Per-chat config →')
                      )
                    ),
                    h(
                      'div',
                      { className: 'wchat-chip-list' },
                      (wechat?.sessions || []).length > 0
                        ? wechat.sessions.map((s) => {
                            const prof = chatProfiles[s.name];
                            const selected = Boolean(prof);
                            const kind = prof?.kind || s.inferredKind || 'group';
                            return h(
                              'button',
                              {
                                key: s.name,
                                type: 'button',
                                'aria-pressed': selected,
                                className: `wchat-chip ${selected ? 'wchat-chip-selected' : ''}`,
                                onClick: () => void toggleSessionProfile(s),
                                title: s.lastPreview || s.name,
                              },
                              h('span', { className: `wchat-dot ${selected ? (prof.enabled !== false ? 'wchat-dot-ok' : 'wchat-dot-warn') : ''}` }),
                              h('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, s.name),
                              h('span', { className: `wchat-badge ${kind === 'private' ? 'wchat-badge-dry' : ''}` }, kind === 'private' ? t('私聊', 'DM') : t('群聊', 'Group')),
                              prof?.dryRunMode === 'live' ? h('span', { className: 'wchat-badge wchat-badge-reply' }, t('真发', 'Live')) : null,
                              prof?.dryRunMode === 'dry' ? h('span', { className: 'wchat-badge wchat-badge-warn' }, t('演练', 'Dry')) : null,
                              s.mentionedMe ? h('span', { className: 'wchat-badge wchat-badge-warn' }, t('@我', '@me')) : null,
                              s.unreadCount > 0 ? h('span', { className: 'wchat-badge' }, `${s.unreadCount}`) : null
                            );
                          })
                        : h('div', { className: 'wchat-hint' }, t('暂未扫描到会话列表，请点击「刷新微信」', 'No sessions scanned yet. Click Refresh.'))
                    ),
                    h(
                      'div',
                      { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                      h('input', {
                        className: 'wchat-input',
                        style: { flex: '1 1 150px' },
                        'aria-label': t('手动添加群名或联系人名', 'Add exact group or contact name'),
                        value: manualChatInput,
                        placeholder: t('输入群名或私聊昵称…', 'Exact group or contact name…'),
                        onChange: (e) => setManualChatInput(e.target.value),
                        onKeyDown: (e) => e.key === 'Enter' && void addManualChat(),
                      }),
                      h(
                        'select',
                        {
                          className: 'wchat-select',
                          style: { width: '92px' },
                          'aria-label': t('会话类型', 'Chat type'),
                          value: manualChatKind,
                          onChange: (e) => setManualChatKind(e.target.value),
                        },
                        h('option', { value: 'group' }, t('群聊', 'Group')),
                        h('option', { value: 'private' }, t('私聊', 'DM'))
                      ),
                      h('button', { type: 'button', className: 'wchat-btn', disabled: saving, onClick: () => void addManualChat() }, t('添加', 'Add'))
                    ),
                    h(
                      'div',
                      { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
                      h(Switch, {
                        id: 'wchat-watch-current-group',
                        checked: liveSettings.watchCurrentGroupWhenEmpty,
                        disabled: saving,
                        label: t('群白名单为空时，自动监听当前打开的群聊', 'Watch currently open group when group list is empty'),
                        onChange: (v) => void savePatch({ watchCurrentGroupWhenEmpty: v }),
                      }),
                      h(Switch, {
                        id: 'wchat-watch-current-private',
                        checked: liveSettings.watchCurrentPrivateWhenEmpty,
                        disabled: saving,
                        label: t('私聊名单为空时，自动监听当前打开的私聊（默认关，防误回）', 'Watch currently open DM when DM list is empty (off by default)'),
                        onChange: (v) => void savePatch({ watchCurrentPrivateWhenEmpty: v }),
                      }),
                      h(Switch, {
                        id: 'wchat-auto-switch',
                        checked: liveSettings.autoSwitchGroups,
                        disabled: saving,
                        label: t('允许自动切换会话（收到其他已选群聊/私聊新消息时自动点过去回复）', 'Auto-switch to monitored groups & DMs on new messages'),
                        onChange: (v) => void savePatch({ autoSwitchGroups: v }),
                      })
                    )
                  ),

                  h(
                    'div',
                    { className: 'wchat-card' },
                    h(
                      'div',
                      { className: 'wchat-card-head' },
                      h(
                        'h2',
                        { className: 'wchat-card-title' },
                        activeChat
                          ? t(
                              `当前窗口：${activeChat.name}${activeChat.memberCount ? ` (${activeChat.memberCount}人)` : ''}`,
                              `Open chat: ${activeChat.name}${activeChat.memberCount ? ` (${activeChat.memberCount})` : ''}`
                            )
                          : t('当前未打开聊天', 'No active chat'),
                        activeChat
                          ? (() => {
                              const resolvedActiveKind = chatProfiles[activeChat.name]?.kind || (activeChat.isGroup ? 'group' : 'private');
                              return h(
                                'span',
                                { className: `wchat-badge ${resolvedActiveKind === 'private' ? 'wchat-badge-dry' : ''}` },
                                resolvedActiveKind === 'private' ? t('私聊', 'DM') : t('群聊', 'Group')
                              );
                            })()
                          : null,
                        activeChatMatchStatus ? h('span', { className: activeChatMatchStatus.cls }, activeChatMatchStatus.label) : null,
                        wechat?.hasDraft ? h('span', { className: 'wchat-badge wchat-badge-warn' }, t('有草稿', 'Draft')) : null
                      ),
                      h(
                        'div',
                        { className: 'wchat-controls' },
                        activeChat?.isGroup
                          ? h(
                              'button',
                              {
                                type: 'button',
                                className: 'wchat-btn wchat-btn-sm',
                                disabled: senderBusy || !conn.connected || !data?.vision?.available,
                                onClick: () => void runIdentifySenders(),
                              },
                              senderBusy ? t('识别中…', 'Tagging…') : t('识别发言人', 'Tag speakers')
                            )
                          : null,
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'wchat-btn wchat-btn-sm',
                            disabled: visionBusy || !conn.connected || !activeChat || !data?.vision?.available,
                            onClick: () => void runInspectImage(),
                          },
                          visionBusy ? t('识图中…', 'Scanning…') : t('识图看画面', 'Inspect image')
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'wchat-btn wchat-btn-primary wchat-btn-sm',
                            disabled: simLoading || !conn.connected || !activeChat,
                            onClick: () => void runSimulate(),
                          },
                          simLoading ? t('生成中…', 'Thinking…') : t('试跑一轮（不真发）', 'Simulate reply')
                        )
                      )
                    ),
                    visionResult
                      ? h(
                          'div',
                          { className: 'wchat-sim-box', role: 'status' },
                          h(
                            'div',
                            { className: 'wchat-hint' },
                            t(`当前聊天识图结果（${visionResult.route || ''}）：`, `Vision result (${visionResult.route || ''}):`)
                          ),
                          h('div', { style: { fontSize: '12.5px', lineHeight: 1.45 } }, visionResult.description)
                        )
                      : null,
                    h(
                      'div',
                      { className: 'wchat-msg-list' },
                      (wechat?.visibleMessages || []).length > 0
                        ? wechat.visibleMessages.slice(-12).map((m, idx) =>
                            h(
                              'div',
                              { key: idx, className: 'wchat-msg-row' },
                              m.timeLabel ? h('span', { className: 'wchat-msg-time' }, m.timeLabel) : null,
                              m.fromSelf
                                ? h('span', { className: 'wchat-badge wchat-badge-reply' }, t('我', 'Me'))
                                : m.sender
                                  ? h('span', { className: 'wchat-badge wchat-badge-dry', title: m.sender }, m.sender)
                                  : null,
                              h('span', { style: { minWidth: 0, flex: 1 } }, m.text)
                            )
                          )
                        : h('div', { className: 'wchat-hint' }, t('当前窗口暂无可见消息', 'No visible messages'))
                    ),
                    simResult
                      ? h(
                          'div',
                          { className: 'wchat-sim-box', role: 'status' },
                          h(
                            'div',
                            { className: 'wchat-hint' },
                            t(
                              `[${simResult.group || activeChat?.name || ''}] ${simResult.chatKind === 'private' ? '私聊' : '群聊'} · ${simResult.hasCustomProfile ? '独立配置' : '全局默认'} · 记忆 ${simResult.memoryUsedCount ?? 0} 条${simResult.usedVision ? ' · 已识图' : ''}${simResult.searchedQuery ? ` · 已联网搜「${simResult.searchedQuery}」` : ''}`,
                              `[${simResult.group || activeChat?.name || ''}] ${simResult.chatKind === 'private' ? 'DM' : 'Group'} · ${simResult.hasCustomProfile ? 'Custom profile' : 'Global defaults'} · ${simResult.memoryUsedCount ?? 0} memories${simResult.usedVision ? ' · vision' : ''}${simResult.searchedQuery ? ` · searched "${simResult.searchedQuery}"` : ''}`
                            )
                          ),
                          simResult.skipped
                            ? h('div', null, t(`模型选择保持安静：SKIP（${simResult.reason || ''}）`, `Model chose silence: SKIP (${simResult.reason || ''})`))
                            : h(
                                React.Fragment,
                                null,
                                h(
                                  'div',
                                  { className: 'wchat-card-head' },
                                  h('span', { className: 'wchat-hint' }, t('拟人试跑输出（未发送）：', 'Simulated output (not sent):')),
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'wchat-btn wchat-btn-sm',
                                      disabled: sendingSim,
                                      onClick: async () => {
                                        setSendingSim(true);
                                        try {
                                          const text = (simResult.bubbles || []).join('\n');
                                          const res = await apiRequest('send', 'POST', {
                                            group: simResult.group || activeChat?.name,
                                            text,
                                            humanize: true,
                                            dryRun: false,
                                          });
                                          if (!mountedRef.current) return;
                                          setData(res.state);
                                          flashToast(t('已按拟人节奏发送', 'Sent'));
                                        } catch (err) {
                                          if (mountedRef.current) setError(err.message || String(err));
                                        } finally {
                                          if (mountedRef.current) setSendingSim(false);
                                        }
                                      },
                                    },
                                    sendingSim ? t('发送中…', 'Sending…') : t('就按这句发出去', 'Send this now')
                                  )
                                ),
                                h(
                                  'div',
                                  null,
                                  (simResult.bubbles || []).map((b, i) =>
                                    h(
                                      'span',
                                      { key: i, className: 'wchat-bubble-preview' },
                                      b,
                                      simResult.delaysMs?.[i]
                                        ? h('span', { className: 'wchat-hint', style: { marginLeft: '6px' } }, `${(simResult.delaysMs[i] / 1000).toFixed(1)}s`)
                                        : null
                                    )
                                  ),
                                  (simResult.imagePrompts || []).map((ip, i) =>
                                    h(
                                      'span',
                                      { key: `img-${i}`, className: 'wchat-bubble-preview' },
                                      t(`[Vertex 生图] ${ip}`, `[Vertex image] ${ip}`)
                                    )
                                  )
                                )
                              )
                        )
                      : null
                  )
                ),

                // Vertex AI Image Generation & Send Card
                h(
                  'div',
                  { className: 'wchat-card' },
                  h(
                    'div',
                    { className: 'wchat-card-head' },
                    h(
                      'h2',
                      { className: 'wchat-card-title' },
                      t('Vertex AI 现场生图 & 发微信', 'Vertex AI image generator'),
                      h(
                        'span',
                        { className: `wchat-badge ${data?.imageGen?.available ? 'wchat-badge-reply' : 'wchat-badge-warn'}` },
                        data?.imageGen?.available
                          ? t(`已就绪 · 今日 ${data.imageGen.todayCount}/${data.imageGen.dailyMax}`, `Ready · ${data.imageGen.todayCount}/${data.imageGen.dailyMax} today`)
                          : t('未检测到 dsh-vertex 生图工具', 'dsh-vertex image tool unavailable')
                      )
                    ),
                    h('span', { className: 'wchat-hint' }, t('聊天时模型也可自动用 [[生图: ...]] 触发画图发进微信', 'Chat replies can also auto-trigger via [[生图: ...]]'))
                  ),
                  h(
                    'div',
                    { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
                    h('input', {
                      className: 'wchat-input',
                      style: { flex: '1 1 220px', minWidth: 0 },
                      'aria-label': t('Vertex AI 生图画面描述', 'Vertex AI image prompt'),
                      value: imgPrompt,
                      placeholder: t('输入画面描述，例如：一只炸毛哈气的橘猫表情包，配文字 哈？', 'Describe an image to generate via Vertex AI…'),
                      onChange: (e) => setImgPrompt(e.target.value),
                      onKeyDown: (e) => e.key === 'Enter' && !imgBusy && imgPrompt.trim() && void runGenerateImage(false),
                    }),
                    h(
                      'select',
                      {
                        className: 'wchat-select',
                        style: { width: '190px' },
                        'aria-label': t('Vertex 生图模型', 'Vertex image model'),
                        value: imgModel,
                        onChange: (e) => setImgModel(e.target.value),
                      },
                      h('option', { value: '' }, t('跟随 Vertex 默认生图模型', 'Vertex default model')),
                      h('option', { value: 'gemini-nano-banana-2.1' }, 'Nano Banana 2.1'),
                      h('option', { value: 'gemini-3-pro-image' }, 'Gemini 3 Pro Image'),
                      h('option', { value: 'gemini-3.1-flash-lite-image' }, '3.1 Flash-Lite Image')
                    ),
                    h(
                      'select',
                      {
                        className: 'wchat-select',
                        style: { width: '92px' },
                        'aria-label': t('图片比例', 'Aspect ratio'),
                        value: imgRatio,
                        onChange: (e) => setImgRatio(e.target.value),
                      },
                      ['auto', '1:1', '4:3', '3:4', '16:9', '9:16'].map((r) => h('option', { key: r, value: r }, r))
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-btn',
                        disabled: imgBusy || !imgPrompt.trim() || !data?.imageGen?.available,
                        onClick: () => void runGenerateImage(false),
                      },
                      imgBusy ? t('生成中…', 'Generating…') : t('仅生成预览', 'Preview')
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-btn wchat-btn-primary',
                        disabled: imgBusy || !imgPrompt.trim() || !data?.imageGen?.available || !conn.connected || !activeChat,
                        onClick: () => void runGenerateImage(true),
                      },
                      imgBusy ? t('发送中…', 'Sending…') : t(`发到「${activeChat?.name || '当前'}」`, `Send to ${activeChat?.name || 'active'}`)
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-controls' },
                    h(Switch, {
                      id: 'wchat-img-use-appearance',
                      checked: imgUseAppearance,
                      label: t('自动套用当前人设外观提示词（画角色自拍/表情包保持画风一致）', 'Auto-apply persona appearance prompt'),
                      onChange: setImgUseAppearance,
                    })
                  ),
                  imgResult?.image?.previewUrl
                    ? h(
                        'div',
                        { className: 'wchat-sim-box', style: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: '12px' } },
                        h('img', {
                          src: imgResult.image.previewUrl,
                          alt: imgPrompt || 'Vertex generated image',
                          style: { maxWidth: '200px', maxHeight: '160px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2)', display: 'block' },
                        }),
                        h(
                          'div',
                          { style: { display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 180px', minWidth: 0 } },
                          h('strong', { style: { fontSize: '13px' } }, imgResult.sent ? t(`已发送到「${imgResult.group}」`, `Sent to "${imgResult.group}"`) : t('仅本地生成预览（未发进微信）', 'Local preview (not sent)')),
                          h('span', { className: 'wchat-hint' }, `${imgResult.image.fileName}${imgResult.image.modelId ? ` · ${imgResult.image.modelId}` : ''}`)
                        )
                      )
                    : null
                ),

                // Decision timeline card
                h(
                  'div',
                  { className: 'wchat-card' },
                  h(
                    'div',
                    { className: 'wchat-card-head' },
                    h(
                      'h2',
                      { className: 'wchat-card-title' },
                      t('实时决策日志', 'Live decision timeline'),
                      h('span', { className: 'wchat-badge' }, `${data?.timezoneLabel || 'UTC+8'}${data?.currentClock ? ` · ${data.currentClock}` : ''}`)
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-btn wchat-btn-sm',
                        onClick: async () => {
                          try {
                            const res = await apiRequest('logs/clear', 'POST');
                            if (!mountedRef.current) return;
                            setData(res.state);
                            flashToast(t('日志已清空', 'Logs cleared'));
                          } catch (err) {
                            if (mountedRef.current) setError(err.message || String(err));
                          }
                        },
                      },
                      t('清空日志', 'Clear')
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-log-list' },
                    (data?.logs || []).length > 0
                      ? data.logs.map((entry) => {
                          const b = badgeInfo(entry.kind, isZh);
                          return h(
                            'div',
                            { key: entry.id, className: 'wchat-log-item' },
                            h('span', { className: 'wchat-msg-time' }, entry.time),
                            h('span', { className: b.cls }, b.text),
                            entry.group ? h('span', { className: 'wchat-badge', title: entry.group }, entry.group) : null,
                            h('span', { style: { flex: '1 1 160px', wordBreak: 'break-word' } }, entry.summary)
                          );
                        })
                      : h('div', { className: 'wchat-hint' }, t('暂无记录。点击「试跑一轮」或打开「自动聊天」即可查看每个群/私聊的独立决策过程。', 'No events yet.'))
                  )
                )
              )
            : null,

          // ================= TAB 2: Per-Chat Isolated Config & Memory =================
          tab === 'chats'
            ? h(
                'div',
                {
                  id: 'wchat-panel-chats',
                  role: 'tabpanel',
                  'aria-labelledby': 'wchat-tab-chats',
                  className: 'wchat-split',
                },
                // Left column: Chat list + quick add
                h(
                  'div',
                  { className: 'wchat-card' },
                  h(
                    'div',
                    { className: 'wchat-card-head' },
                    h('h2', { className: 'wchat-card-title' }, t('群聊 & 私聊列表', 'Groups & DMs'))
                  ),
                  h(
                    'div',
                    { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                    h('input', {
                      className: 'wchat-input',
                      style: { flex: '1 1 120px' },
                      'aria-label': t('新增群聊或私聊名称', 'New group or DM name'),
                      value: manualChatInput,
                      placeholder: t('名称…', 'Name…'),
                      onChange: (e) => setManualChatInput(e.target.value),
                      onKeyDown: (e) => e.key === 'Enter' && void addManualChat(),
                    }),
                    h(
                      'select',
                      {
                        className: 'wchat-select',
                        style: { width: '78px' },
                        'aria-label': t('类型', 'Type'),
                        value: manualChatKind,
                        onChange: (e) => setManualChatKind(e.target.value),
                      },
                      h('option', { value: 'group' }, t('群聊', 'Group')),
                      h('option', { value: 'private' }, t('私聊', 'DM'))
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-btn',
                        'aria-label': t('添加会话', 'Add chat'),
                        title: t('添加会话', 'Add chat'),
                        disabled: saving,
                        onClick: () => void addManualChat(),
                      },
                      '+'
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-chat-list' },
                    managedChatNames.length > 0
                      ? managedChatNames.map((name) => {
                          const prof = chatProfiles[name];
                          const st = data?.groupStats?.[name];
                          const kind = prof?.kind || st?.kind || 'group';
                          const active = selectedChat === name;
                          const memCount = st?.memoryCount ?? (data?.chatMemories?.[name]?.facts?.length || 0);
                          const effProb = st?.effective?.baseReplyProb;
                          const effCd = st?.effective?.cooldownSec;
                          return h(
                            'button',
                            {
                              key: name,
                              type: 'button',
                              'aria-pressed': active,
                              className: `wchat-chat-row ${active ? 'wchat-chat-row-active' : ''}`,
                              onClick: () => selectChatForEdit(name),
                            },
                            h(
                              'div',
                              { className: 'wchat-chat-row-top' },
                              h('span', { className: `wchat-dot ${prof ? (prof.enabled !== false ? 'wchat-dot-ok' : 'wchat-dot-warn') : ''}` }),
                              h('span', { className: 'wchat-chat-name', title: name }, name),
                              h('span', { className: `wchat-badge ${kind === 'private' ? 'wchat-badge-dry' : ''}` }, kind === 'private' ? t('私聊', 'DM') : t('群聊', 'Group')),
                              prof?.dryRunMode === 'live' ? h('span', { className: 'wchat-badge wchat-badge-reply' }, t('真发', 'Live')) : null,
                              prof?.dryRunMode === 'dry' ? h('span', { className: 'wchat-badge wchat-badge-warn' }, t('演练', 'Dry')) : null
                            ),
                            h(
                              'div',
                              { className: 'wchat-hint' },
                              effProb !== undefined
                                ? t(
                                    `概率 ${Math.round(effProb * 100)}% · 冷却 ${effCd}s · 记忆 ${memCount} 条`,
                                    `${Math.round(effProb * 100)}% · ${effCd}s cd · ${memCount} mem`
                                  )
                                : t(`记忆 ${memCount} 条`, `${memCount} memories`)
                            )
                          );
                        })
                      : h('div', { className: 'wchat-hint' }, t('还没有独立会话。可在上方添加，或回到「监控与试跑」点选微信里的群聊/好友。', 'No chats yet. Add one above or pick from scanned WeChat chats.'))
                  )
                ),

                // Right column: Selected chat isolated config + isolated memory
                selectedChat && chatDraft
                  ? h(
                      'div',
                      { style: { display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 } },
                      // Card A: Isolated frequency & persona overrides
                      h(
                        'div',
                        { className: 'wchat-card' },
                        h(
                          'div',
                          { className: 'wchat-card-head' },
                          h(
                            'h2',
                            { className: 'wchat-card-title' },
                            selectedChat,
                            h(
                              'span',
                              { className: `wchat-badge ${chatDraft.kind === 'private' ? 'wchat-badge-dry' : ''}` },
                              chatDraft.kind === 'private' ? t('私聊独立配置', 'Private DM profile') : t('群聊独立配置', 'Group profile')
                            ),
                            selectedStats
                              ? h(
                                  'span',
                                  { className: 'wchat-pill' },
                                  t(`精力 ${Math.round((selectedStats.energy ?? 1) * 100)}%`, `Energy ${Math.round((selectedStats.energy ?? 1) * 100)}%`)
                                )
                              : null
                          ),
                          h(
                            'div',
                            { className: 'wchat-controls' },
                            h(Switch, {
                              id: 'wchat-chat-enabled',
                              checked: chatDraft.enabled !== false,
                              label: t('启用本会话', 'Enabled'),
                              onChange: (v) => {
                                setChatDraft((prev) => ({ ...prev, enabled: v }));
                                setChatDraftDirty(true);
                              },
                            }),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'wchat-btn wchat-btn-danger wchat-btn-sm',
                                disabled: saving,
                                onClick: () => setConfirmDeleteChat(true),
                              },
                              chatProfiles[selectedChat] ? t('移出监控 / 删除', 'Remove') : t('从列表移除', 'Remove from list')
                            )
                          )
                        ),

                        pendingSwitchChat
                          ? h(
                              'div',
                              { className: 'wchat-banner wchat-banner-warn', role: 'alert' },
                              h(
                                'span',
                                null,
                                t(
                                  `「${selectedChat}」有未保存修改，切换到「${pendingSwitchChat}」前要保存吗？`,
                                  `"${selectedChat}" has unsaved edits. Save before switching to "${pendingSwitchChat}"?`
                                )
                              ),
                              h(
                                'div',
                                { className: 'wchat-controls' },
                                h(
                                  'button',
                                  { type: 'button', className: 'wchat-btn wchat-btn-sm', onClick: () => setPendingSwitchChat('') },
                                  t('取消', 'Cancel')
                                ),
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'wchat-btn wchat-btn-sm',
                                    onClick: () => selectChatForEdit(pendingSwitchChat, true),
                                  },
                                  t('放弃并切换', 'Discard & switch')
                                ),
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'wchat-btn wchat-btn-primary wchat-btn-sm',
                                    disabled: saving,
                                    onClick: async () => {
                                      const target = pendingSwitchChat;
                                      const freshState = await saveSelectedChatProfile();
                                      setPendingSwitchChat('');
                                      setConfirmClearMem(false);
                                      setConfirmDeleteChat(false);
                                      setNewFactText('');
                                      setSelectedChat(target);
                                      loadChatDraftFromState(freshState || data, target);
                                    },
                                  },
                                  t('保存并切换', 'Save & switch')
                                )
                              )
                            )
                          : null,

                        confirmDeleteChat
                          ? h(
                              'div',
                              { className: 'wchat-banner wchat-banner-warn', role: 'alert' },
                              h(
                                'span',
                                null,
                                chatProfiles[selectedChat]
                                  ? t(
                                      `移出「${selectedChat}」：可仅移出监控（有记忆则保留），或彻底移除监控与本地记忆记录。`,
                                      `Remove "${selectedChat}": stop monitoring only, or also delete its local memory record.`
                                    )
                                  : t(
                                      `确认将「${selectedChat}」从会话与记忆列表中彻底移除？（会删除该会话本地缓存与记忆文件）`,
                                      `Remove "${selectedChat}" and its local memory record from the list?`
                                    )
                              ),
                              h(
                                'div',
                                { className: 'wchat-controls' },
                                h(
                                  'button',
                                  { type: 'button', className: 'wchat-btn wchat-btn-sm', onClick: () => setConfirmDeleteChat(false) },
                                  t('取消', 'Cancel')
                                ),
                                chatProfiles[selectedChat]
                                  ? h(
                                      'button',
                                      {
                                        type: 'button',
                                        className: 'wchat-btn wchat-btn-sm',
                                        disabled: saving,
                                        onClick: () => {
                                          setConfirmDeleteChat(false);
                                          void deleteSelectedChatProfile(false);
                                        },
                                      },
                                      t('仅移出监控', 'Stop monitoring')
                                    )
                                  : null,
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'wchat-btn wchat-btn-danger wchat-btn-sm',
                                    disabled: saving,
                                    onClick: () => {
                                      setConfirmDeleteChat(false);
                                      void deleteSelectedChatProfile(true);
                                    },
                                  },
                                  t('彻底移除', 'Remove completely')
                                )
                              )
                            )
                          : null,

                        chatDraft.dryRunMode === 'live' && liveSettings.dryRun
                          ? h(
                              'div',
                              { className: 'wchat-banner wchat-banner-warn', role: 'status' },
                              t(
                                '提示：当前已为本会话设为「允许真发」，保存后将忽略全局演练开关、直接向此会话真实发送消息。',
                                'Note: "Allow live send" overrides global dry-run for this chat once saved.'
                              )
                            )
                          : null,

                        h(
                          'div',
                          { className: 'wchat-field-row' },
                          h(
                            'div',
                            { className: 'wchat-field' },
                            h('label', { className: 'wchat-label', htmlFor: 'wchat-c-kind' }, t('会话类型', 'Chat type')),
                            h(
                              'select',
                              {
                                id: 'wchat-c-kind',
                                className: 'wchat-select',
                                value: chatDraft.kind || 'group',
                                onChange: (e) => {
                                  const nextKind = e.target.value;
                                  setChatDraft((prev) => {
                                    let nextFreq = prev.frequencyProfile;
                                    if (nextKind === 'private' && nextFreq === 'inherit') {
                                      nextFreq = 'private_responsive';
                                    } else if (nextKind === 'group' && String(nextFreq || '').startsWith('private_')) {
                                      nextFreq = 'inherit';
                                    }
                                    return { ...prev, kind: nextKind, frequencyProfile: nextFreq };
                                  });
                                  setChatDraftDirty(true);
                                },
                              },
                              h('option', { value: 'group' }, t('群聊（潜水/插话/+1复读）', 'Group (lurk/chime/+1)')),
                              h('option', { value: 'private' }, t('私聊（一对一高响应/不冷场打扰）', 'Private DM (responsive, no cold pings)'))
                            )
                          ),
                          h(
                            'div',
                            { className: 'wchat-field' },
                            h('label', { className: 'wchat-label', htmlFor: 'wchat-c-dryrun' }, t('演练模式覆盖', 'Dry-run override')),
                            h(
                              'select',
                              {
                                id: 'wchat-c-dryrun',
                                className: 'wchat-select',
                                value: chatDraft.dryRunMode || 'inherit',
                                onChange: (e) => {
                                  setChatDraft((prev) => ({ ...prev, dryRunMode: e.target.value }));
                                  setChatDraftDirty(true);
                                },
                              },
                              h('option', { value: 'inherit' }, t('跟随全局演练开关', 'Follow global')),
                              h('option', { value: 'dry' }, t('仅演练（绝不向此会话真发）', 'Force dry-run')),
                              h('option', { value: 'live' }, t('允许真发（无视全局演练）', 'Allow live send'))
                            )
                          ),
                          h(
                            'div',
                            { className: 'wchat-field' },
                            h('label', { className: 'wchat-label', htmlFor: 'wchat-c-freq' }, t('回复频率档位', 'Reply frequency preset')),
                            h(
                              'select',
                              {
                                id: 'wchat-c-freq',
                                className: 'wchat-select',
                                value: chatDraft.frequencyProfile || 'inherit',
                                onChange: (e) => {
                                  const nextFp = e.target.value;
                                  setChatDraft((prev) => ({
                                    ...prev,
                                    frequencyProfile: nextFp,
                                    // Clear explicit numeric overrides when picking a named preset so preset takes effect cleanly
                                    ...(nextFp !== 'custom'
                                      ? {
                                          baseReplyProb: null,
                                          cooldownSec: null,
                                          maxRepliesPerHour: null,
                                          repeatProb: null,
                                        }
                                      : {}),
                                  }));
                                  setChatDraftDirty(true);
                                },
                              },
                              freqProfiles.map((fp) => h('option', { key: fp.id, value: fp.id }, isZh ? fp.nameZh : fp.nameEn))
                            )
                          )
                        ),

                        (() => {
                          const fpObj = freqProfiles.find((fp) => fp.id === (chatDraft.frequencyProfile || 'inherit'));
                          return fpObj
                            ? h('div', { className: 'wchat-hint' }, `${isZh ? fpObj.nameZh : fpObj.nameEn}：${isZh ? fpObj.summaryZh : fpObj.summaryEn}`)
                            : null;
                        })(),

                        h(
                          'div',
                          { className: 'wchat-field-row' },
                          [
                            ['baseReplyProb', t('独立基础概率 (留空继承)', 'Base prob (blank=inherit)'), 0.05, 0, 1, true, selectedStats?.effective?.baseReplyProb !== undefined ? `${Math.round(selectedStats.effective.baseReplyProb * 100)}%` : ''],
                            ['cooldownSec', t('独立冷却秒数 (留空继承)', 'Cooldown sec (blank=inherit)'), 5, 0, 600, true, selectedStats?.effective?.cooldownSec !== undefined ? `${selectedStats.effective.cooldownSec}s` : ''],
                            ['maxRepliesPerHour', t('每小时上限 (留空继承)', 'Max/hr (blank=inherit)'), 2, 1, 200, true, selectedStats?.effective?.maxRepliesPerHour !== undefined ? `${selectedStats.effective.maxRepliesPerHour}` : ''],
                            ['maxReplyChars', t('目标字数上限 (留空继承)', 'Max chars (blank=inherit)'), 5, 10, 300, false, `${liveSettings.maxReplyChars ?? 45}`],
                            ...(chatDraft.kind === 'group'
                              ? [['repeatProb', t('+1复读概率 (留空继承)', '+1 echo prob (blank=inherit)'), 0.05, 0, 1, true, selectedStats?.effective?.repeatProb !== undefined ? `${Math.round(selectedStats.effective.repeatProb * 100)}%` : '']]
                              : []),
                          ].map(([key, label, step, min, max, isFreqField, inheritHint]) =>
                            h(
                              'div',
                              { key, className: 'wchat-field' },
                              h('label', { className: 'wchat-label', htmlFor: `wchat-c-${key}` }, label),
                              h('input', {
                                id: `wchat-c-${key}`,
                                className: 'wchat-input',
                                type: 'number',
                                step,
                                min,
                                max,
                                placeholder: inheritHint ? t(`继承 (${inheritHint})`, `Inherit (${inheritHint})`) : t('继承', 'Inherit'),
                                value: chatDraft[key] === null || chatDraft[key] === undefined ? '' : chatDraft[key],
                                onChange: (e) => {
                                  const val = e.target.value === '' ? null : Number(e.target.value);
                                  setChatDraft((prev) => ({
                                    ...prev,
                                    [key]: val,
                                    ...(isFreqField && val !== null ? { frequencyProfile: 'custom' } : {}),
                                  }));
                                  setChatDraftDirty(true);
                                },
                              })
                            )
                          )
                        ),

                        h(
                          'div',
                          { className: 'wchat-field-row' },
                          [
                            ['memoryEnabled', t('自动记忆提炼', 'Auto memory')],
                            ['visionEnabled', t('聊天图片识别', 'Image recognition')],
                            ['webSearchEnabled', t('按需联网搜索', 'On-demand web search')],
                            ['imageGenEnabled', t('Vertex AI 自动生图', 'Vertex AI image gen')],
                            ['energyEnabled', t('精力值疲劳', 'Energy fatigue')],
                            ['proactiveEnabled', t('冷场主动冒泡', 'Proactive idle chime')],
                          ].map(([key, label]) =>
                            h(
                              'div',
                              { key, className: 'wchat-field' },
                              h('label', { className: 'wchat-label', htmlFor: `wchat-c-tri-${key}` }, label),
                              h(
                                'select',
                                {
                                  id: `wchat-c-tri-${key}`,
                                  className: 'wchat-select',
                                  value: triStateToVal(chatDraft[key]),
                                  onChange: (e) => {
                                    setChatDraft((prev) => ({ ...prev, [key]: valToTriState(e.target.value) }));
                                    setChatDraftDirty(true);
                                  },
                                },
                                h('option', { value: 'inherit' }, t('跟随默认', 'Inherit')),
                                h('option', { value: 'true' }, t('开启', 'On')),
                                h('option', { value: 'false' }, t('关闭', 'Off'))
                              )
                            )
                          )
                        ),

                        h(
                          'div',
                          { className: 'wchat-field' },
                          h('span', { className: 'wchat-label' }, t('一键给本会话套用人格模板（不影响其他群）', 'Quick-apply persona preset to this chat only')),
                          h(
                            'div',
                            { className: 'wchat-chip-list' },
                            presets
                              .filter((p) => p.id !== 'custom')
                              .map((p) =>
                                h(
                                  'button',
                                  {
                                    key: p.id,
                                    type: 'button',
                                    className: 'wchat-chip',
                                    onClick: () => {
                                      setChatDraft((prev) => ({
                                        ...prev,
                                        persona: p.persona,
                                        styleRules: p.styleRules,
                                        appearancePrompt: p.appearancePrompt || '',
                                        slangWords: [...p.slangWords],
                                      }));
                                      setChatSlangRaw(p.slangWords.join(', '));
                                      setChatDraftDirty(true);
                                      flashToast(t(`已填入「${p.nameZh}」人设与外观到本会话，点保存生效`, `Filled "${p.nameEn}" persona & appearance into this chat`));
                                    },
                                  },
                                  isZh ? p.nameZh : p.nameEn
                                )
                              ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'wchat-chip',
                                onClick: () => {
                                  setChatDraft((prev) => ({ ...prev, persona: '', styleRules: '', appearancePrompt: '', slangWords: null }));
                                  setChatSlangRaw('');
                                  setChatDraftDirty(true);
                                },
                              },
                              t('清空并继承全局', 'Reset to global')
                            )
                          )
                        ),

                        h(
                          'div',
                          { className: 'wchat-field' },
                          h('label', { className: 'wchat-label', htmlFor: 'wchat-c-rel' }, t('关系 / 场景备注（仅本会话生效）', 'Relationship / scene note (this chat only)')),
                          h('input', {
                            id: 'wchat-c-rel',
                            className: 'wchat-input',
                            value: chatDraft.relationNote || '',
                            placeholder:
                              chatDraft.kind === 'private'
                                ? t('例如：大学死党，说话可以随便互损，别太客气', 'e.g. close friend, casual banter')
                                : t('例如：周末开黑小群，经常约游戏和闲聊', 'e.g. gaming friend group'),
                            onChange: (e) => {
                              setChatDraft((prev) => ({ ...prev, relationNote: e.target.value }));
                              setChatDraftDirty(true);
                            },
                          })
                        ),

                        h(
                          'div',
                          { className: 'wchat-field' },
                          h('label', { className: 'wchat-label', htmlFor: 'wchat-c-persona' }, t('专属人设覆盖（留空则继承全局默认人设）', 'Persona override (blank = inherit global)')),
                          h('textarea', {
                            id: 'wchat-c-persona',
                            className: 'wchat-textarea',
                            value: chatDraft.persona || '',
                            placeholder: t('留空使用全局人设；填写则仅在此会话生效…', 'Leave blank to inherit global persona…'),
                            onChange: (e) => {
                              setChatDraft((prev) => ({ ...prev, persona: e.target.value }));
                              setChatDraftDirty(true);
                            },
                          })
                        ),

                        h(
                          'div',
                          { className: 'wchat-field-row' },
                          h(
                            'div',
                            { className: 'wchat-field' },
                            h('label', { className: 'wchat-label', htmlFor: 'wchat-c-style' }, t('专属风格规则（留空继承）', 'Style override (blank = inherit)')),
                            h('input', {
                              id: 'wchat-c-style',
                              className: 'wchat-input',
                              value: chatDraft.styleRules || '',
                              placeholder: t('留空继承全局风格…', 'Blank = inherit global…'),
                              onChange: (e) => {
                                setChatDraft((prev) => ({ ...prev, styleRules: e.target.value }));
                                setChatDraftDirty(true);
                              },
                            })
                          ),
                          h(
                            'div',
                            { className: 'wchat-field' },
                            h('label', { className: 'wchat-label', htmlFor: 'wchat-c-slang' }, t('专属口癖词库（留空继承）', 'Slang override (blank = inherit)')),
                            h('input', {
                              id: 'wchat-c-slang',
                              className: 'wchat-input',
                              value: chatSlangRaw,
                              placeholder: t('逗号分隔，留空继承全局…', 'Comma separated, blank = inherit…'),
                              onChange: (e) => {
                                setChatSlangRaw(e.target.value);
                                setChatDraftDirty(true);
                              },
                            })
                          )
                        ),

                        h(
                          'div',
                          { className: 'wchat-field' },
                          h('label', { className: 'wchat-label', htmlFor: 'wchat-c-appearance' }, t('专属角色外观提示词（用于 Vertex AI 生图，留空继承全局）', 'Appearance prompt for image gen (blank = inherit global)')),
                          h('textarea', {
                            id: 'wchat-c-appearance',
                            className: 'wchat-textarea',
                            value: chatDraft.appearancePrompt || '',
                            placeholder: t('留空继承全局外观；填写则仅在此会话画角色自拍/表情包时自动套用…', 'Leave blank to inherit global appearance prompt…'),
                            onChange: (e) => {
                              setChatDraft((prev) => ({ ...prev, appearancePrompt: e.target.value }));
                              setChatDraftDirty(true);
                            },
                          })
                        ),

                        h(
                          'div',
                          { className: 'wchat-footer-bar' },
                          chatDraftDirty ? h('span', { className: 'wchat-badge wchat-badge-warn', style: { marginRight: 'auto' } }, t('本会话有未保存修改', 'Unsaved chat changes')) : null,
                          chatDraftDirty
                            ? h(
                                'button',
                                { type: 'button', className: 'wchat-btn', disabled: saving, onClick: () => loadChatDraftFromState(data, selectedChat) },
                                t('放弃', 'Discard')
                              )
                            : null,
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'wchat-btn wchat-btn-primary',
                              disabled: saving,
                              onClick: () => void saveSelectedChatProfile(),
                            },
                            saving ? t('保存中…', 'Saving…') : t('保存本会话配置', 'Save chat profile')
                          )
                        )
                      ),

                      // Card B: Isolated Long-Term Memory for this chat ONLY
                      h(
                        'div',
                        { className: 'wchat-card' },
                        h(
                          'div',
                          { className: 'wchat-card-head' },
                          h(
                            'h2',
                            { className: 'wchat-card-title' },
                            t(`「${selectedChat}」独立长期记忆`, `Isolated memory: ${selectedChat}`),
                            h('span', { className: 'wchat-badge' }, t(`${selectedMem?.facts?.length || 0} 条`, `${selectedMem?.facts?.length || 0} facts`))
                          ),
                          h(
                            'div',
                            { className: 'wchat-controls' },
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'wchat-btn wchat-btn-sm',
                                disabled: memoryBusy,
                                onClick: () => void triggerConsolidateMemory(),
                              },
                              memoryBusy ? t('整理中…', 'Working…') : t('立即从聊天提炼记忆', 'Consolidate now')
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'wchat-btn wchat-btn-danger wchat-btn-sm',
                                disabled: memoryBusy,
                                onClick: () => setConfirmClearMem(true),
                              },
                              t('清空本会话记忆', 'Clear memory')
                            )
                          )
                        ),
                        h(
                          'div',
                          { className: 'wchat-hint' },
                          t(
                            `该记忆单独存盘，只在「${selectedChat}」对话时注入，绝不会串台到其他群聊或私聊。（距上次自动整理已累计 ${selectedMem?.pendingSinceSummary || 0} 条新消息）`,
                            `Stored separately and injected ONLY into "${selectedChat}". (${selectedMem?.pendingSinceSummary || 0} new messages since last consolidation)`
                          )
                        ),
                        confirmClearMem
                          ? h(
                              'div',
                              { className: 'wchat-banner wchat-banner-warn', role: 'alert' },
                              h('span', null, t(`确认清空「${selectedChat}」的所有记忆条目与摘要？（不影响其他群和私聊）`, `Clear all memory facts and summary for "${selectedChat}"?`)),
                              h(
                                'div',
                                { className: 'wchat-controls' },
                                h('button', { type: 'button', className: 'wchat-btn wchat-btn-sm', onClick: () => setConfirmClearMem(false) }, t('取消', 'Cancel')),
                                h('button', { type: 'button', className: 'wchat-btn wchat-btn-danger wchat-btn-sm', onClick: () => void triggerClearMemory() }, t('确认清空', 'Confirm clear'))
                              )
                            )
                          : null,
                        selectedMem?.summary
                          ? h(
                              'div',
                              { className: 'wchat-sim-box' },
                              h('div', { className: 'wchat-label' }, t('近期话题摘要', 'Rolling topic summary')),
                              h('div', { style: { fontSize: '12.5px' } }, selectedMem.summary)
                            )
                          : null,
                        selectedStats?.effective?.memoryEnabled === false
                          ? h(
                              'div',
                              { className: 'wchat-banner wchat-banner-warn', role: 'status' },
                              t('本会话当前已关闭自动记忆提炼与注入，上方改为「开启」后才会生效。', 'Memory is currently disabled for this chat.')
                            )
                          : null,
                        h(
                          'div',
                          { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                          h('input', {
                            className: 'wchat-input',
                            style: { flex: 1, minWidth: 0 },
                            'aria-label': t('手动添加本会话固定记忆', 'Add pinned memory fact for this chat'),
                            value: newFactText,
                            placeholder:
                              chatDraft.kind === 'private'
                                ? t('手动记一条关于对方的事（如：喜欢吃辣、在准备考研）…', 'Add a pinned fact about this person…')
                                : t('手动记一条群梗或群友特征（如：小明爱吃火锅、周末常约打游戏）…', 'Add a pinned group meme or member note…'),
                            onChange: (e) => setNewFactText(e.target.value),
                            onKeyDown: (e) => e.key === 'Enter' && void addMemoryItem(),
                          }),
                          h(
                            'button',
                            { type: 'button', className: 'wchat-btn', disabled: memoryBusy || !newFactText.trim(), onClick: () => void addMemoryItem() },
                            t('记下', 'Add')
                          )
                        ),
                        h(
                          'div',
                          { className: 'wchat-log-list' },
                          (selectedMem?.facts || []).length > 0
                            ? selectedMem.facts.map((f) =>
                                h(
                                  'div',
                                  { key: f.id, className: 'wchat-fact-item' },
                                  h('span', { className: `wchat-badge ${f.pinned ? 'wchat-badge-dry' : ''}` }, f.pinned ? t('固定', 'Pinned') : t('自动', 'Auto')),
                                  h('span', { style: { flex: 1, minWidth: 0, wordBreak: 'break-word' } }, f.text),
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'wchat-btn wchat-btn-sm',
                                      'aria-label': t(`删除记忆：${f.text}`, `Delete memory: ${f.text}`),
                                      disabled: memoryBusy,
                                      onClick: () => void removeMemoryItem(f.id),
                                    },
                                    t('删', 'Del')
                                  )
                                )
                              )
                            : h(
                                'div',
                                { className: 'wchat-hint' },
                                selectedStats?.effective?.memoryEnabled === false
                                  ? t('本会话暂无长期记忆（已关闭自动记忆）。', 'No memories yet (auto memory is off).')
                                  : t('本会话暂无长期记忆。聊够一定条数后会自动提炼，也可以在上方手动记几条。', 'No memories yet for this chat.')
                              )
                        )
                      )
                    )
                  : h(
                      'div',
                      { className: 'wchat-card' },
                      h('div', { className: 'wchat-hint' }, t('请在左侧选择或添加一个群聊 / 私聊来配置独立频率、人设与记忆。', 'Select or add a group or DM on the left to configure its isolated profile and memory.'))
                    )
              )
            : null,

          // ================= TAB 3: Global Persona & Style =================
          tab === 'persona'
            ? h(
                'div',
                {
                  id: 'wchat-panel-persona',
                  role: 'tabpanel',
                  'aria-labelledby': 'wchat-tab-persona',
                  className: 'wchat-card',
                },
                h('h2', { className: 'wchat-card-title' }, t('全局默认水群风格预设', 'Global default style presets')),
                h('div', { className: 'wchat-hint' }, t('未在「会话与记忆」里单独覆盖人设的群聊和私聊，都会默认继承这里的配置。', 'Chats without per-chat persona overrides inherit these global defaults.')),
                h(
                  'div',
                  { className: 'wchat-preset-grid' },
                  presets.map((p) => {
                    const active = settings.preset === p.id;
                    return h(
                      'button',
                      {
                        key: p.id,
                        type: 'button',
                        'aria-pressed': active,
                        className: `wchat-preset-card ${active ? 'wchat-preset-card-active' : ''}`,
                        onClick: () => {
                          if (p.id === 'custom') {
                            updateDraft({ preset: 'custom' });
                          } else {
                            updateDraft({
                              preset: p.id,
                              persona: p.persona,
                              styleRules: p.styleRules,
                              slangWords: [...p.slangWords],
                              appearancePrompt: p.appearancePrompt || '',
                              maxReplyChars: p.maxReplyChars,
                              maxBubbles: p.maxBubbles,
                              baseReplyProb: p.baseReplyProb,
                              probStep: p.probStep,
                              probMax: p.probMax,
                              repeatProb: p.repeatProb,
                            });
                            setRawLists((prev) => ({ ...prev, slangWords: p.slangWords.join(', ') }));
                            flashToast(t(`已载入「${p.nameZh}」预设，点击保存生效`, `Loaded "${p.nameEn}" preset; click Save to apply`));
                          }
                        },
                      },
                      h('strong', { style: { fontSize: '13px' } }, isZh ? p.nameZh : p.nameEn),
                      h('span', { className: 'wchat-hint' }, isZh ? p.summaryZh : p.summaryEn)
                    );
                  })
                ),

                h(
                  'div',
                  { className: 'wchat-field-row' },
                  h(
                    'div',
                    { className: 'wchat-field' },
                    h('label', { className: 'wchat-label', htmlFor: 'wchat-bot-names' }, t('我的群昵称 / 被叫名字（逗号分隔）', 'My nicknames in group (comma separated)')),
                    h('input', {
                      id: 'wchat-bot-names',
                      className: 'wchat-input',
                      value: rawLists.botNames,
                      placeholder: t('例如：小明, 阿明', 'e.g. Alex, Al'),
                      onChange: (e) => {
                        const val = e.target.value;
                        setRawLists((prev) => ({ ...prev, botNames: val }));
                        updateDraft({ botNames: parseListText(val) });
                      },
                    })
                  ),
                  h(
                    'div',
                    { className: 'wchat-field' },
                    h('label', { className: 'wchat-label', htmlFor: 'wchat-keywords' }, t('关注关键词（提到会更想插话）', 'Interest keywords')),
                    h('input', {
                      id: 'wchat-keywords',
                      className: 'wchat-input',
                      value: rawLists.triggerKeywords,
                      placeholder: t('例如：宵夜, 开黑, 抽卡', 'e.g. lunch, gaming'),
                      onChange: (e) => {
                        const val = e.target.value;
                        setRawLists((prev) => ({ ...prev, triggerKeywords: val }));
                        updateDraft({ triggerKeywords: parseListText(val) });
                      },
                    })
                  )
                ),

                h(
                  'div',
                  { className: 'wchat-field' },
                  h('label', { className: 'wchat-label', htmlFor: 'wchat-persona' }, t('人设描述（你是谁）', 'Persona (who you are)')),
                  h('textarea', {
                    id: 'wchat-persona',
                    className: 'wchat-textarea',
                    value: settings.persona || '',
                    onChange: (e) => updateDraft({ persona: e.target.value, preset: 'custom' }),
                  })
                ),

                h(
                  'div',
                  { className: 'wchat-field' },
                  h('label', { className: 'wchat-label', htmlFor: 'wchat-style-rules' }, t('表达风格规则（怎么说话）', 'Style rules (how you talk)')),
                  h('textarea', {
                    id: 'wchat-style-rules',
                    className: 'wchat-textarea',
                    value: settings.styleRules || '',
                    onChange: (e) => updateDraft({ styleRules: e.target.value, preset: 'custom' }),
                  })
                ),

                h(
                  'div',
                  { className: 'wchat-field' },
                  h('label', { className: 'wchat-label', htmlFor: 'wchat-slang' }, t('常用口癖词库（逗号分隔，按语境偶尔用）', 'Casual slang pool')),
                  h('input', {
                    id: 'wchat-slang',
                    className: 'wchat-input',
                    value: rawLists.slangWords,
                    onChange: (e) => {
                      const val = e.target.value;
                      setRawLists((prev) => ({ ...prev, slangWords: val }));
                      updateDraft({ slangWords: parseListText(val), preset: 'custom' });
                    },
                  })
                ),

                h(
                  'div',
                  { className: 'wchat-field' },
                  h('label', { className: 'wchat-label', htmlFor: 'wchat-appearance' }, t('角色外观提示词（Vertex AI 生图时自动套用，保持角色发色/瞳色/穿搭一致）', 'Character appearance prompt (auto-applied in Vertex AI image generation)')),
                  h('textarea', {
                    id: 'wchat-appearance',
                    className: 'wchat-textarea',
                    value: settings.appearancePrompt || '',
                    placeholder: t('留空则自由生图；点上方哈Gemi猫娘预设会自动填入红金异色双星瞳+蓝紫粉渐变长发+四角星穿搭外观描述…', 'Describe consistent character appearance for Vertex AI image generation…'),
                    onChange: (e) => updateDraft({ appearancePrompt: e.target.value }),
                  })
                ),

                h(
                  'div',
                  { className: 'wchat-field-row' },
                  h(
                    'div',
                    { className: 'wchat-field' },
                    h('label', { className: 'wchat-label', htmlFor: 'wchat-provider' }, t('模型提供方（留空跟随 DSH 默认模型）', 'Model provider (blank = DSH default)')),
                    h(
                      'select',
                      {
                        id: 'wchat-provider',
                        className: 'wchat-select',
                        value: settings.provider || '',
                        onChange: (e) => {
                          const nextProv = e.target.value;
                          const pObj = providers.find((p) => p.id === nextProv);
                          updateDraft({ provider: nextProv, model: nextProv ? pObj?.models?.[0]?.id || '' : '' });
                        },
                      },
                      h(
                        'option',
                        { value: '' },
                        defaultSel
                          ? t(`跟随默认 (${defaultSel.provider}/${defaultSel.model})`, `Follow default (${defaultSel.provider}/${defaultSel.model})`)
                          : t('跟随 DSH 默认模型', 'Follow DSH default')
                      ),
                      providers.map((p) => h('option', { key: p.id, value: p.id }, `${p.name} (${p.id})`))
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-field' },
                    h('label', { className: 'wchat-label', htmlFor: 'wchat-model' }, t('模型 ID', 'Model ID')),
                    selectedProviderObj && selectedProviderObj.models.length > 0
                      ? h(
                          'select',
                          {
                            id: 'wchat-model',
                            className: 'wchat-select',
                            value: settings.model || '',
                            onChange: (e) => updateDraft({ model: e.target.value }),
                          },
                          selectedProviderObj.models.map((m) => h('option', { key: m.id, value: m.id }, `${m.name} (${m.id})`))
                        )
                      : h('input', {
                          id: 'wchat-model',
                          className: 'wchat-input',
                          value: settings.model || '',
                          placeholder: t('留空自动使用默认模型', 'Blank = default model'),
                          onChange: (e) => updateDraft({ model: e.target.value }),
                        })
                  ),
                  h(
                    'div',
                    { className: 'wchat-field' },
                    h('label', { className: 'wchat-label', htmlFor: 'wchat-reasoning' }, t('思考强度 (Reasoning)', 'Reasoning effort')),
                    (() => {
                      const activeProvId = settings.provider || defaultSel?.provider || '';
                      const activeModId = settings.model || defaultSel?.model || '';
                      const provObj = providers.find((p) => p.id === activeProvId);
                      const modObj = provObj?.models?.find((m) => m.id === activeModId);
                      const supported = Array.isArray(modObj?.reasoningEfforts) && modObj.reasoningEfforts.length > 0
                        ? modObj.reasoningEfforts
                        : [
                            { id: 'off', name: t('关闭 (off)', 'Off') },
                            { id: 'minimal', name: t('极低 (minimal)', 'Minimal') },
                            { id: 'low', name: t('低 (low)', 'Low') },
                            { id: 'medium', name: t('中 (medium)', 'Medium') },
                            { id: 'high', name: t('高 (high)', 'High') },
                            { id: 'xhigh', name: t('极高 (xhigh)', 'XHigh') },
                          ];
                      const effortLabelZh = {
                        off: '关闭 (off · 最快)',
                        minimal: '极低 (minimal)',
                        low: '低 (low · 推荐)',
                        medium: '中 (medium)',
                        high: '高 (high)',
                        xhigh: '极高 (xhigh)',
                        max: '最高 (max)',
                      };
                      return h(
                        'select',
                        {
                          id: 'wchat-reasoning',
                          className: 'wchat-select',
                          value: settings.reasoningEffort || 'auto',
                          onChange: (e) => updateDraft({ reasoningEffort: e.target.value }),
                        },
                        h('option', { value: 'auto' }, t('自动（最快低档，推荐水群）', 'Auto (fast / low)')),
                        supported.map((ef) =>
                          h(
                            'option',
                            { key: ef.id, value: ef.id },
                            isZh ? effortLabelZh[ef.id] || ef.name : ef.name || ef.id
                          )
                        )
                      );
                    })()
                  ),
                  h(
                    'div',
                    { className: 'wchat-field' },
                    h('label', { className: 'wchat-label', htmlFor: 'wchat-temp' }, t('温度 (Temperature)', 'Temperature')),
                    h('input', {
                      id: 'wchat-temp',
                      className: 'wchat-input',
                      type: 'number',
                      step: '0.05',
                      min: '0',
                      max: '2',
                      value: settings.temperature ?? '',
                      onChange: (e) => updateDraft({ temperature: e.target.value === '' ? '' : Number(e.target.value) }),
                    })
                  )
                ),

                h(
                  'div',
                  { className: 'wchat-hint' },
                  t('提示：水群推荐选用响应更快的轻量模型（如 gemini-3.8-flash / gemini-3.1-flash-lite / deepseek-flash）。', 'Tip: Fast models (flash / flash-lite) keep replies snappy and economical.')
                ),

                h(
                  'div',
                  { className: 'wchat-footer-bar' },
                  toast ? h('span', { className: 'wchat-hint', style: { marginRight: 'auto' } }, toast) : null,
                  isDirty ? h('button', { type: 'button', className: 'wchat-btn', disabled: saving, onClick: discardDraft }, t('放弃修改', 'Discard')) : null,
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'wchat-btn wchat-btn-primary',
                      disabled: saving,
                      onClick: () => void saveScopedDraft(rhythmDirty ? [...PERSONA_KEYS, ...RHYTHM_KEYS] : PERSONA_KEYS, t('全局人设已保存', 'Global persona saved')),
                    },
                    saving ? t('保存中…', 'Saving…') : t('保存设置', 'Save settings')
                  )
                )
              )
            : null,

          // ================= TAB 4: Global Rhythm, Memory & Safety =================
          tab === 'rhythm'
            ? h(
                'div',
                {
                  id: 'wchat-panel-rhythm',
                  role: 'tabpanel',
                  'aria-labelledby': 'wchat-tab-rhythm',
                  style: { display: 'flex', flexDirection: 'column', gap: '16px' },
                },
                h(
                  'div',
                  { className: 'wchat-card' },
                  h('h2', { className: 'wchat-card-title' }, t('全局默认群聊发言意愿（私聊默认自动高响应，也可在「会话与记忆」单独调）', 'Global default group reply probability')),
                  h(
                    'div',
                    { className: 'wchat-field-row' },
                    [
                      ['baseReplyProb', t('基础插话概率 (0~1)', 'Base reply prob (0-1)'), 0.02, 0, 1],
                      ['probStep', t('每潜水1条递增概率', 'Step per skipped msg'), 0.01, 0, 0.5],
                      ['probMax', t('插话概率上限', 'Max reply prob'), 0.02, 0, 1],
                      ['activeWindowSec', t('活跃对话窗口 (秒)', 'Active window (s)'), 5, 10, 600],
                      ['activeBoostProb', t('活跃窗口接话概率', 'Active window prob'), 0.02, 0, 1],
                      ['repeatProb', t('群友复读 +1 概率', '+1 echo prob'), 0.05, 0, 1],
                    ].map(([key, label, step, min, max]) =>
                      h(
                        'div',
                        { key, className: 'wchat-field' },
                        h('label', { className: 'wchat-label', htmlFor: `wchat-num-${key}` }, label),
                        h('input', {
                          id: `wchat-num-${key}`,
                          className: 'wchat-input',
                          type: 'number',
                          step,
                          min,
                          max,
                          value: settings[key] ?? '',
                          onChange: (e) => updateDraft({ [key]: e.target.value === '' ? '' : Number(e.target.value) }),
                        })
                      )
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-controls' },
                    h(Switch, {
                      id: 'wchat-always-mention-pat',
                      checked: settings.alwaysReplyOnMentionOrPat,
                      label: t('被 @、被拍一拍或发出的消息被引用时必定回复（无视概率/冷却/精力值且禁止 SKIP）', 'Always reply when @-mentioned, patted, or quoted'),
                      onChange: (v) => updateDraft({ alwaysReplyOnMentionOrPat: v }),
                    })
                  )
                ),

                h(
                  'div',
                  { className: 'wchat-card' },
                  h('h2', { className: 'wchat-card-title' }, t('独立记忆与打字节奏', 'Isolated memory & typing rhythm')),
                  h(
                    'div',
                    { className: 'wchat-field-row' },
                    [
                      ['memorySummaryEvery', t('每 N 条新消息整理一次记忆', 'Consolidate memory every N msgs'), 2, 4, 100],
                      ['memoryMaxFacts', t('单会话最多保留记忆条数', 'Max memory facts per chat'), 1, 3, 30],
                      ['batchWindowMs', t('攒批等待窗口 (ms)', 'Batch debounce (ms)'), 250, 0, 20000],
                      ['readDelayMs', t('读消息反应延迟 (ms)', 'Read delay (ms)'), 100, 0, 10000],
                      ['charDelayMs', t('单字打字耗时 (ms)', 'Per-char typing (ms)'), 10, 0, 500],
                      ['maxBubbles', t('单轮最多气泡数', 'Max bubbles'), 1, 1, 4],
                      ['maxReplyChars', t('目标回复字数上限', 'Target max chars'), 5, 10, 300],
                      ['splitThresholdChars', t('长句自动分条阈值', 'Auto-split threshold'), 5, 15, 160],
                    ].map(([key, label, step, min, max]) =>
                      h(
                        'div',
                        { key, className: 'wchat-field' },
                        h('label', { className: 'wchat-label', htmlFor: `wchat-num-${key}` }, label),
                        h('input', {
                          id: `wchat-num-${key}`,
                          className: 'wchat-input',
                          type: 'number',
                          step,
                          min,
                          max,
                          value: settings[key] ?? '',
                          onChange: (e) => updateDraft({ [key]: e.target.value === '' ? '' : Number(e.target.value) }),
                        })
                      )
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-controls' },
                    h(Switch, {
                      id: 'wchat-mem-enabled',
                      checked: settings.memoryEnabled,
                      label: t('全局开启每会话独立长期记忆', 'Enable per-chat long-term memory'),
                      onChange: (v) => updateDraft({ memoryEnabled: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-vision-enabled',
                      checked: settings.visionEnabled,
                      label: t('全局开启聊天图片识别（看懂群友发的图/表情包）', 'Enable chat image & sticker recognition'),
                      onChange: (v) => updateDraft({ visionEnabled: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-group-sender-vision',
                      checked: settings.groupSenderVision,
                      label: t('群聊自动区分不同发言人（未命中预览时自动识图补全群友昵称并缓存）', 'Distinguish group speakers via cached screenshot attribution'),
                      onChange: (v) => updateDraft({ groupSenderVision: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-web-search-enabled',
                      checked: settings.webSearchEnabled,
                      label: t('全局允许按需联网搜索（查新闻/天气/新梗/攻略，平时水群不搜）', 'Allow on-demand web search for real-time info'),
                      onChange: (v) => updateDraft({ webSearchEnabled: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-imggen-enabled',
                      checked: settings.imageGenEnabled,
                      label: t('全局允许调用 Vertex AI 现场生图并发送到微信', 'Allow Vertex AI image generation in chats'),
                      onChange: (v) => updateDraft({ imageGenEnabled: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-strip-period',
                      checked: settings.stripTrailingPeriod,
                      label: t('短句去掉句末「。」', 'Strip trailing Chinese period'),
                      onChange: (v) => updateDraft({ stripTrailingPeriod: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-strip-opener',
                      checked: settings.stripRoboticOpener,
                      label: t('清理「好的，」等客服开场', 'Strip robotic openers'),
                      onChange: (v) => updateDraft({ stripRoboticOpener: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-abort-burst',
                      checked: settings.abortBurstOnNewMessage,
                      label: t('分条中途有人插话就停住', 'Abort remaining bubbles on interrupt'),
                      onChange: (v) => updateDraft({ abortBurstOnNewMessage: v }),
                    })
                  ),
                  h(
                    'div',
                    { className: 'wchat-field-row' },
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-vision-mode' }, t('图片识别触发策略', 'Vision trigger mode')),
                      h(
                        'select',
                        {
                          id: 'wchat-vision-mode',
                          className: 'wchat-select',
                          value: settings.visionMode || 'on_image',
                          onChange: (e) => updateDraft({ visionMode: e.target.value }),
                        },
                        h('option', { value: 'on_image' }, t('仅聊天出现图片/表情时识图（省 Token，推荐）', 'Only when chat has image/sticker (saves tokens)')),
                        h('option', { value: 'always' }, t('每轮回复都附带聊天截图（可看清头像与界面）', 'Attach chat screenshot every reply'))
                      )
                    ),
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-imggen-model' }, t('默认 Vertex 生图模型', 'Default Vertex image model')),
                      h(
                        'select',
                        {
                          id: 'wchat-imggen-model',
                          className: 'wchat-select',
                          value: settings.imageGenModel || '',
                          onChange: (e) => updateDraft({ imageGenModel: e.target.value }),
                        },
                        h('option', { value: '' }, t('跟随 Vertex Config 默认配置', 'Follow Vertex Config default')),
                        h('option', { value: 'gemini-nano-banana-2.1' }, 'Gemini Nano Banana 2.1'),
                        h('option', { value: 'gemini-3-pro-image' }, 'Gemini 3 Pro Image'),
                        h('option', { value: 'gemini-3.1-flash-lite-image' }, 'Gemini 3.1 Flash-Lite Image')
                      )
                    ),
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-imggen-ratio' }, t('默认生图比例', 'Default aspect ratio')),
                      h(
                        'select',
                        {
                          id: 'wchat-imggen-ratio',
                          className: 'wchat-select',
                          value: settings.imageGenAspectRatio || 'auto',
                          onChange: (e) => updateDraft({ imageGenAspectRatio: e.target.value }),
                        },
                        ['auto', '1:1', '4:3', '3:4', '16:9', '9:16'].map((r) => h('option', { key: r, value: r }, r))
                      )
                    ),
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-imggen-daily' }, t('每日 Vertex 生图上限 (张)', 'Daily Vertex image cap')),
                      h('input', {
                        id: 'wchat-imggen-daily',
                        className: 'wchat-input',
                        type: 'number',
                        min: 1,
                        max: 100,
                        value: settings.imageGenDailyMax ?? 10,
                        onChange: (e) => updateDraft({ imageGenDailyMax: e.target.value === '' ? '' : Number(e.target.value) }),
                      })
                    ),
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-search-daily' }, t('每日联网搜索上限 (次)', 'Daily web search cap')),
                      h('input', {
                        id: 'wchat-search-daily',
                        className: 'wchat-input',
                        type: 'number',
                        min: 1,
                        max: 200,
                        value: settings.webSearchDailyMax ?? 30,
                        onChange: (e) => updateDraft({ webSearchDailyMax: e.target.value === '' ? '' : Number(e.target.value) }),
                      })
                    ),
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-fx-rate' }, t('计费汇率 (USD → CNY)', 'USD to CNY rate')),
                      h('input', {
                        id: 'wchat-fx-rate',
                        className: 'wchat-input',
                        type: 'number',
                        step: 0.05,
                        min: 1,
                        max: 20,
                        value: settings.usdToCnyRate ?? 7.25,
                        onChange: (e) => updateDraft({ usdToCnyRate: e.target.value === '' ? '' : Number(e.target.value) }),
                      })
                    )
                  )
                ),

                h(
                  'div',
                  { className: 'wchat-card' },
                  h('h2', { className: 'wchat-card-title' }, t('精力值、防刷屏与作息', 'Energy, rate limits & schedule')),
                  h(
                    'div',
                    { className: 'wchat-field-row' },
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-tz-offset' }, t('日志与作息时区', 'Timezone for logs & schedule')),
                      h(
                        'select',
                        {
                          id: 'wchat-tz-offset',
                          className: 'wchat-select',
                          value: String(settings.timezoneOffsetMin ?? 480),
                          onChange: (e) => updateDraft({ timezoneOffsetMin: Number(e.target.value) }),
                        },
                        [
                          ['480', t('UTC+8（北京时间 / Asia/Shanghai）', 'UTC+8 (Beijing / Asia/Shanghai)')],
                          ['540', t('UTC+9（东京 / 首尔）', 'UTC+9 (Tokyo / Seoul)')],
                          ['420', t('UTC+7（曼谷 / 雅加达）', 'UTC+7 (Bangkok / Jakarta)')],
                          ['0', t('UTC+0（格林威治标准时间）', 'UTC+0 (GMT)')],
                          ['-300', t('UTC-5（美东冬令时）', 'UTC-5 (US Eastern)')],
                          ['-480', t('UTC-8（美西冬令时）', 'UTC-8 (US Pacific)')],
                        ].map(([val, label]) => h('option', { key: val, value: val }, label))
                      )
                    ),
                    [
                      ['cooldownSec', t('全局默认群冷却 (秒)', 'Default group cooldown (s)'), 5, 0, 600],
                      ['maxRepliesPerHour', t('单会话每小时上限', 'Max replies / hour / chat'), 1, 1, 200],
                      ['activeHourStart', t('清醒开始小时 (0-23)', 'Active start hour'), 1, 0, 23],
                      ['activeHourEnd', t('清醒结束小时 (1-24)', 'Active end hour'), 1, 1, 24],
                      ['proactiveIdleMin', t('冷场多久冒泡 (分钟)', 'Proactive idle (min)'), 5, 10, 360],
                      ['proactiveDailyMax', t('每日最多主动冒泡', 'Proactive daily max'), 1, 1, 20],
                    ].map(([key, label, step, min, max]) =>
                      h(
                        'div',
                        { key, className: 'wchat-field' },
                        h('label', { className: 'wchat-label', htmlFor: `wchat-num-${key}` }, label),
                        h('input', {
                          id: `wchat-num-${key}`,
                          className: 'wchat-input',
                          type: 'number',
                          step,
                          min,
                          max,
                          value: settings[key] ?? '',
                          onChange: (e) => updateDraft({ [key]: e.target.value === '' ? '' : Number(e.target.value) }),
                        })
                      )
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-controls' },
                    h(Switch, {
                      id: 'wchat-energy-enabled',
                      checked: settings.energyEnabled,
                      label: t('开启精力值（各会话独立计算，说多了自动潜水）', 'Enable per-chat energy fatigue'),
                      onChange: (v) => updateDraft({ energyEnabled: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-quiet-hours',
                      checked: settings.quietHoursEnabled,
                      label: t('开启作息免打扰时段', 'Enable quiet hours'),
                      onChange: (v) => updateDraft({ quietHoursEnabled: v }),
                    }),
                    h(Switch, {
                      id: 'wchat-proactive',
                      checked: settings.proactiveEnabled,
                      label: t('允许群聊冷场偶尔主动冒泡（私聊默认永不冷场打扰）', 'Allow proactive idle chime in groups (never DMs by default)'),
                      onChange: (v) => updateDraft({ proactiveEnabled: v }),
                    })
                  ),
                  h(
                    'div',
                    { className: 'wchat-field-row' },
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-pelorus-url' }, t('WeChat Selkies 地址', 'Pelorus base URL')),
                      h('input', {
                        id: 'wchat-pelorus-url',
                        className: 'wchat-input',
                        value: settings.pelorusUrl || '',
                        onChange: (e) => updateDraft({ pelorusUrl: e.target.value }),
                      })
                    ),
                    h(
                      'div',
                      { className: 'wchat-field' },
                      h('label', { className: 'wchat-label', htmlFor: 'wchat-netrc-file' }, t('Netrc 凭据路径', 'Netrc file path')),
                      h('input', {
                        id: 'wchat-netrc-file',
                        className: 'wchat-input',
                        placeholder: '~/.wechat-selkies.netrc',
                        value: settings.netrcFile || '',
                        onChange: (e) => updateDraft({ netrcFile: e.target.value }),
                      })
                    )
                  ),
                  h(
                    'div',
                    { className: 'wchat-footer-bar' },
                    toast ? h('span', { className: 'wchat-hint', style: { marginRight: 'auto' } }, toast) : null,
                    isDirty ? h('button', { type: 'button', className: 'wchat-btn', disabled: saving, onClick: discardDraft }, t('放弃修改', 'Discard')) : null,
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'wchat-btn wchat-btn-primary',
                        disabled: saving,
                        onClick: () => void saveScopedDraft(personaDirty ? [...PERSONA_KEYS, ...RHYTHM_KEYS] : RHYTHM_KEYS, t('全局节奏与风控设置已保存', 'Global rhythm settings saved')),
                      },
                      saving ? t('保存中…', 'Saving…') : t('保存设置', 'Save settings')
                    )
                  )
                )
              )
            : null,

          // ================= TAB 5: Usage & Token Statistics =================
          tab === 'usage'
            ? (() => {
                const u = usageData || {
                  range: usageRange,
                  totals: {
                    calls: 0,
                    okCalls: 0,
                    errorCalls: 0,
                    inputTokens: 0,
                    outputTokens: 0,
                    cacheReadTokens: 0,
                    reasoningTokens: 0,
                    totalTokens: 0,
                    imageCount: 0,
                    avgLatencyMs: 0,
                  },
                  byKind: [],
                  byModel: [],
                  byChat: [],
                  byDay: [],
                  recent: [],
                };
                const tot = u.totals || {};
                const maxKindTok = Math.max(1, ...u.byKind.map((x) => x.totalTokens || 0));
                const maxChatTok = Math.max(1, ...u.byChat.map((x) => x.totalTokens || 0));
                const maxModelTok = Math.max(1, ...u.byModel.map((x) => x.totalTokens || 0));

                return h(
                  'div',
                  {
                    id: 'wchat-panel-usage',
                    role: 'tabpanel',
                    'aria-labelledby': 'wchat-tab-usage',
                    style: { display: 'flex', flexDirection: 'column', gap: '16px' },
                  },
                  // Range bar
                  h(
                    'div',
                    { className: 'wchat-card' },
                    h(
                      'div',
                      { className: 'wchat-card-head' },
                      h(
                        'div',
                        { className: 'wchat-controls' },
                        [
                          ['today', t('今日', 'Today')],
                          ['7d', t('近 7 天', '7 days')],
                          ['30d', t('近 30 天', '30 days')],
                          ['all', t('全部', 'All time')],
                        ].map(([rk, label]) =>
                          h(
                            'button',
                            {
                              key: rk,
                              type: 'button',
                              'aria-pressed': usageRange === rk,
                              className: `wchat-btn wchat-btn-sm ${usageRange === rk ? 'wchat-btn-primary' : ''}`,
                              onClick: () => setUsageRange(rk),
                            },
                            label
                          )
                        )
                      ),
                      h(
                        'div',
                        { className: 'wchat-controls' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'wchat-btn wchat-btn-sm',
                            disabled: usageLoading,
                            onClick: () => void loadUsage(usageRange),
                          },
                          usageLoading ? t('刷新中…', 'Loading…') : t('刷新统计', 'Refresh')
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'wchat-btn wchat-btn-danger wchat-btn-sm',
                            onClick: () => setConfirmClearUsage(true),
                          },
                          t('清空统计', 'Reset')
                        )
                      )
                    ),
                    confirmClearUsage
                      ? h(
                          'div',
                          { className: 'wchat-banner wchat-banner-warn', role: 'alert' },
                          h('span', null, t('确认清空所有历史用量统计记录？此操作不可撤销。', 'Clear all stored usage statistics?')),
                          h(
                            'div',
                            { className: 'wchat-controls' },
                            h('button', { type: 'button', className: 'wchat-btn wchat-btn-sm', onClick: () => setConfirmClearUsage(false) }, t('取消', 'Cancel')),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'wchat-btn wchat-btn-danger wchat-btn-sm',
                                onClick: async () => {
                                  try {
                                    const res = await apiRequest('usage/clear', 'POST');
                                    if (!mountedRef.current) return;
                                    setUsageData(res.summary);
                                    setData(res.state);
                                    setConfirmClearUsage(false);
                                    flashToast(t('用量统计已清空', 'Usage cleared'));
                                  } catch (err) {
                                    if (mountedRef.current) setError(err.message || String(err));
                                  }
                                },
                              },
                              t('确认清空', 'Confirm clear')
                            )
                          )
                        )
                      : null,

                    // KPI Cards (Billing + Tokens + Cache/Reasoning + Calls/Search + Images)
                    h(
                      'div',
                      { className: 'wchat-stat-grid' },
                      h(
                        'div',
                        { className: 'wchat-stat-card' },
                        h('span', { className: 'wchat-hint' }, t('预估总费用（计费）', 'Estimated cost')),
                        h('span', { className: 'wchat-stat-val' }, formatMoney(tot.costCny, '¥')),
                        h(
                          'span',
                          { className: 'wchat-hint' },
                          `${formatMoney(tot.costUsd, '$')} · 1 USD = ${u.usdToCny ?? 7.25} CNY`
                        )
                      ),
                      h(
                        'div',
                        { className: 'wchat-stat-card' },
                        h('span', { className: 'wchat-hint' }, t('总 Token 消耗', 'Total tokens')),
                        h('span', { className: 'wchat-stat-val' }, formatTokens(tot.totalTokens)),
                        h(
                          'span',
                          { className: 'wchat-hint' },
                          t(
                            `输入 ${formatTokens(tot.inputTokens)} · 输出 ${formatTokens(tot.outputTokens)}`,
                            `In ${formatTokens(tot.inputTokens)} · Out ${formatTokens(tot.outputTokens)}`
                          )
                        )
                      ),
                      h(
                        'div',
                        { className: 'wchat-stat-card' },
                        h('span', { className: 'wchat-hint' }, t('缓存命中 / 思考 Token', 'Cached / reasoning')),
                        h('span', { className: 'wchat-stat-val' }, formatTokens(tot.cacheReadTokens)),
                        h(
                          'span',
                          { className: 'wchat-hint' },
                          t(`思考 Token ${formatTokens(tot.reasoningTokens)}`, `Reasoning ${formatTokens(tot.reasoningTokens)}`)
                        )
                      ),
                      h(
                        'div',
                        { className: 'wchat-stat-card' },
                        h('span', { className: 'wchat-hint' }, t('调用 / 联网 / 生图', 'Calls / search / images')),
                        h('span', { className: 'wchat-stat-val' }, `${tot.calls || 0}`),
                        h(
                          'span',
                          { className: 'wchat-hint' },
                          t(
                            `搜 ${tot.searchCount || 0}次 · 图 ${tot.imageCount || 0}张 · 均耗 ${tot.avgLatencyMs ? `${(tot.avgLatencyMs / 1000).toFixed(1)}s` : '-'}`,
                            `Search ${tot.searchCount || 0} · Img ${tot.imageCount || 0} · Avg ${tot.avgLatencyMs ? `${(tot.avgLatencyMs / 1000).toFixed(1)}s` : '-'}`
                          )
                        )
                      )
                    ),
                    u.pricingNote ? h('div', { className: 'wchat-hint' }, u.pricingNote) : null
                  ),

                  // Breakdown cards: By Purpose, By Chat, By Model
                  h(
                    'div',
                    { className: 'wchat-grid' },
                    h(
                      'div',
                      { className: 'wchat-card' },
                      h('h2', { className: 'wchat-card-title' }, t('按功能分布与费用', 'By feature & cost')),
                      u.byKind.length > 0
                        ? u.byKind.map((row) =>
                            h(
                              'div',
                              { key: row.kind, className: 'wchat-bar-row' },
                              h(
                                'div',
                                { className: 'wchat-bar-head' },
                                h('strong', null, usageKindLabel(row.kind, isZh)),
                                h(
                                  'span',
                                  { className: 'wchat-hint' },
                                  row.kind === 'image_gen'
                                    ? t(`${formatMoney(row.costCny, '¥')} (${formatMoney(row.costUsd, '$')}) · ${row.imageCount} 张`, `${formatMoney(row.costUsd, '$')} · ${row.imageCount} imgs`)
                                    : row.kind === 'web_search'
                                      ? t(`${row.calls} 次联网搜索`, `${row.calls} web searches`)
                                      : t(`${formatMoney(row.costCny, '¥')} (${formatMoney(row.costUsd, '$')}) · ${formatTokens(row.totalTokens)} tok · ${row.calls} 次`, `${formatMoney(row.costUsd, '$')} · ${formatTokens(row.totalTokens)} tok · ${row.calls}`)
                                )
                              ),
                              h(
                                'div',
                                { className: 'wchat-bar-track' },
                                h('div', {
                                  className: 'wchat-bar-fill',
                                  style: { width: `${Math.max(4, Math.round(((row.totalTokens || 0) / maxKindTok) * 100))}%` },
                                })
                              )
                            )
                          )
                        : h('div', { className: 'wchat-hint' }, t('该时间段暂无调用记录', 'No calls in this range'))
                    ),

                    h(
                      'div',
                      { className: 'wchat-card' },
                      h('h2', { className: 'wchat-card-title' }, t('按群聊 / 私聊分布与费用', 'By chat & cost')),
                      u.byChat.length > 0
                        ? u.byChat.map((row) =>
                            h(
                              'div',
                              { key: row.chat, className: 'wchat-bar-row' },
                              h(
                                'div',
                                { className: 'wchat-bar-head' },
                                h('strong', null, row.chat),
                                h(
                                  'span',
                                  { className: 'wchat-hint' },
                                  t(
                                    `${formatMoney(row.costCny, '¥')} (${formatMoney(row.costUsd, '$')}) · ${formatTokens(row.totalTokens)} tok · ${row.calls} 次${row.imageCount ? ` · ${row.imageCount} 图` : ''}`,
                                    `${formatMoney(row.costUsd, '$')} · ${formatTokens(row.totalTokens)} tok · ${row.calls}${row.imageCount ? ` · ${row.imageCount} img` : ''}`
                                  )
                                )
                              ),
                              h(
                                'div',
                                { className: 'wchat-bar-track' },
                                h('div', {
                                  className: 'wchat-bar-fill',
                                  style: { width: `${Math.max(4, Math.round(((row.totalTokens || 0) / maxChatTok) * 100))}%` },
                                })
                              )
                            )
                          )
                        : h('div', { className: 'wchat-hint' }, t('该时间段暂无会话消耗记录', 'No per-chat usage yet'))
                    )
                  ),

                  h(
                    'div',
                    { className: 'wchat-card' },
                    h('h2', { className: 'wchat-card-title' }, t('按模型路由分布与费用', 'By model route & cost')),
                    u.byModel.length > 0
                      ? u.byModel.map((row) =>
                          h(
                            'div',
                            { key: row.route, className: 'wchat-bar-row' },
                            h(
                              'div',
                              { className: 'wchat-bar-head' },
                              h('strong', null, row.route),
                              h(
                                'span',
                                { className: 'wchat-hint' },
                                t(
                                  `${formatMoney(row.costCny, '¥')} (${formatMoney(row.costUsd, '$')}) · 总 ${formatTokens(row.totalTokens)}（入 ${formatTokens(row.inputTokens)} / 出 ${formatTokens(row.outputTokens)} / 缓存 ${formatTokens(row.cacheReadTokens)}）· ${row.calls} 次`,
                                  `${formatMoney(row.costUsd, '$')} · ${formatTokens(row.totalTokens)} (in ${formatTokens(row.inputTokens)} / out ${formatTokens(row.outputTokens)} / cache ${formatTokens(row.cacheReadTokens)}) · ${row.calls}`
                                )
                              )
                            ),
                            h(
                              'div',
                              { className: 'wchat-bar-track' },
                              h('div', {
                                className: 'wchat-bar-fill',
                                style: { width: `${Math.max(4, Math.round(((row.totalTokens || 0) / maxModelTok) * 100))}%` },
                              })
                            )
                          )
                        )
                      : h('div', { className: 'wchat-hint' }, t('暂无模型用量记录', 'No model usage yet'))
                  ),

                  // Recent call log
                  h(
                    'div',
                    { className: 'wchat-card' },
                    h(
                      'h2',
                      { className: 'wchat-card-title' },
                      t('最近调用明细（最多 30 条）', 'Recent calls (up to 30)'),
                      h('span', { className: 'wchat-badge' }, u.timezoneLabel || data?.timezoneLabel || 'UTC+8')
                    ),
                    h(
                      'div',
                      { className: 'wchat-log-list' },
                      u.recent.length > 0
                        ? u.recent.map((r) =>
                            h(
                              'div',
                              { key: r.id, className: 'wchat-log-item' },
                              h('span', { className: 'wchat-msg-time' }, r.time),
                              h('span', { className: `wchat-badge ${r.ok ? 'wchat-badge-dry' : 'wchat-badge-err'}` }, usageKindLabel(r.kind, isZh)),
                              r.chat ? h('span', { className: 'wchat-badge', title: r.chat }, r.chat) : null,
                              h('span', { className: 'wchat-badge', title: r.route }, r.route),
                              h(
                                'span',
                                { style: { flex: '1 1 160px' } },
                                r.kind === 'image_gen'
                                  ? t(`生图 ${r.imageCount} 张 · ${formatMoney(r.costCny, '¥')}`, `${r.imageCount} img · ${formatMoney(r.costUsd, '$')}`)
                                  : r.kind === 'web_search'
                                    ? t('联网查询完成', 'Web search')
                                    : t(
                                        `${formatMoney(r.costCny, '¥')} · 入 ${formatTokens(r.inputTokens)} / 出 ${formatTokens(r.outputTokens)}${r.cacheReadTokens ? ` / 缓存 ${formatTokens(r.cacheReadTokens)}` : ''}`,
                                        `${formatMoney(r.costUsd, '$')} · in ${formatTokens(r.inputTokens)} / out ${formatTokens(r.outputTokens)}${r.cacheReadTokens ? ` / cache ${formatTokens(r.cacheReadTokens)}` : ''}`
                                      ),
                                r.durationMs ? ` · ${(r.durationMs / 1000).toFixed(1)}s` : '',
                                !r.ok && r.error ? ` · ${r.error}` : ''
                              )
                            )
                          )
                        : h('div', { className: 'wchat-hint' }, t('暂无调用明细。之后每次聊天回复、联网搜索、记忆整理、识图、发言人识别或生图都会自动记录在这里。', 'No calls recorded yet.'))
                    )
                  )
                );
              })()
            : null
        )
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const MainPanel = () => h(WeChatDashboard, { ctx, compact: false });
        const BundleConfig = () => h(WeChatDashboard, { ctx, compact: true });

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 40,
              label: () => (readLocaleIsZh(ctx) ? '微信水群' : 'WeChat chatter'),
            },
            ({ size, active }) => h(SidebarIcon, { size, active })
          )
        );

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
            },
            MainPanel
          )
        );

        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.bundle.config',
              key: 'dsh-wechat-chatter',
            },
            BundleConfig
          )
        );
      },
    };
  },
});

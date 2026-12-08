# dsh-wechat-chatter

[中文文档](README.md)

A **DeepSeek Harness (DSH)** plugin that brings natural, human-like WeChat group and private chatting via the [WeChat Selkies](https://github.com/nickrunning/wechat-selkies) Pelorus desktop automation API—no reverse-engineered protocols or memory hooking.

## Features

- **Selective & Natural Group Presence**: Message batching (debounce), per-chat energy fatigue, escalating reply probability, active conversation windows, `+1` echo on repeated memes, and `SKIP` silence when nothing needs to be said.
- **Guaranteed Reply on Mentions, Pats & Quotes**: Automatically replies (bypassing cooldown/energy/probability) when `@`-mentioned, patted (`拍了拍`), or when one of its own sent messages is quoted—even auto-learning its own group nickname from quoted replies.
- **Strict Per-Chat Isolation (Groups & DMs)**: Each group and DM contact has its own disk-backed state (`chats/<hash>.json`), rolling context, isolated long-term memory card, reply frequency preset, dry-run override, persona/relationship note, and energy budget.
- **Short Anti-AI Output & Typing Cadence**: Strips Markdown and robotic openers, drops trailing Chinese periods on short bubbles, splits multi-line replies into paced bubbles with per-character typing jitter, and aborts remaining bubbles if someone interrupts.
- **Vision, Image Generation & On-Demand Web Search**:
  - **Image & Sticker Vision**: Screenshots on demand (`on_image` mode) and opens WeChat's full-resolution image viewer for clear multimodal inspection.
  - **Group Speaker Attribution**: Two-layer speaker tagging (0-token preview matching + cached screenshot attribution) so multi-person group chats never mix up speakers.
  - **Vertex AI Image Generation**: Works with `dsh-vertex` (`vertex_generate_image`) to generate images on command (`[[生图: ...]]` or UI card) with optional consistent character appearance prompts, then uploads and sends them directly to WeChat.
  - **On-Demand Web Search**: Uses DSH's `ctx.web.search` (`[[搜索: ...]]`) only when real-time information is needed.
- **Usage & Cost Tracking**: Tracks input, output, cached, and reasoning tokens, image generations, and web searches with estimated USD/CNY billing across chats, features, and model routes.
- **Explicit Timezone Support**: Defaults to `UTC+8` (configurable) for logs, quiet hours, and daily billing boundaries independently of host OS `TZ`.

## Prerequisites & Setup

1. A running [WeChat Selkies](https://github.com/nickrunning/wechat-selkies) container with Pelorus enabled and WeChat logged in.
2. A `.netrc` file for Pelorus HTTP Basic authentication (default `~/.wechat-selkies.netrc`, `chmod 600`):
   ```text
   machine 127.0.0.1
   login abc
   password your_selkies_password
   ```
3. Install in DeepSeek Harness via **Plugins -> Add plugin** (directory or packed `.tgz`), then open **WeChat chatter** in the left sidebar.

Optional environment variables:
- `WECHAT_SELKIES_URL` (default `https://127.0.0.1:3001`)
- `WECHAT_SELKIES_NETRC` (default `~/.wechat-selkies.netrc`)
- `WECHAT_CHATTER_DATA_DIR` (default `~/.dsh/wechat-chatter`)

## Testing

```bash
npm run check
npm test
```

## License

MIT

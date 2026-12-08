# dsh-wechat-chatter

[English](README_en.md)

**DeepSeek Harness (DSH)** 插件：基于 [WeChat Selkies](https://github.com/nickrunning/wechat-selkies) 的官方桌面 Pelorus 接口，让微信像真人群友一样在**群聊和私聊**中自然聊天——不用逆向微信协议，不 Hook 客户端内存。

## 核心特性

- **像真人一样潜水与接话（不每条都回）**
  - 消息攒批防抖（Debounce），群友连发几句先一起看完再回；
  - 概率掷骰 + 连续潜水递增保底 + 活跃对话窗口；
  - 精力值疲劳机制（聊多了会累自动潜水）、冷却时间、每小时回复上限与作息免打扰时段；
  - 模型拥有主动 `SKIP` 闭嘴权，插不上嘴或纯刷屏时不硬聊；
  - 群友连续刷相同短句时可按概率零 Token `+1` 复读。
- **被 `@`、被拍一拍、消息被引用时必回**
  - 自动识别 `@我` / 群昵称点名、`拍了拍我`（排除自己发起的 `你拍了拍...`）以及自己发出的消息被引用（支持自动从上下文学出己方群昵称），绕过冷却/概率/精力值必回。
- **群聊与私聊彻底隔离**
  - 每个群聊和私聊联系人独立落盘（`chats/<hash>.json`），各自拥有独立短期上下文、长期记忆卡、回复频率档位、冷却计时、精力值、演练开关与专属人设/关系备注，绝不串台。
  - 支持同时监听多个群聊与私聊，自动感知后台未免打扰会话的预览更新并切换回复。
- **极简短去 AI 味 & 拟人打字节奏**
  - 内置 **极简水群**、**高冷惜字**、**热心接梗** 与 4 套 **哈Gemi 猫娘**（参考 [DesktopGeminiGirl](https://github.com/LYW199911/DesktopGeminiGirl) 公开人设与外观描述）预设；
  - 禁用 Markdown、客服腔开场（「好的，」「嗯，」），短句自动剥离句末「。」；
  - 支持换行拆成多条气泡、按中英文字数模拟打字延迟，发送途中有人插话可自动收住。
- **看图识图 · 现场生图 · 按需联网**
  - **聊天图片识别**：默认 `on_image` 模式（纯文字聊天零图像 Token），遇到图片/表情包/引用图时自动点击打开微信高清大图查看器识别；支持多模态直传或纯文本模型自动调用多模态辅助识图。
  - **群发言人区分**：第一层 0 Token 实时匹配会话列表预览与引用头，第二层按需截图一次性识别气泡上方昵称与右侧己方绿气泡并缓存。
  - **Vertex AI 现场生图发微信**：配合 `dsh-vertex` 插件的 `vertex_generate_image` 工具，支持聊天内 `[[生图: ...]]` 或面板手动生成图片并上传发送至微信，自动套用角色固定外观提示词保持画风一致。
  - **按需联网搜索**：配合 DSH 内置 `ctx.web.search`，日常水群零延迟，仅在需要实时信息时通过 `[[搜索: ...]]` 查询后再用人设口吻回复。
- **用量统计与估算计费**
  - 持久化统计输入 / 输出 / 缓存命中 / 思考 Token、联网搜索与生图次数、平均耗时，按公开参考单价以 USD / CNY 双币种估算费用，并支持按群/私聊、功能、模型路由多维度查看。
- **默认演练模式 & 严格按配置时区运行**
  - 新安装默认开启「已暂停 + 演练模式（仅生成不发送）」；内置时区偏置计算（默认 `UTC+8`），不依赖容器/系统 `TZ` 环境变量。

---

## 前置依赖与安装

1. 需要已运行开启了 Pelorus API 的 **WeChat Selkies** 容器并登录微信（参考 [wechat-selkies](https://github.com/nickrunning/wechat-selkies)）。
2. 准备一个标准的 `.netrc` 凭据文件（默认路径 `~/.wechat-selkies.netrc`，权限建议 `chmod 600`）：
   ```text
   machine 127.0.0.1
   login abc
   password your_selkies_password
   ```
3. 在 DeepSeek Harness 中安装本插件：
   - 方式 A：在 Web UI **插件 → 添加插件** 中选择本项目目录或打包后的 `.tgz` 安装；
   - 方式 B：命令行安装：
     ```bash
     npm pack
     # 在 DSH 插件管理中使用生成的 dsh-wechat-chatter-*.tgz 安装
     ```
4. 环境变量（可选，未在界面覆盖时生效）：
   - `WECHAT_SELKIES_URL`：WeChat Selkies 地址（默认 `https://127.0.0.1:3001`）
   - `WECHAT_SELKIES_NETRC`：`.netrc` 文件路径（默认 `~/.wechat-selkies.netrc`）
   - `WECHAT_CHATTER_DATA_DIR`：本地状态与记忆存储目录（默认 `~/.dsh/wechat-chatter`）

---

## 目录结构

```text
dsh-wechat-chatter/
├── index.js                 # DSH Host 插件入口、HTTP API、Agent 工具 (wechat_chatter) 与模型/搜索/生图路由
├── client.js                # DSH Web UI 控制台（监控与试跑 / 会话与记忆 / 全局人设 / 节奏风控 / 用量统计）
├── cordis.patch.yml         # DSH Bundle 默认注册声明
├── package.json
├── icon.svg
├── locale/
│   ├── zh.json
│   └── en.json
├── src/
│   ├── chat-engine.js       # 拟人水群核心引擎（攒批、精力值、概率、多聊切换、必回与记忆整理调度）
│   ├── defaults.js          # 默认配置、风格预设、回复频率档位与单会话配置合并
│   ├── humanizer.js         # 去 AI 味清洗、分条拆气泡、打字延迟与标签解析
│   ├── memory.js            # 单会话隔离长期记忆卡与后台整理提示词
│   ├── prompt-builder.js    # 群聊/私聊提示词装配（人设/风格/记忆/多人区分/联网/生图）
│   ├── sender-attribution.js# 群聊发言人双层识别与己方昵称自动学习
│   ├── timezone.js          # 独立于 OS 时区的偏移时间计算（默认 UTC+8）
│   ├── usage-ledger.js      # Token / 生图用量账本与 USD/CNY 参考计费
│   └── wechat-client.js     # WeChat Selkies Pelorus 读写、截屏看大图与文件上传发图适配器
└── test/
    └── chatter.test.mjs     # 单元测试（node --test）
```

---

## 本地测试

```bash
npm run check
npm test
```

---

## 隐私与安全说明

- 所有设置、聊天上下文、隔离记忆、用量账本和 `.netrc` 凭据均仅保存在用户本地，插件不会向任何第三方遥测服务器上传数据；
- 通过桌面无障碍树与模拟键鼠交互，不篡改微信客户端或逆向通信协议；请合理设置冷却时间与每小时回复上限，避免在陌生大群高频刷屏触发行为风控。

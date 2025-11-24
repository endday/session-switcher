# 自动备份 / 登录提示改进 Todo

目标：在当前 Session Switcher 基础上实现“自动备份会话 + 登录后提示保存”的体验，并支持按域名的高级适配。

## 功能设计
- 分期实现路线
  1) 远程规则拉取与缓存（全量覆盖，失败保留旧）；配置远程 URL/刷新/禁用；优先级：用户自定义 > 远程 > 内置；默认远程规则 URL 指向 GitHub 仓库文件路径（示例：https://raw.githubusercontent.com/example/session-switcher-rules/main/rules.json）。
  2) 用户自定义域规则管理：字段 match、loginPatterns/logoutPatterns、identityKeys(cookies/localStorage/sessionStorage)、autoSave(auto/prompt/off，默认 auto)、snapshotLimit（默认 3）、promptEnabled；UI 查看/编辑/删除、导入/导出 JSON；存储 USER_DOMAIN_RULES。
  3) 核心身份检测与摘要：身份键选择（规则优先、否则启发式），cookies/local/sessionStorage 摘要哈希；核心键值变更才算会话变更，token 变但 uid 不变视为续期。
  4) 自动备份服务：触发 tabs.onUpdated(complete)+登录可疑事件+低频 alarm 兜底；域级节流/去重；标签页隐藏/idle 时暂停；backups[domain] 保留 N 份。
  5) 登录后提示：内容脚本监听 submit/click 上报疑似登录；后台结合导航+核心键变化决定提示；消抖；提示选项（保存新会话/更新/稍后/本域不再提示）。
  6) 备份列表与恢复 UI：弹窗展示快照摘要/时间/uid，恢复/删除/立即备份；可选导出/导入快照。
  7) 文档与设置入口：说明自动备份、登录提示、远程规则/自定义规则、隐私；设置面板远程 URL、导入导出、全局开关。

- 自动备份触发策略
  - 页面加载完成 (tabs.onUpdated status=complete) 触发检测。
  - 定时器 (chrome.alarms) 按域节流（如 5~15 分钟）轮询。
  - 手动备份入口保留。
  - 仅在“核心身份键”发生变化时才落盘，避免重复写。
  - 快照去重：对 cookies/localStorage/sessionStorage 计算摘要，相同则跳过；每域仅保留最近 N 份快照（默认 3）。
  - 性能节制：标签页隐藏或长时间无用户交互时（visibilitychange / idle），暂停定时轮询；恢复可在标签页重新可见或用户交互后。
  - 触发组合：tabs.onUpdated(complete) + 登录可疑事件（内容脚本 submit/click 上报）+ 低频 alarm 兜底（5~15 分钟，受可见性/idle 控制）+ 手动操作。

- 登录后提示（类似 Chrome 保存密码）
  - 内容脚本监听登录表单 submit / 常见登录按钮 click，向 background 上报“疑似登录提交”。
  - 提交后检测导航/接口成功 + 身份键变化，再弹提示：“检测到登录，是否保存当前会话？”
  - 选项：保存为新会话 / 更新当前会话 / 稍后 / 本域不再提示。
  - 本域/全局开关控制是否提示，支持消抖（如 60 秒内不重复提示）。

- 域名高级适配
  - 域规则包含：核心身份键列表（cookie 名、localStorage/sessionStorage 键）、登录/退出 URL 关键字、自动策略（自动保存/仅提示/关闭）、快照保留数。
  - 允许 UI 编辑当前域规则；支持查看最近一次触发原因（调试信息）。
  - 远程规则：从配置 URL 下载 JSON，下载成功后全量替换远程规则缓存（不做增量/合并），失败则保留旧缓存；用户自定义规则独立存储并优先于远程。
  - 用户自定义字段（占 20% 特殊站点，按需手动配置）：`match`(域匹配)、`loginPatterns`/`logoutPatterns`(URL 关键词/正则)、`identityKeys.cookies/localStorage/sessionStorage`(关键键名列表)、`autoSave` 策略 (auto/prompt/off，默认 auto)、`snapshotLimit`（默认 3）、`promptEnabled`。目标是内置/远程覆盖 80%，剩余 20% 由用户自定义。

- 数据与隐私
  - 配置/规则远程化：提供远程规则 URL（官方/自定义），扩展启动或定期拉取，成功后全量替换远程规则缓存，失败使用旧缓存；允许用户自定义远程 URL 或回退到内置默认。
  - 用户自定义规则仍存本地，优先于远程；提供导入/导出 JSON（配置/规则），便于迁移或备份。
  - 会话快照数据（cookies/localStorage/sessionStorage）留在本地 chrome.storage.local，可选导出/导入快照，默认不上传。
  - 文案说明：不跨域访问，只处理当前域；用户可关闭域内提示或自动备份。

## 技术改动点
- background
  - 新增 AutoBackupService：管理 alarms、tabs.onUpdated 监听、快照摘要比对、写入 backups 存储（结构如 `backups[domain]=[{id,timestamp,summary,metadata,session}]`）。
  - 新增 LoginDetectService：接收内容脚本“疑似登录”事件，结合导航完成 + 身份键变化决定是否提示。
  - 扩展消息协议：支持内容脚本上报、自动备份/提示动作的响应。
  - 存储结构：新增 STORAGE_KEYS 入口（如 BACKUPS、DOMAIN_RULES、PROMPT_PREFERENCES）。

- content script
  - 新增监听：form submit、常见登录按钮 click，debounce 后发送 runtime message（包含域名、tabId、时间）。

- popup/UI
  - 本域开关：自动备份、登录后提示。
  - 域规则配置面板：身份键列表、URL 关键词、策略、保留数。
  - 备份列表：展示最近快照（时间、摘要/uid），一键恢复或删除。
  - 提示气泡/对话：登录后提示保存，提供操作选项。

- 通用逻辑/工具
  - 摘要函数：对 cookies/localStorage/sessionStorage 生成稳定 hash/摘要（可用 JSON+哈希算法）。
  - 身份键匹配逻辑：先用域规则中的关键键列表；无规则时启发式匹配（键名含 uid/userid/user_id/account/email/member/session/sid/token/auth/jwt/sso/ticket/csrf 等，或长随机串且过期时间刷新）。核心键值变化才视为会话变更；若 token 变但 uid 不变，视为同账号续期；可从核心键提取 uid/email/account 作为快照元数据。
  - 变化检测：在触发点抓取数据后仅比较命中的 identityKeys 摘要；cookies.onChanged 可作为可选信号，仅针对命中键；短时间重复触发使用上次摘要/时间戳消抖。
  - 消抖与节流：对提示、备份触发做时间间隔控制。

- 文档
  - agent.md/README 中新增自动备份与登录提示功能说明、隐私说明和配置方法。

## 后续测试
- 覆盖：自动备份触发节流、提示消抖、域规则生效/禁用、快照去重、恢复功能。
- 手动验证：Chrome/Firefox 上常见登录流程；未配置域不弹提示；“本域不再提示”可恢复。 

## 工程优化
## 当前进展
- 内容脚本：收敛登录检测信号，移除 input 点击触发；保留表单 submit、登录按钮点击；新增疑似账号/密码输入的 Enter 触发，增加上下文收集。
- 内容脚本：输出 loaded/login form observed/loginAttempt 日志，便于调试。
- 构建：esbuild/webpack/build.mjs 已包含 content/index.ts，manifest 已配置 content_scripts。
- 工程优化：记录 wxt 作为潜在 Vite/HMR 方案，当前沿用 esbuild/webpack + 手写 manifest；短期可用 web-ext --watch 配合构建 watch，待自动备份/登录检测稳定后再评估迁移。
## 下一轮迭代计划（细化）
1) 数据/规则基线
   - 定义 STORAGE_KEYS（BACKUPS/DOMAIN_RULES/USER_DOMAIN_RULES/PROMPT_PREFERENCES 等）默认值与优先级（用户 > 远程 > 默认），沉淀 schema 草稿。
   - 梳理 snapshot 摘要字段（domain/url/timestamp/uid/token/标识 key 的 hash/摘要），约定 hash/截断算法与加盐规则。
   - 产出：schema 草稿 + 常量表（ts/说明文档）。
2) 规则加载与缓存
   - 远程 URL fetch + 缓存替换/回退流程（成功全量替换，失败使用上次缓存），支持用户自定义 URL/刷新/关闭。
   - snapshotLimit 裁剪/去重策略；导入/导出用户规则入口（JSON 文本 + 错误提示）。
   - 产出：加载流程图 + 错误提示清单 + 裁剪策略说明。
3) 自动备份服务
   - 调度：tabs.onUpdated(complete)+登录上报+alarms(5~15min)+手动触发；在 idle/visibilitychange 时暂停/恢复轮询。
   - 写入结构 backups[domain]=[{id,timestamp,summary,metadata,session}]；按域去重/保留 N 份（默认 3）；失败重试/回退逻辑。
   - 产出：状态机 + 节流/去重参数 + 失败回退方案。
4) 登录提醒链路
   - 内容脚本监听 form submit/登录按钮 click/回车，debounce 后通过 runtime message 上报 {event,tabId,time,url}；必要时附带登录表单位置/账号字段。
   - Background 校验登录成功（请求/DOM/存储变化）后弹窗，选项：新建/覆盖/稍后/60 分钟内不再提示；记录抑制窗口。
   - 产出：消息协议定义 + 关键时序草稿。
5) Popup/UI
   - 列表：摘要/时间/uid/标签；操作：恢复/删除/导出；过滤：URL 关键字/域名、自动 vs 手动；开关：自动保存、登录提醒。
   - 空态/错误态/加载态；用户规则导入入口；提示 snapshotLimit 已裁剪。
   - 产出：组件拆分清单 + 字段契约 + 低保真线稿。
6) 变更检测与安全
   - cookies/localStorage/sessionStorage 摘要算法（hash/Top-K 键值）；identityKeys 词表；token/uid 正则/词表；变更阈值与触发条件。
   - 频控：每域写入上限/最小间隔；同内容去重；后台告警/日志字段。
   - 产出：摘要/阈值表 + 频控规则说明。
7) 文档与验证
   - 更新 README/agent.md：自动备份、登录提醒、远程/自定义规则、安全说明。
   - 手测清单（Chrome/Firefox）：成功/失败登录、60 分钟抑制、备份保留/恢复、导入/导出、禁用自动保存。
   - 评估 wxt 替换现有 build 的迁移风险与路线（保持 manifest 写法兼容）。
## wxt 迁移要点（基于最新文档确认）
- 配置：使用 wxt.config.ts（defineConfig），可设置 outDir=dist 方便 web-ext；manifestVersion=MV3。
- Manifest：在 src/manifest.ts 用 defineManifest 声明权限/host_permissions/action/options/background/content_scripts，必要时 browser.chrome/firefox 差异化；commands/omnibox 同 manifest。
- 入口/目录：约定 src/background index.ts、src/content/index.ts（可多入口）、src/popup/main.ts[x]，共享类型放 src/shared；别名通过 config alias（默认 /@/ 指向 src）。
- 资源：public/ 直拷贝输出根；图标可放 public/icons 或 staticDir。
- 脚本：新增 wxt dev/build；保留 web-ext run/sign 指向 wxt 产物目录（outDir/{chrome-mv3,firefox-mv3}）。
- MV3 注意：background 为 service worker，确认 tabs/cookies/storage/scripting/activeTab/host_permissions 全写；如需持久逻辑用 alarms/offscreen。
- 验证：wxt dev --chrome/--firefox HMR 验证；wxt build 后 web-ext run --source-dir outDir/firefox-mv3，Chrome 直接加载解压包。
- 风险：若旧逻辑依赖 MV2 持久后台，需改造；多内容脚本需在 config/manifest 声明 entrypoints/matches/run_at。

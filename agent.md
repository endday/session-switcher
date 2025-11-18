# Session Switcher Agent 文档

## 项目概览
Session Switcher 是一款免费开源的浏览器扩展，用于在同一网站间快速保存、切换或清空登录会话。适合开发、测试、多账号场景。会话数据（cookies、localStorage、sessionStorage）全部存储于本地浏览器 storage。

## 获取发布版
- Chrome Web Store：<https://chromewebstore.google.com/detail/session-switcher/mgekglkbhkpphbnhkmlhlnehaplibleh>
- Firefox Add-ons：<https://addons.mozilla.org/en-US/firefox/addon/session-switcher>
- Edge：使用 Chrome 链接安装。

## 核心功能
- 保存当前站点会话（cookies + localStorage + sessionStorage）
- 一键切换到已保存会话并自动刷新当前标签页
- 清空会话，恢复“全新”状态
- 多站点独立管理，支持重命名、删除，记录最近使用

## 权限说明
- `storage`：存储会话列表与当前活跃会话映射
- `tabs`：获取当前标签页、刷新
- `cookies`：读写站点 cookies
- `activeTab` + `scripting`：向当前页注入脚本导出/恢复前端存储
- `host_permissions: <all_urls>`：匹配当前站点及其 cookie 域名

## 开发与构建
前置：需安装 Node.js（附 npm）。
- 安装依赖：`npm install`
- 开发调试：`npm run dev:firefox` 或 `npm run dev:chrome`
- 提示：如 Chrome 未在 PATH，设置 `CHROME_BIN` 指向 `chrome.exe`
- 构建产物：`npm run build:firefox` 或 `npm run build:chrome`
- 清理 dist：`npm run clean`
- 代码检查/格式：`npm run lint:check`、`npm run format:check`

## 手动安装（本地构建包）
- Chrome/Edge：在 `chrome://extensions/` 开启开发者模式 → “加载已解压的扩展程序” → 选择 `dist`。
- Firefox：`about:debugging` → “This Firefox” → “Load Temporary Add-on” → 选 `dist/manifest.json`。

## 目录速览
- `src/background`：消息处理、会话切换、cookie/storage 读写
- `src/popup`：弹窗 UI 与交互逻辑
- `src/shared`：类型、常量、工具
- `build`：构建与清理脚本

## 数据与隐私
- 数据保存在浏览器 `chrome.storage.local`（键：`sessions`、`activeSessions`），不上传服务器。
- 删除扩展或清理浏览器存储将移除相关数据。

## 反馈与许可证
- 问题/需求：<https://github.com/fanesz/session-switcher/issues>
- 许可证：MIT

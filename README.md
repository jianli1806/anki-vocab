# 墨词 AnkiVocab · AI 智能背单词 Web / PWA 应用

一款仿照 **Anki** 打造的现代化背单词应用，手机和电脑浏览器打开即可使用（支持添加到手机主屏幕作为独立 App），支持 **Google 账号多端实时同步**、**粘贴乱序文本自动去序号纠序**、**AI 批量生成音标/例句/中文翻译/同义词**、**浏览器语音朗读** 与 **经典 Anki SM-2 间隔重复算法**。

---

## 核心功能

- **Anki 经典 SM-2 复习算法**
  - 正面展示英文单词与浏览器发音按钮，点击查看释义、例句、翻译与 1-2 个同义词。
  - 底部 4 个评分按钮：**重来 (Again)** / **困难 (Hard)** / **良好 (Good)** / **简单 (Easy)**，实时显示下次复习间隔（如 `1分钟`、`6分钟`、`10分钟`、`1天`、`4天`）。
  - 完整支持学习步长、重学步长、熟练度系数 (Ease Factor)、每日新词/复习上限、快捷键（`空格`、`1-4`、`R`、`Ctrl+Z` 撤销）。
- **智能粘贴导入（自动去序号 & 纠正顺序）**
  - 自动去除 `1.`、`2、`、`(3)`、`④`、`-`、`•` 等各种编号符号。
  - 若粘贴文本序号乱序（如 `3, 1, 2`），自动按原序号恢复正确顺序。
  - 自动纠正中英文颠倒（如 `放弃 abandon`）、两行交替格式、表格 Tab 分隔以及单行多个带序号词条。
  - 对于极度凌乱的段落或 OCR 文本，可一键使用 **AI 强力解析**。
- **AI 批量生成学习内容**
  - 为每个单词自动生成：IPA 音标、词性、优化后的中文释义、地道英文例句、例句中文翻译、**1-2 个同义词**。
  - 同时兼容 **Google Gemini API** 和 **OpenAI / DeepSeek / 通义千问 / SiliconFlow** 等 OpenAI 兼容接口（支持服务端环境变量或网页「设置」中填入 Key）。
- **浏览器免费发音（Web Speech API）**
  - 无需第三方语音付费接口，支持美音 (`en-US`) / 英音 (`en-GB`) 切换、语速调节、自动朗读单词、点读例句和同义词。
- **Google 账号登录 & 手机/电脑多端同步**
  - 基于 Firebase Authentication + Cloud Firestore（开启离线持久化缓存），手机和电脑实时互通。
  - 未配置 Firebase 时自动运行在 **本地体验模式**，后续接入 Google 登录后支持一键将本地词库合并到云端。

---

## 快速本地启动

```bash
npm install
cp .env.example .env.local
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000) 即可体验（内置 5 个示例高频单词，开箱即用）。

---

## 配置 Google 登录与多端实时同步（Firebase）

1. 前往 [Firebase Console](https://console.firebase.google.com/) 新建一个免费项目。
2. 在左侧菜单开启 **Authentication（身份验证）** -> **Sign-in method** -> 启用 **Google** 登录。
3. 在左侧菜单开启 **Firestore Database** -> 创建数据库（选择离你较近的区域，以生产模式启动）。
4. 在 Firestore 的 **规则 (Rules)** 标签页中，将本项目的 [`firestore.rules`](./firestore.rules) 内容粘贴进去并发布：
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```
5. 前往 **项目设置 (Project Settings)** -> **您的应用** -> 添加 **Web 应用 (`</>`)**，将生成的 6 个配置填入 `.env.local`（或 Vercel 环境变量）：
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`
6. 部署到 Vercel 后，记得在 Firebase **Authentication -> Settings -> Authorized domains** 中添加你的 Vercel 域名（如 `your-app.vercel.app`），否则 Google 登录弹窗会提示域名未授权。

---

## 配置 AI 模型（二选一）

### 方式 A：服务端环境变量（推荐，部署到 Vercel 后手机/电脑免重复填 Key）

在 `.env.local` 或 Vercel 环境变量中配置其一：

- **使用 Google Gemini（免费额度充裕）：**
  ```env
  AI_PROVIDER=gemini
  GEMINI_API_KEY=你的Gemini_Key
  GEMINI_MODEL=gemini-flash-lite-latest
  ```
- **使用 OpenAI / DeepSeek / 通义千问等兼容接口：**
  ```env
  AI_PROVIDER=openai
  OPENAI_API_KEY=你的API_Key
  OPENAI_BASE_URL=https://api.deepseek.com/v1
  OPENAI_MODEL=deepseek-chat
  ```

### 方式 B：在网页「设置」页面直接填写

打开 App -> **设置** -> **AI 生成模型配置**，选择 Gemini 或 OpenAI/兼容接口（内置 OpenAI、DeepSeek、通义千问、SiliconFlow 预设），填入 Key 并点击「测试 AI 连接」即可。

---

## 一键部署到 Vercel & 手机安装

1. 将本项目推送到你的 GitHub 仓库。
2. 前往 [Vercel](https://vercel.com/) 导入该仓库，在 **Environment Variables** 中填入上述 `.env.local` 变量并点击 **Deploy**。
3. **手机安装为 App（PWA）：**
   - **iPhone (Safari)**：打开部署后的网址 -> 点击底部分享按钮 -> **添加到主屏幕**。
   - **Android (Chrome)**：打开网址 -> 点击右上角菜单 -> **安装应用 / 添加到主屏幕**。

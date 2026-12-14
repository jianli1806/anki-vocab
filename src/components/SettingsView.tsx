"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  LogOut,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
} from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import { speakEnglish } from "@/lib/speech";

const OPENAI_PRESETS = [
  { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  {
    label: "通义千问 Qwen",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
  },
  {
    label: "SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen2.5-7B-Instruct",
  },
];

export function SettingsView() {
  const {
    user,
    firebaseReady,
    syncStatus,
    syncError,
    signIn,
    signOut,
    settings,
    updateSettings,
    exportAllDataJson,
    importAllDataJson,
  } = useVocab();

  const [serverAI, setServerAI] = useState<{
    configured: boolean;
    provider: string | null;
    model: string | null;
  } | null>(null);

  const [showKey, setShowKey] = useState(false);
  const [testingAI, setTestingAI] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [speechDiag, setSpeechDiag] = useState<string | null>(null);

  const [stepsInput, setStepsInput] = useState(settings.learningSteps.join(", "));
  const [relearnInput, setRelearnInput] = useState(settings.relearningSteps.join(", "));

  useEffect(() => {
    setStepsInput(settings.learningSteps.join(", "));
    setRelearnInput(settings.relearningSteps.join(", "));
  }, [settings.learningSteps, settings.relearningSteps]);

  useEffect(() => {
    fetch("/api/ai/status")
      .then((r) => r.json())
      .then((data) => setServerAI(data))
      .catch(() => {});
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signIn();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Google 登录失败");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleTestAI = async () => {
    setTestingAI(true);
    setAiTestResult(null);
    try {
      const res = await fetch("/api/ai/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ word: "serendipity", meaning: "意外发现珍奇事物的运气" }],
          aiConfig: settings.ai,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "连接失败");
      const first = data.results?.[0];
      setAiTestResult({
        ok: true,
        msg: `连接成功！示例生成：${first?.phonetic || ""} · 同义词: ${(first?.synonyms || [])
          .map((s: { word: string }) => s.word)
          .join(", ")}`,
      });
    } catch (err: unknown) {
      setAiTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : "测试失败",
      });
    } finally {
      setTestingAI(false);
    }
  };

  const handleExport = () => {
    const json = exportAllDataJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `anki-vocab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg("已导出 JSON 备份文件");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importAllDataJson(text);
      setBackupMsg(`已导入 ${res.decksCount} 个词库、${res.cardsCount} 张卡片`);
    } catch {
      setBackupMsg("备份文件格式无效，请选择本应用导出的 JSON 文件");
    }
    e.target.value = "";
  };

  const commitLearningSteps = () => {
    const parsed = stepsInput
      .split(/[,，\s]+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => !Number.isNaN(n) && n > 0 && n <= 1440);
    if (parsed.length > 0) {
      updateSettings({ learningSteps: parsed });
    }
  };

  const commitRelearnSteps = () => {
    const parsed = relearnInput
      .split(/[,，\s]+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => !Number.isNaN(n) && n > 0 && n <= 1440);
    if (parsed.length > 0) {
      updateSettings({ relearningSteps: parsed });
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-8">
      <h2 className="text-xl font-bold">设置与多端同步</h2>

      {/* 1. Google Login & Cloud Sync */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {user ? (
              <Cloud className="w-5 h-5 text-emerald-500" />
            ) : (
              <CloudOff className="w-5 h-5 text-slate-400" />
            )}
            <h3 className="font-semibold text-base">Google 账号 · 手机电脑实时同步</h3>
          </div>
          <span
            className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
              syncStatus === "synced"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                : syncStatus === "syncing"
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                  : syncStatus === "error"
                    ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
            }`}
          >
            {syncStatus === "synced"
              ? "云端已同步"
              : syncStatus === "syncing"
                ? "同步中..."
                : syncStatus === "error"
                  ? "同步异常"
                  : "本地模式"}
          </span>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl">
            <div className="flex items-center gap-3 min-w-0">
              {user.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoURL}
                  alt={user.displayName || "User"}
                  className="w-10 h-10 rounded-full border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold">
                  {(user.displayName || user.email || "U")[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{user.displayName || "Google 用户"}</p>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOut()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              退出登录
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              登录后，你的所有词库、背诵进度（SM-2 复习时间）和统计会自动通过 Firebase Firestore 在手机和电脑浏览器间实时同步，并支持离线缓存。
            </p>
            {firebaseReady ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 disabled:opacity-50"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                使用 Google 账号登录
              </button>
            ) : (
              <div className="text-xs bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 rounded-xl p-3.5 space-y-1.5">
                <p className="font-semibold">当前运行在「本地模式」</p>
                <p>
                  如需开启 Google 登录与多端云同步，请在项目根目录配置{" "}
                  <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60">
                    .env.local
                  </code>{" "}
                  中的{" "}
                  <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60">
                    NEXT_PUBLIC_FIREBASE_*
                  </code>{" "}
                  环境变量（详见 README.md 一步步图文指南）。
                </p>
              </div>
            )}
          </div>
        )}

        {(authError || syncError) && (
          <p className="text-xs text-rose-500">{authError || syncError}</p>
        )}
      </section>

      {/* 2. AI Model Settings */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-500" />
            <h3 className="font-semibold text-base">AI 生成模型配置</h3>
          </div>
          {serverAI?.configured && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
              服务端已配 {serverAI.provider}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["server-default", "服务端默认"],
              ["gemini", "Google Gemini"],
              ["openai", "OpenAI / 兼容"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() =>
                updateSettings({
                  ai: {
                    ...settings.ai,
                    provider: value,
                    model:
                      value === "gemini"
                        ? settings.ai.model || "gemini-flash-lite-latest"
                        : value === "openai"
                          ? settings.ai.model || "gpt-4o-mini"
                          : settings.ai.model,
                    baseUrl:
                      value === "openai"
                        ? settings.ai.baseUrl || "https://api.openai.com/v1"
                        : settings.ai.baseUrl,
                  },
                })
              }
              className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-xl border transition ${
                settings.ai.provider === value
                  ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300"
                  : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {settings.ai.provider === "server-default" ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {serverAI?.configured
              ? `当前将使用服务端环境变量配置的 ${serverAI.provider} (${serverAI.model})，无需在前端填写 API Key。`
              : "服务端暂未配置 GEMINI_API_KEY 或 OPENAI_API_KEY。你可以直接在上方切换「Google Gemini」或「OpenAI / 兼容」填入自己的 Key，或在 .env.local / Vercel 环境变量中配置。"}
          </p>
        ) : (
          <div className="space-y-3">
            {settings.ai.provider === "openai" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-400 mr-1">快捷预设:</span>
                {OPENAI_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      updateSettings({
                        ai: { ...settings.ai, baseUrl: p.baseUrl, model: p.model },
                      })
                    }
                    className="px-2.5 py-1 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-600 dark:text-slate-300"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">API Key</label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={settings.ai.apiKey || ""}
                  onChange={(e) =>
                    updateSettings({ ai: { ...settings.ai, apiKey: e.target.value } })
                  }
                  placeholder={
                    settings.ai.provider === "gemini" ? "AQ.... 或 AIzaSy..." : "sk-..."
                  }
                  className="w-full pr-10 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {settings.ai.provider === "openai" && (
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  API Base URL
                </label>
                <input
                  value={settings.ai.baseUrl || ""}
                  onChange={(e) =>
                    updateSettings({ ai: { ...settings.ai, baseUrl: e.target.value } })
                  }
                  placeholder="https://api.openai.com/v1"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">模型名称</label>
              <input
                value={settings.ai.model || ""}
                onChange={(e) =>
                  updateSettings({ ai: { ...settings.ai, model: e.target.value } })
                }
                placeholder={
                  settings.ai.provider === "gemini" ? "gemini-flash-lite-latest" : "gpt-4o-mini"
                }
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleTestAI}
            disabled={testingAI}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 disabled:opacity-50"
          >
            {testingAI ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            测试 AI 连接
          </button>
          {aiTestResult && (
            <span
              className={`text-xs ${aiTestResult.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}
            >
              {aiTestResult.msg}
            </span>
          )}
        </div>
      </section>

      {/* 3. Browser TTS Audio Settings */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-indigo-500" />
            <h3 className="font-semibold text-base">浏览器发音设置</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setSpeechDiag("正在加载音频...");
              speakEnglish("Resilient learners build lasting habits.", {
                accent: settings.accent,
                rate: settings.speechRate,
                engine: settings.speechEngine,
                onStart: () => setSpeechDiag("正在播放（若仍无声，请检查手机静音键或媒体音量）"),
                onEnd: () => setSpeechDiag((curr) => (curr?.startsWith("失败") ? curr : "播放完成")),
                onError: (reason) => setSpeechDiag(`失败：${reason}`),
              });
            }}
            className="px-3 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            试听朗读
          </button>
        </div>

        {speechDiag && (
          <p className="text-xs px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
            发音状态：{speechDiag}
          </p>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1.5">发音引擎</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["auto", "智能模式 (推荐)"],
                ["online", "在线真人发音"],
                ["browser", "浏览器内置 TTS"],
              ] as const
            ).map(([eng, label]) => (
              <button
                key={eng}
                type="button"
                onClick={() => updateSettings({ speechEngine: eng })}
                className={`py-2 px-1 text-xs font-medium rounded-xl border ${
                  (settings.speechEngine || "auto") === eng
                    ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-300"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            智能模式默认通过同源 /api/tts 同步播放真人发音（兼容 iOS/Android Chrome），断网时自动切回浏览器 TTS。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">口音偏好</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["en-US", "美式 (en-US)"],
                  ["en-GB", "英式 (en-GB)"],
                ] as const
              ).map(([acc, label]) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => updateSettings({ accent: acc })}
                  className={`py-2 text-xs font-medium rounded-xl border ${
                    settings.accent === acc
                      ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-300"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">
              语速 ({settings.speechRate.toFixed(2)}x)
            </label>
            <input
              type="range"
              min="0.7"
              max="1.2"
              step="0.05"
              value={settings.speechRate}
              onChange={(e) => updateSettings({ speechRate: parseFloat(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm">切换卡片时自动朗读单词</span>
            <input
              type="checkbox"
              checked={settings.autoPlayAudio}
              onChange={(e) => updateSettings({ autoPlayAudio: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm">卡片正面显示音标</span>
            <input
              type="checkbox"
              checked={settings.showPhoneticOnFront}
              onChange={(e) => updateSettings({ showPhoneticOnFront: e.target.checked })}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
        </div>
      </section>

      {/* 4. Anki SM-2 Algorithm Parameters */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="w-5 h-5 text-indigo-500" />
          <h3 className="font-semibold text-base">Anki SM-2 复习算法参数</h3>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">每日新词上限</label>
            <input
              type="number"
              min={1}
              max={500}
              value={settings.newCardsPerDay}
              onChange={(e) =>
                updateSettings({ newCardsPerDay: Math.max(1, parseInt(e.target.value, 10) || 20) })
              }
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">每日复习上限</label>
            <input
              type="number"
              min={10}
              max={2000}
              value={settings.maxReviewsPerDay}
              onChange={(e) =>
                updateSettings({
                  maxReviewsPerDay: Math.max(10, parseInt(e.target.value, 10) || 200),
                })
              }
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              学习步长（分钟，逗号分隔）
            </label>
            <input
              value={stepsInput}
              onChange={(e) => setStepsInput(e.target.value)}
              onBlur={commitLearningSteps}
              placeholder="1, 10"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              重学步长（分钟）
            </label>
            <input
              value={relearnInput}
              onChange={(e) => setRelearnInput(e.target.value)}
              onBlur={commitRelearnSteps}
              placeholder="10"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              毕业间隔（天，「良好」）
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={settings.graduatingInterval}
              onChange={(e) =>
                updateSettings({
                  graduatingInterval: Math.max(1, parseInt(e.target.value, 10) || 1),
                })
              }
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              简单间隔（天，「简单」）
            </label>
            <input
              type="number"
              min={2}
              max={60}
              value={settings.easyInterval}
              onChange={(e) =>
                updateSettings({ easyInterval: Math.max(2, parseInt(e.target.value, 10) || 4) })
              }
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
        </div>
      </section>

      {/* 5. Theme & Backup */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <h3 className="font-semibold text-base">外观与数据备份</h3>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["light", "浅色模式"],
              ["dark", "深色模式"],
              ["system", "跟随系统"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => updateSettings({ theme: val })}
              className={`py-2 text-xs sm:text-sm font-medium rounded-xl border ${
                settings.theme === val
                  ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-300"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            导出 JSON 备份
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            导入 JSON 备份
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>
        </div>

        {backupMsg && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {backupMsg}
          </p>
        )}
      </section>
    </div>
  );
}

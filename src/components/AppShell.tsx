"use client";

import React, { useState } from "react";
import {
  BookOpen,
  Cloud,
  CloudOff,
  Layers,
  LogIn,
  PlusCircle,
  Settings,
  Sparkles,
} from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import { StudyView } from "@/components/StudyView";
import { ImportView } from "@/components/ImportView";
import { LibraryView } from "@/components/LibraryView";
import { SettingsView } from "@/components/SettingsView";

type TabId = "study" | "import" | "library" | "settings";

export function AppShell() {
  const {
    user,
    firebaseReady,
    syncStatus,
    signIn,
    setActiveDeckId,
    hasLocalMigrationCandidate,
    migrateLocalToCloud,
    dismissMigrationPrompt,
  } = useVocab();

  const [activeTab, setActiveTab] = useState<TabId>("study");
  const [migrating, setMigrating] = useState(false);

  const navItems: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "study", label: "背词", icon: Layers },
    { id: "import", label: "导入", icon: PlusCircle },
    { id: "library", label: "词库", icon: BookOpen },
    { id: "settings", label: "设置", icon: Settings },
  ];

  const handleMigrate = async () => {
    setMigrating(true);
    try {
      await migrateLocalToCloud();
    } finally {
      setMigrating(false);
    }
  };

  const isStudyTab = activeTab === "study";

  return (
    <div
      className={`flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 ${
        isStudyTab ? "h-[100dvh] overflow-hidden md:h-auto md:min-h-screen md:overflow-visible" : "min-h-[100dvh]"
      }`}
    >
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 px-4 py-6">
        <div className="flex items-center gap-2.5 px-2 mb-8">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center font-extrabold text-lg shadow-sm">
            A
          </div>
          <div>
            <div className="font-bold text-base leading-tight">墨词 Anki</div>
            <div className="text-[11px] text-slate-400">AI 智能背单词</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Account & Sync Pill */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          {user ? (
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
            >
              {user.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoURL}
                  alt="avatar"
                  className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {(user.displayName || "G")[0]}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{user.displayName || "Google 账号"}</p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <Cloud className="w-3 h-3" />
                  {syncStatus === "synced" ? "多端已同步" : "同步中..."}
                </p>
              </div>
            </button>
          ) : firebaseReady ? (
            <button
              type="button"
              onClick={() => signIn().catch(() => setActiveTab("settings"))}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              Google 账号登录同步
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-xs hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <CloudOff className="w-3.5 h-3.5" />
              本地模式 · 去配置云同步
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 shrink-0 safe-top bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200/70 dark:border-slate-800 px-3.5 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center font-extrabold text-sm">
            A
          </div>
          <span className="font-bold text-sm">墨词 Anki</span>
        </div>

        <div className="flex items-center gap-2">
          {user ? (
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
            >
              <Cloud className="w-3.5 h-3.5" />
              {syncStatus === "synced" ? "已同步" : "同步中"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                firebaseReady ? signIn().catch(() => setActiveTab("settings")) : setActiveTab("settings")
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium"
            >
              {firebaseReady ? (
                <>
                  <LogIn className="w-3 h-3" />
                  Google 登录
                </>
              ) : (
                <>
                  <CloudOff className="w-3 h-3" />
                  本地模式
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={`flex-1 md:pl-60 ${
          isStudyTab
            ? "min-h-0 flex flex-col pb-[calc(58px+env(safe-area-inset-bottom))] md:pb-8 overflow-hidden md:overflow-visible"
            : "pb-20 md:pb-8"
        }`}
      >
        <div
          className={
            isStudyTab
              ? "flex-1 min-h-0 flex flex-col px-3 py-2 sm:px-6 sm:py-5"
              : "px-3.5 py-3.5 sm:px-6 sm:py-6"
          }
        >
          {/* Local -> Cloud Migration Banner */}
          {hasLocalMigrationCandidate && (
            <div className="max-w-3xl mx-auto mb-4 p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm">
              <div className="flex items-center gap-2 text-indigo-800 dark:text-indigo-200">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>检测到此设备本地有未上传的单词，是否合并同步到你的 Google 账号？</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={dismissMigrationPrompt}
                  className="px-2.5 py-1 rounded-lg text-slate-500 hover:bg-white/60 dark:hover:bg-slate-800"
                >
                  忽略
                </button>
                <button
                  type="button"
                  onClick={handleMigrate}
                  disabled={migrating}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {migrating ? "上传中..." : "合并到云端"}
                </button>
              </div>
            </div>
          )}

          {activeTab === "study" && (
            <StudyView
              onNavigateImport={() => setActiveTab("import")}
              onNavigateLibrary={() => setActiveTab("library")}
            />
          )}

          {activeTab === "import" && (
            <ImportView onImportComplete={() => setActiveTab("study")} />
          )}

          {activeTab === "library" && (
            <LibraryView
              onStartStudyDeck={(deckId) => {
                setActiveDeckId(deckId);
                setActiveTab("study");
              }}
            />
          )}

          {activeTab === "settings" && <SettingsView />}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200/80 dark:border-slate-800 safe-bottom">
        <div className="grid grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 gap-0.5 text-[11px] font-medium transition ${
                  active
                    ? "text-indigo-600 dark:text-indigo-400"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? "stroke-[2.3]" : ""}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

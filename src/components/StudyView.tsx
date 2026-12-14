"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  Eye,
  Flame,
  Loader2,
  PlusCircle,
  RotateCcw,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import { buildStudyQueue, extractSM2Config, getLocalDateKey, previewAllRatings } from "@/lib/sm2";
import { isSpeechSupported, speakEnglish, stopSpeaking } from "@/lib/speech";
import { EnrichedWordPayload, Rating, VocabCard } from "@/types/vocab";
import { CardEditModal } from "@/components/CardEditModal";

interface StudyViewProps {
  onNavigateImport: () => void;
  onNavigateLibrary: () => void;
}

const STATE_BADGE: Record<VocabCard["state"], { label: string; className: string }> = {
  new: {
    label: "新词",
    className: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  },
  learning: {
    label: "学习中",
    className: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  },
  relearning: {
    label: "重学",
    className: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  },
  review: {
    label: "复习",
    className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
};

function highlightWordInSentence(sentence: string, word: string): React.ReactNode {
  if (!sentence || !word) return sentence;
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return sentence;
  try {
    const regex = new RegExp(`(${escaped}[a-z]*)`, "gi");
    const parts = sentence.split(regex);
    return parts.map((part, i) =>
      i % 2 === 1 ? (
        <span
          key={i}
          className="font-semibold text-indigo-600 dark:text-indigo-400 underline decoration-indigo-300/70 underline-offset-4"
        >
          {part}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  } catch {
    return sentence;
  }
}

export function StudyView({ onNavigateImport, onNavigateLibrary }: StudyViewProps) {
  const {
    decks,
    cards,
    stats,
    settings,
    activeDeckId,
    setActiveDeckId,
    reviewCard,
    updateCard,
    updateSettings,
  } = useVocab();

  const [revealed, setRevealed] = useState(false);
  const [speakingTarget, setSpeakingTarget] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<VocabCard | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<VocabCard | null>(null);
  const [enrichingSingle, setEnrichingSingle] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [speechAvailable, setSpeechAvailable] = useState(true);

  const lastAutoSpokenCardId = useRef<string | null>(null);
  const hasUserInteracted = useRef<boolean>(false);

  useEffect(() => {
    setSpeechAvailable(isSpeechSupported());
    const markInteracted = () => {
      hasUserInteracted.current = true;
    };
    window.addEventListener("pointerdown", markInteracted, { once: true });
    window.addEventListener("keydown", markInteracted, { once: true });
    // Tick every 30s so due learning cards refresh smoothly
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => {
      window.removeEventListener("pointerdown", markInteracted);
      window.removeEventListener("keydown", markInteracted);
      clearInterval(timer);
      stopSpeaking();
    };
  }, []);

  const todayKey = getLocalDateKey(nowTick);
  const todayStats = stats[todayKey] ?? {
    dateKey: todayKey,
    newStudied: 0,
    reviewed: 0,
    againCount: 0,
    hardCount: 0,
    goodCount: 0,
    easyCount: 0,
  };

  const filteredCards = useMemo(() => {
    if (activeDeckId === "all") return cards;
    return cards.filter((c) => c.deckId === activeDeckId);
  }, [cards, activeDeckId]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? null,
    [decks, activeDeckId]
  );

  const queue = useMemo(
    () =>
      buildStudyQueue(filteredCards, {
        now: nowTick,
        newCardsPerDay: activeDeck?.newCardsPerDay ?? settings.newCardsPerDay,
        maxReviewsPerDay: activeDeck?.maxReviewsPerDay ?? settings.maxReviewsPerDay,
        newStudiedToday: todayStats.newStudied,
        reviewedToday: todayStats.reviewed,
      }),
    [
      filteredCards,
      nowTick,
      activeDeck?.newCardsPerDay,
      activeDeck?.maxReviewsPerDay,
      settings.newCardsPerDay,
      settings.maxReviewsPerDay,
      todayStats.newStudied,
      todayStats.reviewed,
    ]
  );

  const currentCard = queue.nextCard;
  const sm2Config = useMemo(() => extractSM2Config(settings), [settings]);

  const ratingPreviews = useMemo(() => {
    if (!currentCard) return null;
    return previewAllRatings(currentCard, nowTick, sm2Config);
  }, [currentCard, nowTick, sm2Config]);

  const deckNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of decks) map.set(d.id, d.name);
    return map;
  }, [decks]);

  const handleSpeak = useCallback(
    (text: string, targetId: string) => {
      if (!text.trim()) return;
      hasUserInteracted.current = true;
      speakEnglish(text, {
        accent: settings.accent,
        rate: settings.speechRate,
        engine: settings.speechEngine,
        onStart: () => setSpeakingTarget(targetId),
        onEnd: () => setSpeakingTarget((curr) => (curr === targetId ? null : curr)),
      });
    },
    [settings.accent, settings.speechRate, settings.speechEngine]
  );

  // Auto-play pronunciation when switching to a new card (only after first user gesture on mobile)
  useEffect(() => {
    if (!currentCard) return;
    if (lastAutoSpokenCardId.current !== currentCard.id) {
      lastAutoSpokenCardId.current = currentCard.id;
      setRevealed(false);
      setEnrichError(null);
      if (settings.autoPlayAudio && speechAvailable && hasUserInteracted.current) {
        handleSpeak(currentCard.word, "word");
      }
    }
  }, [currentCard, settings.autoPlayAudio, speechAvailable, handleSpeak]);

  const handleRate = useCallback(
    async (rating: Rating) => {
      if (!currentCard) return;
      stopSpeaking();
      setUndoSnapshot(currentCard);
      setRevealed(false);
      lastAutoSpokenCardId.current = null;
      await reviewCard(currentCard.id, rating);
      setNowTick(Date.now());
    },
    [currentCard, reviewCard]
  );

  const handleUndo = useCallback(async () => {
    if (!undoSnapshot) return;
    await updateCard(undoSnapshot.id, {
      state: undoSnapshot.state,
      stepIndex: undoSnapshot.stepIndex,
      easeFactor: undoSnapshot.easeFactor,
      interval: undoSnapshot.interval,
      dueAt: undoSnapshot.dueAt,
      reps: undoSnapshot.reps,
      lapses: undoSnapshot.lapses,
      lastReviewedAt: undoSnapshot.lastReviewedAt,
    });
    setUndoSnapshot(null);
    setRevealed(false);
    lastAutoSpokenCardId.current = null;
    setNowTick(Date.now());
  }, [undoSnapshot, updateCard]);

  const handleEnrichCurrentCard = async () => {
    if (!currentCard) return;
    setEnrichingSingle(true);
    setEnrichError(null);
    try {
      const res = await fetch("/api/ai/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              word: currentCard.word,
              meaning: currentCard.meaning,
              phonetic: currentCard.phonetic,
            },
          ],
          aiConfig: settings.ai,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI 生成失败");
      const result: EnrichedWordPayload | undefined = data.results?.[0];
      if (result) {
        await updateCard(currentCard.id, {
          phonetic: result.phonetic || currentCard.phonetic,
          partOfSpeech: result.partOfSpeech || currentCard.partOfSpeech,
          meaning: result.meaning || currentCard.meaning,
          example: result.example || currentCard.example,
          exampleTranslation: result.exampleTranslation || currentCard.exampleTranslation,
          synonyms: result.synonyms?.length ? result.synonyms : currentCard.synonyms,
        });
      }
    } catch (err: unknown) {
      setEnrichError(err instanceof Error ? err.message : "AI 生成失败");
    } finally {
      setEnrichingSingle(false);
    }
  };

  // Keyboard shortcuts for desktop users (Space / Enter to reveal, 1-4 to rate, R to replay)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingCard) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!currentCard) return;

      if (e.code === "Space" || e.key === "Enter") {
        if (!revealed) {
          e.preventDefault();
          setRevealed(true);
        }
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleSpeak(currentCard.word, "word");
      } else if (revealed && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as Rating);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && undoSnapshot) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentCard, revealed, editingCard, undoSnapshot, handleRate, handleSpeak, handleUndo]);

  const totalActionsToday =
    todayStats.againCount + todayStats.hardCount + todayStats.goodCount + todayStats.easyCount;

  const ratingButtons: Array<{
    rating: Rating;
    label: string;
    keyHint: string;
    colorClass: string;
  }> = [
    {
      rating: 1,
      label: "重来",
      keyHint: "1",
      colorClass:
        "bg-rose-50 hover:bg-rose-100 active:scale-[0.97] text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:hover:bg-rose-950/80 dark:text-rose-300 dark:border-rose-800/70",
    },
    {
      rating: 2,
      label: "困难",
      keyHint: "2",
      colorClass:
        "bg-amber-50 hover:bg-amber-100 active:scale-[0.97] text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:hover:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/70",
    },
    {
      rating: 3,
      label: "良好",
      keyHint: "3",
      colorClass:
        "bg-emerald-50 hover:bg-emerald-100 active:scale-[0.97] text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:hover:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800/70",
    },
    {
      rating: 4,
      label: "简单",
      keyHint: "4",
      colorClass:
        "bg-indigo-50 hover:bg-indigo-100 active:scale-[0.97] text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:hover:bg-indigo-950/80 dark:text-indigo-300 dark:border-indigo-800/70",
    },
  ];

  return (
    <div className="w-full max-w-2xl mx-auto flex-1 min-h-0 flex flex-col md:min-h-[calc(100vh-5rem)]">
      {/* Top Deck Selector & Anki Queue Counters */}
      <div className="shrink-0 flex items-center justify-between gap-2 mb-2 sm:mb-4">
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            value={activeDeckId}
            onChange={(e) => {
              setActiveDeckId(e.target.value);
              setRevealed(false);
              lastAutoSpokenCardId.current = null;
            }}
            className="px-2.5 py-1 sm:px-3 sm:py-1.5 text-xs sm:text-sm font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-[160px] sm:max-w-[220px] truncate"
          >
            <option value="all">全部词库 ({cards.length})</option>
            {decks.map((deck) => (
              <option key={deck.id} value={deck.id}>
                {deck.name}
              </option>
            ))}
          </select>

          {undoSnapshot && (
            <button
              type="button"
              onClick={handleUndo}
              title="撤销上一次评分 (Ctrl+Z)"
              className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              撤销
            </button>
          )}
        </div>

        {/* Classic Anki 3-color due counters */}
        <div className="shrink-0 flex items-center gap-2 sm:gap-3 text-xs font-semibold bg-white dark:bg-slate-900 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-sky-600 dark:text-sky-400" title="今日待学新词">
            新 {queue.counts.newCount}
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="text-amber-600 dark:text-amber-400" title="学习中 / 重学">
            学 {queue.counts.learningCount}
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="text-emerald-600 dark:text-emerald-400" title="今日待复习">
            复 {queue.counts.reviewCount}
          </span>
        </div>
      </div>

      {/* Main Flashcard Area */}
      {!currentCard ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-card p-8 my-2">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="text-xl font-bold mb-2">
            {filteredCards.length === 0 ? "词库还是空的" : "今日背词任务已全部完成！"}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mb-6">
            {filteredCards.length === 0
              ? "直接复制一段包含单词和中文释义的文字，自动去序号并由 AI 生成例句和同义词。"
              : `今天已完成 ${totalActionsToday} 次记忆强化（新学 ${todayStats.newStudied} 个，复习 ${todayStats.reviewed} 个），Anki 算法已帮你安排好下次最佳复习时间。`}
          </p>

          {totalActionsToday > 0 && (
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-medium mb-6">
              <Flame className="w-4 h-4" />
              今日已坚持学习 {totalActionsToday} 次
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNavigateImport}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-sm transition"
            >
              <PlusCircle className="w-4 h-4" />
              导入新单词
            </button>
            {filteredCards.length > 0 && (
              <button
                type="button"
                onClick={onNavigateLibrary}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                查看词库
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Card Surface (scrolls internally only if content overflows; bottom rating buttons stay fixed in view) */}
          <div className="flex-1 min-h-0 bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-card p-4 sm:p-7 flex flex-col relative overflow-hidden">
            {/* Card Header Metadata */}
            <div className="shrink-0 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded-full font-medium shrink-0 ${STATE_BADGE[currentCard.state].className}`}
                >
                  {STATE_BADGE[currentCard.state].label}
                </span>
                <span className="text-slate-400 dark:text-slate-500 truncate">
                  {deckNameMap.get(currentCard.deckId) || "默认词库"}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Accent quick toggle */}
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      accent: settings.accent === "en-US" ? "en-GB" : "en-US",
                    })
                  }
                  className="px-2 py-0.5 sm:py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium"
                  title="切换美式/英式发音"
                >
                  {settings.accent === "en-US" ? "美音" : "英音"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCard(currentCard)}
                  className="p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="编辑此卡片"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Front Section: compacts smoothly when revealed so mobile never needs to scroll */}
            <div
              onClick={() => {
                if (!revealed) setRevealed(true);
              }}
              className={`shrink-0 text-center transition-all ${
                revealed
                  ? "pt-2 pb-2.5 sm:py-4"
                  : "my-auto py-6 sm:py-10 cursor-pointer select-none"
              }`}
            >
              <h1
                className={`font-bold tracking-tight text-slate-900 dark:text-white break-words transition-all ${
                  revealed ? "text-2xl sm:text-4xl" : "text-3xl sm:text-5xl"
                }`}
              >
                {currentCard.word}
              </h1>

              {revealed ? (
                <div className="mt-1.5 flex items-center justify-center flex-wrap gap-2">
                  {currentCard.phonetic && (
                    <span className="text-xs sm:text-base text-slate-500 dark:text-slate-400 font-mono">
                      {currentCard.phonetic}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSpeak(currentCard.word, "word");
                    }}
                    disabled={!speechAvailable}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition ${
                      speakingTarget === "word"
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                    } disabled:opacity-40`}
                  >
                    <Volume2 className={`w-3.5 h-3.5 ${speakingTarget === "word" ? "animate-pulse" : ""}`} />
                    {speakingTarget === "word" ? "朗读中" : "发音"}
                  </button>
                </div>
              ) : (
                <>
                  {settings.showPhoneticOnFront && currentCard.phonetic && (
                    <p className="mt-2 text-sm sm:text-lg text-slate-500 dark:text-slate-400 font-mono">
                      {currentCard.phonetic}
                    </p>
                  )}

                  <div className="mt-4 sm:mt-5 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSpeak(currentCard.word, "word");
                      }}
                      disabled={!speechAvailable}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition ${
                        speakingTarget === "word"
                          ? "bg-indigo-600 text-white shadow-md scale-105"
                          : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                      } disabled:opacity-40`}
                    >
                      <Volume2 className={`w-4 h-4 ${speakingTarget === "word" ? "animate-pulse" : ""}`} />
                      {speakingTarget === "word" ? "朗读中..." : "朗读发音"}
                    </button>
                  </div>

                  <p className="mt-6 sm:mt-8 text-xs text-slate-400 dark:text-slate-500">
                    点击卡片或下方按钮查看释义、例句与同义词
                  </p>
                </>
              )}
            </div>

            {/* Back Section (Revealed) - scrolls internally if extra long */}
            {revealed && (
              <div className="animate-reveal flex-1 min-h-0 overflow-y-auto border-t border-slate-100 dark:border-slate-800 pt-2.5 sm:pt-4 space-y-2.5 sm:space-y-3.5 pr-0.5">
                {/* Chinese Meaning */}
                <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl sm:rounded-2xl px-3 py-2 sm:px-4 sm:py-3">
                  <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-0.5">
                    中文释义
                  </div>
                  <div className="text-sm sm:text-base font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                    {currentCard.partOfSpeech &&
                      !currentCard.meaning.startsWith(currentCard.partOfSpeech) && (
                        <span className="inline-block mr-1.5 px-1.5 py-0.5 text-[11px] font-mono rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                          {currentCard.partOfSpeech}
                        </span>
                      )}
                    {currentCard.meaning || "（暂无释义，可点击下方 AI 生成）"}
                  </div>
                </div>

                {/* Example Sentence + Translation */}
                {currentCard.example ? (
                  <div className="bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100/80 dark:border-indigo-900/40 rounded-xl sm:rounded-2xl px-3 py-2 sm:px-4 sm:py-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                        例句
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSpeak(currentCard.example!, "example")}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition ${
                          speakingTarget === "example"
                            ? "bg-indigo-600 text-white"
                            : "text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                        }`}
                      >
                        <Volume2 className="w-3 h-3" />
                        读例句
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                      {highlightWordInSentence(currentCard.example, currentCard.word)}
                    </p>
                    {currentCard.exampleTranslation && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {currentCard.exampleTranslation}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3 text-center">
                    {enrichError && (
                      <p className="text-xs text-rose-500 mb-1.5">{enrichError}</p>
                    )}
                    <button
                      type="button"
                      onClick={handleEnrichCurrentCard}
                      disabled={enrichingSingle}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-xs font-medium disabled:opacity-50"
                    >
                      {enrichingSingle ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {enrichingSingle ? "AI 正在生成..." : "AI 生成音标、例句与同义词"}
                    </button>
                  </div>
                )}

                {/* Synonyms (1-2) */}
                {currentCard.synonyms && currentCard.synonyms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mr-0.5">
                      同义词:
                    </span>
                    {currentCard.synonyms.slice(0, 2).map((syn, idx) => (
                      <button
                        key={`${syn.word}-${idx}`}
                        type="button"
                        onClick={() => handleSpeak(syn.word, `syn-${idx}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
                        title="点击朗读同义词"
                      >
                        <Volume2 className="w-3 h-3 text-indigo-500" />
                        <span className="font-semibold">{syn.word}</span>
                        {syn.meaning && (
                          <span className="text-slate-500 dark:text-slate-400">
                            {syn.meaning}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {currentCard.note && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-1.5 rounded-xl">
                    笔记：{currentCard.note}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Bottom Controls: pinned directly above bottom tab bar, zero page scrolling required */}
          <div className="shrink-0 mt-2.5 sm:mt-4">
            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="w-full py-3.5 sm:py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white font-semibold text-sm sm:text-base shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 transition"
              >
                <Eye className="w-4 h-4 sm:w-5 sm:h-5" />
                显示答案
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
                {ratingButtons.map((btn) => (
                  <button
                    key={btn.rating}
                    type="button"
                    onClick={() => handleRate(btn.rating)}
                    className={`flex flex-col items-center justify-center py-2.5 sm:py-3.5 px-1 rounded-xl sm:rounded-2xl border font-semibold transition ${btn.colorClass}`}
                  >
                    <span className="text-sm sm:text-base leading-tight">{btn.label}</span>
                    <span className="text-[11px] sm:text-xs opacity-80 mt-0.5 font-normal">
                      {ratingPreviews?.[btn.rating].label}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <p className="hidden md:block text-center text-[11px] text-slate-400 dark:text-slate-500 mt-2.5">
              快捷键：空格 显示答案 · R 朗读 · 1重来 2困难 3良好 4简单 · Ctrl+Z 撤销
            </p>
          </div>
        </div>
      )}

      {editingCard && <CardEditModal card={editingCard} onClose={() => setEditingCard(null)} />}
    </div>
  );
}

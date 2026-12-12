"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  Edit3,
  FolderPlus,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import { buildStudyQueue, formatIntervalLabel } from "@/lib/sm2";
import { speakEnglish } from "@/lib/speech";
import { EnrichedWordPayload, VocabCard } from "@/types/vocab";
import { CardEditModal } from "@/components/CardEditModal";

interface LibraryViewProps {
  onStartStudyDeck: (deckId: string | "all") => void;
}

type CardFilter = "all" | "new" | "learning" | "review" | "missing_ai";

export function LibraryView({ onStartStudyDeck }: LibraryViewProps) {
  const {
    decks,
    cards,
    settings,
    createDeck,
    deleteDeck,
    updateCard,
    deleteCard,
    resetCardProgress,
  } = useVocab();

  const [selectedDeck, setSelectedDeck] = useState<string | "all">("all");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CardFilter>("all");
  const [newDeckName, setNewDeckName] = useState("");
  const [showNewDeckInput, setShowNewDeckInput] = useState(false);
  const [editingCard, setEditingCard] = useState<VocabCard | null>(null);

  const [batchEnriching, setBatchEnriching] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

  const deckStats = useMemo(() => {
    const now = Date.now();
    const map = new Map<
      string,
      { total: number; newCount: number; learningCount: number; reviewCount: number }
    >();
    for (const d of decks) {
      const deckCards = cards.filter((c) => c.deckId === d.id);
      const q = buildStudyQueue(deckCards, {
        now,
        newCardsPerDay: d.newCardsPerDay,
        maxReviewsPerDay: d.maxReviewsPerDay,
      });
      map.set(d.id, {
        total: deckCards.length,
        newCount: q.counts.newCount,
        learningCount: q.counts.learningCount,
        reviewCount: q.counts.reviewCount,
      });
    }
    return map;
  }, [decks, cards]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => (selectedDeck === "all" ? true : c.deckId === selectedDeck))
      .filter((c) => {
        if (filter === "all") return true;
        if (filter === "new") return c.state === "new";
        if (filter === "learning") return c.state === "learning" || c.state === "relearning";
        if (filter === "review") return c.state === "review";
        if (filter === "missing_ai") return !c.example || c.synonyms.length === 0;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.word.toLowerCase().includes(q) ||
          c.meaning.toLowerCase().includes(q) ||
          (c.example || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [cards, selectedDeck, filter, search]);

  const missingAICards = useMemo(
    () =>
      cards.filter(
        (c) =>
          (selectedDeck === "all" || c.deckId === selectedDeck) &&
          (!c.example || !c.exampleTranslation || c.synonyms.length === 0)
      ),
    [cards, selectedDeck]
  );

  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeckName.trim()) return;
    const created = await createDeck(newDeckName.trim());
    setSelectedDeck(created.id);
    setNewDeckName("");
    setShowNewDeckInput(false);
  };

  const handleBatchEnrichMissing = async () => {
    if (missingAICards.length === 0) return;
    setBatchEnriching(true);
    setBatchError(null);
    try {
      const CHUNK_SIZE = 8;
      for (let i = 0; i < missingAICards.length; i += CHUNK_SIZE) {
        const chunk = missingAICards.slice(i, i + CHUNK_SIZE);
        setBatchProgress(
          `AI 正在补全 ${Math.min(i + chunk.length, missingAICards.length)} / ${missingAICards.length}...`
        );
        const res = await fetch("/api/ai/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: chunk.map((c) => ({
              word: c.word,
              meaning: c.meaning,
              phonetic: c.phonetic,
            })),
            aiConfig: settings.ai,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "AI 批量补全失败");
        const results: EnrichedWordPayload[] = data.results || [];
        for (let j = 0; j < chunk.length; j++) {
          const card = chunk[j];
          const enriched = results[j];
          if (!enriched) continue;
          await updateCard(card.id, {
            phonetic: enriched.phonetic || card.phonetic,
            partOfSpeech: enriched.partOfSpeech || card.partOfSpeech,
            meaning: enriched.meaning || card.meaning,
            example: enriched.example || card.example,
            exampleTranslation: enriched.exampleTranslation || card.exampleTranslation,
            synonyms: enriched.synonyms?.length ? enriched.synonyms : card.synonyms,
          });
        }
      }
      setBatchProgress(null);
    } catch (err: unknown) {
      setBatchError(err instanceof Error ? err.message : "AI 补全失败");
    } finally {
      setBatchEnriching(false);
      setBatchProgress(null);
    }
  };

  const formatDueStatus = (card: VocabCard): string => {
    if (card.state === "new") return "新词未学";
    const diff = card.dueAt - Date.now();
    if (diff <= 0) return "已到期复习";
    return `${formatIntervalLabel(diff)}后复习`;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-6">
      {/* Decks Section */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold">我的词库</h2>
          <button
            type="button"
            onClick={() => setShowNewDeckInput((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            新建词库
          </button>
        </div>

        {showNewDeckInput && (
          <form
            onSubmit={handleCreateDeck}
            className="mb-3 flex items-center gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800"
          >
            <input
              value={newDeckName}
              onChange={(e) => setNewDeckName(e.target.value)}
              placeholder="词库名称，如：托福核心 / 日常阅读"
              className="flex-1 px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              autoFocus
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
            >
              创建
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* All Decks summary card */}
          <div
            onClick={() => setSelectedDeck("all")}
            className={`cursor-pointer p-4 rounded-2xl border transition ${
              selectedDeck === "all"
                ? "bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700"
                : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-sm flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-indigo-500" />
                全部词库
              </span>
              <span className="text-xs text-slate-400">{cards.length} 词</span>
            </div>
            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-slate-500">跨词库统一复习</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartStudyDeck("all");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              >
                <Play className="w-3 h-3" />
                背诵
              </button>
            </div>
          </div>

          {decks.map((deck) => {
            const st = deckStats.get(deck.id) ?? {
              total: 0,
              newCount: 0,
              learningCount: 0,
              reviewCount: 0,
            };
            const isSelected = selectedDeck === deck.id;
            return (
              <div
                key={deck.id}
                onClick={() => setSelectedDeck(deck.id)}
                className={`cursor-pointer p-4 rounded-2xl border transition ${
                  isSelected
                    ? "bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700"
                    : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm truncate">{deck.name}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">共 {st.total} 个单词</p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`确定删除词库「${deck.name}」及其全部 ${st.total} 张卡片吗？`)) {
                        deleteDeck(deck.id);
                        if (selectedDeck === deck.id) setSelectedDeck("all");
                      }
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="删除词库"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between mt-3">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className="text-sky-600 dark:text-sky-400">新 {st.newCount}</span>
                    <span className="text-amber-600 dark:text-amber-400">学 {st.learningCount}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">复 {st.reviewCount}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartStudyDeck(deck.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    <Play className="w-3 h-3" />
                    背诵
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Cards List Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索单词、中文释义或例句..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {missingAICards.length > 0 && (
              <button
                type="button"
                onClick={handleBatchEnrichMissing}
                disabled={batchEnriching}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 disabled:opacity-50 shrink-0"
              >
                {batchEnriching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {batchProgress || `一键 AI 补全缺失例句 (${missingAICards.length})`}
              </button>
            )}
          </div>

          {batchError && (
            <p className="text-xs text-rose-500 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
              {batchError}
            </p>
          )}

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "全部"],
                ["new", "新词"],
                ["learning", "学习中"],
                ["review", "已进入复习"],
                ["missing_ai", "缺 AI 内容"],
              ] as Array<[CardFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                  filter === key
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {label}
              </button>
            ))}
            <span className="ml-auto text-xs text-slate-400">{filteredCards.length} 张卡片</span>
          </div>
        </div>

        {/* Cards Rows */}
        {filteredCards.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">暂无匹配的单词卡片</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCards.map((card) => (
              <div
                key={card.id}
                className="p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(card.word, {
                            accent: settings.accent,
                            rate: settings.speechRate,
                            engine: settings.speechEngine,
                          })
                        }
                        className="p-1 rounded-full text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                        title="朗读发音"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <span className="font-bold text-base text-slate-900 dark:text-white">
                        {card.word}
                      </span>
                      {card.phonetic && (
                        <span className="text-xs font-mono text-slate-400">{card.phonetic}</span>
                      )}
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                        {formatDueStatus(card)}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      {card.meaning}
                    </p>

                    {card.example && (
                      <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                        <p>{card.example}</p>
                        {card.exampleTranslation && <p>{card.exampleTranslation}</p>}
                      </div>
                    )}

                    {card.synonyms.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-400">同义词:</span>
                        {card.synonyms.map((s, idx) => (
                          <span
                            key={`${s.word}-${idx}`}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300"
                          >
                            {s.word}
                            {s.meaning ? ` (${s.meaning})` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingCard(card)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                      title="编辑卡片"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`将「${card.word}」重置为新词状态？`)) {
                          resetCardProgress(card.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                      title="重置复习进度"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`确定删除单词「${card.word}」？`)) {
                          deleteCard(card.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="删除卡片"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editingCard && <CardEditModal card={editingCard} onClose={() => setEditingCard(null)} />}
    </div>
  );
}

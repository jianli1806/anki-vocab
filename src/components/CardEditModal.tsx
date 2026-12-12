"use client";

import React, { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import { EnrichedWordPayload, Synonym, VocabCard } from "@/types/vocab";

interface CardEditModalProps {
  card: VocabCard;
  onClose: () => void;
}

export function CardEditModal({ card, onClose }: CardEditModalProps) {
  const { updateCard, settings } = useVocab();
  const [word, setWord] = useState(card.word);
  const [phonetic, setPhonetic] = useState(card.phonetic || "");
  const [partOfSpeech, setPartOfSpeech] = useState(card.partOfSpeech || "");
  const [meaning, setMeaning] = useState(card.meaning);
  const [example, setExample] = useState(card.example || "");
  const [exampleTranslation, setExampleTranslation] = useState(card.exampleTranslation || "");
  const [syn1Word, setSyn1Word] = useState(card.synonyms[0]?.word || "");
  const [syn1Meaning, setSyn1Meaning] = useState(card.synonyms[0]?.meaning || "");
  const [syn2Word, setSyn2Word] = useState(card.synonyms[1]?.word || "");
  const [syn2Meaning, setSyn2Meaning] = useState(card.synonyms[1]?.meaning || "");
  const [note, setNote] = useState(card.note || "");

  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAIRegenerate = async () => {
    if (!word.trim()) return;
    setAiLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ word: word.trim(), meaning: meaning.trim(), phonetic: phonetic.trim() }],
          aiConfig: settings.ai,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI 生成失败");
      const result: EnrichedWordPayload | undefined = data.results?.[0];
      if (result) {
        if (result.phonetic) setPhonetic(result.phonetic);
        if (result.partOfSpeech) setPartOfSpeech(result.partOfSpeech);
        if (result.meaning) setMeaning(result.meaning);
        if (result.example) setExample(result.example);
        if (result.exampleTranslation) setExampleTranslation(result.exampleTranslation);
        setSyn1Word(result.synonyms[0]?.word || "");
        setSyn1Meaning(result.synonyms[0]?.meaning || "");
        setSyn2Word(result.synonyms[1]?.word || "");
        setSyn2Meaning(result.synonyms[1]?.meaning || "");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "AI 生成失败");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim()) {
      setError("单词不能为空");
      return;
    }
    setSaving(true);
    try {
      const synonyms: Synonym[] = [];
      if (syn1Word.trim()) {
        synonyms.push({ word: syn1Word.trim(), meaning: syn1Meaning.trim() || undefined });
      }
      if (syn2Word.trim()) {
        synonyms.push({ word: syn2Word.trim(), meaning: syn2Meaning.trim() || undefined });
      }
      await updateCard(card.id, {
        word: word.trim(),
        phonetic: phonetic.trim(),
        partOfSpeech: partOfSpeech.trim(),
        meaning: meaning.trim(),
        example: example.trim(),
        exampleTranslation: exampleTranslation.trim(),
        synonyms,
        note: note.trim(),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-semibold text-base">编辑单词卡片</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAIRegenerate}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 disabled:opacity-50"
            >
              {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              AI 重新生成
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          {error && (
            <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">英文单词 / 短语 *</label>
              <input
                value={word}
                onChange={(e) => setWord(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">音标</label>
                <input
                  value={phonetic}
                  onChange={(e) => setPhonetic(e.target.value)}
                  placeholder="/.../"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">词性</label>
                <input
                  value={partOfSpeech}
                  onChange={(e) => setPartOfSpeech(e.target.value)}
                  placeholder="adj."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">中文释义</label>
            <input
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">英文例句</label>
            <textarea
              rows={2}
              value={example}
              onChange={(e) => setExample(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">例句中文翻译</label>
            <textarea
              rows={2}
              value={exampleTranslation}
              onChange={(e) => setExampleTranslation(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">同义词（1-2 个）</label>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={syn1Word}
                  onChange={(e) => setSyn1Word(e.target.value)}
                  placeholder="同义词 1 (英文)"
                  className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  value={syn1Meaning}
                  onChange={(e) => setSyn1Meaning(e.target.value)}
                  placeholder="简短中文释义"
                  className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={syn2Word}
                  onChange={(e) => setSyn2Word(e.target.value)}
                  placeholder="同义词 2 (英文)"
                  className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  value={syn2Meaning}
                  onChange={(e) => setSyn2Meaning(e.target.value)}
                  placeholder="简短中文释义"
                  className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">助记笔记（可选）</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="词根词缀或自己的记忆联想..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "保存中..." : "保存修改"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

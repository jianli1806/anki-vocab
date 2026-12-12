"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FolderPlus,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import { parseWordList } from "@/lib/parser";
import { EnrichedWordPayload, ParsedWordItem } from "@/types/vocab";

interface ImportViewProps {
  onImportComplete: () => void;
}

const SAMPLE_MESSY_TEXT = `3. meticulous /məˈtɪkjələs/ adj. 一丝不苟的；极其仔细的
1. 放弃，抛弃 abandon
(2) ambitious - adj. 有野心的；雄心勃勃的
④ take advantage of 利用；占……的便宜
5、procrastinate
v. 拖延，耽搁`;

export function ImportView({ onImportComplete }: ImportViewProps) {
  const { decks, cards, settings, createDeck, addCardsBatch, setActiveDeckId } = useVocab();

  const [selectedDeckId, setSelectedDeckId] = useState<string>(decks[0]?.id || "");
  const [creatingNewDeck, setCreatingNewDeck] = useState(false);
  const [newDeckName, setNewDeckName] = useState("");

  const [rawText, setRawText] = useState("");
  const [sortByNumber, setSortByNumber] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [parsedItems, setParsedItems] = useState<ParsedWordItem[]>([]);
  const [parseMeta, setParseMeta] = useState<{
    strippedNumbersCount: number;
    reorderedByNumber: boolean;
    unparsedCount: number;
    mode: "local" | "ai";
  } | null>(null);

  const [aiParsing, setAiParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; stage: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Keep selectedDeckId synced if decks load asynchronously
  const effectiveDeckId = useMemo(() => {
    if (selectedDeckId && decks.some((d) => d.id === selectedDeckId)) {
      return selectedDeckId;
    }
    return decks[0]?.id || "";
  }, [selectedDeckId, decks]);

  const existingWordsInDeck = useMemo(() => {
    const set = new Set<string>();
    for (const c of cards) {
      if (!effectiveDeckId || c.deckId === effectiveDeckId) {
        set.add(c.word.toLowerCase().trim());
      }
    }
    return set;
  }, [cards, effectiveDeckId]);

  const handleLocalParse = () => {
    setError(null);
    setSuccessMsg(null);
    if (!rawText.trim()) {
      setError("请先粘贴包含单词和中文释义的文本");
      return;
    }
    const result = parseWordList(rawText, sortByNumber);
    setParsedItems(result.items);
    setParseMeta({
      strippedNumbersCount: result.strippedNumbersCount,
      reorderedByNumber: result.reorderedByNumber,
      unparsedCount: result.unparsedLines.length,
      mode: "local",
    });
    if (result.items.length === 0) {
      setError("本地规则未能识别出有效单词，可以试试点击「AI 智能解析」");
    }
  };

  const handleAIParse = async () => {
    setError(null);
    setSuccessMsg(null);
    if (!rawText.trim()) {
      setError("请先粘贴包含单词和中文释义的文本");
      return;
    }
    setAiParsing(true);
    try {
      const res = await fetch("/api/ai/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText, aiConfig: settings.ai }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI 解析失败");
      setParsedItems(data.items || []);
      setParseMeta({
        strippedNumbersCount: 0,
        reorderedByNumber: false,
        unparsedCount: 0,
        mode: "ai",
      });
      if (!data.items || data.items.length === 0) {
        setError("AI 未从文本中提取出单词，请检查文本内容");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "AI 解析失败");
    } finally {
      setAiParsing(false);
    }
  };

  const handleCreateDeckInline = async () => {
    if (!newDeckName.trim()) return;
    const created = await createDeck(newDeckName.trim());
    setSelectedDeckId(created.id);
    setNewDeckName("");
    setCreatingNewDeck(false);
  };

  const updateItemField = (id: string, field: "word" | "meaning" | "phonetic", value: string) => {
    setParsedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const removeItem = (id: string) => {
    setParsedItems((prev) => prev.filter((item) => item.id !== id));
  };

  const itemsReadyToImport = useMemo(() => {
    const seen = new Set<string>();
    return parsedItems.filter((item) => {
      const key = item.word.toLowerCase().trim();
      if (!key) return false;
      if (seen.has(key)) return false;
      seen.add(key);
      if (skipDuplicates && existingWordsInDeck.has(key)) return false;
      return true;
    });
  }, [parsedItems, skipDuplicates, existingWordsInDeck]);

  const handleImport = async (withAI: boolean) => {
    setError(null);
    setSuccessMsg(null);

    if (itemsReadyToImport.length === 0) {
      setError("没有可导入的新单词（可能全部与当前词库重复，或列表为空）");
      return;
    }

    setImporting(true);
    try {
      let targetDeckId = effectiveDeckId;
      if (!targetDeckId) {
        const defaultDeck = await createDeck("我的生词本");
        targetDeckId = defaultDeck.id;
        setSelectedDeckId(targetDeckId);
      }

      if (!withAI) {
        setProgress({
          done: itemsReadyToImport.length,
          total: itemsReadyToImport.length,
          stage: "正在保存卡片...",
        });
        await addCardsBatch(
          targetDeckId,
          itemsReadyToImport.map((it) => ({
            word: it.word,
            meaning: it.meaning,
            phonetic: it.phonetic,
            partOfSpeech: it.partOfSpeech,
          }))
        );
        setActiveDeckId(targetDeckId);
        setSuccessMsg(`成功导入 ${itemsReadyToImport.length} 个单词！（可随时在词库页一键补全 AI 例句）`);
        setParsedItems([]);
        setRawText("");
        setParseMeta(null);
        return;
      }

      // Batch AI enrichment in chunks of 8 words for speed + resilience
      const CHUNK_SIZE = 8;
      const enrichedAll: EnrichedWordPayload[] = [];
      const total = itemsReadyToImport.length;

      for (let i = 0; i < total; i += CHUNK_SIZE) {
        const chunk = itemsReadyToImport.slice(i, i + CHUNK_SIZE);
        setProgress({
          done: i,
          total,
          stage: `AI 正在生成音标、例句、翻译与同义词 (${Math.min(i + chunk.length, total)}/${total})...`,
        });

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
        if (!res.ok) {
          throw new Error(data.error || "AI 批量生成失败");
        }
        const results: EnrichedWordPayload[] = data.results || [];
        enrichedAll.push(...results);
      }

      setProgress({ done: total, total, stage: "正在写入词库并同步..." });
      await addCardsBatch(targetDeckId, enrichedAll);
      setActiveDeckId(targetDeckId);
      setSuccessMsg(`AI 生成并导入了 ${enrichedAll.length} 张完整单词卡片！`);
      setParsedItems([]);
      setRawText("");
      setParseMeta(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "导入失败");
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-6">
      <div>
        <h2 className="text-xl font-bold">批量导入单词</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          直接复制一段单词和中文释义粘贴进来，自动去掉序号、纠正乱序与中英文顺序，再由 AI 补全音标、例句、翻译和 1-2 个同义词。
        </p>
      </div>

      {/* Deck Selection */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            目标词库
          </label>
          <button
            type="button"
            onClick={() => setCreatingNewDeck((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            {creatingNewDeck ? "取消新建" : "新建词库"}
          </button>
        </div>

        {creatingNewDeck ? (
          <div className="flex items-center gap-2">
            <input
              value={newDeckName}
              onChange={(e) => setNewDeckName(e.target.value)}
              placeholder="输入新词库名称，如：雅思核心词汇"
              className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateDeckInline();
                }
              }}
            />
            <button
              type="button"
              onClick={handleCreateDeckInline}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
            >
              创建
            </button>
          </div>
        ) : (
          <select
            value={effectiveDeckId}
            onChange={(e) => setSelectedDeckId(e.target.value)}
            className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {decks.length === 0 ? (
              <option value="">将自动创建「我的生词本」</option>
            ) : (
              decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))
            )}
          </select>
        )}
      </div>

      {/* Paste Box */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <ClipboardPaste className="w-3.5 h-3.5" />
            粘贴单词文本
          </label>
          <button
            type="button"
            onClick={() => {
              setRawText(SAMPLE_MESSY_TEXT);
              const result = parseWordList(SAMPLE_MESSY_TEXT, sortByNumber);
              setParsedItems(result.items);
              setParseMeta({
                strippedNumbersCount: result.strippedNumbersCount,
                reorderedByNumber: result.reorderedByNumber,
                unparsedCount: result.unparsedLines.length,
                mode: "local",
              });
              setError(null);
            }}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            填入乱序测试样例
          </button>
        </div>

        <textarea
          rows={6}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={`支持任意常见格式，例如：\n1. abandon v. 放弃，抛弃\n(2) 有野心的 ambitious\n3、take advantage of 利用\n④ procrastinate\nv. 拖延（单词和释义分两行也能识别）`}
          className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono leading-relaxed"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sortByNumber}
                onChange={(e) => setSortByNumber(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-indigo-500"
              />
              按原序号恢复正确顺序
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-indigo-500"
              />
              跳过当前词库重复词
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLocalParse}
              disabled={aiParsing || importing}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 transition"
            >
              <Wand2 className="w-4 h-4" />
              自动识别解析
            </button>
            <button
              type="button"
              onClick={handleAIParse}
              disabled={aiParsing || importing}
              title="当粘贴格式极其凌乱（如段落/OCR文本）时使用 AI 强力提取"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 disabled:opacity-50 transition"
            >
              {aiParsing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              AI 强力解析
            </button>
          </div>
        </div>
      </div>

      {/* Error / Success Alerts */}
      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-700 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={onImportComplete}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
          >
            立即去背诵 →
          </button>
        </div>
      )}

      {/* Parsed Preview Table */}
      {parsedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                识别预览（共 {parsedItems.length} 条，可导入 {itemsReadyToImport.length} 条）
              </h3>
              {parseMeta && (
                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
                  {parseMeta.mode === "ai" ? (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300">
                      AI 智能提取完成
                    </span>
                  ) : (
                    <>
                      {parseMeta.strippedNumbersCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                          已自动去除 {parseMeta.strippedNumbersCount} 个序号/符号
                        </span>
                      )}
                      {parseMeta.reorderedByNumber && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                          已按原序号恢复正确顺序
                        </span>
                      )}
                      {parseMeta.unparsedCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                          忽略 {parseMeta.unparsedCount} 行无效文本
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setParsedItems([]);
                setParseMeta(null);
              }}
              className="text-xs text-slate-400 hover:text-rose-500"
            >
              清空预览
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
            {parsedItems.map((item, index) => {
              const isDup = existingWordsInDeck.has(item.word.toLowerCase().trim());
              return (
                <div
                  key={item.id}
                  className={`p-3 flex flex-col sm:flex-row sm:items-center gap-2 ${
                    isDup && skipDuplicates ? "opacity-50 bg-slate-50/70 dark:bg-slate-800/30" : ""
                  }`}
                >
                  <span className="text-xs text-slate-400 font-mono w-6 shrink-0">
                    {index + 1}
                  </span>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      value={item.word}
                      onChange={(e) => updateItemField(item.id, "word", e.target.value)}
                      placeholder="英文单词"
                      className="sm:col-span-4 px-2.5 py-1.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <input
                      value={item.meaning}
                      onChange={(e) => updateItemField(item.id, "meaning", e.target.value)}
                      placeholder="中文释义（留空也可由 AI 补全）"
                      className="sm:col-span-8 px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {isDup && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                        已存在
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Progress Bar */}
          {progress && (
            <div className="px-4 py-3 bg-indigo-50/70 dark:bg-indigo-950/30 border-t border-indigo-100 dark:border-indigo-900/40">
              <div className="flex items-center justify-between text-xs text-indigo-700 dark:text-indigo-300 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {progress.stage}
                </span>
                <span className="font-mono">
                  {Math.round((progress.done / Math.max(1, progress.total)) * 100)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-indigo-200/70 dark:bg-indigo-900/60 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{
                    width: `${Math.max(8, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="p-4 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => handleImport(false)}
              disabled={importing || itemsReadyToImport.length === 0}
              className="px-4 py-2.5 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
            >
              直接导入（稍后补全 AI）
            </button>
            <button
              type="button"
              onClick={() => handleImport(true)}
              disabled={importing || itemsReadyToImport.length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 transition"
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              AI 生成音标/例句/同义词 并导入 ({itemsReadyToImport.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

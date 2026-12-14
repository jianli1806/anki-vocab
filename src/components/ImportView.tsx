"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  FileJson,
  FolderPlus,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { useVocab } from "@/context/VocabContext";
import {
  EXTERNAL_AI_PROMPT,
  ImportedCardItem,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
  parseVocabFileContent,
} from "@/lib/file-parser";
import { parseWordList } from "@/lib/parser";
import { EnrichedWordPayload } from "@/types/vocab";

interface ImportViewProps {
  onImportComplete: () => void;
}

type ImportMode = "file" | "ai-generate" | "paste";

const SAMPLE_MESSY_TEXT = `3. meticulous /məˈtɪkjələs/ adj. 一丝不苟的；极其仔细的
1. 放弃，抛弃 abandon
(2) ambitious - adj. 有野心的；雄心勃勃的
④ take advantage of 利用；占……的便宜
5、procrastinate
v. 拖延，耽搁`;

const TOPIC_PRESETS = [
  "日常高频口语",
  "职场商务沟通",
  "雅思阅读核心词",
  "美剧地道短语",
  "科技与 AI 英语",
  "出国旅行与生活",
];

const LEVEL_OPTIONS = [
  "实用基础 (日常交流 / 四级)",
  "中高级 (六级 / 雅思 / 职场)",
  "高阶进阶 (托福 / GRE / 地道表达)",
];

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportView({ onImportComplete }: ImportViewProps) {
  const { decks, cards, settings, createDeck, addCardsBatch, setActiveDeckId } = useVocab();

  const [mode, setMode] = useState<ImportMode>("file");
  const [selectedDeckId, setSelectedDeckId] = useState<string>(decks[0]?.id || "");
  const [creatingNewDeck, setCreatingNewDeck] = useState(false);
  const [newDeckName, setNewDeckName] = useState("");
  const [suggestedDeckName, setSuggestedDeckName] = useState<string | null>(null);
  const [useSuggestedDeck, setUseSuggestedDeck] = useState(false);

  // Mode 1: File Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Mode 2: AI Deck Generator state
  const [aiTopic, setAiTopic] = useState("");
  const [aiLevel, setAiLevel] = useState(LEVEL_OPTIONS[1]);
  const [aiCount, setAiCount] = useState(20);
  const [generatingDeck, setGeneratingDeck] = useState(false);

  // Mode 3: Paste Text state
  const [rawText, setRawText] = useState("");
  const [sortByNumber, setSortByNumber] = useState(true);
  const [aiParsing, setAiParsing] = useState(false);

  // Shared preview & import state
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [parsedItems, setParsedItems] = useState<ImportedCardItem[]>([]);
  const [parseSummary, setParseSummary] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; stage: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const effectiveDeckId = useMemo(() => {
    if (selectedDeckId && decks.some((d) => d.id === selectedDeckId)) {
      return selectedDeckId;
    }
    return decks[0]?.id || "";
  }, [selectedDeckId, decks]);

  const existingWordsAll = useMemo(() => {
    const set = new Set<string>();
    for (const c of cards) {
      set.add(c.word.toLowerCase().trim());
    }
    return set;
  }, [cards]);

  const existingWordsInDeck = useMemo(() => {
    const set = new Set<string>();
    if (useSuggestedDeck && suggestedDeckName) {
      const matchedDeck = decks.find((d) => d.name === suggestedDeckName);
      if (!matchedDeck) return set; // brand new deck has no duplicates
      for (const c of cards) {
        if (c.deckId === matchedDeck.id) set.add(c.word.toLowerCase().trim());
      }
      return set;
    }
    for (const c of cards) {
      if (!effectiveDeckId || c.deckId === effectiveDeckId) {
        set.add(c.word.toLowerCase().trim());
      }
    }
    return set;
  }, [cards, decks, effectiveDeckId, useSuggestedDeck, suggestedDeckName]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(EXTERNAL_AI_PROMPT);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2200);
    } catch {
      setError("复制失败，请手动复制下方指令");
    }
  };

  const processUploadedFile = async (file: File) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const content = await file.text();
      const result = parseVocabFileContent(content, file.name);
      if (result.items.length === 0) {
        setError("未从文件中解析出有效单词，请确认文件符合 JSON 或 CSV 模板格式。");
        return;
      }
      setUploadedFileName(file.name);
      setParsedItems(result.items);

      if (result.deckName) {
        setSuggestedDeckName(result.deckName);
        setUseSuggestedDeck(true);
      } else {
        setSuggestedDeckName(null);
        setUseSuggestedDeck(false);
      }

      setParseSummary(
        `已解析 ${file.name}（${result.format.toUpperCase()} 格式）：共 ${result.items.length} 个单词，其中 ${result.alreadyEnrichedCount} 个已含完整例句与翻译`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "解析文件失败");
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await processUploadedFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processUploadedFile(file);
    }
  };

  const handleGenerateDeckWithAI = async () => {
    if (!aiTopic.trim()) {
      setError("请先输入主题或点击下方的快捷标签");
      return;
    }
    setError(null);
    setSuccessMsg(null);
    setGeneratingDeck(true);
    try {
      const res = await fetch("/api/ai/generate-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          level: aiLevel,
          count: aiCount,
          excludeWords: Array.from(existingWordsAll).slice(0, 120),
          aiConfig: settings.ai,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI 生成单词表失败");

      const words: EnrichedWordPayload[] = Array.isArray(data.words) ? data.words : [];
      if (words.length === 0) {
        throw new Error("AI 未返回有效单词，请更换主题重试");
      }

      const items: ImportedCardItem[] = words.map((w, idx) => ({
        id: `ai-gen-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        word: w.word,
        meaning: w.meaning,
        phonetic: w.phonetic,
        partOfSpeech: w.partOfSpeech,
        example: w.example,
        exampleTranslation: w.exampleTranslation,
        synonyms: w.synonyms,
      }));

      setParsedItems(items);
      if (data.deckName) {
        setSuggestedDeckName(data.deckName);
        setUseSuggestedDeck(true);
      }
      setParseSummary(
        `AI 已生成 ${items.length} 个全新单词（均含音标、例句、翻译和同义词，已自动避开词库已有词）`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "AI 生成失败");
    } finally {
      setGeneratingDeck(false);
    }
  };

  const handleLocalParse = () => {
    setError(null);
    setSuccessMsg(null);
    if (!rawText.trim()) {
      setError("请先粘贴包含单词和中文释义的文本");
      return;
    }
    const result = parseWordList(rawText, sortByNumber);
    setParsedItems(result.items);
    setSuggestedDeckName(null);
    setUseSuggestedDeck(false);

    const tags: string[] = [];
    if (result.strippedNumbersCount > 0) tags.push(`已去除 ${result.strippedNumbersCount} 个序号`);
    if (result.reorderedByNumber) tags.push("已按原序号恢复正确顺序");
    if (result.unparsedLines.length > 0) tags.push(`忽略 ${result.unparsedLines.length} 行无效文本`);
    setParseSummary(tags.length > 0 ? tags.join(" · ") : `本地识别出 ${result.items.length} 个单词`);

    if (result.items.length === 0) {
      setError("本地规则未能识别出有效单词，可以试试点击「AI 强力解析」");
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
      setSuggestedDeckName(null);
      setUseSuggestedDeck(false);
      setParseSummary(`AI 强力解析提取出 ${(data.items || []).length} 个单词`);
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
    setUseSuggestedDeck(false);
    setNewDeckName("");
    setCreatingNewDeck(false);
  };

  const updateItemField = (id: string, field: "word" | "meaning", value: string) => {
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

  const missingAIItemsCount = useMemo(
    () =>
      itemsReadyToImport.filter(
        (it) => !it.example || !it.exampleTranslation || !it.synonyms || it.synonyms.length === 0
      ).length,
    [itemsReadyToImport]
  );

  const handleImport = async (enrichMissingWithAI: boolean) => {
    setError(null);
    setSuccessMsg(null);

    if (itemsReadyToImport.length === 0) {
      setError("没有可导入的新单词（可能全部与目标词库重复，或列表为空）");
      return;
    }

    setImporting(true);
    try {
      let targetDeckId = effectiveDeckId;

      // Auto-create or match deck from JSON deckName / AI topic
      if (useSuggestedDeck && suggestedDeckName) {
        const existingDeck = decks.find((d) => d.name === suggestedDeckName);
        if (existingDeck) {
          targetDeckId = existingDeck.id;
        } else {
          const created = await createDeck(suggestedDeckName);
          targetDeckId = created.id;
        }
        setSelectedDeckId(targetDeckId);
      } else if (!targetDeckId) {
        const defaultDeck = await createDeck("我的生词本");
        targetDeckId = defaultDeck.id;
        setSelectedDeckId(targetDeckId);
      }

      // Split into already complete vs needing AI enrichment
      const finalPayload = itemsReadyToImport.map((it) => ({
        word: it.word,
        meaning: it.meaning,
        phonetic: it.phonetic,
        partOfSpeech: it.partOfSpeech,
        example: it.example,
        exampleTranslation: it.exampleTranslation,
        synonyms: it.synonyms ?? [],
      }));

      if (enrichMissingWithAI && missingAIItemsCount > 0) {
        const needIndices: number[] = [];
        finalPayload.forEach((it, idx) => {
          if (!it.example || !it.exampleTranslation || it.synonyms.length === 0) {
            needIndices.push(idx);
          }
        });

        const CHUNK_SIZE = 8;
        const totalNeed = needIndices.length;

        for (let i = 0; i < totalNeed; i += CHUNK_SIZE) {
          const batchIndices = needIndices.slice(i, i + CHUNK_SIZE);
          const chunk = batchIndices.map((idx) => finalPayload[idx]);
          setProgress({
            done: i,
            total: totalNeed,
            stage: `AI 正在补全缺失的音标、例句与同义词 (${Math.min(i + chunk.length, totalNeed)}/${totalNeed})...`,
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
          if (!res.ok) throw new Error(data.error || "AI 批量补全失败");
          const results: EnrichedWordPayload[] = data.results || [];
          batchIndices.forEach((origIdx, rIdx) => {
            const enriched = results[rIdx];
            if (!enriched) return;
            finalPayload[origIdx] = {
              word: enriched.word || finalPayload[origIdx].word,
              meaning: enriched.meaning || finalPayload[origIdx].meaning,
              phonetic: enriched.phonetic || finalPayload[origIdx].phonetic,
              partOfSpeech: enriched.partOfSpeech || finalPayload[origIdx].partOfSpeech,
              example: enriched.example || finalPayload[origIdx].example,
              exampleTranslation:
                enriched.exampleTranslation || finalPayload[origIdx].exampleTranslation,
              synonyms:
                enriched.synonyms?.length ? enriched.synonyms : finalPayload[origIdx].synonyms,
            };
          });
        }
      }

      setProgress({
        done: finalPayload.length,
        total: finalPayload.length,
        stage: "正在写入词库并同步云端...",
      });
      await addCardsBatch(targetDeckId, finalPayload);
      setActiveDeckId(targetDeckId);

      setSuccessMsg(`成功导入 ${finalPayload.length} 张单词卡片，现在就可以开始背诵！`);
      setParsedItems([]);
      setRawText("");
      setUploadedFileName(null);
      setParseSummary(null);
      setSuggestedDeckName(null);
      setUseSuggestedDeck(false);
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
        <h2 className="text-xl font-bold">导入词库</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          支持一键上传 AI 生成的 JSON / CSV 单词表、直接让内置 AI 按主题一键出词，或复制粘贴零散单词。
        </p>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl">
        {(
          [
            { id: "file", label: "文件一键上传", icon: Upload },
            { id: "ai-generate", label: "AI 一键出词", icon: Sparkles },
            { id: "paste", label: "粘贴文本", icon: ClipboardPaste },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                active
                  ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mode 1: One-click JSON / CSV File Upload */}
      {mode === "file" && (
        <div className="space-y-4">
          {/* Dropzone / Mobile File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition ${
              dragActive
                ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv,.txt,application/json,text/csv,text/plain"
              onChange={handleFileInputChange}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3">
              <FileJson className="w-6 h-6" />
            </div>
            <p className="text-sm sm:text-base font-semibold">
              {uploadedFileName ? `已选择：${uploadedFileName}（点击重新选择）` : "点击选择或拖拽单词表文件"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              推荐 <strong>.json</strong>（最稳、完整含例句/翻译/同义词），也支持 Excel / 表格导出的 <strong>.csv</strong>
            </p>
          </div>

          {/* Standard Format & One-Click Prompt Box */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">让外部 AI（ChatGPT / Gemini / Claude）按标准格式出词</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  复制下面指令发给任意 AI，把 AI 输出的内容保存为 <code className="px-1 rounded bg-slate-100 dark:bg-slate-800">vocab.json</code>，再点上方一键上传即可秒导入（免二次调 AI）。
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition"
              >
                {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPrompt ? "已复制 AI 指令！" : "一键复制 AI 出词指令 (Prompt)"}
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadTextFile("vocab-template.json", SAMPLE_JSON_TEMPLATE, "application/json")
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                下载 JSON 模板
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadTextFile("vocab-template.csv", SAMPLE_CSV_TEMPLATE, "text/csv;charset=utf-8")
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                下载 CSV 模板
              </button>
            </div>

            <details className="text-xs text-slate-500 dark:text-slate-400">
              <summary className="cursor-pointer font-medium text-indigo-600 dark:text-indigo-400 select-none">
                查看标准 JSON 格式与完整指令预览
              </summary>
              <pre className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 overflow-x-auto text-[11px] leading-relaxed font-mono whitespace-pre-wrap">
                {EXTERNAL_AI_PROMPT}
              </pre>
            </details>
          </div>
        </div>
      )}

      {/* Mode 2: Built-in AI Deck Generator */}
      {mode === "ai-generate" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
              想背什么主题的单词？
            </label>
            <input
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="例如：职场开会常用词、雅思环保话题、美剧高频口语短语..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleGenerateDeckWithAI();
                }
              }}
            />
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {TOPIC_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAiTopic(preset)}
                  className={`px-2.5 py-1 text-xs rounded-full transition ${
                    aiTopic === preset
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">难度级别</label>
              <select
                value={aiLevel}
                onChange={(e) => setAiLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">本次生成词数</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[10, 15, 20, 30].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setAiCount(num)}
                    className={`py-2 text-xs font-semibold rounded-xl border transition ${
                      aiCount === num
                        ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-300"
                        : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {num} 词
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerateDeckWithAI}
            disabled={generatingDeck || importing}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
          >
            {generatingDeck ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                AI 正在生成完整单词表（音标 / 例句 / 翻译 / 同义词）...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                立即生成 {aiCount} 个全新单词（自动避开已学词）
              </>
            )}
          </button>
        </div>
      )}

      {/* Mode 3: Classic Paste Text */}
      {mode === "paste" && (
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
                setParseSummary(
                  `已去除 ${result.strippedNumbersCount} 个序号${result.reorderedByNumber ? " · 已按原序号恢复正确顺序" : ""}`
                );
                setError(null);
              }}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              填入乱序测试样例
            </button>
          </div>

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`支持任意格式，例如：\n1. abandon v. 放弃，抛弃\n(2) 有野心的 ambitious\n3、take advantage of 利用`}
            className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sortByNumber}
                onChange={(e) => setSortByNumber(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-indigo-500"
              />
              按原序号恢复正确顺序
            </label>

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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 disabled:opacity-50 transition"
              >
                {aiParsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                AI 强力解析
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Target Deck Selector */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            导入到哪个词库
          </label>
          <button
            type="button"
            onClick={() => {
              setCreatingNewDeck((v) => !v);
              setUseSuggestedDeck(false);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            {creatingNewDeck ? "取消新建" : "新建词库"}
          </button>
        </div>

        {suggestedDeckName && !creatingNewDeck && (
          <label className="flex items-center gap-2 text-xs sm:text-sm p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 cursor-pointer">
            <input
              type="checkbox"
              checked={useSuggestedDeck}
              onChange={(e) => setUseSuggestedDeck(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              自动使用词库名：<strong>「{suggestedDeckName}」</strong>
              {decks.some((d) => d.name === suggestedDeckName) ? "（已有同名词库，将直接追加）" : "（将自动新建）"}
            </span>
          </label>
        )}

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
          !useSuggestedDeck && (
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
          )
        )}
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

      {/* Preview Table */}
      {parsedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                待导入预览（共 {parsedItems.length} 条，可导入 {itemsReadyToImport.length} 条）
              </h3>
              {parseSummary && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{parseSummary}</p>
              )}
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                跳过重复词
              </label>
              <button
                type="button"
                onClick={() => {
                  setParsedItems([]);
                  setParseSummary(null);
                  setUploadedFileName(null);
                  setSuggestedDeckName(null);
                  setUseSuggestedDeck(false);
                }}
                className="text-xs text-slate-400 hover:text-rose-500"
              >
                清空
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
            {parsedItems.map((item, index) => {
              const isDup = existingWordsInDeck.has(item.word.toLowerCase().trim());
              const hasFullAI = Boolean(
                item.example && item.exampleTranslation && item.synonyms && item.synonyms.length > 0
              );
              return (
                <div
                  key={item.id}
                  className={`p-3 space-y-1.5 ${
                    isDup && skipDuplicates ? "opacity-50 bg-slate-50/70 dark:bg-slate-800/30" : ""
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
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
                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      {hasFullAI && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          含例句
                        </span>
                      )}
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
                  {item.example && (
                    <div className="pl-0 sm:pl-8 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.phonetic ? `${item.phonetic} · ` : ""}
                      {item.example}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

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
            {missingAIItemsCount === 0 ? (
              <button
                type="button"
                onClick={() => handleImport(false)}
                disabled={importing || itemsReadyToImport.length === 0}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 transition"
              >
                {importing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                一键导入完整卡片 ({itemsReadyToImport.length} 张)
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleImport(false)}
                  disabled={importing || itemsReadyToImport.length === 0}
                  className="px-4 py-2.5 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
                >
                  直接导入（暂不调 AI）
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
                  AI 补全 {missingAIItemsCount} 条缺失内容并导入 ({itemsReadyToImport.length})
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import { NextRequest, NextResponse } from "next/server";
import { callAIJson } from "@/lib/ai-client";
import { AIConfig, EnrichedWordPayload } from "@/types/vocab";

export const maxDuration = 60;

interface GenerateDeckRequest {
  topic: string;
  level?: string;
  count?: number;
  excludeWords?: string[];
  aiConfig?: AIConfig;
}

interface AIGenerateDeckResponse {
  deckName?: string;
  words: Array<{
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    meaning?: string;
    example?: string;
    exampleTranslation?: string;
    synonyms?: Array<{ word: string; meaning?: string } | string>;
  }>;
}

const SYSTEM_PROMPT = `You are a top English vocabulary coach creating practical, high-value Anki flashcards for Chinese learners.
Given a topic, target difficulty level, and desired word count, generate an accurate, varied vocabulary list in strict JSON.

Output schema (JSON object):
{
  "deckName": "concise Chinese deck name based on topic (max 14 chars)",
  "words": [
    {
      "word": "English word or practical phrase",
      "phonetic": "IPA transcription with slashes, e.g. /rɪˈzɪliənt/",
      "partOfSpeech": "concise POS e.g. n. / v. / adj. / adv. / phr.",
      "meaning": "concise, accurate Chinese definition",
      "example": "natural, practical English sentence clearly showing real usage",
      "exampleTranslation": "idiomatic Chinese translation of the example sentence",
      "synonyms": [
        { "word": "synonym1", "meaning": "简短中文释义" },
        { "word": "synonym2", "meaning": "简短中文释义" }
      ]
    }
  ]
}

Rules:
- Generate the exact requested number of distinct words/phrases.
- Do NOT include any words listed in excludeWords.
- Every word must have 1 to 2 useful synonyms (never more than 2).
- Make examples realistic, modern, and natural (not textbook cliches).
- Output strict valid JSON only.`;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as GenerateDeckRequest;
    const topic = (body?.topic || "").trim();
    const level = (body?.level || "中高级 (CET-6 / 雅思 / 日常进阶)").trim();
    const count = Math.min(30, Math.max(5, Number(body?.count) || 15));
    const excludeWords = Array.isArray(body?.excludeWords)
      ? body.excludeWords.slice(0, 150).map((w) => String(w).trim()).filter(Boolean)
      : [];

    if (!topic) {
      return NextResponse.json({ error: "请输入想要学习的主题或场景" }, { status: 400 });
    }

    const userPrompt = `Topic: ${topic}
Difficulty Level: ${level}
Count: ${count} words
${excludeWords.length > 0 ? `Do NOT repeat any of these already-known words: ${excludeWords.join(", ")}` : ""}`;

    const aiResponse = await callAIJson<AIGenerateDeckResponse>(
      SYSTEM_PROMPT,
      userPrompt,
      body.aiConfig
    );

    const rawWords = Array.isArray(aiResponse?.words) ? aiResponse.words : [];
    const seen = new Set(excludeWords.map((w) => w.toLowerCase()));

    const words: EnrichedWordPayload[] = [];
    for (const item of rawWords) {
      const w = (item?.word || "").trim();
      if (!w || seen.has(w.toLowerCase())) continue;
      seen.add(w.toLowerCase());

      const synonyms = Array.isArray(item.synonyms)
        ? item.synonyms
            .slice(0, 2)
            .map((s) =>
              typeof s === "string"
                ? { word: s.trim() }
                : { word: (s?.word || "").trim(), meaning: s?.meaning?.trim() || undefined }
            )
            .filter((s) => s.word.length > 0)
        : [];

      words.push({
        word: w,
        phonetic: item.phonetic?.trim() || "",
        partOfSpeech: item.partOfSpeech?.trim() || "",
        meaning: item.meaning?.trim() || "",
        example: item.example?.trim() || "",
        exampleTranslation: item.exampleTranslation?.trim() || "",
        synonyms,
      });
    }

    return NextResponse.json({
      deckName: aiResponse?.deckName?.trim() || topic.slice(0, 14),
      words,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI 生成单词表失败，请稍后重试";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

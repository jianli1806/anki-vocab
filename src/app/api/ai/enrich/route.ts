import { NextRequest, NextResponse } from "next/server";
import { callAIJson } from "@/lib/ai-client";
import { AIConfig, EnrichedWordPayload } from "@/types/vocab";

export const maxDuration = 60;

interface EnrichInputItem {
  word: string;
  meaning?: string;
  phonetic?: string;
}

interface EnrichRequestBody {
  items: EnrichInputItem[];
  aiConfig?: AIConfig;
}

interface AIEnrichResponse {
  results: Array<{
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    meaning?: string;
    example?: string;
    exampleTranslation?: string;
    synonyms?: Array<{ word: string; meaning?: string } | string>;
  }>;
}

const SYSTEM_PROMPT = `You are a professional English vocabulary tutor helping Chinese learners build Anki flashcards.
For each input English word or phrase, return accurate, concise, high-quality study fields in strict JSON.

Output schema (JSON object):
{
  "results": [
    {
      "word": "original English word/phrase",
      "phonetic": "IPA transcription with slashes, e.g. /rɪˈzɪliənt/ (for phrases, provide key pronunciation or main IPA)",
      "partOfSpeech": "concise POS e.g. n. / v. / adj. / adv. / phr.",
      "meaning": "concise Chinese definition; if user already provided a Chinese meaning, keep and polish it without losing their meaning; if empty, generate accurate common Chinese definitions",
      "example": "one natural, practical, moderately-lengthed English sentence clearly demonstrating how the word is used",
      "exampleTranslation": "idiomatic Chinese translation of the example sentence",
      "synonyms": [
        { "word": "synonym1", "meaning": "简短中文释义" },
        { "word": "synonym2", "meaning": "简短中文释义" }
      ]
    }
  ]
}

Rules:
- Always return the EXACT same number of items in the SAME order as the input.
- Provide 1 to 2 useful synonyms per word (never more than 2).
- Never invent fake IPA or unnatural sentences.
- Output valid JSON only, no markdown commentary.`;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as EnrichRequestBody;
    const items = Array.isArray(body?.items) ? body.items.slice(0, 20) : [];

    if (items.length === 0) {
      return NextResponse.json({ error: "请提供至少一个单词" }, { status: 400 });
    }

    const userPrompt = `Please enrich these ${items.length} vocabulary items:\n${JSON.stringify(
      items.map((it) => ({
        word: it.word,
        meaning: it.meaning || "",
        phonetic: it.phonetic || "",
      })),
      null,
      2
    )}`;

    const aiResponse = await callAIJson<AIEnrichResponse>(
      SYSTEM_PROMPT,
      userPrompt,
      body.aiConfig
    );

    const rawResults = Array.isArray(aiResponse?.results) ? aiResponse.results : [];

    const normalized: EnrichedWordPayload[] = items.map((input, idx) => {
      const matched =
        rawResults[idx] ??
        rawResults.find((r) => r.word?.toLowerCase().trim() === input.word.toLowerCase().trim());

      const synonyms = Array.isArray(matched?.synonyms)
        ? matched.synonyms
            .slice(0, 2)
            .map((s) =>
              typeof s === "string"
                ? { word: s.trim() }
                : { word: (s.word || "").trim(), meaning: s.meaning?.trim() || undefined }
            )
            .filter((s) => s.word.length > 0)
        : [];

      return {
        word: input.word.trim(),
        phonetic: matched?.phonetic?.trim() || input.phonetic?.trim() || "",
        partOfSpeech: matched?.partOfSpeech?.trim() || "",
        meaning: matched?.meaning?.trim() || input.meaning?.trim() || "",
        example: matched?.example?.trim() || "",
        exampleTranslation: matched?.exampleTranslation?.trim() || "",
        synonyms,
      };
    });

    return NextResponse.json({ results: normalized });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI 生成失败，请稍后重试";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

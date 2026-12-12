import { NextRequest, NextResponse } from "next/server";
import { callAIJson } from "@/lib/ai-client";
import { AIConfig } from "@/types/vocab";

export const maxDuration = 60;

interface ParseRequestBody {
  rawText: string;
  aiConfig?: AIConfig;
}

interface AIParseResponse {
  items: Array<{
    word: string;
    meaning: string;
    phonetic?: string;
    partOfSpeech?: string;
  }>;
}

const SYSTEM_PROMPT = `You extract English vocabulary words/phrases and their Chinese meanings from messy pasted text.
Rules:
1. Strip all list numbering, bullets, timestamps, or junk markers (e.g., "1.", "(2)", "①", "No.3", "-").
2. If items have explicit numbering that is out of order (e.g. 3, 1, 2), restore them to the correct ascending numerical order.
3. If Chinese meaning appears before the English word, swap them so "word" is always the English word/phrase and "meaning" is the Chinese definition.
4. Preserve part-of-speech abbreviations (n., v., adj., etc.) and IPA phonetics if present.
5. Do not invent words not present in the input.

Output strict JSON object:
{
  "items": [
    {
      "word": "English word or phrase",
      "meaning": "Chinese definition",
      "phonetic": "optional IPA if present in text, else empty string",
      "partOfSpeech": "optional POS if present, else empty string"
    }
  ]
}`;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ParseRequestBody;
    const rawText = (body?.rawText || "").trim();

    if (!rawText) {
      return NextResponse.json({ error: "请先粘贴包含单词和释义的文本" }, { status: 400 });
    }

    const aiResponse = await callAIJson<AIParseResponse>(
      SYSTEM_PROMPT,
      `Extract and clean vocabulary entries from this text:\n\n${rawText.slice(0, 12000)}`,
      body.aiConfig
    );

    const items = (Array.isArray(aiResponse?.items) ? aiResponse.items : [])
      .filter((it) => it && typeof it.word === "string" && it.word.trim().length > 0)
      .map((it, idx) => ({
        id: `ai-parsed-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        word: it.word.trim(),
        meaning: (it.meaning || "").trim(),
        phonetic: it.phonetic?.trim() || undefined,
        partOfSpeech: it.partOfSpeech?.trim() || undefined,
      }));

    return NextResponse.json({ items });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI 智能解析失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

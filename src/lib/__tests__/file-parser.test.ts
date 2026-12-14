import { describe, expect, it } from "vitest";
import {
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
  parseVocabFileContent,
} from "@/lib/file-parser";

describe("JSON & CSV Vocabulary File Parser", () => {
  it("parses standard JSON template with deckName, examples, and synonyms", () => {
    const result = parseVocabFileContent(SAMPLE_JSON_TEMPLATE, "vocab.json");
    expect(result.format).toBe("json");
    expect(result.deckName).toBe("职场高频词汇");
    expect(result.items).toHaveLength(2);
    expect(result.alreadyEnrichedCount).toBe(2);
    expect(result.items[0]).toMatchObject({
      word: "streamline",
      phonetic: "/ˈstriːmlaɪn/",
      partOfSpeech: "v.",
      synonyms: [
        { word: "simplify", meaning: "简化" },
        { word: "optimize", meaning: "优化" },
      ],
    });
  });

  it("handles JSON wrapped in markdown code fences and string synonyms", () => {
    const fenced = "```json\n" +
      JSON.stringify([
        {
          word: "pragmatic",
          meaning: "务实的",
          synonyms: ["practical(实际的)", "realistic"],
        },
      ]) +
      "\n```";

    const result = parseVocabFileContent(fenced, "ai-reply.txt");
    expect(result.format).toBe("json");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].synonyms).toEqual([
      { word: "practical", meaning: "实际的" },
      { word: "realistic" },
    ]);
  });

  it("parses standard CSV template with quoted commas and UTF-8 BOM", () => {
    const result = parseVocabFileContent(SAMPLE_CSV_TEMPLATE, "vocab.csv");
    expect(result.format).toBe("csv");
    expect(result.items).toHaveLength(2);
    expect(result.alreadyEnrichedCount).toBe(2);
    expect(result.items[1].word).toBe("consensus");
    expect(result.items[1].example).toContain("After an hour of discussion, the team");
    expect(result.items[1].synonyms).toEqual([
      { word: "agreement", meaning: "一致同意" },
      { word: "harmony", meaning: "一致" },
    ]);
  });

  it("parses CSV with Chinese headers and minimal 2-column CSV without headers", () => {
    const zhCsv = `单词,中文释义,同义词\nresilient,有韧性的,"adaptable; tough"`;
    const r1 = parseVocabFileContent(zhCsv, "words.csv");
    expect(r1.items[0]).toMatchObject({
      word: "resilient",
      meaning: "有韧性的",
      synonyms: [{ word: "adaptable" }, { word: "tough" }],
    });

    const minimalCsv = `ephemeral,短暂的\ncatalyst,催化剂`;
    const r2 = parseVocabFileContent(minimalCsv, "simple.csv");
    expect(r2.items.map((i) => i.word)).toEqual(["ephemeral", "catalyst"]);
    expect(r2.alreadyEnrichedCount).toBe(0);
  });
});

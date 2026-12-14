import { ParsedWordItem, Synonym } from "@/types/vocab";

export interface ImportedCardItem extends ParsedWordItem {
  example?: string;
  exampleTranslation?: string;
  synonyms?: Synonym[];
}

export interface FileParseResult {
  format: "json" | "csv";
  deckName?: string;
  items: ImportedCardItem[];
  alreadyEnrichedCount: number;
}

export const EXTERNAL_AI_PROMPT = `请帮我生成 30 个【替换成你的主题，如：日常口语高频 / 职场商务 / 雅思阅读】英文单词表，严格按照以下 JSON 格式输出（不要输出多余解释，方便我直接保存为 .json 文件一键上传到背单词 App）：

{
  "deckName": "日常口语高频词",
  "words": [
    {
      "word": "resilient",
      "phonetic": "/rɪˈzɪliənt/",
      "partOfSpeech": "adj.",
      "meaning": "有韧性的；能迅速恢复的",
      "example": "Children are often remarkably resilient in the face of sudden change.",
      "exampleTranslation": "面对突如其来的变化，孩子们往往表现出惊人的适应力。",
      "synonyms": [
        { "word": "adaptable", "meaning": "适应力强的" },
        { "word": "tough", "meaning": "坚韧的" }
      ]
    }
  ]
}

要求：
1. 每个单词必须包含英文 word、IPA 音标 phonetic、词性 partOfSpeech、中文释义 meaning、地道英文例句 example、例句中文翻译 exampleTranslation、以及 1-2 个常用同义词 synonyms。
2. 输出严格合法的 UTF-8 JSON，直接可保存为 vocab.json 上传。`;

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  {
    deckName: "职场高频词汇",
    words: [
      {
        word: "streamline",
        phonetic: "/ˈstriːmlaɪn/",
        partOfSpeech: "v.",
        meaning: "简化；使（流程）更高效",
        example: "We introduced new tools to streamline our weekly reporting process.",
        exampleTranslation: "我们引入了新工具来简化每周的汇报流程。",
        synonyms: [
          { word: "simplify", meaning: "简化" },
          { word: "optimize", meaning: "优化" },
        ],
      },
      {
        word: "consensus",
        phonetic: "/kənˈsensəs/",
        partOfSpeech: "n.",
        meaning: "共识；一致意见",
        example: "After an hour of discussion, the team finally reached a consensus.",
        exampleTranslation: "经过一小时的讨论，团队终于达成了共识。",
        synonyms: [
          { word: "agreement", meaning: "一致同意" },
          { word: "harmony", meaning: "一致" },
        ],
      },
    ],
  },
  null,
  2
);

export const SAMPLE_CSV_TEMPLATE = `\uFEFFword,meaning,phonetic,partOfSpeech,example,exampleTranslation,synonyms
streamline,简化；使流程更高效,/ˈstriːmlaɪn/,v.,"We introduced new tools to streamline our weekly reporting process.","我们引入了新工具来简化每周的汇报流程。","simplify(简化); optimize(优化)"
consensus,共识；一致意见,/kənˈsensəs/,n.,"After an hour of discussion, the team finally reached a consensus.","经过一小时的讨论，团队终于达成了共识。","agreement(一致同意); harmony(一致)"
`;

function makeItemId(idx: number): string {
  return `file-${idx}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSynonyms(raw: unknown): Synonym[] {
  if (!raw) return [];

  if (Array.isArray(raw)) {
    return raw
      .slice(0, 2)
      .map((entry): Synonym | null => {
        if (typeof entry === "string") {
          return parseSingleSynonymString(entry);
        }
        if (entry && typeof entry === "object") {
          const obj = entry as Record<string, unknown>;
          const w = String(obj.word ?? obj.term ?? "").trim();
          const m = String(obj.meaning ?? obj.zh ?? obj.translation ?? "").trim();
          if (!w) return null;
          return m ? { word: w, meaning: m } : { word: w };
        }
        return null;
      })
      .filter((s): s is Synonym => Boolean(s && s.word));
  }

  if (typeof raw === "string") {
    return raw
      .split(/[;；,，/|]+/)
      .map((part) => parseSingleSynonymString(part))
      .filter((s): s is Synonym => Boolean(s && s.word))
      .slice(0, 2);
  }

  return [];
}

function parseSingleSynonymString(text: string): Synonym | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // Matches "adaptable(适应力强的)" or "adaptable（适应力强的）" or "adaptable - 适应力强的"
  const parenMatch = trimmed.match(/^([A-Za-z][A-Za-z\s'\-]*?)\s*[（(]([^)）]+)[)）]$/);
  if (parenMatch) {
    return { word: parenMatch[1].trim(), meaning: parenMatch[2].trim() };
  }
  const dashMatch = trimmed.match(/^([A-Za-z][A-Za-z\s'\-]*?)\s*[-–—:：]\s*(.+)$/);
  if (dashMatch) {
    return { word: dashMatch[1].trim(), meaning: dashMatch[2].trim() };
  }
  return { word: trimmed };
}

function normalizeRecord(raw: Record<string, unknown>, idx: number): ImportedCardItem | null {
  const word = String(
    raw.word ?? raw.term ?? raw.english ?? raw.front ?? raw["单词"] ?? raw["英文"] ?? ""
  ).trim();
  if (!word) return null;

  const meaning = String(
    raw.meaning ??
      raw.definition ??
      raw.chinese ??
      raw.zh ??
      raw.back ??
      raw["中文释义"] ??
      raw["释义"] ??
      raw["中文"] ??
      ""
  ).trim();

  const phonetic = String(raw.phonetic ?? raw.ipa ?? raw.pronunciation ?? raw["音标"] ?? "").trim();
  const partOfSpeech = String(raw.partOfSpeech ?? raw.pos ?? raw["词性"] ?? "").trim();
  const example = String(
    raw.example ?? raw.sentence ?? raw.exampleSentence ?? raw["例句"] ?? raw["英文例句"] ?? ""
  ).trim();
  const exampleTranslation = String(
    raw.exampleTranslation ??
      raw.exampleZh ??
      raw.sentenceTranslation ??
      raw.translation ??
      raw["例句翻译"] ??
      raw["例句中文翻译"] ??
      raw["翻译"] ??
      ""
  ).trim();
  const synonyms = normalizeSynonyms(raw.synonyms ?? raw.synonym ?? raw["同义词"]);

  return {
    id: makeItemId(idx),
    word,
    meaning,
    phonetic: phonetic || undefined,
    partOfSpeech: partOfSpeech || undefined,
    example: example || undefined,
    exampleTranslation: exampleTranslation || undefined,
    synonyms,
  };
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, embedded commas/newlines, and escaped quotes.
 */
function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

const CSV_HEADER_ALIASES: Record<string, string> = {
  word: "word",
  term: "word",
  english: "word",
  front: "word",
  单词: "word",
  英文: "word",
  词汇: "word",

  meaning: "meaning",
  definition: "meaning",
  chinese: "meaning",
  zh: "meaning",
  back: "meaning",
  释义: "meaning",
  中文: "meaning",
  中文释义: "meaning",

  phonetic: "phonetic",
  ipa: "phonetic",
  pronunciation: "phonetic",
  音标: "phonetic",

  partofspeech: "partOfSpeech",
  pos: "partOfSpeech",
  词性: "partOfSpeech",

  example: "example",
  sentence: "example",
  examplesentence: "example",
  例句: "example",
  英文例句: "example",

  exampletranslation: "exampleTranslation",
  examplezh: "exampleTranslation",
  sentencetranslation: "exampleTranslation",
  translation: "exampleTranslation",
  翻译: "exampleTranslation",
  例句翻译: "exampleTranslation",
  例句中文翻译: "exampleTranslation",

  synonyms: "synonyms",
  synonym: "synonyms",
  同义词: "synonyms",
};

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.replace(/^\uFEFF/, "").trim();
  const match = trimmed.match(/^```(?:json|csv)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function tryParseJsonContent(content: string): FileParseResult | null {
  const cleaned = stripMarkdownFences(content);
  if (!cleaned.startsWith("{") && !cleaned.startsWith("[")) {
    return null;
  }

  const parsed = JSON.parse(cleaned) as unknown;
  let deckName: string | undefined;
  let list: unknown[] = [];

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.deckName === "string" && obj.deckName.trim()) {
      deckName = obj.deckName.trim();
    } else if (typeof obj.name === "string" && obj.name.trim()) {
      deckName = obj.name.trim();
    }
    const candidate = obj.words ?? obj.cards ?? obj.items ?? obj.vocabulary ?? obj.list;
    if (Array.isArray(candidate)) {
      list = candidate;
    }
  }

  const items: ImportedCardItem[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (entry && typeof entry === "object") {
      const normalized = normalizeRecord(entry as Record<string, unknown>, i);
      if (normalized) items.push(normalized);
    }
  }

  const alreadyEnrichedCount = items.filter((it) => Boolean(it.example && it.exampleTranslation)).length;
  return {
    format: "json",
    deckName,
    items,
    alreadyEnrichedCount,
  };
}

function parseCsvContent(content: string): FileParseResult {
  const rows = parseCsvRows(stripMarkdownFences(content));
  if (rows.length === 0) {
    return { format: "csv", items: [], alreadyEnrichedCount: 0 };
  }

  // Detect whether row 0 is a header row
  const firstRowNormalized = rows[0].map((cell) =>
    CSV_HEADER_ALIASES[cell.toLowerCase().replace(/[\s_-]+/g, "")]
  );
  const hasHeader = firstRowNormalized.filter(Boolean).length >= 1 && firstRowNormalized.includes("word");

  const headers: string[] = hasHeader
    ? rows[0].map((cell, idx) => {
        const mapped = CSV_HEADER_ALIASES[cell.toLowerCase().replace(/[\s_-]+/g, "")];
        return mapped || `col_${idx}`;
      })
    : ["word", "meaning", "phonetic", "partOfSpeech", "example", "exampleTranslation", "synonyms"];

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const items: ImportedCardItem[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i];
    const record: Record<string, unknown> = {};
    for (let c = 0; c < row.length && c < headers.length; c += 1) {
      record[headers[c]] = row[c];
    }
    const normalized = normalizeRecord(record, i);
    if (normalized) items.push(normalized);
  }

  const alreadyEnrichedCount = items.filter((it) => Boolean(it.example && it.exampleTranslation)).length;
  return {
    format: "csv",
    items,
    alreadyEnrichedCount,
  };
}

/**
 * Parses an uploaded vocabulary file (.json or .csv, or .txt containing JSON/CSV).
 */
export function parseVocabFileContent(content: string, filename: string = ""): FileParseResult {
  const lowerName = filename.toLowerCase();
  const trimmed = stripMarkdownFences(content);

  if (lowerName.endsWith(".json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const jsonResult = tryParseJsonContent(content);
      if (jsonResult) return jsonResult;
    } catch (err) {
      if (lowerName.endsWith(".json")) {
        throw new Error(
          `JSON 文件格式有误，请检查括号或引号是否完整：${err instanceof Error ? err.message : ""}`
        );
      }
    }
  }

  return parseCsvContent(content);
}

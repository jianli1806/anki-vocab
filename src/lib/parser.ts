import { ParsedWordItem } from "@/types/vocab";

const CIRCLED_NUMBERS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";

const POS_PATTERN =
  /\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|int|interj|art|num|aux|phr|pl)\.(?:\/(?:n|v|vt|vi|adj|adv|prep|conj)\.)*/i;

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const LATIN_WORD_REGEX = /[A-Za-z]/;

export interface ParseResult {
  items: ParsedWordItem[];
  reorderedByNumber: boolean;
  strippedNumbersCount: number;
  unparsedLines: string[];
}

function makeTempId(idx: number): string {
  return `parsed-${idx}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Strip leading list numbering or bullet symbols and return the detected numeric index if present.
 */
function stripLeadingNumber(line: string): { text: string; index?: number; stripped: boolean } {
  const trimmed = line.trim();

  // Circled numbers ①-⑳
  if (trimmed.length > 0 && CIRCLED_NUMBERS.includes(trimmed[0])) {
    const idx = CIRCLED_NUMBERS.indexOf(trimmed[0]) + 1;
    return {
      text: trimmed.slice(1).replace(/^[\s.、:：)\]-]+/, "").trim(),
      index: idx,
      stripped: true,
    };
  }

  // Patterns like:
  // "1. ", "1、", "01)", "(1)", "[1]", "（1）", "No.1 ", "第1个 ", "1 - ", "1: "
  const numMatch = trimmed.match(
    /^(?:(?:No\.?|#)\s*(\d+)|[([【（]\s*(\d+)\s*[)\]】）]|第\s*(\d+)\s*[个条项词]?|(\d{1,4})(?:\s*[.、。:：)）\]】]|\s+[-–—]\s+|\s+(?=[A-Za-z\u4e00-\u9fff])))[\s:：\-–—.]*/i
  );

  if (numMatch) {
    const numStr = numMatch[1] || numMatch[2] || numMatch[3] || numMatch[4];
    const index = numStr ? parseInt(numStr, 10) : undefined;
    const rest = trimmed.slice(numMatch[0].length).trim();
    if (rest.length > 0) {
      return { text: rest, index, stripped: true };
    }
    return { text: "", index, stripped: true };
  }

  // Bullets: -, *, •, ·, ▪, ▸, ✓
  const bulletMatch = trimmed.match(/^[-*•·▪▸►➤✓✔◆◇○●]\s+/);
  if (bulletMatch) {
    return {
      text: trimmed.slice(bulletMatch[0].length).trim(),
      stripped: true,
    };
  }

  return { text: trimmed, stripped: false };
}

/**
 * Split a single line that contains multiple inline numbered items, e.g.:
 * "1. apple 苹果 2. banana 香蕉 3. cherry 樱桃"
 */
function splitInlineNumberedItems(rawText: string): string[] {
  const initialLines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");

  const expanded: string[] = [];

  for (const line of initialLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Detect multiple inline numbered items like "1. foo 解释 2. bar 解释"
    const inlineNumberMatches = trimmed.match(/(?:^|\s)\d{1,3}[.、)）]\s*[A-Za-z\u4e00-\u9fff]/g);
    if (inlineNumberMatches && inlineNumberMatches.length >= 2) {
      const parts = trimmed.split(/(?=\s+\d{1,3}[.、)）]\s*[A-Za-z\u4e00-\u9fff])/);
      for (const p of parts) {
        if (p.trim()) expanded.push(p.trim());
      }
    } else {
      expanded.push(trimmed);
    }
  }

  return expanded;
}

/**
 * Extract IPA phonetic notation like /əˈbændən/ or [ə'bændən] from a string.
 */
function extractPhonetic(text: string): { cleaned: string; phonetic?: string } {
  // Match /.../ or [...] containing IPA or phonetic characters, not pure Chinese
  const match = text.match(/(?:^|\s)([/[][^/[\]\u4e00-\u9fff]{2,35}[/\]])(?=\s|$|[a-z]+\.|[\u4e00-\u9fff])/);
  if (match) {
    const candidate = match[1];
    // Avoid mistaking [1] or /v./ for phonetic
    if (!/^\[\d+\]$/.test(candidate) && !/^\/[a-z]{1,3}\.\/$/i.test(candidate)) {
      const cleaned = (text.slice(0, match.index) + " " + text.slice((match.index ?? 0) + match[0].length))
        .replace(/\s+/g, " ")
        .trim();
      return { cleaned, phonetic: candidate };
    }
  }
  return { cleaned: text };
}

function isPureEnglishLike(s: string): boolean {
  return LATIN_WORD_REGEX.test(s) && !CJK_REGEX.test(s);
}

function isPureChineseLike(s: string): boolean {
  return CJK_REGEX.test(s) && !/[A-Za-z]{2,}/.test(s.replace(POS_PATTERN, ""));
}

function cleanWord(word: string): string {
  return word
    .replace(/^[\s\-–—:：|/,;，；"'“”‘’()（）]+/, "")
    .replace(/[\s\-–—:：|/,;，；"'“”‘’()（）]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanMeaning(meaning: string): string {
  return meaning
    .replace(/^[\s\-–—:：|=→=>]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Try to parse a single normalized line into { word, meaning, phonetic, partOfSpeech }.
 */
function parseSingleLine(
  text: string
): { word: string; meaning: string; phonetic?: string; partOfSpeech?: string } | null {
  const { cleaned, phonetic } = extractPhonetic(text);

  // Case 1: Tab-separated (Excel / Notion / Anki / Youdao export)
  if (cleaned.includes("\t")) {
    const cols = cleaned
      .split("\t")
      .map((c) => c.trim())
      .filter(Boolean);
    if (cols.length >= 2) {
      // Detect if column 0 is Chinese and column 1 is English (reversed order)
      if (isPureChineseLike(cols[0]) && isPureEnglishLike(cols[1])) {
        return {
          word: cleanWord(cols[1]),
          meaning: cleanMeaning([cols[0], ...cols.slice(2)].join(" ")),
          phonetic,
        };
      }
      // If middle col looks like phonetic
      let word = cols[0];
      let meaningCols = cols.slice(1);
      let foundPhonetic = phonetic;
      if (!foundPhonetic && meaningCols.length >= 2 && /^[/[].*[/\]]$/.test(meaningCols[0])) {
        foundPhonetic = meaningCols[0];
        meaningCols = meaningCols.slice(1);
      }
      return {
        word: cleanWord(word),
        meaning: cleanMeaning(meaningCols.join(" ")),
        phonetic: foundPhonetic,
      };
    }
  }

  // Case 2: Explicit strong separator (—, –, |, :, ：, =, →, " - ")
  const sepMatch = cleaned.match(/^(.+?)\s*(?:[|｜=→：:]|\s+[-–—]\s+|[—–])\s*(.+)$/);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (CJK_REGEX.test(left) && isPureEnglishLike(right)) {
      return {
        word: cleanWord(right),
        meaning: cleanMeaning(left),
        phonetic,
      };
    }
    if (LATIN_WORD_REGEX.test(left) && CJK_REGEX.test(right)) {
      return {
        word: cleanWord(left),
        meaning: cleanMeaning(right),
        phonetic,
      };
    }
  }

  // Case 3: English followed by POS marker (e.g. "abandon v. 放弃")
  const posSplitMatch = cleaned.match(
    /^([A-Za-z][A-Za-z\s'\-./()]*?)\s+((?:n|v|vt|vi|adj|adv|prep|conj|pron|int|interj|art|num|aux|phr|pl)\.(?:\/(?:n|v|vt|vi|adj|adv|prep|conj)\.)*.*)$/i
  );
  if (posSplitMatch && CJK_REGEX.test(posSplitMatch[2])) {
    const posMatch = posSplitMatch[2].match(POS_PATTERN);
    return {
      word: cleanWord(posSplitMatch[1]),
      meaning: cleanMeaning(posSplitMatch[2]),
      phonetic,
      partOfSpeech: posMatch ? posMatch[0] : undefined,
    };
  }

  // Case 4: English word/phrase followed directly by Chinese (e.g. "take advantage of 利用")
  const enThenZh = cleaned.match(
    /^([A-Za-z][A-Za-z0-9\s'\-/()]*?[A-Za-z0-9)])\s*([（(]?[\u4e00-\u9fff].*)$/
  );
  if (enThenZh) {
    return {
      word: cleanWord(enThenZh[1]),
      meaning: cleanMeaning(enThenZh[2]),
      phonetic,
    };
  }

  // Case 5: Reversed — Chinese first, then English word/phrase (e.g. "放弃，抛弃 abandon")
  const zhThenEn = cleaned.match(
    /^([\u4e00-\u9fff][\u4e00-\u9fff\u3000-\u303f\uff00-\uffef\s;；,，、()（）a-z.]*?)\s+([A-Za-z][A-Za-z\s'\-]{1,60})$/
  );
  if (zhThenEn && !CJK_REGEX.test(zhThenEn[2])) {
    return {
      word: cleanWord(zhThenEn[2]),
      meaning: cleanMeaning(zhThenEn[1]),
      phonetic,
    };
  }

  return null;
}

/**
 * Smart local parser for pasted word lists.
 * - Strips numbering (1., 1、, (1), [1], ①, bullets, etc.)
 * - Fixes reversed order (Chinese + English -> English + Chinese)
 * - Pairs multi-line alternating entries (word on line 1, meaning on line 2)
 * - Detects and optionally restores numerical ordering if pasted out of order
 */
export function parseWordList(rawText: string, sortByOriginalNumber: boolean = true): ParseResult {
  const lines = splitInlineNumberedItems(rawText);
  const items: ParsedWordItem[] = [];
  const unparsedLines: string[] = [];
  let strippedNumbersCount = 0;

  // Pre-strip numbers for each line
  const preprocessed = lines.map((raw) => {
    const stripped = stripLeadingNumber(raw);
    if (stripped.stripped) strippedNumbersCount += 1;
    return { raw, ...stripped };
  });

  let i = 0;
  while (i < preprocessed.length) {
    const curr = preprocessed[i];

    // Skip standalone number line like "1." and carry its index to the next line
    if (!curr.text && curr.index !== undefined && i + 1 < preprocessed.length) {
      preprocessed[i + 1].index = preprocessed[i + 1].index ?? curr.index;
      i += 1;
      continue;
    }
    if (!curr.text) {
      i += 1;
      continue;
    }

    // Attempt single-line parse first
    const single = parseSingleLine(curr.text);
    if (single && single.word && single.meaning) {
      items.push({
        id: makeTempId(items.length),
        word: single.word,
        meaning: single.meaning,
        phonetic: single.phonetic,
        partOfSpeech: single.partOfSpeech,
        originalIndex: curr.index,
        rawLine: curr.raw,
      });
      i += 1;
      continue;
    }

    // Attempt multi-line pairing (e.g., line 1 = English word, line 2 = phonetic or Chinese meaning)
    if (i + 1 < preprocessed.length) {
      const next = preprocessed[i + 1];
      const { cleaned: currClean, phonetic: currPhonetic } = extractPhonetic(curr.text);

      // Pattern A: English line + phonetic line + Chinese line (3 lines)
      if (
        isPureEnglishLike(currClean) &&
        /^[/[].*[/\]]$/.test(next.text) &&
        i + 2 < preprocessed.length &&
        CJK_REGEX.test(preprocessed[i + 2].text)
      ) {
        items.push({
          id: makeTempId(items.length),
          word: cleanWord(currClean),
          phonetic: next.text,
          meaning: cleanMeaning(preprocessed[i + 2].text),
          originalIndex: curr.index,
          rawLine: `${curr.raw} | ${next.raw} | ${preprocessed[i + 2].raw}`,
        });
        i += 3;
        continue;
      }

      // Pattern B: English line + Chinese line
      if (isPureEnglishLike(currClean) && CJK_REGEX.test(next.text) && !parseSingleLine(next.text)) {
        const { cleaned: nextClean, phonetic: nextPhonetic } = extractPhonetic(next.text);
        items.push({
          id: makeTempId(items.length),
          word: cleanWord(currClean),
          meaning: cleanMeaning(nextClean),
          phonetic: currPhonetic || nextPhonetic,
          originalIndex: curr.index,
          rawLine: `${curr.raw} | ${next.raw}`,
        });
        i += 2;
        continue;
      }

      // Pattern C: Chinese line + English line (reversed 2-line)
      if (isPureChineseLike(curr.text) && isPureEnglishLike(next.text)) {
        const { cleaned: nextClean, phonetic: nextPhonetic } = extractPhonetic(next.text);
        items.push({
          id: makeTempId(items.length),
          word: cleanWord(nextClean),
          meaning: cleanMeaning(curr.text),
          phonetic: nextPhonetic,
          originalIndex: curr.index ?? next.index,
          rawLine: `${curr.raw} | ${next.raw}`,
        });
        i += 2;
        continue;
      }
    }

    // Fallback: English-only line (user can still let AI generate meaning!)
    if (isPureEnglishLike(curr.text) && curr.text.length <= 60) {
      const { cleaned, phonetic } = extractPhonetic(curr.text);
      items.push({
        id: makeTempId(items.length),
        word: cleanWord(cleaned),
        meaning: "",
        phonetic,
        originalIndex: curr.index,
        rawLine: curr.raw,
      });
      i += 1;
      continue;
    }

    unparsedLines.push(curr.raw);
    i += 1;
  }

  // Check if numbered items were out of order and sort if requested
  let reorderedByNumber = false;
  const indexedItems = items.filter((item) => item.originalIndex !== undefined);
  if (sortByOriginalNumber && indexedItems.length >= 2 && indexedItems.length >= items.length * 0.6) {
    const isAlreadySorted = indexedItems.every(
      (item, idx) => idx === 0 || (item.originalIndex ?? 0) >= (indexedItems[idx - 1].originalIndex ?? 0)
    );
    if (!isAlreadySorted) {
      items.sort((a, b) => {
        const ia = a.originalIndex ?? Number.MAX_SAFE_INTEGER;
        const ib = b.originalIndex ?? Number.MAX_SAFE_INTEGER;
        return ia - ib;
      });
      reorderedByNumber = true;
    }
  }

  return {
    items,
    reorderedByNumber,
    strippedNumbersCount,
    unparsedLines,
  };
}

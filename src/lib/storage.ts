import { createNewCard } from "@/lib/sm2";
import { AppSettings, DEFAULT_SETTINGS, DailyStats, Deck, VocabCard } from "@/types/vocab";

const KEYS = {
  DECKS: "ankivocab_decks_v1",
  CARDS: "ankivocab_cards_v1",
  STATS: "ankivocab_stats_v1",
  SETTINGS: "ankivocab_settings_v1",
  SEEDED: "ankivocab_seeded_v1",
};

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultSeedData(): { decks: Deck[]; cards: VocabCard[] } {
  const now = Date.now();
  const deckId = "deck_starter";
  const starterDeck: Deck = {
    id: deckId,
    name: "核心高频词汇（示例）",
    description: "内置示例词库，可立即体验 Anki 复习流程，也可随时导入自己的单词表",
    newCardsPerDay: 20,
    maxReviewsPerDay: 200,
    createdAt: now,
    updatedAt: now,
  };

  const sampleWords = [
    {
      word: "resilient",
      phonetic: "/rɪˈzɪliənt/",
      partOfSpeech: "adj.",
      meaning: "adj. 有韧性的；能迅速恢复的；适应力强的",
      example: "Children are often remarkably resilient in the face of sudden change.",
      exampleTranslation: "面对突如其来的变化，孩子们往往表现出惊人的适应力。",
      synonyms: [
        { word: "adaptable", meaning: "适应力强的" },
        { word: "tough", meaning: "坚韧的" },
      ],
    },
    {
      word: "ubiquitous",
      phonetic: "/juːˈbɪkwɪtəs/",
      partOfSpeech: "adj.",
      meaning: "adj. 无处不在的；普遍存在的",
      example: "Smartphones have become ubiquitous in modern daily life.",
      exampleTranslation: "智能手机在现代日常生活中已经无处不在。",
      synonyms: [
        { word: "omnipresent", meaning: "无所不在的" },
        { word: "pervasive", meaning: "普遍渗透的" },
      ],
    },
    {
      word: "pragmatic",
      phonetic: "/præɡˈmætɪk/",
      partOfSpeech: "adj.",
      meaning: "adj. 务实的；实用主义的",
      example: "We need a pragmatic approach to solve this budget shortage quickly.",
      exampleTranslation: "我们需要一种务实的方法来迅速解决预算短缺的问题。",
      synonyms: [
        { word: "practical", meaning: "实际的" },
        { word: "realistic", meaning: "现实的" },
      ],
    },
    {
      word: "ephemeral",
      phonetic: "/ɪˈfemərəl/",
      partOfSpeech: "adj.",
      meaning: "adj. 短暂的；瞬息的",
      example: "Fame on social media is often ephemeral, fading within a few weeks.",
      exampleTranslation: "社交媒体上的名气往往转瞬即逝，几周内就会消退。",
      synonyms: [
        { word: "fleeting", meaning: "转瞬即逝的" },
        { word: "transient", meaning: "短暂的" },
      ],
    },
    {
      word: "catalyst",
      phonetic: "/ˈkætəlɪst/",
      partOfSpeech: "n.",
      meaning: "n. 催化剂；促使变化的人或事",
      example: "The new policy acted as a catalyst for rapid innovation in clean energy.",
      exampleTranslation: "这项新政策成为了清洁能源领域快速创新的催化剂。",
      synonyms: [
        { word: "stimulus", meaning: "刺激因素" },
        { word: "spark", meaning: "导火索；火花" },
      ],
    },
  ];

  const cards = sampleWords.map((w, idx) =>
    createNewCard({
      id: `card_starter_${idx + 1}`,
      deckId,
      ...w,
      now: now + idx * 1000,
    })
  );

  return { decks: [starterDeck], cards };
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadLocalState(): {
  decks: Deck[];
  cards: VocabCard[];
  stats: Record<string, DailyStats>;
  settings: AppSettings;
} {
  if (typeof window === "undefined") {
    return { decks: [], cards: [], stats: {}, settings: DEFAULT_SETTINGS };
  }

  const seeded = window.localStorage.getItem(KEYS.SEEDED);
  let decks = safeParse<Deck[]>(window.localStorage.getItem(KEYS.DECKS), []);
  let cards = safeParse<VocabCard[]>(window.localStorage.getItem(KEYS.CARDS), []);
  const stats = safeParse<Record<string, DailyStats>>(window.localStorage.getItem(KEYS.STATS), {});
  const savedSettings = safeParse<Partial<AppSettings>>(
    window.localStorage.getItem(KEYS.SETTINGS),
    {}
  );

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...savedSettings,
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...(savedSettings.ai ?? {}),
    },
  };

  if (!seeded && decks.length === 0 && cards.length === 0) {
    const seed = createDefaultSeedData();
    decks = seed.decks;
    cards = seed.cards;
    saveLocalDecks(decks);
    saveLocalCards(cards);
    window.localStorage.setItem(KEYS.SEEDED, "1");
  }

  return { decks, cards, stats, settings };
}

export function saveLocalDecks(decks: Deck[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEYS.DECKS, JSON.stringify(decks));
}

export function saveLocalCards(cards: VocabCard[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEYS.CARDS, JSON.stringify(cards));
}

export function saveLocalStats(stats: Record<string, DailyStats>): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEYS.STATS, JSON.stringify(stats));
}

export function saveLocalSettings(settings: AppSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function getRawLocalDataForMigration(): {
  decks: Deck[];
  cards: VocabCard[];
  stats: Record<string, DailyStats>;
} {
  if (typeof window === "undefined") {
    return { decks: [], cards: [], stats: {} };
  }
  return {
    decks: safeParse<Deck[]>(window.localStorage.getItem(KEYS.DECKS), []),
    cards: safeParse<VocabCard[]>(window.localStorage.getItem(KEYS.CARDS), []),
    stats: safeParse<Record<string, DailyStats>>(window.localStorage.getItem(KEYS.STATS), {}),
  };
}

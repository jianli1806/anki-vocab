export type CardState = "new" | "learning" | "review" | "relearning";

/**
 * 1 = Again (重来)
 * 2 = Hard (困难)
 * 3 = Good (良好)
 * 4 = Easy (简单)
 */
export type Rating = 1 | 2 | 3 | 4;

export interface Synonym {
  word: string;
  meaning?: string;
}

export interface VocabCard {
  id: string;
  deckId: string;
  word: string;
  meaning: string;
  phonetic?: string;
  partOfSpeech?: string;
  example?: string;
  exampleTranslation?: string;
  synonyms: Synonym[];
  note?: string;

  // Anki SM-2 scheduling fields
  state: CardState;
  stepIndex: number;
  easeFactor: number;
  interval: number; // days (used for review & relearning post-graduation interval)
  dueAt: number; // epoch ms
  reps: number;
  lapses: number;
  lastReviewedAt?: number;

  createdAt: number;
  updatedAt: number;
}

export interface Deck {
  id: string;
  name: string;
  description?: string;
  newCardsPerDay: number;
  maxReviewsPerDay: number;
  createdAt: number;
  updatedAt: number;
}

export interface DailyStats {
  dateKey: string; // YYYY-MM-DD
  newStudied: number;
  reviewed: number;
  againCount: number;
  hardCount: number;
  goodCount: number;
  easyCount: number;
}

export interface AIConfig {
  provider: "server-default" | "gemini" | "openai";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface AppSettings {
  accent: "en-US" | "en-GB";
  speechEngine: "auto" | "browser" | "online";
  speechRate: number;
  autoPlayAudio: boolean;
  showPhoneticOnFront: boolean;
  learningSteps: number[]; // minutes
  relearningSteps: number[]; // minutes
  graduatingInterval: number; // days
  easyInterval: number; // days
  lapseNewInterval: number; // 0..1 multiplier
  newCardsPerDay: number;
  maxReviewsPerDay: number;
  theme: "light" | "dark" | "system";
  ai: AIConfig;
}

export interface ParsedWordItem {
  id: string;
  word: string;
  meaning: string;
  phonetic?: string;
  partOfSpeech?: string;
  originalIndex?: number;
  rawLine?: string;
}

export interface EnrichedWordPayload {
  word: string;
  phonetic: string;
  partOfSpeech?: string;
  meaning: string;
  example: string;
  exampleTranslation: string;
  synonyms: Synonym[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  accent: "en-US",
  speechEngine: "auto",
  speechRate: 0.95,
  autoPlayAudio: true,
  showPhoneticOnFront: false,
  learningSteps: [1, 10],
  relearningSteps: [10],
  graduatingInterval: 1,
  easyInterval: 4,
  lapseNewInterval: 0,
  newCardsPerDay: 20,
  maxReviewsPerDay: 200,
  theme: "light",
  ai: {
    provider: "server-default",
    apiKey: "",
    baseUrl: "",
    model: "",
  },
};

import { AppSettings, CardState, DEFAULT_SETTINGS, Rating, VocabCard } from "@/types/vocab";

const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_EASE = 1.3;
const STARTING_EASE = 2.5;
const HARD_MULTIPLIER = 1.2;
const EASY_BONUS = 1.3;

export interface SM2Config {
  learningSteps: number[]; // minutes, e.g. [1, 10]
  relearningSteps: number[]; // minutes, e.g. [10]
  graduatingInterval: number; // days, e.g. 1
  easyInterval: number; // days, e.g. 4
  lapseNewInterval: number; // 0..1, e.g. 0 => reset to 1 day
}

export interface ScheduleOutcome {
  state: CardState;
  stepIndex: number;
  easeFactor: number;
  interval: number; // days
  dueAt: number; // epoch ms
  reps: number;
  lapses: number;
  delayMs: number;
  label: string;
}

export function extractSM2Config(settings?: Partial<AppSettings>): SM2Config {
  return {
    learningSteps:
      settings?.learningSteps && settings.learningSteps.length > 0
        ? settings.learningSteps
        : DEFAULT_SETTINGS.learningSteps,
    relearningSteps:
      settings?.relearningSteps && settings.relearningSteps.length > 0
        ? settings.relearningSteps
        : DEFAULT_SETTINGS.relearningSteps,
    graduatingInterval: settings?.graduatingInterval ?? DEFAULT_SETTINGS.graduatingInterval,
    easyInterval: settings?.easyInterval ?? DEFAULT_SETTINGS.easyInterval,
    lapseNewInterval: settings?.lapseNewInterval ?? DEFAULT_SETTINGS.lapseNewInterval,
  };
}

export function formatIntervalLabel(delayMs: number): string {
  const minutes = delayMs / MIN_MS;
  if (minutes < 1) {
    return "<1分钟";
  }
  if (minutes < 60) {
    return `${Math.round(minutes)}分钟`;
  }
  const hours = minutes / 60;
  if (hours < 24) {
    return `${Math.round(hours)}小时`;
  }
  const days = delayMs / DAY_MS;
  if (days < 30) {
    return `${Math.round(days)}天`;
  }
  if (days < 365) {
    const months = (days / 30).toFixed(1).replace(/\.0$/, "");
    return `${months}个月`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, "");
  return `${years}年`;
}

/**
 * Classic Anki SM-2 scheduler.
 * Pure function: returns next scheduling fields for a given card and rating (1-4).
 */
export function scheduleCard(
  card: VocabCard,
  rating: Rating,
  now: number = Date.now(),
  config: SM2Config = extractSM2Config()
): ScheduleOutcome {
  const steps = config.learningSteps.length > 0 ? config.learningSteps : [1, 10];
  const relearnSteps = config.relearningSteps.length > 0 ? config.relearningSteps : [10];
  const ease = Math.max(MIN_EASE, card.easeFactor || STARTING_EASE);

  // 1. NEW or LEARNING cards
  if (card.state === "new" || card.state === "learning") {
    const currentStep =
      card.state === "new" ? 0 : Math.min(Math.max(0, card.stepIndex), steps.length - 1);

    if (rating === 1) {
      // Again -> restart learning from step 0
      const delayMs = steps[0] * MIN_MS;
      return {
        state: "learning",
        stepIndex: 0,
        easeFactor: ease,
        interval: 0,
        dueAt: now + delayMs,
        reps: card.reps,
        lapses: card.lapses,
        delayMs,
        label: formatIntervalLabel(delayMs),
      };
    }

    if (rating === 2) {
      // Hard -> Anki rule: avg of step 0 and step 1 if on first step; 1.5x if single step; else repeat step
      let hardMins: number;
      if (currentStep === 0 && steps.length >= 2) {
        hardMins = Math.round((steps[0] + steps[1]) / 2);
      } else if (steps.length === 1) {
        hardMins = Math.round(steps[0] * 1.5);
      } else {
        hardMins = steps[currentStep];
      }
      const delayMs = Math.max(1, hardMins) * MIN_MS;
      return {
        state: "learning",
        stepIndex: currentStep,
        easeFactor: ease,
        interval: 0,
        dueAt: now + delayMs,
        reps: card.reps,
        lapses: card.lapses,
        delayMs,
        label: formatIntervalLabel(delayMs),
      };
    }

    if (rating === 3) {
      // Good -> advance step or graduate to review
      const nextStep = currentStep + 1;
      if (nextStep < steps.length) {
        const delayMs = steps[nextStep] * MIN_MS;
        return {
          state: "learning",
          stepIndex: nextStep,
          easeFactor: ease,
          interval: 0,
          dueAt: now + delayMs,
          reps: card.reps,
          lapses: card.lapses,
          delayMs,
          label: formatIntervalLabel(delayMs),
        };
      }
      const gradDays = Math.max(1, config.graduatingInterval);
      const delayMs = gradDays * DAY_MS;
      return {
        state: "review",
        stepIndex: 0,
        easeFactor: ease,
        interval: gradDays,
        dueAt: now + delayMs,
        reps: card.reps + 1,
        lapses: card.lapses,
        delayMs,
        label: formatIntervalLabel(delayMs),
      };
    }

    // Easy (4) -> graduate immediately with easyInterval
    const easyDays = Math.max(config.graduatingInterval + 1, config.easyInterval);
    const delayMs = easyDays * DAY_MS;
    return {
      state: "review",
      stepIndex: 0,
      easeFactor: ease,
      interval: easyDays,
      dueAt: now + delayMs,
      reps: card.reps + 1,
      lapses: card.lapses,
      delayMs,
      label: formatIntervalLabel(delayMs),
    };
  }

  // 2. RELEARNING cards (lapsed review cards)
  if (card.state === "relearning") {
    const currentStep = Math.min(Math.max(0, card.stepIndex), relearnSteps.length - 1);
    const targetReviewIvl = Math.max(1, card.interval || 1);

    if (rating === 1) {
      const delayMs = relearnSteps[0] * MIN_MS;
      return {
        state: "relearning",
        stepIndex: 0,
        easeFactor: ease,
        interval: targetReviewIvl,
        dueAt: now + delayMs,
        reps: card.reps,
        lapses: card.lapses,
        delayMs,
        label: formatIntervalLabel(delayMs),
      };
    }

    if (rating === 2) {
      let hardMins: number;
      if (currentStep === 0 && relearnSteps.length >= 2) {
        hardMins = Math.round((relearnSteps[0] + relearnSteps[1]) / 2);
      } else if (relearnSteps.length === 1) {
        hardMins = Math.round(relearnSteps[0] * 1.5);
      } else {
        hardMins = relearnSteps[currentStep];
      }
      const delayMs = Math.max(1, hardMins) * MIN_MS;
      return {
        state: "relearning",
        stepIndex: currentStep,
        easeFactor: ease,
        interval: targetReviewIvl,
        dueAt: now + delayMs,
        reps: card.reps,
        lapses: card.lapses,
        delayMs,
        label: formatIntervalLabel(delayMs),
      };
    }

    if (rating === 3) {
      const nextStep = currentStep + 1;
      if (nextStep < relearnSteps.length) {
        const delayMs = relearnSteps[nextStep] * MIN_MS;
        return {
          state: "relearning",
          stepIndex: nextStep,
          easeFactor: ease,
          interval: targetReviewIvl,
          dueAt: now + delayMs,
          reps: card.reps,
          lapses: card.lapses,
          delayMs,
          label: formatIntervalLabel(delayMs),
        };
      }
      const delayMs = targetReviewIvl * DAY_MS;
      return {
        state: "review",
        stepIndex: 0,
        easeFactor: ease,
        interval: targetReviewIvl,
        dueAt: now + delayMs,
        reps: card.reps + 1,
        lapses: card.lapses,
        delayMs,
        label: formatIntervalLabel(delayMs),
      };
    }

    // Easy (4) -> graduate back to review with bonus day
    const easyDays = targetReviewIvl + 1;
    const delayMs = easyDays * DAY_MS;
    return {
      state: "review",
      stepIndex: 0,
      easeFactor: ease,
      interval: easyDays,
      dueAt: now + delayMs,
      reps: card.reps + 1,
      lapses: card.lapses,
      delayMs,
      label: formatIntervalLabel(delayMs),
    };
  }

  // 3. REVIEW cards (graduated)
  const ivl = Math.max(1, card.interval || 1);
  const daysLate = card.dueAt > 0 && now > card.dueAt ? (now - card.dueAt) / DAY_MS : 0;

  // Ensure monotonic ordering: hardIvl < goodIvl < easyIvl
  const hardIvl = Math.max(1, Math.round(ivl * HARD_MULTIPLIER));
  const goodIvl = Math.max(hardIvl + 1, Math.round((ivl + daysLate / 2) * ease));
  const easyIvl = Math.max(goodIvl + 1, Math.round((ivl + daysLate) * ease * EASY_BONUS));

  if (rating === 1) {
    // Lapse
    const nextEase = Math.max(MIN_EASE, Number((ease - 0.2).toFixed(2)));
    const postRelearnIvl = Math.max(1, Math.round(ivl * config.lapseNewInterval));
    const delayMs = relearnSteps[0] * MIN_MS;
    return {
      state: "relearning",
      stepIndex: 0,
      easeFactor: nextEase,
      interval: postRelearnIvl,
      dueAt: now + delayMs,
      reps: card.reps,
      lapses: card.lapses + 1,
      delayMs,
      label: formatIntervalLabel(delayMs),
    };
  }

  if (rating === 2) {
    const nextEase = Math.max(MIN_EASE, Number((ease - 0.15).toFixed(2)));
    const delayMs = hardIvl * DAY_MS;
    return {
      state: "review",
      stepIndex: 0,
      easeFactor: nextEase,
      interval: hardIvl,
      dueAt: now + delayMs,
      reps: card.reps + 1,
      lapses: card.lapses,
      delayMs,
      label: formatIntervalLabel(delayMs),
    };
  }

  if (rating === 3) {
    const delayMs = goodIvl * DAY_MS;
    return {
      state: "review",
      stepIndex: 0,
      easeFactor: ease,
      interval: goodIvl,
      dueAt: now + delayMs,
      reps: card.reps + 1,
      lapses: card.lapses,
      delayMs,
      label: formatIntervalLabel(delayMs),
    };
  }

  // Easy (4)
  const nextEase = Number((ease + 0.15).toFixed(2));
  const delayMs = easyIvl * DAY_MS;
  return {
    state: "review",
    stepIndex: 0,
    easeFactor: nextEase,
    interval: easyIvl,
    dueAt: now + delayMs,
    reps: card.reps + 1,
    lapses: card.lapses,
    delayMs,
    label: formatIntervalLabel(delayMs),
  };
}

export function previewAllRatings(
  card: VocabCard,
  now: number = Date.now(),
  config: SM2Config = extractSM2Config()
): Record<Rating, ScheduleOutcome> {
  return {
    1: scheduleCard(card, 1, now, config),
    2: scheduleCard(card, 2, now, config),
    3: scheduleCard(card, 3, now, config),
    4: scheduleCard(card, 4, now, config),
  };
}

export function applyRatingToCard(
  card: VocabCard,
  rating: Rating,
  now: number = Date.now(),
  config: SM2Config = extractSM2Config()
): VocabCard {
  const outcome = scheduleCard(card, rating, now, config);
  return {
    ...card,
    state: outcome.state,
    stepIndex: outcome.stepIndex,
    easeFactor: outcome.easeFactor,
    interval: outcome.interval,
    dueAt: outcome.dueAt,
    reps: outcome.reps,
    lapses: outcome.lapses,
    lastReviewedAt: now,
    updatedAt: now,
  };
}

export function createNewCard(params: {
  id: string;
  deckId: string;
  word: string;
  meaning: string;
  phonetic?: string;
  partOfSpeech?: string;
  example?: string;
  exampleTranslation?: string;
  synonyms?: { word: string; meaning?: string }[];
  note?: string;
  now?: number;
}): VocabCard {
  const now = params.now ?? Date.now();
  return {
    id: params.id,
    deckId: params.deckId,
    word: params.word.trim(),
    meaning: params.meaning.trim(),
    phonetic: params.phonetic?.trim() || "",
    partOfSpeech: params.partOfSpeech?.trim() || "",
    example: params.example?.trim() || "",
    exampleTranslation: params.exampleTranslation?.trim() || "",
    synonyms: params.synonyms ?? [],
    note: params.note?.trim() || "",
    state: "new",
    stepIndex: 0,
    easeFactor: STARTING_EASE,
    interval: 0,
    dueAt: now,
    reps: 0,
    lapses: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export interface StudyQueueResult {
  dueLearning: VocabCard[];
  dueReview: VocabCard[];
  newCards: VocabCard[];
  upcomingLearning: VocabCard[]; // learning cards due within learn-ahead window (20 min)
  nextCard: VocabCard | null;
  counts: {
    newCount: number;
    learningCount: number;
    reviewCount: number;
    totalDue: number;
  };
}

const LEARN_AHEAD_MS = 20 * MIN_MS;

/**
 * Builds an Anki-style study queue for a deck (or all decks).
 * Priority:
 * 1. Due learning / relearning cards (overdue first)
 * 2. Due review cards (up to remaining daily review quota)
 * 3. New cards (up to remaining daily new quota, FIFO by createdAt)
 * 4. Learn-ahead: learning cards due within 20 minutes if nothing else is due
 */
export function buildStudyQueue(
  cards: VocabCard[],
  options: {
    now?: number;
    newCardsPerDay?: number;
    maxReviewsPerDay?: number;
    newStudiedToday?: number;
    reviewedToday?: number;
  } = {}
): StudyQueueResult {
  const now = options.now ?? Date.now();
  const newLimit = Math.max(0, (options.newCardsPerDay ?? 20) - (options.newStudiedToday ?? 0));
  const reviewLimit = Math.max(0, (options.maxReviewsPerDay ?? 200) - (options.reviewedToday ?? 0));

  const dueLearning: VocabCard[] = [];
  const upcomingLearning: VocabCard[] = [];
  const allDueReview: VocabCard[] = [];
  const allNew: VocabCard[] = [];

  for (const card of cards) {
    if (card.state === "learning" || card.state === "relearning") {
      if (card.dueAt <= now) {
        dueLearning.push(card);
      } else if (card.dueAt <= now + LEARN_AHEAD_MS) {
        upcomingLearning.push(card);
      }
    } else if (card.state === "review") {
      if (card.dueAt <= now) {
        allDueReview.push(card);
      }
    } else if (card.state === "new") {
      allNew.push(card);
    }
  }

  dueLearning.sort((a, b) => a.dueAt - b.dueAt);
  upcomingLearning.sort((a, b) => a.dueAt - b.dueAt);
  allDueReview.sort((a, b) => a.dueAt - b.dueAt);
  allNew.sort((a, b) => a.createdAt - b.createdAt);

  const dueReview = allDueReview.slice(0, reviewLimit);
  const newCards = allNew.slice(0, newLimit);

  const nextCard =
    dueLearning[0] ?? dueReview[0] ?? newCards[0] ?? upcomingLearning[0] ?? null;

  const learningCount = dueLearning.length + upcomingLearning.length;

  return {
    dueLearning,
    dueReview,
    newCards,
    upcomingLearning,
    nextCard,
    counts: {
      newCount: newCards.length,
      learningCount,
      reviewCount: dueReview.length,
      totalDue: newCards.length + learningCount + dueReview.length,
    },
  };
}

export function getLocalDateKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

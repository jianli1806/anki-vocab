import { describe, expect, it } from "vitest";
import {
  applyRatingToCard,
  buildStudyQueue,
  createNewCard,
  formatIntervalLabel,
  previewAllRatings,
  scheduleCard,
} from "@/lib/sm2";

const NOW = 1_700_000_000_000;
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("Anki Classic SM-2 Scheduler", () => {
  it("schedules a new card accurately for all 4 ratings", () => {
    const card = createNewCard({
      id: "c1",
      deckId: "d1",
      word: "resilient",
      meaning: "有韧性的",
      now: NOW,
    });

    const previews = previewAllRatings(card, NOW);

    // Again -> learning step 0 (1 min)
    expect(previews[1].state).toBe("learning");
    expect(previews[1].stepIndex).toBe(0);
    expect(previews[1].delayMs).toBe(1 * MIN_MS);
    expect(previews[1].label).toBe("1分钟");

    // Hard -> avg of [1, 10] = 6 min
    expect(previews[2].state).toBe("learning");
    expect(previews[2].delayMs).toBe(6 * MIN_MS);
    expect(previews[2].label).toBe("6分钟");

    // Good -> advance to step 1 (10 min)
    expect(previews[3].state).toBe("learning");
    expect(previews[3].stepIndex).toBe(1);
    expect(previews[3].delayMs).toBe(10 * MIN_MS);
    expect(previews[3].label).toBe("10分钟");

    // Easy -> immediately graduate to 4 days
    expect(previews[4].state).toBe("review");
    expect(previews[4].interval).toBe(4);
    expect(previews[4].label).toBe("4天");
  });

  it("graduates a learning card on final step when rated Good", () => {
    let card = createNewCard({ id: "c1", deckId: "d1", word: "catalyst", meaning: "催化剂", now: NOW });
    // Step 0 -> Good -> Step 1 (10m)
    card = applyRatingToCard(card, 3, NOW);
    expect(card.state).toBe("learning");
    expect(card.stepIndex).toBe(1);

    // Step 1 -> Good -> Review (1 day)
    card = applyRatingToCard(card, 3, NOW + 10 * MIN_MS);
    expect(card.state).toBe("review");
    expect(card.interval).toBe(1);
    expect(card.reps).toBe(1);
    expect(card.easeFactor).toBe(2.5);
  });

  it("grows intervals monotonically and adjusts ease factor in review state", () => {
    const reviewCard = {
      ...createNewCard({ id: "c2", deckId: "d1", word: "pragmatic", meaning: "务实的", now: NOW }),
      state: "review" as const,
      interval: 10,
      easeFactor: 2.5,
      dueAt: NOW,
      reps: 3,
    };

    const hard = scheduleCard(reviewCard, 2, NOW);
    const good = scheduleCard(reviewCard, 3, NOW);
    const easy = scheduleCard(reviewCard, 4, NOW);

    expect(hard.interval).toBe(12); // 10 * 1.2
    expect(hard.easeFactor).toBe(2.35);

    expect(good.interval).toBe(25); // 10 * 2.5
    expect(good.easeFactor).toBe(2.5);

    expect(easy.interval).toBe(33); // Math.round(10 * 2.5 * 1.3) = 33
    expect(easy.easeFactor).toBe(2.65);

    expect(hard.interval).toBeLessThan(good.interval);
    expect(good.interval).toBeLessThan(easy.interval);
  });

  it("handles lapse (Again on review card) and clamps minimum ease factor to 1.3", () => {
    const lowEaseCard = {
      ...createNewCard({ id: "c3", deckId: "d1", word: "ephemeral", meaning: "短暂的", now: NOW }),
      state: "review" as const,
      interval: 15,
      easeFactor: 1.35,
      dueAt: NOW,
      reps: 5,
      lapses: 2,
    };

    const lapsed = applyRatingToCard(lowEaseCard, 1, NOW);
    expect(lapsed.state).toBe("relearning");
    expect(lapsed.lapses).toBe(3);
    expect(lapsed.easeFactor).toBe(1.3); // clamped!
    expect(lapsed.interval).toBe(1); // lapseNewInterval default 0 -> min 1 day
    expect(lapsed.dueAt).toBe(NOW + 10 * MIN_MS);

    // Relearning -> Good -> returns to review with 1d interval
    const recovered = applyRatingToCard(lapsed, 3, NOW + 10 * MIN_MS);
    expect(recovered.state).toBe("review");
    expect(recovered.interval).toBe(1);
  });

  it("prioritizes due learning -> due review -> new cards in study queue", () => {
    const newCard = createNewCard({ id: "new1", deckId: "d1", word: "a", meaning: "甲", now: NOW - 1000 });
    const dueReview = {
      ...createNewCard({ id: "rev1", deckId: "d1", word: "b", meaning: "乙", now: NOW - 2 * DAY_MS }),
      state: "review" as const,
      interval: 1,
      dueAt: NOW - 1000,
    };
    const dueLearning = {
      ...createNewCard({ id: "lrn1", deckId: "d1", word: "c", meaning: "丙", now: NOW - 5 * MIN_MS }),
      state: "learning" as const,
      dueAt: NOW - 500,
    };

    const q1 = buildStudyQueue([newCard, dueReview, dueLearning], { now: NOW });
    expect(q1.nextCard?.id).toBe("lrn1");
    expect(q1.counts).toEqual({
      newCount: 1,
      learningCount: 1,
      reviewCount: 1,
      totalDue: 3,
    });

    const q2 = buildStudyQueue([newCard, dueReview], { now: NOW });
    expect(q2.nextCard?.id).toBe("rev1");
  });

  it("formats interval labels naturally in Chinese", () => {
    expect(formatIntervalLabel(1 * MIN_MS)).toBe("1分钟");
    expect(formatIntervalLabel(2 * 60 * MIN_MS)).toBe("2小时");
    expect(formatIntervalLabel(4 * DAY_MS)).toBe("4天");
    expect(formatIntervalLabel(45 * DAY_MS)).toBe("1.5个月");
    expect(formatIntervalLabel(400 * DAY_MS)).toBe("1.1年");
  });
});

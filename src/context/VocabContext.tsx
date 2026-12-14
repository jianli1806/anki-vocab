"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  checkGoogleRedirectResult,
  getFirebaseDb,
  isFirebaseConfigured,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuthState,
} from "@/lib/firebase";
import { applyRatingToCard, createNewCard, extractSM2Config, getLocalDateKey } from "@/lib/sm2";
import {
  createDefaultSeedData,
  createId,
  getRawLocalDataForMigration,
  loadLocalState,
  saveLocalCards,
  saveLocalDecks,
  saveLocalSettings,
  saveLocalStats,
} from "@/lib/storage";
import { AppSettings, DEFAULT_SETTINGS, DailyStats, Deck, Rating, VocabCard } from "@/types/vocab";

export type SyncStatus = "local" | "syncing" | "synced" | "error";

interface VocabContextValue {
  user: User | null;
  authLoading: boolean;
  firebaseReady: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;

  decks: Deck[];
  cards: VocabCard[];
  stats: Record<string, DailyStats>;
  settings: AppSettings;
  activeDeckId: string | "all";
  setActiveDeckId: (deckId: string | "all") => void;

  hasLocalMigrationCandidate: boolean;
  migrateLocalToCloud: () => Promise<number>;
  dismissMigrationPrompt: () => void;

  signIn: () => Promise<void>;
  signOut: () => Promise<void>;

  createDeck: (name: string, description?: string) => Promise<Deck>;
  updateDeck: (deckId: string, patch: Partial<Deck>) => Promise<void>;
  deleteDeck: (deckId: string) => Promise<void>;

  addCardsBatch: (
    deckId: string,
    items: Array<{
      word: string;
      meaning: string;
      phonetic?: string;
      partOfSpeech?: string;
      example?: string;
      exampleTranslation?: string;
      synonyms?: { word: string; meaning?: string }[];
      note?: string;
    }>
  ) => Promise<VocabCard[]>;
  updateCard: (cardId: string, patch: Partial<VocabCard>) => Promise<void>;
  deleteCard: (cardId: string) => Promise<void>;
  resetCardProgress: (cardId: string) => Promise<void>;

  reviewCard: (cardId: string, rating: Rating) => Promise<VocabCard | null>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  exportAllDataJson: () => string;
  importAllDataJson: (jsonText: string) => Promise<{ decksCount: number; cardsCount: number }>;
}

const VocabContext = createContext<VocabContextValue | null>(null);

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result as T;
}

export function VocabProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(isFirebaseConfigured ? "syncing" : "local");
  const [syncError, setSyncError] = useState<string | null>(null);

  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<VocabCard[]>([]);
  const [stats, setStats] = useState<Record<string, DailyStats>>({});
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeDeckId, setActiveDeckId] = useState<string | "all">("all");
  const [migrationDismissed, setMigrationDismissed] = useState(false);

  const cardsRef = useRef<VocabCard[]>(cards);
  const decksRef = useRef<Deck[]>(decks);
  const statsRef = useRef<Record<string, DailyStats>>(stats);
  const settingsRef = useRef<AppSettings>(settings);

  cardsRef.current = cards;
  decksRef.current = decks;
  statsRef.current = stats;
  settingsRef.current = settings;

  // Apply theme class to documentElement
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const prefersDark =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const useDark =
      settings.theme === "dark" || (settings.theme === "system" && prefersDark);
    root.classList.toggle("dark", useDark);
  }, [settings.theme]);

  // Initial local load + Firebase Auth subscription
  useEffect(() => {
    const local = loadLocalState();
    setDecks(local.decks);
    setCards(local.cards);
    setStats(local.stats);
    setSettings(local.settings);

    if (!isFirebaseConfigured) {
      setAuthLoading(false);
      setSyncStatus("local");
      return;
    }

    checkGoogleRedirectResult().catch(() => {});

    const unsubscribe = subscribeAuthState((firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
      if (!firebaseUser) {
        const refreshedLocal = loadLocalState();
        setDecks(refreshedLocal.decks);
        setCards(refreshedLocal.cards);
        setStats(refreshedLocal.stats);
        setSettings(refreshedLocal.settings);
        setSyncStatus("local");
      }
    });

    return () => unsubscribe();
  }, []);

  // Firestore real-time listeners when authenticated
  useEffect(() => {
    if (!user) return;
    const db = getFirebaseDb();
    if (!db) return;

    setSyncStatus("syncing");
    setSyncError(null);

    const uid = user.uid;
    let loadedCollections = 0;
    const markLoaded = () => {
      loadedCollections += 1;
      if (loadedCollections >= 3) {
        setSyncStatus("synced");
      }
    };

    const unsubDecks = onSnapshot(
      collection(db, "users", uid, "decks"),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Deck).sort((a, b) => a.createdAt - b.createdAt);
        setDecks(list);
        markLoaded();
      },
      (err) => {
        setSyncStatus("error");
        setSyncError(`同步词库失败: ${err.message}`);
      }
    );

    const unsubCards = onSnapshot(
      collection(db, "users", uid, "cards"),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VocabCard);
        setCards(list);
        markLoaded();
      },
      (err) => {
        setSyncStatus("error");
        setSyncError(`同步卡片失败: ${err.message}`);
      }
    );

    const unsubStats = onSnapshot(
      collection(db, "users", uid, "stats"),
      (snap) => {
        const map: Record<string, DailyStats> = {};
        for (const d of snap.docs) {
          map[d.id] = d.data() as DailyStats;
        }
        setStats(map);
        markLoaded();
      },
      (err) => {
        setSyncStatus("error");
        setSyncError(`同步统计失败: ${err.message}`);
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, "users", uid, "meta", "settings"),
      (snap) => {
        if (snap.exists()) {
          const remote = snap.data() as Partial<AppSettings>;
          setSettings((prev) => ({
            ...DEFAULT_SETTINGS,
            ...prev,
            ...remote,
            ai: {
              ...DEFAULT_SETTINGS.ai,
              ...(prev.ai ?? {}),
              ...(remote.ai ?? {}),
            },
          }));
        }
      },
      () => {}
    );

    return () => {
      unsubDecks();
      unsubCards();
      unsubStats();
      unsubSettings();
    };
  }, [user]);

  // Ignore built-in starter seed cards when checking for unmigrated local user cards
  const hasLocalMigrationCandidate = useMemo(() => {
    if (!user || migrationDismissed) return false;
    const rawLocal = getRawLocalDataForMigration();
    const userLocalCards = rawLocal.cards.filter(
      (c) => c.deckId !== "deck_starter" && !c.id.startsWith("card_starter_")
    );
    const cloudCardIds = new Set(cards.map((c) => c.id));
    return userLocalCards.some((c) => !cloudCardIds.has(c.id));
  }, [user, cards, migrationDismissed]);

  const migrateLocalToCloud = useCallback(async () => {
    if (!user) return 0;
    const db = getFirebaseDb();
    if (!db) return 0;

    const local = getRawLocalDataForMigration();
    const existingCloudCardWords = new Set(
      cardsRef.current.map((c) => `${c.deckId}::${c.word.toLowerCase()}`)
    );
    const existingCloudDeckIds = new Set(decksRef.current.map((d) => d.id));

    const batch = writeBatch(db);
    let count = 0;

    for (const deck of local.decks) {
      if (!existingCloudDeckIds.has(deck.id)) {
        batch.set(doc(db, "users", user.uid, "decks", deck.id), stripUndefined(deck as unknown as Record<string, unknown>));
      }
    }

    for (const card of local.cards) {
      const key = `${card.deckId}::${card.word.toLowerCase()}`;
      if (!existingCloudCardWords.has(key)) {
        batch.set(doc(db, "users", user.uid, "cards", card.id), stripUndefined(card as unknown as Record<string, unknown>));
        count += 1;
      }
    }

    for (const [dateKey, st] of Object.entries(local.stats)) {
      batch.set(doc(db, "users", user.uid, "stats", dateKey), stripUndefined(st as unknown as Record<string, unknown>), { merge: true });
    }

    batch.set(
      doc(db, "users", user.uid, "meta", "init"),
      { initialized: true, updatedAt: Date.now() },
      { merge: true }
    );

    await batch.commit();
    setMigrationDismissed(true);
    return count;
  }, [user]);

  const signIn = useCallback(async () => {
    setSyncError(null);
    await signInWithGoogle();
  }, []);

  const signOut = useCallback(async () => {
    await signOutGoogle();
  }, []);

  const createDeck = useCallback(
    async (name: string, description?: string): Promise<Deck> => {
      const now = Date.now();
      const deck: Deck = {
        id: createId("deck"),
        name: name.trim() || "未命名词库",
        description: description?.trim() || "",
        newCardsPerDay: settingsRef.current.newCardsPerDay,
        maxReviewsPerDay: settingsRef.current.maxReviewsPerDay,
        createdAt: now,
        updatedAt: now,
      };

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          const batch = writeBatch(db);
          batch.set(
            doc(db, "users", user.uid, "decks", deck.id),
            stripUndefined(deck as unknown as Record<string, unknown>)
          );
          batch.set(
            doc(db, "users", user.uid, "meta", "init"),
            { initialized: true, updatedAt: now },
            { merge: true }
          );
          await batch.commit();
          return deck;
        }
      }

      const nextDecks = [...decksRef.current, deck];
      setDecks(nextDecks);
      saveLocalDecks(nextDecks);
      return deck;
    },
    [user]
  );

  const updateDeck = useCallback(
    async (deckId: string, patch: Partial<Deck>) => {
      const existing = decksRef.current.find((d) => d.id === deckId);
      if (!existing) return;
      const updated: Deck = { ...existing, ...patch, updatedAt: Date.now() };

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          await setDoc(doc(db, "users", user.uid, "decks", deckId), stripUndefined(updated as unknown as Record<string, unknown>));
          return;
        }
      }

      const nextDecks = decksRef.current.map((d) => (d.id === deckId ? updated : d));
      setDecks(nextDecks);
      saveLocalDecks(nextDecks);
    },
    [user]
  );

  const deleteDeck = useCallback(
    async (deckId: string) => {
      const deckCards = cardsRef.current.filter((c) => c.deckId === deckId);

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          // Delete deck and its cards in chunks (Firestore batch limit 500)
          const batch = writeBatch(db);
          batch.delete(doc(db, "users", user.uid, "decks", deckId));
          batch.set(
            doc(db, "users", user.uid, "meta", "init"),
            { initialized: true, updatedAt: Date.now() },
            { merge: true }
          );
          for (const c of deckCards.slice(0, 450)) {
            batch.delete(doc(db, "users", user.uid, "cards", c.id));
          }
          await batch.commit();
          if (deckCards.length > 450) {
            for (const c of deckCards.slice(450)) {
              await deleteDoc(doc(db, "users", user.uid, "cards", c.id));
            }
          }
          if (activeDeckId === deckId) setActiveDeckId("all");
          return;
        }
      }

      const nextDecks = decksRef.current.filter((d) => d.id !== deckId);
      const nextCards = cardsRef.current.filter((c) => c.deckId !== deckId);
      setDecks(nextDecks);
      setCards(nextCards);
      saveLocalDecks(nextDecks);
      saveLocalCards(nextCards);
      if (activeDeckId === deckId) setActiveDeckId("all");
    },
    [user, activeDeckId]
  );

  const addCardsBatch = useCallback(
    async (
      deckId: string,
      items: Array<{
        word: string;
        meaning: string;
        phonetic?: string;
        partOfSpeech?: string;
        example?: string;
        exampleTranslation?: string;
        synonyms?: { word: string; meaning?: string }[];
        note?: string;
      }>
    ): Promise<VocabCard[]> => {
      const baseNow = Date.now();
      const newCards = items.map((item, idx) =>
        createNewCard({
          id: createId("card"),
          deckId,
          word: item.word,
          meaning: item.meaning,
          phonetic: item.phonetic,
          partOfSpeech: item.partOfSpeech,
          example: item.example,
          exampleTranslation: item.exampleTranslation,
          synonyms: item.synonyms,
          note: item.note,
          now: baseNow + idx,
        })
      );

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          // Write in chunks of 400 to stay safely within Firestore's 500-op batch limit
          for (let i = 0; i < newCards.length; i += 400) {
            const chunk = newCards.slice(i, i + 400);
            const batch = writeBatch(db);
            for (const card of chunk) {
              batch.set(
                doc(db, "users", user.uid, "cards", card.id),
                stripUndefined(card as unknown as Record<string, unknown>)
              );
            }
            await batch.commit();
          }
          return newCards;
        }
      }

      const nextCards = [...cardsRef.current, ...newCards];
      setCards(nextCards);
      saveLocalCards(nextCards);
      return newCards;
    },
    [user]
  );

  const updateCard = useCallback(
    async (cardId: string, patch: Partial<VocabCard>) => {
      const existing = cardsRef.current.find((c) => c.id === cardId);
      if (!existing) return;
      const updated: VocabCard = { ...existing, ...patch, updatedAt: Date.now() };

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          await setDoc(
            doc(db, "users", user.uid, "cards", cardId),
            stripUndefined(updated as unknown as Record<string, unknown>)
          );
          return;
        }
      }

      const nextCards = cardsRef.current.map((c) => (c.id === cardId ? updated : c));
      setCards(nextCards);
      saveLocalCards(nextCards);
    },
    [user]
  );

  const deleteCard = useCallback(
    async (cardId: string) => {
      if (user) {
        const db = getFirebaseDb();
        if (db) {
          await deleteDoc(doc(db, "users", user.uid, "cards", cardId));
          return;
        }
      }

      const nextCards = cardsRef.current.filter((c) => c.id !== cardId);
      setCards(nextCards);
      saveLocalCards(nextCards);
    },
    [user]
  );

  const resetCardProgress = useCallback(
    async (cardId: string) => {
      const now = Date.now();
      await updateCard(cardId, {
        state: "new",
        stepIndex: 0,
        easeFactor: 2.5,
        interval: 0,
        dueAt: now,
        reps: 0,
        lapses: 0,
        lastReviewedAt: undefined,
      });
    },
    [updateCard]
  );

  const reviewCard = useCallback(
    async (cardId: string, rating: Rating): Promise<VocabCard | null> => {
      const existing = cardsRef.current.find((c) => c.id === cardId);
      if (!existing) return null;

      const now = Date.now();
      const sm2Cfg = extractSM2Config(settingsRef.current);
      const updatedCard = applyRatingToCard(existing, rating, now, sm2Cfg);

      const dateKey = getLocalDateKey(now);
      const prevStat: DailyStats = statsRef.current[dateKey] ?? {
        dateKey,
        newStudied: 0,
        reviewed: 0,
        againCount: 0,
        hardCount: 0,
        goodCount: 0,
        easyCount: 0,
      };

      const nextStat: DailyStats = {
        ...prevStat,
        newStudied: prevStat.newStudied + (existing.state === "new" ? 1 : 0),
        reviewed: prevStat.reviewed + (existing.state === "review" ? 1 : 0),
        againCount: prevStat.againCount + (rating === 1 ? 1 : 0),
        hardCount: prevStat.hardCount + (rating === 2 ? 1 : 0),
        goodCount: prevStat.goodCount + (rating === 3 ? 1 : 0),
        easyCount: prevStat.easyCount + (rating === 4 ? 1 : 0),
      };

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          const batch = writeBatch(db);
          batch.set(
            doc(db, "users", user.uid, "cards", updatedCard.id),
            stripUndefined(updatedCard as unknown as Record<string, unknown>)
          );
          batch.set(
            doc(db, "users", user.uid, "stats", dateKey),
            stripUndefined(nextStat as unknown as Record<string, unknown>)
          );
          await batch.commit();
          return updatedCard;
        }
      }

      const nextCards = cardsRef.current.map((c) => (c.id === cardId ? updatedCard : c));
      const nextStats = { ...statsRef.current, [dateKey]: nextStat };
      setCards(nextCards);
      setStats(nextStats);
      saveLocalCards(nextCards);
      saveLocalStats(nextStats);
      return updatedCard;
    },
    [user]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const merged: AppSettings = {
        ...settingsRef.current,
        ...patch,
        ai: {
          ...settingsRef.current.ai,
          ...(patch.ai ?? {}),
        },
      };
      setSettings(merged);
      saveLocalSettings(merged);

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          await setDoc(
            doc(db, "users", user.uid, "meta", "settings"),
            stripUndefined(merged as unknown as Record<string, unknown>)
          );
        }
      }
    },
    [user]
  );

  const exportAllDataJson = useCallback(() => {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        decks: decksRef.current,
        cards: cardsRef.current,
        stats: statsRef.current,
      },
      null,
      2
    );
  }, []);

  const importAllDataJson = useCallback(
    async (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as {
        decks?: Deck[];
        cards?: VocabCard[];
        stats?: Record<string, DailyStats>;
      };
      const inDecks = Array.isArray(parsed.decks) ? parsed.decks : [];
      const inCards = Array.isArray(parsed.cards) ? parsed.cards : [];
      const inStats = parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {};

      if (user) {
        const db = getFirebaseDb();
        if (db) {
          const batch = writeBatch(db);
          for (const d of inDecks) {
            batch.set(doc(db, "users", user.uid, "decks", d.id), stripUndefined(d as unknown as Record<string, unknown>));
          }
          for (const c of inCards.slice(0, 400)) {
            batch.set(doc(db, "users", user.uid, "cards", c.id), stripUndefined(c as unknown as Record<string, unknown>));
          }
          for (const [k, s] of Object.entries(inStats)) {
            batch.set(doc(db, "users", user.uid, "stats", k), stripUndefined(s as unknown as Record<string, unknown>));
          }
          await batch.commit();
          // Overflow cards if > 400
          for (let i = 400; i < inCards.length; i += 400) {
            const b = writeBatch(db);
            for (const c of inCards.slice(i, i + 400)) {
              b.set(doc(db, "users", user.uid, "cards", c.id), stripUndefined(c as unknown as Record<string, unknown>));
            }
            await b.commit();
          }
          return { decksCount: inDecks.length, cardsCount: inCards.length };
        }
      }

      const deckMap = new Map(decksRef.current.map((d) => [d.id, d]));
      for (const d of inDecks) deckMap.set(d.id, d);
      const cardMap = new Map(cardsRef.current.map((c) => [c.id, c]));
      for (const c of inCards) cardMap.set(c.id, c);
      const nextDecks = Array.from(deckMap.values());
      const nextCards = Array.from(cardMap.values());
      const nextStats = { ...statsRef.current, ...inStats };

      setDecks(nextDecks);
      setCards(nextCards);
      setStats(nextStats);
      saveLocalDecks(nextDecks);
      saveLocalCards(nextCards);
      saveLocalStats(nextStats);
      return { decksCount: inDecks.length, cardsCount: inCards.length };
    },
    [user]
  );

  // Seed starter deck ONLY ONCE for a brand-new cloud account that has never been initialized
  useEffect(() => {
    if (!user || syncStatus !== "synced") return;
    if (decks.length > 0 || cards.length > 0 || hasLocalMigrationCandidate) return;

    const db = getFirebaseDb();
    if (!db) return;

    let cancelled = false;
    (async () => {
      try {
        const initRef = doc(db, "users", user.uid, "meta", "init");
        const initSnap = await getDoc(initRef);
        if (cancelled || initSnap.exists()) return;

        const decksSnap = await getDocs(collection(db, "users", user.uid, "decks"));
        if (cancelled) return;

        const batch = writeBatch(db);
        batch.set(initRef, { initialized: true, initializedAt: Date.now() }, { merge: true });

        if (decksSnap.empty) {
          const seed = createDefaultSeedData();
          for (const d of seed.decks) {
            batch.set(
              doc(db, "users", user.uid, "decks", d.id),
              stripUndefined(d as unknown as Record<string, unknown>)
            );
          }
          for (const c of seed.cards) {
            batch.set(
              doc(db, "users", user.uid, "cards", c.id),
              stripUndefined(c as unknown as Record<string, unknown>)
            );
          }
        }
        await batch.commit();
      } catch {
        // Ignore transient offline errors during initial check
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, syncStatus, decks.length, cards.length, hasLocalMigrationCandidate]);

  const value = useMemo<VocabContextValue>(
    () => ({
      user,
      authLoading,
      firebaseReady: isFirebaseConfigured,
      syncStatus,
      syncError,
      decks,
      cards,
      stats,
      settings,
      activeDeckId,
      setActiveDeckId,
      hasLocalMigrationCandidate,
      migrateLocalToCloud,
      dismissMigrationPrompt: () => setMigrationDismissed(true),
      signIn,
      signOut,
      createDeck,
      updateDeck,
      deleteDeck,
      addCardsBatch,
      updateCard,
      deleteCard,
      resetCardProgress,
      reviewCard,
      updateSettings,
      exportAllDataJson,
      importAllDataJson,
    }),
    [
      user,
      authLoading,
      syncStatus,
      syncError,
      decks,
      cards,
      stats,
      settings,
      activeDeckId,
      hasLocalMigrationCandidate,
      migrateLocalToCloud,
      signIn,
      signOut,
      createDeck,
      updateDeck,
      deleteDeck,
      addCardsBatch,
      updateCard,
      deleteCard,
      resetCardProgress,
      reviewCard,
      updateSettings,
      exportAllDataJson,
      importAllDataJson,
    ]
  );

  return <VocabContext.Provider value={value}>{children}</VocabContext.Provider>;
}

export function useVocab() {
  const ctx = useContext(VocabContext);
  if (!ctx) throw new Error("useVocab must be used inside VocabProvider");
  return ctx;
}

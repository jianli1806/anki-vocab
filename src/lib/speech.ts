"use client";

/**
 * Reliable English pronunciation helper for Chrome (Android / iOS / Desktop) & Safari.
 *
 * Fixes classic Chrome Web Speech API issues:
 * 1. Never calls speechSynthesis.cancel() when idle (Chromium bug silently swallows next speak()).
 * 2. Retains a strong module-level reference to the active utterance (prevents Chrome GC abort).
 * 3. Prioritizes localService=true voices (remote Google voices often hang silently on mobile/proxies).
 * 4. Calls speechSynthesis.resume() if paused.
 * 5. Falls back automatically to HTML5 <audio> online pronunciation when browser TTS is unavailable,
 *    has no local English voice, or stalls silently.
 */

export type SpeechEngine = "auto" | "browser" | "online";

let cachedVoices: SpeechSynthesisVoice[] = [];
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudio: HTMLAudioElement | null = null;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
let speechCancelTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (fallbackTimer) {
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
  if (speechCancelTimer) {
    clearTimeout(speechCancelTimer);
    speechCancelTimer = null;
  }
}

function loadVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    loadVoices();
  };
}

function pickLocalEnglishVoice(accent: "en-US" | "en-GB"): SpeechSynthesisVoice | null {
  const voices = loadVoices();
  if (voices.length === 0) return null;

  const localEnglish = voices.filter(
    (v) => v.localService && v.lang.toLowerCase().startsWith("en")
  );
  if (localEnglish.length === 0) return null;

  const preferredNames =
    accent === "en-GB"
      ? ["Daniel", "Serena", "Arthur", "Martha", "Kate", "Oliver"]
      : ["Samantha", "Alex", "Ava", "Allison", "Aaron", "Nicky", "Microsoft Aria", "Microsoft Jenny"];

  for (const name of preferredNames) {
    const found = localEnglish.find((v) => v.name.includes(name));
    if (found) return found;
  }

  const normalizedAccent = accent.toLowerCase().replace("_", "-");
  const exactLocale = localEnglish.find(
    (v) => v.lang.toLowerCase().replace("_", "-") === normalizedAccent
  );
  if (exactLocale) return exactLocale;

  return localEnglish[0] ?? null;
}

function pickAnyEnglishVoice(accent: "en-US" | "en-GB"): SpeechSynthesisVoice | null {
  const local = pickLocalEnglishVoice(accent);
  if (local) return local;

  const voices = loadVoices();
  if (voices.length === 0) return null;

  const normalizedAccent = accent.toLowerCase().replace("_", "-");
  const exactLocale = voices.find(
    (v) => v.lang.toLowerCase().replace("_", "-") === normalizedAccent
  );
  if (exactLocale) return exactLocale;

  return voices.find((v) => v.lang.toLowerCase().startsWith("en")) ?? null;
}

function playOnlineAudio(
  text: string,
  accent: "en-US" | "en-GB",
  rate: number,
  onStart?: () => void,
  onEnd?: () => void
): boolean {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    onEnd?.();
    return false;
  }

  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio = null;
    }

    // type=2 is US English, type=1 is UK English
    const type = accent === "en-GB" ? 1 : 2;
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text.trim())}&type=${type}`;

    const audio = new Audio(url);
    audio.playbackRate = Math.min(1.5, Math.max(0.65, rate));
    activeAudio = audio;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeAudio === audio) {
        activeAudio = null;
      }
      onEnd?.();
    };

    audio.onplay = () => onStart?.();
    audio.onended = finish;
    audio.onerror = finish;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => finish());
    }
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function isSpeechSupported(): boolean {
  if (typeof window === "undefined") return false;
  return "speechSynthesis" in window || typeof Audio !== "undefined";
}

export function stopSpeaking(): void {
  clearTimers();
  activeUtterance = null;

  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore audio pause errors
    }
    activeAudio = null;
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore browser speech cancellation edge errors
    }
  }
}

export function speakEnglish(
  text: string,
  options: {
    accent?: "en-US" | "en-GB";
    rate?: number;
    engine?: SpeechEngine;
    onStart?: () => void;
    onEnd?: () => void;
  } = {}
): boolean {
  const cleanText = text.trim();
  if (typeof window === "undefined" || !cleanText) return false;

  const accent = options.accent ?? "en-US";
  const rate = options.rate ?? 0.95;
  const engine = options.engine ?? "auto";

  stopSpeaking();

  // Mode 1: Explicit online audio engine
  if (engine === "online") {
    return playOnlineAudio(cleanText, accent, rate, options.onStart, options.onEnd);
  }

  const hasBrowserTTS = "speechSynthesis" in window;
  if (!hasBrowserTTS) {
    return playOnlineAudio(cleanText, accent, rate, options.onStart, options.onEnd);
  }

  const localVoice = pickLocalEnglishVoice(accent);

  // In "auto" mode: if no local English voice is available (common on Android/iOS Chrome),
  // play online <audio> synchronously inside the click gesture so mobile autoplay never blocks it.
  if (engine === "auto" && !localVoice) {
    return playOnlineAudio(cleanText, accent, rate, options.onStart, options.onEnd);
  }

  // Mode 2: Browser Web Speech API with Chrome bug workarounds + automatic fallback on silent hang
  try {
    const synth = window.speechSynthesis;
    if (synth.paused) {
      synth.resume();
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = accent;
    utterance.rate = Math.min(1.5, Math.max(0.5, rate));
    utterance.pitch = 1.0;

    const chosenVoice = localVoice ?? pickAnyEnglishVoice(accent);
    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    // Keep strong reference to avoid Chrome GC abort bug
    activeUtterance = utterance;

    let started = false;
    let settled = false;

    const triggerFallback = () => {
      if (settled) return;
      settled = true;
      clearTimers();
      activeUtterance = null;
      try {
        synth.cancel();
      } catch {
        // Ignore
      }
      if (engine === "auto") {
        playOnlineAudio(cleanText, accent, rate, options.onStart, options.onEnd);
      } else {
        options.onEnd?.();
      }
    };

    utterance.onstart = () => {
      started = true;
      clearTimers();
      options.onStart?.();
    };

    utterance.onend = () => {
      if (settled) return;
      settled = true;
      clearTimers();
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      options.onEnd?.();
    };

    utterance.onerror = () => {
      if (!started && engine === "auto") {
        triggerFallback();
      } else if (!settled) {
        settled = true;
        clearTimers();
        if (activeUtterance === utterance) {
          activeUtterance = null;
        }
        options.onEnd?.();
      }
    };

    // Watchdog: if Chrome silently swallows the utterance without firing onstart within 900ms, fallback
    if (engine === "auto") {
      fallbackTimer = setTimeout(() => {
        if (!started && !settled) {
          triggerFallback();
        }
      }, 900);
    }

    synth.speak(utterance);
    return true;
  } catch {
    if (engine === "auto") {
      return playOnlineAudio(cleanText, accent, rate, options.onStart, options.onEnd);
    }
    options.onEnd?.();
    return false;
  }
}

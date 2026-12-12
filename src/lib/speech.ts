"use client";

/**
 * Browser Web Speech API (speechSynthesis) helper with smart voice selection
 * for iOS Safari, Android Chrome, macOS Safari/Chrome, and Windows Edge/Chrome.
 */

let cachedVoices: SpeechSynthesisVoice[] = [];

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

function pickBestVoice(accent: "en-US" | "en-GB"): SpeechSynthesisVoice | null {
  const voices = loadVoices();
  if (voices.length === 0) return null;

  const preferredNames =
    accent === "en-GB"
      ? ["Daniel", "Google UK English Female", "Google UK English Male", "Serena", "Arthur", "Martha"]
      : ["Samantha", "Google US English", "Alex", "Ava", "Allison", "Microsoft Aria", "Microsoft Jenny"];

  // 1. Exact preferred high-quality voice name
  for (const name of preferredNames) {
    const found = voices.find((v) => v.name.includes(name) && v.lang.toLowerCase().startsWith("en"));
    if (found) return found;
  }

  // 2. Exact locale match (e.g., en-US or en_US)
  const normalizedAccent = accent.toLowerCase().replace("_", "-");
  const exactLocale = voices.find(
    (v) => v.lang.toLowerCase().replace("_", "-") === normalizedAccent
  );
  if (exactLocale) return exactLocale;

  // 3. Any English voice
  return voices.find((v) => v.lang.toLowerCase().startsWith("en")) ?? null;
}

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech cancellation edge errors
  }
}

export function speakEnglish(
  text: string,
  options: {
    accent?: "en-US" | "en-GB";
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
  } = {}
): boolean {
  if (!isSpeechSupported() || !text.trim()) return false;

  const accent = options.accent ?? "en-US";
  const rate = options.rate ?? 0.95;

  try {
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = accent;
    utterance.rate = Math.min(1.5, Math.max(0.5, rate));
    utterance.pitch = 1.0;

    const voice = pickBestVoice(accent);
    if (voice) {
      utterance.voice = voice;
    }

    if (options.onStart) utterance.onstart = options.onStart;
    if (options.onEnd) {
      utterance.onend = options.onEnd;
      utterance.onerror = options.onEnd;
    }

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    options.onEnd?.();
    return false;
  }
}

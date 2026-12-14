"use client";

/**
 * Reliable English pronunciation helper for Chrome (Android / iOS / Desktop) & Safari.
 *
 * Strategy:
 * - "auto" & "online": Synchronously plays same-origin `/api/tts` audio via a single persistent
 *   HTMLAudioElement (supports HTTP 206 Range for iOS Chrome/Safari, zero CORS/third-party blocks,
 *   satisfies mobile Chrome user-gesture autoplay rules). Automatically falls back to browser TTS
 *   only if network/audio fails (e.g. offline).
 * - "browser": Uses fixed Web Speech API (retains utterance reference, avoids unconditional cancel,
 *   resumes paused synth, prefers local voices).
 */

export type SpeechEngine = "auto" | "browser" | "online";

let cachedVoices: SpeechSynthesisVoice[] = [];
let activeUtterance: SpeechSynthesisUtterance | null = null;
let sharedAudio: HTMLAudioElement | null = null;
let playGeneration = 0;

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

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = "auto";
    // Required attribute for iOS inline playback
    sharedAudio.setAttribute("playsinline", "true");
  }
  return sharedAudio;
}

function pickBestVoice(accent: "en-US" | "en-GB"): SpeechSynthesisVoice | null {
  const voices = loadVoices();
  if (voices.length === 0) return null;

  const localEnglish = voices.filter(
    (v) => v.localService && v.lang.toLowerCase().startsWith("en")
  );
  const pool =
    localEnglish.length > 0
      ? localEnglish
      : voices.filter((v) => v.lang.toLowerCase().startsWith("en"));

  if (pool.length === 0) return null;

  const preferredNames =
    accent === "en-GB"
      ? ["Daniel", "Serena", "Arthur", "Martha", "Kate", "Oliver"]
      : ["Samantha", "Alex", "Ava", "Allison", "Aaron", "Microsoft Aria", "Microsoft Jenny"];

  for (const name of preferredNames) {
    const found = pool.find((v) => v.name.includes(name));
    if (found) return found;
  }

  const normalizedAccent = accent.toLowerCase().replace("_", "-");
  return (
    pool.find((v) => v.lang.toLowerCase().replace("_", "-") === normalizedAccent) ??
    pool[0] ??
    null
  );
}

function speakWithBrowserTTS(
  text: string,
  accent: "en-US" | "en-GB",
  rate: number,
  gen: number,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (reason: string) => void
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onError?.("当前浏览器不支持 speechSynthesis");
    onEnd?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    if (synth.paused) {
      synth.resume();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = Math.min(1.5, Math.max(0.5, rate));
    utterance.pitch = 1.0;

    const voice = pickBestVoice(accent);
    if (voice) {
      utterance.voice = voice;
    }

    activeUtterance = utterance;

    utterance.onstart = () => {
      if (gen !== playGeneration) return;
      onStart?.();
    };

    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null;
      if (gen !== playGeneration) return;
      onEnd?.();
    };

    utterance.onerror = (ev) => {
      if (activeUtterance === utterance) activeUtterance = null;
      if (gen !== playGeneration) return;
      onError?.(`浏览器 TTS 错误: ${ev.error || "unknown"}`);
      onEnd?.();
    };

    synth.speak(utterance);
    return true;
  } catch (err: unknown) {
    onError?.(err instanceof Error ? err.message : "浏览器 TTS 异常");
    onEnd?.();
    return false;
  }
}

function playSameOriginAudio(
  text: string,
  accent: "en-US" | "en-GB",
  rate: number,
  gen: number,
  allowBrowserFallback: boolean,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (reason: string) => void
): boolean {
  const audio = getSharedAudio();
  if (!audio) {
    if (allowBrowserFallback) {
      return speakWithBrowserTTS(text, accent, rate, gen, onStart, onEnd, onError);
    }
    onError?.("当前环境不支持 Audio 播放");
    onEnd?.();
    return false;
  }

  try {
    const url = `/api/tts?text=${encodeURIComponent(text)}&accent=${encodeURIComponent(accent)}`;
    let settled = false;

    const finish = () => {
      if (settled || gen !== playGeneration) return;
      settled = true;
      onEnd?.();
    };

    const fail = (reason: string) => {
      if (settled || gen !== playGeneration) return;
      if (allowBrowserFallback) {
        settled = true;
        speakWithBrowserTTS(text, accent, rate, gen, onStart, onEnd, onError);
        return;
      }
      settled = true;
      onError?.(reason);
      onEnd?.();
    };

    audio.onplaying = () => {
      if (gen !== playGeneration) return;
      onStart?.();
    };
    audio.onended = finish;
    audio.onerror = () => fail("音频加载失败，请检查网络连接");

    audio.pause();
    audio.src = url;
    audio.playbackRate = Math.min(1.5, Math.max(0.65, rate));
    audio.currentTime = 0;

    // Must call play() synchronously inside user click event for iOS/Android Chrome
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err: unknown) => {
        const msg = err instanceof Error ? `${err.name}: ${err.message}` : "浏览器拦截了音频播放";
        fail(msg);
      });
    }
    return true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "音频播放异常";
    if (allowBrowserFallback) {
      return speakWithBrowserTTS(text, accent, rate, gen, onStart, onEnd, onError);
    }
    onError?.(msg);
    onEnd?.();
    return false;
  }
}

export function isSpeechSupported(): boolean {
  if (typeof window === "undefined") return false;
  return typeof Audio !== "undefined" || "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  playGeneration += 1;
  activeUtterance = null;

  if (sharedAudio) {
    try {
      sharedAudio.onplaying = null;
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.pause();
    } catch {
      // Ignore
    }
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore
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
    onError?: (reason: string) => void;
  } = {}
): boolean {
  const cleanText = text.trim();
  if (typeof window === "undefined" || !cleanText) return false;

  const accent = options.accent ?? "en-US";
  const rate = options.rate ?? 0.95;
  const engine = options.engine ?? "auto";

  stopSpeaking();
  const gen = playGeneration;

  if (engine === "browser") {
    return speakWithBrowserTTS(
      cleanText,
      accent,
      rate,
      gen,
      options.onStart,
      options.onEnd,
      options.onError
    );
  }

  // Both "auto" and "online" play same-origin /api/tts synchronously on click for 100% Chrome reliability
  return playSameOriginAudio(
    cleanText,
    accent,
    rate,
    gen,
    engine === "auto",
    options.onStart,
    options.onEnd,
    options.onError
  );
}

/** Client helper: speak the other language in a chat bubble (ElevenLabs, browser fallback). */

import { bindPlaybackRate, getPlaybackSpeed } from "@/lib/playback-speed";

type Lang = "en" | "ja";

/** Bump when voices/settings change so old robotic clips are not replayed from memory */
const CACHE_VERSION = "v2-jessica-kyoko";
const cache = new Map<string, string>();
let active: HTMLAudioElement | null = null;
let unbindRate: (() => void) | null = null;
let activeKey: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function subscribeTts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function activeTtsKey() {
  return activeKey;
}

function stopActive() {
  unbindRate?.();
  unbindRate = null;
  if (active) {
    active.pause();
    active.src = "";
    active = null;
  }
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  activeKey = null;
  notify();
}

function cacheKey(text: string, lang: Lang) {
  return `${CACHE_VERSION}:${lang}:${text}`;
}

/** Browser voices are worse than ElevenLabs, especially Japanese, but keep the button useful offline / without a key */
function speakBrowser(text: string, lang: Lang, key: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    throw new Error("No speech synthesis");
  }
  stopActive();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang === "ja" ? "ja-JP" : "en-US";
  // SpeechSynthesis rate 1 ≈ normal; map the shared speed straight across
  utter.rate = getPlaybackSpeed();
  const voices = window.speechSynthesis.getVoices();
  const match = voices.find((v) => v.lang.toLowerCase().startsWith(lang === "ja" ? "ja" : "en"));
  if (match) utter.voice = match;
  activeKey = key;
  notify();
  utter.onend = () => {
    if (activeKey === key) {
      activeKey = null;
      notify();
    }
  };
  utter.onerror = () => {
    if (activeKey === key) {
      activeKey = null;
      notify();
    }
  };
  window.speechSynthesis.speak(utter);
}

async function fetchAudio(text: string, lang: Lang): Promise<string> {
  const key = cacheKey(text, lang);
  const hit = cache.get(key);
  if (hit) return hit;

  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang }),
  });
  if (!res.ok) {
    throw new Error(`TTS ${res.status}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  cache.set(key, url);
  return url;
}

/**
 * Speak `text` in `lang`. A second tap on the same line stops it.
 * Prefers ElevenLabs via `/api/tts`; falls back to the browser voice if that fails.
 * Uses the shared playback speed (same control as voice messages).
 */
export async function speakOtherLanguage(text: string, lang: Lang): Promise<"playing" | "stopped"> {
  const trimmed = text.trim();
  if (!trimmed) return "stopped";
  const key = cacheKey(trimmed, lang);

  if (activeKey === key) {
    stopActive();
    return "stopped";
  }

  stopActive();
  activeKey = key;
  notify();

  try {
    const url = await fetchAudio(trimmed, lang);
    // Another tap may have cancelled while we were fetching
    if (activeKey !== key) return "stopped";

    const audio = new Audio(url);
    active = audio;
    unbindRate = bindPlaybackRate(audio);
    audio.onended = () => {
      if (active === audio) {
        unbindRate?.();
        unbindRate = null;
        active = null;
        activeKey = null;
        notify();
      }
    };
    audio.onerror = () => {
      if (active === audio) {
        unbindRate?.();
        unbindRate = null;
        active = null;
        activeKey = null;
        notify();
      }
    };
    await audio.play();
    return "playing";
  } catch {
    // Keep the control useful when the ElevenLabs key is missing TTS permission
    try {
      speakBrowser(trimmed, lang, key);
      return "playing";
    } catch {
      activeKey = null;
      notify();
      throw new Error("Could not speak");
    }
  }
}

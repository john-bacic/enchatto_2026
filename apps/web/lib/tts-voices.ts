/** Curated ElevenLabs voices for "say it aloud" — IDs verified against our API key. */

export type TtsLang = "en" | "ja";

export interface TtsVoice {
  id: string;
  /** English display name (i18n key) */
  name: string;
  /** Short vibe for the picker */
  vibe: string;
  lang: TtsLang;
}

export const TTS_VOICES: readonly TtsVoice[] = [
  // English
  { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica", vibe: "Warm, conversational", lang: "en" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", vibe: "Soft, clear", lang: "en" },
  { id: "nPczCjzI2devNBz1zQrb", name: "Brian", vibe: "Deep, calm", lang: "en" },
  { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda", vibe: "Bright, friendly", lang: "en" },
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", vibe: "Warm narrator", lang: "en" },
  // Japanese
  { id: "4lOQ7A2l7HPuG7UIHiKA", name: "Kyoko", vibe: "Warm, natural", lang: "ja" },
  { id: "j210dv0vWm7fCknyQpbA", name: "Hinata", vibe: "Gentle, clear", lang: "ja" },
  { id: "8EkOjt4xTPGMclNlh1pk", name: "Morioki", vibe: "Calm male", lang: "ja" },
  { id: "3JDquces8E8bkmvbh6Bc", name: "Otani", vibe: "Steady narrator", lang: "ja" },
  { id: "EGPLqH9Wz2tNLu58EJVR", name: "Sakura", vibe: "Soft narration", lang: "ja" },
] as const;

export const DEFAULT_TTS_VOICE: Record<TtsLang, string> = {
  en: "cgSgspJ2msm6clMCkdW9", // Jessica
  ja: "4lOQ7A2l7HPuG7UIHiKA", // Kyoko
};

const STORAGE_KEY = "enchatto_ttsVoices";

export function voicesFor(lang: TtsLang) {
  return TTS_VOICES.filter((v) => v.lang === lang);
}

export function isAllowedVoiceId(id: string, lang?: TtsLang) {
  return TTS_VOICES.some((v) => v.id === id && (lang == null || v.lang === lang));
}

export function voiceById(id: string) {
  return TTS_VOICES.find((v) => v.id === id);
}

type VoicePrefs = { en: string; ja: string };

function readPrefs(): VoicePrefs {
  const fallback = { ...DEFAULT_TTS_VOICE };
  if (typeof window === "undefined") return fallback;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<VoicePrefs> | null;
    return {
      en: saved?.en && isAllowedVoiceId(saved.en, "en") ? saved.en : fallback.en,
      ja: saved?.ja && isAllowedVoiceId(saved.ja, "ja") ? saved.ja : fallback.ja,
    };
  } catch {
    return fallback;
  }
}

let prefs = readPrefs();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function subscribeTtsVoices(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTtsVoiceId(lang: TtsLang) {
  return prefs[lang];
}

export function getTtsVoicePrefs() {
  return prefs;
}

export function setTtsVoiceId(lang: TtsLang, id: string) {
  if (!isAllowedVoiceId(id, lang)) return;
  prefs = { ...prefs, [lang]: id };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // storage blocked
  }
  notify();
}

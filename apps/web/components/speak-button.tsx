"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { t } from "@/lib/i18n";
import {
  PLAYBACK_SPEEDS,
  formatPlaybackSpeed,
  getPlaybackSpeed,
  setPlaybackSpeed,
  subscribePlaybackSpeed,
} from "@/lib/playback-speed";
import { activeTtsKey, speakOtherLanguage, subscribeTts } from "@/lib/tts";
import { getTtsVoiceId } from "@/lib/tts-voices";

/** Speaker glyph — keeps bubble textContent free of label text (room-live asserts exact copy) */
function SpeakerIcon({ waving }: { waving?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
      <path fill="currentColor" d="M3 7.5v5h3.2L11 16V4L6.2 7.5H3z" />
      {waving ? (
        <>
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            d="M13.2 7.2c.9.9.9 2.7 0 3.6"
          />
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            d="M15.1 5.4c1.9 1.9 1.9 5.3 0 7.2"
          />
        </>
      ) : (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          d="M13.2 7.2c.9.9.9 2.7 0 3.6"
        />
      )}
    </svg>
  );
}

function nextSpeed(current: number) {
  const i = PLAYBACK_SPEEDS.indexOf(current as (typeof PLAYBACK_SPEEDS)[number]);
  return PLAYBACK_SPEEDS[(i < 0 ? 0 : i + 1) % PLAYBACK_SPEEDS.length];
}

interface SpeakButtonProps {
  text: string;
  /** Language of `text` — the *other* language relative to the reader's preferred one */
  speakLang: "en" | "ja";
  lang?: string;
}

/** Hear the other language in a translated bubble (EN reader → JA audio, JA reader → EN audio). */
export function SpeakButton({ text, speakLang, lang }: SpeakButtonProps) {
  const playing = useSyncExternalStore(
    subscribeTts,
    () => activeTtsKey() === `${speakLang}:${getTtsVoiceId(speakLang)}:${text.trim()}`,
    () => false
  );
  const speed = useSyncExternalStore(subscribePlaybackSpeed, getPlaybackSpeed, () => 1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!failed) return;
    const tmr = setTimeout(() => setFailed(false), 2000);
    return () => clearTimeout(tmr);
  }, [failed]);

  return (
    <div className="ec-speak-col" onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`ec-speak${playing ? " on" : ""}${busy ? " busy" : ""}${failed ? " fail" : ""}`}
        title={t("Say it aloud", lang)}
        aria-label={t("Say it aloud", lang)}
        aria-pressed={playing}
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          setBusy(true);
          setFailed(false);
          void speakOtherLanguage(text, speakLang)
            .catch(() => setFailed(true))
            .finally(() => setBusy(false));
        }}
      >
        <SpeakerIcon waving={playing} />
      </button>
      {/* Tap cycles 0.5 → 0.75 → 1 → 1.5 → 2; shared with voice messages */}
      <button
        type="button"
        className="ec-speak-speed"
        onClick={(e) => {
          e.stopPropagation();
          setPlaybackSpeed(nextSpeed(speed));
        }}
        aria-label={`${t("Playback speed", lang)} ${formatPlaybackSpeed(speed)}`}
        title={t("Playback speed", lang)}
      >
        {formatPlaybackSpeed(speed)}
      </button>
    </div>
  );
}

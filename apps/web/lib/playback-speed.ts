/** Shared playback speed for voice clips and "say it aloud" TTS. */

const SPEED_KEY = "enchatto_voiceSpeed";
/** Slow speeds are for language learners catching every word */
export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

let sharedSpeed: PlaybackSpeed = 1;
if (typeof window !== "undefined") {
  try {
    const saved = Number(localStorage.getItem(SPEED_KEY));
    if ((PLAYBACK_SPEEDS as readonly number[]).includes(saved)) {
      sharedSpeed = saved as PlaybackSpeed;
    }
  } catch {
    // storage blocked
  }
}

const listeners = new Set<() => void>();
/** Live media that should pick up a mid-play speed change */
const rateTargets = new Set<HTMLAudioElement>();

function notify() {
  listeners.forEach((l) => l());
}

export function subscribePlaybackSpeed(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPlaybackSpeed() {
  return sharedSpeed;
}

export function setPlaybackSpeed(speed: number) {
  if (!(PLAYBACK_SPEEDS as readonly number[]).includes(speed)) return;
  sharedSpeed = speed as PlaybackSpeed;
  try {
    localStorage.setItem(SPEED_KEY, String(speed));
  } catch {
    // storage blocked
  }
  rateTargets.forEach((audio) => {
    audio.preservesPitch = true;
    audio.playbackRate = speed;
  });
  notify();
}

/** Keep a playing element in sync when the shared speed changes */
export function bindPlaybackRate(audio: HTMLAudioElement) {
  audio.preservesPitch = true;
  audio.playbackRate = sharedSpeed;
  rateTargets.add(audio);
  return () => {
    rateTargets.delete(audio);
  };
}

export function formatPlaybackSpeed(speed: number) {
  return Number.isInteger(speed) ? `${speed}×` : `${speed}×`;
}

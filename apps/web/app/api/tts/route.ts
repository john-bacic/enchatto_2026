import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Highest-quality ElevenLabs model; best EN/JA accuracy of their TTS lineup */
const MODEL_ID = "eleven_v4";
/**
 * Conversational voices (Infinity / library IDs that work on this key).
 * Jessica reads casual English more naturally than George; Kyoko is warm JP rather than stiff narration.
 * Override with ELEVENLABS_VOICE_EN / ELEVENLABS_VOICE_JA.
 */
const VOICE_EN = process.env.ELEVENLABS_VOICE_EN ?? "cgSgspJ2msm6clMCkdW9"; // Jessica
const VOICE_JA = process.env.ELEVENLABS_VOICE_JA ?? "4lOQ7A2l7HPuG7UIHiKA"; // Kyoko
/** Fallback Infinity voice if a library voice is blocked on the plan */
const VOICE_FALLBACK = "JBFqnCBsd6RMkjVDRZzb"; // George
const MAX_CHARS = 800;

/** Coarse in-memory throttle so a tab cannot burn credits in a loop */
const hits = new Map<string, { n: number; reset: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;

function clientKey(req: NextRequest) {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function throttled(key: string) {
  const now = Date.now();
  const row = hits.get(key);
  if (!row || now >= row.reset) {
    hits.set(key, { n: 1, reset: now + WINDOW_MS });
    return false;
  }
  row.n += 1;
  return row.n > MAX_PER_WINDOW;
}

type Body = { text?: unknown; lang?: unknown };

async function synthesize(apiKey: string, voiceId: string, payload: Record<string, unknown>) {
  return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify(payload),
  });
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "TTS not configured" }, { status: 503 });
  }

  if (throttled(clientKey(req))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const lang = body.lang === "ja" ? "ja" : "en";
  if (!text) return NextResponse.json({ error: "Missing text" }, { status: 400 });
  if (text.length > MAX_CHARS) {
    return NextResponse.json({ error: `Text too long (max ${MAX_CHARS})` }, { status: 400 });
  }

  const preferred = lang === "ja" ? VOICE_JA : VOICE_EN;
  const payload: Record<string, unknown> = {
    text,
    model_id: MODEL_ID,
    language_code: lang,
    apply_text_normalization: "on",
    // Lower stability → more human variation; too high reads like a stiff announcer
    voice_settings: {
      stability: 0.32,
      similarity_boost: 0.72,
    },
  };

  let upstream = await synthesize(apiKey, preferred, payload);
  if (!upstream.ok && preferred !== VOICE_FALLBACK) {
    const detail = (await upstream.text()).slice(0, 200);
    console.warn("ElevenLabs preferred voice failed, falling back", preferred, upstream.status, detail);
    upstream = await synthesize(apiKey, VOICE_FALLBACK, payload);
  }

  if (!upstream.ok) {
    const detail = (await upstream.text()).slice(0, 300);
    console.error("ElevenLabs TTS failed", upstream.status, detail);
    return NextResponse.json({ error: "TTS failed" }, { status: upstream.status === 429 ? 429 : 502 });
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "private, max-age=3600",
      "X-TTS-Engine": "elevenlabs",
      "X-TTS-Voice": preferred,
    },
  });
}

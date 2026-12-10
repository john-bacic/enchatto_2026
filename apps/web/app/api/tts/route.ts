import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Highest-quality ElevenLabs model; best EN/JA accuracy of their TTS lineup */
const MODEL_ID = "eleven_v4";
/** George — Infinity voice that works on API plans; v4 speaks fluent JA from it too */
const VOICE_EN = process.env.ELEVENLABS_VOICE_EN ?? "JBFqnCBsd6RMkjVDRZzb";
/** Sakura — Japanese narration voice when the account can use library voices */
const VOICE_JA = process.env.ELEVENLABS_VOICE_JA ?? "EGPLqH9Wz2tNLu58EJVR";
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

  const voiceId = lang === "ja" ? VOICE_JA : VOICE_EN;
  const payload: Record<string, unknown> = {
    text,
    model_id: MODEL_ID,
    language_code: lang,
    // Numbers/dates; eleven_v4 rejects apply_language_text_normalization
    apply_text_normalization: "on",
    voice_settings: {
      stability: 0.55,
      similarity_boost: 0.8,
    },
  };

  const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify(payload),
  });

  if (!upstream.ok) {
    // Library voice (Sakura) may be blocked on the plan — fall back to the English Infinity voice
    if (lang === "ja" && voiceId !== VOICE_EN && upstream.status === 401) {
      const retry = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_EN}`, {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify(payload),
      });
      if (retry.ok) {
        return new NextResponse(retry.body, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    }
    const detail = (await upstream.text()).slice(0, 300);
    console.error("ElevenLabs TTS failed", upstream.status, detail);
    return NextResponse.json({ error: "TTS failed" }, { status: upstream.status === 429 ? 429 : 502 });
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}

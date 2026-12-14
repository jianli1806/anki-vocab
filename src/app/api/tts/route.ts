import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 15;

async function fetchUpstreamAudio(text: string, accent: "en-US" | "en-GB"): Promise<ArrayBuffer> {
  const type = accent === "en-GB" ? 1 : 2;
  const primaryUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${type}`;

  try {
    const res = await fetch(primaryUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      },
      cache: "force-cache",
    });
    if (res.ok) {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 256) {
        return buf;
      }
    }
  } catch {
    // Fall through to secondary TTS upstream
  }

  const secondaryUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(accent)}&q=${encodeURIComponent(text)}`;
  const fallbackRes = await fetch(secondaryUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    },
    cache: "force-cache",
  });

  if (!fallbackRes.ok) {
    throw new Error(`Upstream TTS failed (${fallbackRes.status})`);
  }

  return fallbackRes.arrayBuffer();
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawText = (searchParams.get("text") || "").trim();
    const accentParam = searchParams.get("accent") === "en-GB" ? "en-GB" : "en-US";

    if (!rawText) {
      return NextResponse.json({ error: "Missing text parameter" }, { status: 400 });
    }

    // Clamp overly long text to avoid upstream truncation/errors
    const text = rawText.slice(0, 260);
    const buffer = await fetchUpstreamAudio(text, accentParam);
    const total = buffer.byteLength;

    const rangeHeader = request.headers.get("range");
    const baseHeaders: Record<string, string> = {
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=86400, s-maxage=604800",
    };

    // Support HTTP Range requests (required by iOS Safari & iOS Chrome WKWebView)
    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;

        if (start >= 0 && start <= end && start < total) {
          const chunk = buffer.slice(start, end + 1);
          return new NextResponse(chunk, {
            status: 206,
            headers: {
              ...baseHeaders,
              "Content-Range": `bytes ${start}-${end}/${total}`,
              "Content-Length": String(chunk.byteLength),
            },
          });
        }
      }
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(total),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "TTS proxy failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

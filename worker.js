// Cloudflare Workers: Whisper 文字起こしエンドポイント
// バインディング: env.AI（Workers AI）

const MODEL = "@cf/openai/whisper-large-v3-turbo";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

// Uint8Array → Base64（大きいデータでもスタックを溢れさせないよう分割変換）
function bytesToBase64(bytes) {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export default {
  async fetch(request, env) {
    // CORS プリフライト
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 動作確認用
    if (request.method === "GET") {
      return jsonResponse({ ok: true, message: "Whisper transcription worker is running. Use POST." });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    try {
      if (!env.AI) {
        return jsonResponse({ error: "AI binding (env.AI) is not configured" }, 500);
      }

      const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
      let audioBase64 = "";

      if (contentType.includes("application/json")) {
        // JSON: { "audio": "<base64 または data URL>" }
        const body = await request.json();
        let audio = body && body.audio;
        if (typeof audio !== "string" || audio.length === 0) {
          return jsonResponse({ error: "JSON body must include a non-empty 'audio' base64 string" }, 400);
        }
        const m = audio.match(/^data:[^;]+;base64,(.*)$/s);
        if (m) audio = m[1];
        audioBase64 = audio.replace(/\s/g, "");
      } else {
        // バイナリ（audio/mp4 など）をそのまま受け取る
        const buf = await request.arrayBuffer();
        if (!buf || buf.byteLength === 0) {
          return jsonResponse({ error: "Empty request body" }, 400);
        }
        audioBase64 = bytesToBase64(new Uint8Array(buf));
      }

      const result = await env.AI.run(MODEL, {
        audio: audioBase64,
        task: "transcribe",
        language: "ja",
      });

      const text = result && typeof result.text === "string" ? result.text.trim() : "";
      return jsonResponse({ text });
    } catch (err) {
      return jsonResponse({ error: String((err && err.message) || err) }, 500);
    }
  },
};

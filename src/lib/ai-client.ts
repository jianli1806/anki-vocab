import { AIConfig } from "@/types/vocab";

export interface ResolvedAIConfig {
  provider: "gemini" | "openai";
  apiKey: string;
  baseUrl: string;
  model: string;
}

const DEFAULT_GEMINI_MODEL = "gemini-flash-lite-latest";

const DEPRECATED_GEMINI_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-2.0-flash-exp",
  "gemini-1.5-flash",
  "gemini-1.5-pro",
]);

function normalizeGeminiModel(model?: string): string {
  const trimmed = model?.trim();
  if (!trimmed || DEPRECATED_GEMINI_MODELS.has(trimmed.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
}

export function getServerAIStatus(): {
  configured: boolean;
  provider: "gemini" | "openai" | null;
  model: string | null;
} {
  const preferred = (process.env.AI_PROVIDER || "").toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());

  if (preferred === "openai" && hasOpenAI) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  if (preferred === "gemini" && hasGemini) {
    return {
      configured: true,
      provider: "gemini",
      model: normalizeGeminiModel(process.env.GEMINI_MODEL),
    };
  }
  if (hasGemini) {
    return {
      configured: true,
      provider: "gemini",
      model: normalizeGeminiModel(process.env.GEMINI_MODEL),
    };
  }
  if (hasOpenAI) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  return { configured: false, provider: null, model: null };
}

export function resolveAIConfig(clientConfig?: AIConfig): ResolvedAIConfig {
  const userProvider = clientConfig?.provider;
  const userKey = clientConfig?.apiKey?.trim();

  if (userProvider === "gemini" && userKey) {
    return {
      provider: "gemini",
      apiKey: userKey,
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: normalizeGeminiModel(clientConfig?.model),
    };
  }

  if (userProvider === "openai" && userKey) {
    return {
      provider: "openai",
      apiKey: userKey,
      baseUrl: (clientConfig?.baseUrl?.trim() || "https://api.openai.com/v1").replace(/\/+$/, ""),
      model: clientConfig?.model?.trim() || "gpt-4o-mini",
    };
  }

  // Fall back to server environment variables
  const serverStatus = getServerAIStatus();
  if (serverStatus.configured && serverStatus.provider === "gemini") {
    return {
      provider: "gemini",
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: normalizeGeminiModel(process.env.GEMINI_MODEL),
    };
  }
  if (serverStatus.configured && serverStatus.provider === "openai") {
    return {
      provider: "openai",
      apiKey: process.env.OPENAI_API_KEY!.trim(),
      baseUrl: (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(
        /\/+$/,
        ""
      ),
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    };
  }

  throw new Error(
    "未配置 AI API Key。请在页面「设置」中填入 Gemini 或 OpenAI/DeepSeek Key，或在服务端 .env.local 中配置。"
  );
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  // Remove markdown ```json ... ``` fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

export async function callAIJson<T>(
  systemPrompt: string,
  userPrompt: string,
  clientConfig?: AIConfig
): Promise<T> {
  const cfg = resolveAIConfig(clientConfig);

  if (cfg.provider === "gemini") {
    const requestBody = JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: "application/json",
      },
    });

    const invokeGemini = (modelName: string) =>
      fetch(`${cfg.baseUrl}/models/${encodeURIComponent(modelName)}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": cfg.apiKey,
        },
        body: requestBody,
      });

    let res = await invokeGemini(cfg.model);

    // If a custom or older Gemini model is retired/unavailable, fallback automatically to gemini-flash-lite-latest
    if (!res.ok && (res.status === 404 || res.status === 400) && cfg.model !== DEFAULT_GEMINI_MODEL) {
      res = await invokeGemini(DEFAULT_GEMINI_MODEL);
    }

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API 请求失败 (${res.status}): ${errBody.slice(0, 240)}`);
    }

    const data = await res.json();
    const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error("Gemini 返回内容为空，请稍后重试。");
    }
    return JSON.parse(extractJsonText(text)) as T;
  }

  // OpenAI-compatible provider (OpenAI, DeepSeek, Qwen, SiliconFlow, Groq, etc.)
  const url = `${cfg.baseUrl}/chat/completions`;
  const payload = {
    model: cfg.model,
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  let res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  // Some OpenAI-compatible endpoints reject response_format: json_object — retry without it
  if (!res.ok && res.status === 400) {
    const retryPayload = {
      model: cfg.model,
      temperature: 0.3,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    };
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(retryPayload),
    });
  }

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`AI API 请求失败 (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const data = await res.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("AI 返回内容为空，请稍后重试。");
  }
  return JSON.parse(extractJsonText(content)) as T;
}

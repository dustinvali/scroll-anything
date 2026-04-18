import { classificationExamples, getItem, listTags } from "@/lib/db";

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export type SuggestedTag = {
  label: string;
  reason?: string;
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
};

type EmbeddingResponse = {
  data?: Array<{
    index?: number;
    embedding: number[];
  }>;
};

function apiKey() {
  return process.env.OPENROUTER_API_KEY;
}

function headers() {
  const key = apiKey();
  if (!key) {
    throw new Error("OpenRouter is not configured.");
  }

  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    "X-Title": "Scroll Anything"
  };
}

export async function suggestTags({
  sessionId,
  itemId
}: {
  sessionId: string;
  itemId: string;
}) {
  const tags = listTags(sessionId);
  const item = getItem(itemId);
  if (!item || item.sessionId !== sessionId) {
    throw new Error("Item not found in this session.");
  }

  if (!apiKey()) {
    return {
      suggestions: tags.slice(0, 3).map((tag) => ({
        label: tag.name,
        reason: "Suggestions are unavailable."
      })),
      unavailable: true
    };
  }

  const examples = classificationExamples(sessionId, 40);
  const model =
    process.env.OPENROUTER_CLASSIFIER_MODEL ?? "openai/gpt-oss-120b:free";
  const payload = {
    model,
    messages: [
      {
        role: "system",
        content:
          "You suggest exactly three short categorization labels for one item. Prefer available categories when they fit. Suggest a new label only when none fit. Return only JSON with this shape: {\"suggestions\":[{\"label\":\"...\",\"reason\":\"...\"}]}. Keep labels under 28 characters."
      },
      {
        role: "user",
        content: JSON.stringify({
          item: item.content,
          availableCategories: tags.map((tag) => tag.name),
          recentCategorizations: examples
        })
      }
    ],
    temperature: 0.2,
    max_tokens: 300
  };

  const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  const data = (await response.json()) as ChatCompletionResponse;
  const content = data.choices?.[0]?.message?.content ?? "";
  const parsed = parseJsonObject(content) as
    | { suggestions?: SuggestedTag[] }
    | null;
  const suggestions =
    parsed?.suggestions
      ?.map((suggestion) => ({
        label: String(suggestion.label ?? "").trim(),
        reason: suggestion.reason ? String(suggestion.reason) : undefined
      }))
      .filter((suggestion) => suggestion.label)
      .slice(0, 3) ?? [];

  return { suggestions, unavailable: false };
}

export async function embedTexts(texts: string[]) {
  if (!apiKey()) {
    throw new Error("OpenRouter is not configured.");
  }

  const model =
    process.env.OPENROUTER_EMBED_MODEL ??
    "nvidia/llama-nemotron-embed-vl-1b-v2:free";
  const chunkSize = 64;
  const embeddings: number[][] = [];

  for (let index = 0; index < texts.length; index += chunkSize) {
    const chunk = texts.slice(index, index + chunkSize);
    const response = await fetch(`${OPENROUTER_BASE_URL}/embeddings`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        model,
        input: chunk,
        encoding_format: "float"
      })
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    const data = (await response.json()) as EmbeddingResponse;
    const ordered =
      data.data
        ?.slice()
        .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
        .map((item) => item.embedding) ?? [];
    embeddings.push(...ordered);
  }

  if (embeddings.length !== texts.length) {
    throw new Error("Embedding response did not include every item.");
  }

  return embeddings;
}

function parseJsonObject(content: string) {
  const trimmed = content.trim();
  if (!trimmed) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) {
      return null;
    }
    return JSON.parse(match[0]);
  }
}

import { NextRequest, NextResponse } from "next/server";
import {
  getLatestSubcategories,
  getSession,
  itemsForSource,
  replaceSubcategories
} from "@/lib/db";
import { clusterBySimilarity } from "@/lib/clustering";
import { embedTexts } from "@/lib/openrouter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId");
  const sourceTagId = parseSourceTag(url.searchParams.get("tagId"));

  if (!sessionId || !getSession(sessionId)) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  return NextResponse.json({
    run: getLatestSubcategories(sessionId, sourceTagId)
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      sessionId?: string;
      tagId?: string | null;
      threshold?: number;
    };

    if (!body.sessionId || !getSession(body.sessionId)) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    const sourceTagId = parseSourceTag(body.tagId ?? null);
    const threshold = clampThreshold(Number(body.threshold ?? 0.45));
    const items = itemsForSource(body.sessionId, sourceTagId);

    if (items.length === 0) {
      const run = replaceSubcategories({
        sessionId: body.sessionId,
        sourceTagId,
        threshold,
        clusters: []
      });
      return NextResponse.json({ run });
    }

    if (items.length === 1) {
      const run = replaceSubcategories({
        sessionId: body.sessionId,
        sourceTagId,
        threshold,
        clusters: [{ name: "Only Item", items }]
      });
      return NextResponse.json({ run });
    }

    const embeddings = await embedTexts(items.map((item) => item.content));
    const clusters = clusterBySimilarity({ items, embeddings, threshold });
    const run = replaceSubcategories({
      sessionId: body.sessionId,
      sourceTagId,
      threshold,
      clusters
    });

    return NextResponse.json({ run });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to generate subcategories."
      },
      { status: 400 }
    );
  }
}

function parseSourceTag(value: string | null | undefined) {
  return value && value !== "uncategorized" ? value : null;
}

function clampThreshold(value: number) {
  if (Number.isNaN(value)) {
    return 0.45;
  }
  return Math.max(0, Math.min(0.7, value));
}

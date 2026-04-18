import { NextRequest, NextResponse } from "next/server";
import { getSession, listItems } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: any) {
  const { sessionId } = await context.params;
  const session = getSession(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const url = new URL(request.url);
  const rawTagId = url.searchParams.get("tagId");
  const limit = Number(url.searchParams.get("limit") ?? 100);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const tagId =
    rawTagId === "uncategorized" ? null : rawTagId ? rawTagId : undefined;

  return NextResponse.json({
    session,
    ...listItems({ sessionId, tagId, limit, offset })
  });
}

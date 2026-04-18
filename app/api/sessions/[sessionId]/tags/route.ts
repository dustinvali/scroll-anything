import { NextRequest, NextResponse } from "next/server";
import { createTag, getSession, listTags } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: any) {
  const { sessionId } = await context.params;
  if (!getSession(sessionId)) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }
  return NextResponse.json({ tags: listTags(sessionId) });
}

export async function POST(request: NextRequest, context: any) {
  try {
    const { sessionId } = await context.params;
    if (!getSession(sessionId)) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    const body = (await request.json()) as { name?: string };
    const tag = createTag(sessionId, String(body.name ?? ""));
    return NextResponse.json({ tag }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to create tag." },
      { status: 400 }
    );
  }
}

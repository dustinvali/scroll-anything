import { NextResponse } from "next/server";
import { deleteSession } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_request: Request, context: any) {
  const { sessionId } = await context.params;
  const deleted = deleteSession(sessionId);

  if (!deleted) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  return NextResponse.json({ deletedSessionId: sessionId });
}

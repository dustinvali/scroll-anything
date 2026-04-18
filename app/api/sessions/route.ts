import { NextRequest, NextResponse } from "next/server";
import { createSession, listSessions } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ sessions: listSessions() });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { name?: string; text?: string };
    const text = String(body.text ?? "");
    const lines = text.split(/\r?\n/);
    const session = createSession(String(body.name ?? ""), lines);
    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to create session." },
      { status: 400 }
    );
  }
}

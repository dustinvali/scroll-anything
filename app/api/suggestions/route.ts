import { NextRequest, NextResponse } from "next/server";
import { suggestTags } from "@/lib/openrouter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      sessionId?: string;
      itemId?: string;
    };
    if (!body.sessionId || !body.itemId) {
      return NextResponse.json(
        { error: "sessionId and itemId are required." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      await suggestTags({ sessionId: body.sessionId, itemId: body.itemId })
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to suggest tags." },
      { status: 400 }
    );
  }
}

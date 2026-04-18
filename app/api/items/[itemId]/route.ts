import { NextRequest, NextResponse } from "next/server";
import { assignItemTag } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, context: any) {
  try {
    const { itemId } = await context.params;
    const body = (await request.json()) as { tagId?: string | null };
    const tagId = body.tagId && body.tagId !== "uncategorized" ? body.tagId : null;
    const item = assignItemTag(itemId, tagId);
    return NextResponse.json({ item });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to update item." },
      { status: 400 }
    );
  }
}

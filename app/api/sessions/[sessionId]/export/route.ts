import { NextResponse } from "next/server";
import { exportSession } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: any) {
  const { sessionId } = await context.params;
  const exported = exportSession(sessionId);

  if (!exported) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const filename = `${slugify(exported.session.name)}.json`;
  return new NextResponse(JSON.stringify(exported, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`
    }
  });
}

function slugify(value: string) {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "scroll-anything-export";
}

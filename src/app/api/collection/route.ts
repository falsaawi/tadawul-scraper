import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET  /api/collection        -> all watches (ordered by tray, slot)
// PATCH /api/collection        -> update one watch { id, model?, estSar? }
export async function GET() {
  const items = await prisma.watchItem.findMany({
    orderBy: [{ tray: "asc" }, { slot: "asc" }],
  });
  return NextResponse.json({ items });
}

export async function PATCH(req: Request) {
  let body: { id?: number; model?: string; estSar?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (typeof body.id !== "number") {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }
  const data: { model?: string; estSar?: number } = {};
  if (typeof body.model === "string" && body.model.trim()) data.model = body.model.trim().slice(0, 200);
  if (typeof body.estSar === "number" && isFinite(body.estSar) && body.estSar >= 0) {
    data.estSar = Math.round(body.estSar);
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }
  try {
    const updated = await prisma.watchItem.update({ where: { id: body.id }, data });
    return NextResponse.json({ ok: true, item: updated });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}

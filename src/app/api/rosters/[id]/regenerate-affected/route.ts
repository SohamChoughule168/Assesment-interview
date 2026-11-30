import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { regenerateAffectedInDb } from "@/lib/services/rosterService";
import { z } from "zod";

const bodySchema = z.object({
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  actor: z.string().default("Operations Manager"),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const rosterId = Number(id);
    if (isNaN(rosterId)) {
      return NextResponse.json({ error: "Invalid roster ID" }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const result = await regenerateAffectedInDb(
      db,
      rosterId,
      parsed.data.dates,
      parsed.data.actor
    );
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

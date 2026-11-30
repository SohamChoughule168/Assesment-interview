import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { rosters } from "@/db/schema";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { generateAndSaveRoster } from "@/lib/services/rosterService";

const generateRosterSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2024).max(2035),
  actor: z.string().default("Operations Manager"),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const list = await db
      .select()
      .from(rosters)
      .orderBy(desc(rosters.year), desc(rosters.month), desc(rosters.version));
    return NextResponse.json(list);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = generateRosterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { roster, result } = await generateAndSaveRoster(
      db,
      parsed.data.year,
      parsed.data.month,
      parsed.data.actor
    );

    return NextResponse.json(
      {
        roster,
        coverage: result.coverage,
        criticalConflicts: result.criticalConflicts,
        warningConflicts: result.warningConflicts,
        isValid: result.isValid,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Generate roster error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

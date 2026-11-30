import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import {
  applyManualChangeInDb,
  assignBackupInDb,
} from "@/lib/services/rosterService";
import { z } from "zod";

const manualEditSchema = z.object({
  mode: z.literal("MANUAL_EDIT"),
  employeeId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum([
    "WORKING",
    "WEEKLY_OFF",
    "HOLIDAY",
    "LEAVE",
    "COMP_OFF",
    "UNAVAILABLE",
  ]),
  assignedAllocations: z
    .array(
      z.object({
        brandId: z.number().int().positive(),
        processId: z.number().int().positive(),
        shiftWindow: z
          .enum(["MORNING", "GENERAL", "EVENING", "FULL_DAY"])
          .default("GENERAL"),
      })
    )
    .optional(),
  reason: z.string().default("Manual edit via Roster Planner"),
  actor: z.string().default("Operations Manager"),
});

const backupAssignSchema = z.object({
  mode: z.literal("ASSIGN_BACKUP"),
  backupEmployeeId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  brandId: z.number().int().positive(),
  processId: z.number().int().positive(),
  shiftWindow: z
    .enum(["MORNING", "GENERAL", "EVENING", "FULL_DAY"])
    .optional(),
  reason: z.string().default("Backup resource reassigned"),
  actor: z.string().default("Operations Manager"),
});

const requestSchema = z.discriminatedUnion("mode", [
  manualEditSchema,
  backupAssignSchema,
]);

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

    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    if (parsed.data.mode === "MANUAL_EDIT") {
      const result = await applyManualChangeInDb(db, rosterId, parsed.data);
      return NextResponse.json(result);
    }

    const result = await assignBackupInDb(db, rosterId, parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Reassign error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

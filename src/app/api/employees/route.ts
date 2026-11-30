import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import {
  employees,
  operationalPods,
  employeeAssignments,
  weeklyOffs,
  employeeAvailability,
  plannedLeaves,
} from "@/db/schema";
import { z } from "zod";

const createEmployeeSchema = z.object({
  employeeCode: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  role: z.string().default("CX Specialist"),
  podId: z.number().int().positive(),
  weeklyOffCount: z.number().int().min(1).max(3).default(1),
  maxConsecutiveDays: z.number().int().min(1).max(14).default(6),
  preferredWeeklyOffDays: z.array(z.number().int().min(0).max(6)).default([0]),
  shiftPreference: z.enum(["MORNING", "GENERAL", "EVENING", "FULL_DAY"]).default("GENERAL"),
  isActive: z.boolean().default(true),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [empList, podList, assignList, woList, availList, leaveList] =
      await Promise.all([
        db.select().from(employees),
        db.select().from(operationalPods),
        db.select().from(employeeAssignments),
        db.select().from(weeklyOffs),
        db.select().from(employeeAvailability),
        db.select().from(plannedLeaves),
      ]);

    const podMap = new Map(podList.map((p) => [p.id, p]));

    const enriched = empList.map((emp) => ({
      ...emp,
      podName: podMap.get(emp.podId)?.name || "Unknown",
      podCode: podMap.get(emp.podId)?.code || "",
      assignments: assignList.filter((a) => a.employeeId === emp.id),
      weeklyOffs: woList.filter((w) => w.employeeId === emp.id),
      unavailability: availList.filter((a) => a.employeeId === emp.id),
      leaves: leaveList.filter((l) => l.employeeId === emp.id),
    }));

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = createEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [created] = await db.insert(employees).values(parsed.data).returning();

    // Also insert weekly off preferences
    for (const dow of parsed.data.preferredWeeklyOffDays) {
      await db
        .insert(weeklyOffs)
        .values({
          employeeId: created.id,
          dayOfWeek: dow,
          isPreferred: true,
          isFixed: false,
        })
        .onConflictDoNothing();
    }

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

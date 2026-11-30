import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { employeeAvailability, compOffs, employees } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

const upsertAvailabilitySchema = z.object({
  employeeId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["AVAILABLE", "UNAVAILABLE", "PARTIAL"]),
  reason: z.string().default(""),
});

const createCompOffSchema = z.object({
  employeeId: z.number().int().positive(),
  earnedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  compOffDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["PENDING", "APPROVED", "USED", "REJECTED"]).default("APPROVED"),
  reason: z.string().default(""),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [availList, compOffList, empList] = await Promise.all([
      db.select().from(employeeAvailability),
      db.select().from(compOffs),
      db.select().from(employees),
    ]);

    const empMap = new Map(empList.map((e) => [e.id, e]));

    return NextResponse.json({
      availability: availList.map((a) => ({
        ...a,
        employeeName: empMap.get(a.employeeId)?.name || "",
        employeeCode: empMap.get(a.employeeId)?.employeeCode || "",
      })),
      compOffs: compOffList.map((c) => ({
        ...c,
        employeeName: empMap.get(c.employeeId)?.name || "",
        employeeCode: empMap.get(c.employeeId)?.employeeCode || "",
      })),
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();

    if (body.type === "COMP_OFF") {
      const parsed = createCompOffSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
      }
      const [created] = await db.insert(compOffs).values(parsed.data).returning();
      return NextResponse.json(created, { status: 201 });
    }

    const parsed = upsertAvailabilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const existing = await db
      .select()
      .from(employeeAvailability)
      .where(
        and(
          eq(employeeAvailability.employeeId, parsed.data.employeeId),
          eq(employeeAvailability.date, parsed.data.date)
        )
      );

    if (parsed.data.status === "AVAILABLE") {
      if (existing.length > 0) {
        await db.delete(employeeAvailability).where(eq(employeeAvailability.id, existing[0].id));
      }
      return NextResponse.json({ cleared: true });
    }

    if (existing.length > 0) {
      const [updated] = await db
        .update(employeeAvailability)
        .set({ status: parsed.data.status, reason: parsed.data.reason })
        .where(eq(employeeAvailability.id, existing[0].id))
        .returning();
      return NextResponse.json(updated);
    }

    const [created] = await db
      .insert(employeeAvailability)
      .values(parsed.data)
      .returning();
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { compOffs, employees } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const createCompOffSchema = z.object({
  employeeId: z.number().int().positive(),
  earnedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  compOffDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["PENDING", "APPROVED", "USED", "REJECTED"]).default("APPROVED"),
  reason: z.string().default(""),
});

const patchCompOffSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["PENDING", "APPROVED", "USED", "REJECTED"]),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [rows, empList] = await Promise.all([
      db.select().from(compOffs),
      db.select().from(employees),
    ]);
    const empMap = new Map(empList.map((e) => [e.id, e]));
    return NextResponse.json(
      rows.map((c) => ({
        ...c,
        employeeName: empMap.get(c.employeeId)?.name || "",
        employeeCode: empMap.get(c.employeeId)?.employeeCode || "",
      }))
    );
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = createCompOffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const [created] = await db.insert(compOffs).values(parsed.data).returning();
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = patchCompOffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const [updated] = await db
      .update(compOffs)
      .set({ status: parsed.data.status })
      .where(eq(compOffs.id, parsed.data.id))
      .returning();
    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

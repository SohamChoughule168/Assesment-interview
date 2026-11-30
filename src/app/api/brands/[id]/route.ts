import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { brands, brandProcessRules } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";

const updateBrandSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().optional(),
  tier: z.enum(["ENTERPRISE", "GROWTH", "STANDARD"]).optional(),
  operatingCalendarType: z
    .enum(["365_DAYS", "EXCEPT_PUBLIC_HOLIDAYS", "SUNDAYS_AND_HOLIDAYS_OFF", "CUSTOM"])
    .optional(),
  customOperatingDays: z.array(z.number().int().min(0).max(6)).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().optional(),
  updateRule: z
    .object({
      processId: z.number().int().positive(),
      operatingCalendarType: z
        .enum(["365_DAYS", "EXCEPT_PUBLIC_HOLIDAYS", "SUNDAYS_AND_HOLIDAYS_OFF", "CUSTOM"]),
      minStaffRequired: z.number().int().min(1),
      shiftWindow: z.enum(["MORNING", "GENERAL", "EVENING", "FULL_DAY"]).default("GENERAL"),
    })
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const brandId = Number(id);
    if (isNaN(brandId)) {
      return NextResponse.json({ error: "Invalid brand ID" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = updateBrandSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { updateRule, ...brandFields } = parsed.data;

    let updated = null;
    if (Object.keys(brandFields).length > 0) {
      const [row] = await db
        .update(brands)
        .set(brandFields)
        .where(eq(brands.id, brandId))
        .returning();
      updated = row;
    }

    if (updateRule) {
      const existing = await db
        .select()
        .from(brandProcessRules)
        .where(
          and(
            eq(brandProcessRules.brandId, brandId),
            eq(brandProcessRules.processId, updateRule.processId)
          )
        );
      if (existing.length > 0) {
        await db
          .update(brandProcessRules)
          .set({
            operatingCalendarType: updateRule.operatingCalendarType,
            minStaffRequired: updateRule.minStaffRequired,
            shiftWindow: updateRule.shiftWindow,
          })
          .where(eq(brandProcessRules.id, existing[0].id));
      } else {
        await db.insert(brandProcessRules).values({
          brandId,
          processId: updateRule.processId,
          operatingCalendarType: updateRule.operatingCalendarType,
          minStaffRequired: updateRule.minStaffRequired,
          shiftWindow: updateRule.shiftWindow,
        });
      }
    }

    return NextResponse.json(updated || { updated: true, brandId });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const brandId = Number(id);
    if (isNaN(brandId)) {
      return NextResponse.json({ error: "Invalid brand ID" }, { status: 400 });
    }

    const [deleted] = await db
      .delete(brands)
      .where(eq(brands.id, brandId))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Brand not found" }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: brandId });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

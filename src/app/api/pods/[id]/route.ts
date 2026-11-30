import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { operationalPods, podLeads } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const updatePodSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional(),
  leadEmployeeId: z.number().int().positive().nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const podId = Number(id);
    if (isNaN(podId)) {
      return NextResponse.json({ error: "Invalid pod ID" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = updatePodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { leadEmployeeId, ...podFields } = parsed.data;
    let updated = null;
    if (Object.keys(podFields).length > 0) {
      const [row] = await db
        .update(operationalPods)
        .set(podFields)
        .where(eq(operationalPods.id, podId))
        .returning();
      updated = row;
    }

    if (leadEmployeeId !== undefined) {
      await db.delete(podLeads).where(eq(podLeads.podId, podId));
      if (leadEmployeeId !== null) {
        await db.insert(podLeads).values({
          podId,
          employeeId: leadEmployeeId,
          isPrimary: true,
        });
      }
    }

    return NextResponse.json(updated || { updated: true, podId });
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
    const podId = Number(id);
    if (isNaN(podId)) {
      return NextResponse.json({ error: "Invalid pod ID" }, { status: 400 });
    }
    const [deleted] = await db
      .delete(operationalPods)
      .where(eq(operationalPods.id, podId))
      .returning();
    if (!deleted) {
      return NextResponse.json({ error: "Pod not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true, id: podId });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

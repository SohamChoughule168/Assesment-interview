import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { operationalPods, podLeads, employees, employeeAssignments, brands } from "@/db/schema";
import { z } from "zod";

const createPodSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  description: z.string().default(""),
  leadEmployeeId: z.number().int().positive().optional(),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [podList, leadList, empList, assignList, brandList] = await Promise.all([
      db.select().from(operationalPods),
      db.select().from(podLeads),
      db.select().from(employees),
      db.select().from(employeeAssignments),
      db.select().from(brands),
    ]);

    const empMap = new Map(empList.map((e) => [e.id, e]));
    const brandMap = new Map(brandList.map((b) => [b.id, b]));

    const enriched = podList.map((pod) => {
      const members = empList.filter((e) => e.podId === pod.id);
      const leads = leadList
        .filter((l) => l.podId === pod.id)
        .map((l) => ({
          ...l,
          name: empMap.get(l.employeeId)?.name || "",
          employeeCode: empMap.get(l.employeeId)?.employeeCode || "",
          email: empMap.get(l.employeeId)?.email || "",
        }));

      const memberIds = new Set(members.map((m) => m.id));
      const podBrandIds = new Set(
        assignList.filter((a) => memberIds.has(a.employeeId)).map((a) => a.brandId)
      );

      return {
        ...pod,
        leads,
        members,
        memberCount: members.length,
        brandsManaged: Array.from(podBrandIds).map((id) => brandMap.get(id)).filter(Boolean),
      };
    });

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = createPodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { leadEmployeeId, ...podFields } = parsed.data;
    const [created] = await db.insert(operationalPods).values(podFields).returning();

    if (leadEmployeeId) {
      await db.insert(podLeads).values({
        podId: created.id,
        employeeId: leadEmployeeId,
        isPrimary: true,
      });
    }

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

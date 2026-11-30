import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { publicHolidays } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const createHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().min(2),
  region: z.string().default("National"),
  isOptional: z.boolean().default(false),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const list = await db.select().from(publicHolidays);
    return NextResponse.json(list);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = createHolidaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const [created] = await db.insert(publicHolidays).values(parsed.data).returning();
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (isNaN(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    await db.delete(publicHolidays).where(eq(publicHolidays.id, id));
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { revalidateRosterInDb } from "@/lib/services/rosterService";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const rosterId = Number(id);
    if (isNaN(rosterId)) {
      return NextResponse.json({ error: "Invalid roster ID" }, { status: 400 });
    }

    const res = await revalidateRosterInDb(db, rosterId);
    return NextResponse.json(res);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

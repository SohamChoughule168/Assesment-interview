import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { seedDatabase } from "@/db/seed";

export async function POST() {
  try {
    const db = await getDb();
    const summary = await seedDatabase(db, true);
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    console.error("Seed reset error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

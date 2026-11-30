import { NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { operationalPods } from "@/db/schema";

export async function GET() {
  try {
    const db = await ensureSeeded();
    const pods = await db.select().from(operationalPods);
    return NextResponse.json({
      status: "ok",
      database: "connected",
      podsCount: pods.length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check error:", error);
    return NextResponse.json(
      { status: "error", message: String(error) },
      { status: 500 }
    );
  }
}

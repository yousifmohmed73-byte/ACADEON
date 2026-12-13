import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    success: true,
    application: "ACADEON",
    status: "operational",
    timestamp: new Date().toISOString()
  });
}

import { NextResponse } from "next/server";
import { getServerAIStatus } from "@/lib/ai-client";

export async function GET() {
  return NextResponse.json(getServerAIStatus());
}

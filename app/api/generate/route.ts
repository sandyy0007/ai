import { createGenerationJob } from "@/lib/jobs";
import { NextResponse } from "next/server";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => undefined)) as unknown;
  if (!isRecord(body) || typeof body.prompt !== "string" || body.prompt.trim().length === 0) {
    return NextResponse.json(
      { error: "Request body must include { prompt: string }." },
      { status: 400 }
    );
  }

  const job = createGenerationJob(body.prompt.trim());
  return NextResponse.json({ jobId: job.id });
}

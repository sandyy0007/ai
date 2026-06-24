import { getGenerationJob, serializeJob } from "@/lib/jobs";
import { NextResponse } from "next/server";

interface RouteContext {
  params: Promise<{ jobId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { jobId } = await context.params;
  const job = getGenerationJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404 });
  }

  return NextResponse.json(serializeJob(job));
}

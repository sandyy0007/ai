import { repairJobStage } from "@/lib/jobs";
import { PipelineStageSchema } from "@/lib/types";
import { NextResponse } from "next/server";

interface RouteContext {
  params: Promise<{ jobId: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function POST(request: Request, context: RouteContext) {
  const { jobId } = await context.params;
  const body = (await request.json().catch(() => undefined)) as unknown;

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Request body must include { stage, errorHint }." },
      { status: 400 }
    );
  }

  const stage = PipelineStageSchema.safeParse(body.stage);
  if (!stage.success) {
    return NextResponse.json(
      { error: "stage must be one of intent, schema, or appSpec." },
      { status: 400 }
    );
  }

  const result = repairJobStage(
    jobId,
    stage.data,
    typeof body.errorHint === "string" ? body.errorHint : undefined,
    body.output
  );

  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }

  return NextResponse.json(result);
}

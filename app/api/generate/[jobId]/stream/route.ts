import { getGenerationJob, subscribeToJob } from "@/lib/jobs";
import type { StageEvent } from "@/lib/types";

interface RouteContext {
  params: Promise<{ jobId: string }>;
}

const encoder = new TextEncoder();

function formatSse(event: StageEvent) {
  return encoder.encode(
    `id: ${event.id}\nevent: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`
  );
}

export async function GET(request: Request, context: RouteContext) {
  const { jobId } = await context.params;
  const job = getGenerationJob(jobId);

  if (!job) {
    return new Response("Job not found.", { status: 404 });
  }

  const lastEventId = Number(request.headers.get("last-event-id") ?? "0");

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const priorEvents = job.events.filter((event) => event.id > lastEventId);
      for (const event of priorEvents) {
        controller.enqueue(formatSse(event));
      }

      if (job.status === "succeeded" || job.status === "failed") {
        controller.close();
        return;
      }

      const unsubscribe = subscribeToJob(jobId, (event) => {
        controller.enqueue(formatSse(event));
        if (event.event === "generation_complete") {
          unsubscribe();
          controller.close();
        }
      });
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}

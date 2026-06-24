import { integrationRegistry } from "@/lib/integrations";
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    integrations: integrationRegistry,
    implementedCount: integrationRegistry.filter((integration) => integration.implemented).length,
    totalCount: integrationRegistry.length
  });
}

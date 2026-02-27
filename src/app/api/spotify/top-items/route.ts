import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getTopItems } from "@/lib/spotify";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const accessToken = (session as Record<string, unknown> | null)
      ?.accessToken as string | undefined;

    if (!accessToken) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const type = (searchParams.get("type") as "tracks" | "artists") || "tracks";
    const limit = parseInt(searchParams.get("limit") ?? "10");

    const data = await getTopItems(accessToken, type, "medium_term", limit);
    return NextResponse.json(data);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to get top items";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

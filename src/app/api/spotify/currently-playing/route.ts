import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getCurrentlyPlaying } from "@/lib/spotify";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const accessToken = (session as Record<string, unknown> | null)
      ?.accessToken as string | undefined;

    if (!accessToken) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const data = await getCurrentlyPlaying(accessToken);
    return NextResponse.json(data ?? { is_playing: false, item: null });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to get current track";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

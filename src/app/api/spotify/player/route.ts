import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  pausePlayback,
  resumePlayback,
  skipToNext,
  skipToPrevious,
  setVolume,
} from "@/lib/spotify";

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const accessToken = (session as Record<string, unknown> | null)
      ?.accessToken as string | undefined;

    if (!accessToken) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { action, value } = await request.json();

    switch (action) {
      case "play":
        await resumePlayback(accessToken);
        return NextResponse.json({ success: true, action: "play" });

      case "pause":
        await pausePlayback(accessToken);
        return NextResponse.json({ success: true, action: "pause" });

      case "next":
        await skipToNext(accessToken);
        return NextResponse.json({ success: true, action: "next" });

      case "previous":
        await skipToPrevious(accessToken);
        return NextResponse.json({ success: true, action: "previous" });

      case "volume":
        await setVolume(accessToken, Number(value));
        return NextResponse.json({ success: true, action: "volume", value });

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Player action failed";
    // Spotify returns "Player command failed: Premium required" or "No active device"
    const status = message.includes("NO_ACTIVE_DEVICE") || message.includes("active device") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

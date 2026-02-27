import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Anthropic from "@anthropic-ai/sdk";
import * as spotify from "@/lib/spotify";
import fs from "fs";
import path from "path";

// Read API key directly from .env.local — Claude Code's shell environment
// sets ANTHROPIC_API_KEY="" (empty) which would override process.env.
function getAnthropicApiKey(): string {
  // First try process.env (only if non-empty)
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;

  // Fall back to reading .env.local directly
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    const content = fs.readFileSync(envPath, "utf8");
    const match = content.match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match?.[1]) return match[1].trim();
  } catch { /* file not found */ }

  throw new Error("ANTHROPIC_API_KEY not configured in .env.local");
}

function getClient() {
  // Explicitly set baseURL to bypass ANTHROPIC_BASE_URL env var (set by Claude Code proxy)
  return new Anthropic({
    apiKey: getAnthropicApiKey(),
    baseURL: "https://api.anthropic.com",
  });
}

// Tools that Claude can use to control Spotify
const TOOLS: Anthropic.Tool[] = [
  {
    name: "control_playback",
    description:
      "Control Spotify playback — play, pause, skip to next or go back to previous track.",
    input_schema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["play", "pause", "next", "previous"],
          description: "The playback action to perform",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "search_and_play",
    description:
      "Search Spotify for a track, artist, album, or playlist and immediately play it.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: {
          type: "string",
          description:
            "Search query — artist name, song title, album, genre, etc.",
        },
        type: {
          type: "string",
          enum: ["track", "artist", "album", "playlist"],
          description: "What kind of content to search for",
        },
      },
      required: ["query", "type"],
    },
  },
  {
    name: "play_personalized_recommendations",
    description:
      "Play personalized music recommendations based on the user's taste and a requested mood. Use for requests like 'something chill', 'pump-up music', 'surprise me', 'based on my taste', or mood-based requests.",
    input_schema: {
      type: "object" as const,
      properties: {
        mood: {
          type: "string",
          enum: [
            "happy",
            "sad",
            "energetic",
            "calm",
            "focus",
            "party",
            "chill",
            "romantic",
          ],
          description: "The mood or energy level for the recommendations",
        },
        based_on_current_track: {
          type: "boolean",
          description:
            "If true, seed recommendations from the currently playing track",
        },
      },
      required: ["mood"],
    },
  },
  {
    name: "set_volume",
    description: "Set the Spotify playback volume.",
    input_schema: {
      type: "object" as const,
      properties: {
        volume_percent: {
          type: "integer",
          description: "Volume level from 0 (mute) to 100 (max)",
        },
      },
      required: ["volume_percent"],
    },
  },
];

// Execute a tool call returned by Claude
async function executeTool(
  toolName: string,
  toolInput: Record<string, unknown>,
  accessToken: string,
  currentTrack: Record<string, unknown> | null,
  topTracks: Record<string, unknown> | null,
  topArtists: Record<string, unknown> | null
): Promise<string> {
  try {
    switch (toolName) {
      case "control_playback": {
        const action = toolInput.action as string;
        switch (action) {
          case "play":
            await spotify.resumePlayback(accessToken);
            return "Playback resumed ✅";
          case "pause":
            await spotify.pausePlayback(accessToken);
            return "Playback paused ✅";
          case "next":
            await spotify.skipToNext(accessToken);
            return "Skipped to next track ✅";
          case "previous":
            await spotify.skipToPrevious(accessToken);
            return "Went back to previous track ✅";
        }
        break;
      }

      case "search_and_play": {
        const { query, type } = toolInput as {
          query: string;
          type: string;
        };

        const results = await spotify.searchSpotify(
          accessToken,
          query,
          type,
          5
        );

        if (type === "track") {
          const tracks = (
            results as { tracks?: { items?: Record<string, unknown>[] } }
          ).tracks?.items;
          if (!tracks?.length) return `No track found for "${query}"`;
          const track = tracks[0] as {
            uri: string;
            name: string;
            artists: { name: string }[];
          };
          await spotify.playContent(accessToken, undefined, [track.uri]);
          return `Now playing: "${track.name}" by ${track.artists[0].name} ✅`;
        }

        if (type === "artist") {
          const artists = (
            results as { artists?: { items?: Record<string, unknown>[] } }
          ).artists?.items;
          if (!artists?.length) return `No artist found for "${query}"`;
          const artist = artists[0] as { id: string; name: string; uri: string };
          // Play artist's top tracks
          const topTracksData = await spotify.getArtistTopTracks(
            accessToken,
            artist.id
          );
          const topTrackItems = (
            topTracksData as { tracks?: { uri: string }[] }
          ).tracks;
          if (topTrackItems?.length) {
            const uris = topTrackItems.slice(0, 10).map((t) => t.uri);
            await spotify.playContent(accessToken, undefined, uris);
            return `Now playing top tracks by ${artist.name} ✅`;
          }
          await spotify.playContent(accessToken, artist.uri);
          return `Now playing ${artist.name} ✅`;
        }

        if (type === "album") {
          const albums = (
            results as { albums?: { items?: Record<string, unknown>[] } }
          ).albums?.items;
          if (!albums?.length) return `No album found for "${query}"`;
          const album = albums[0] as {
            uri: string;
            name: string;
            artists: { name: string }[];
          };
          await spotify.playContent(accessToken, album.uri);
          return `Now playing album: "${album.name}" by ${album.artists[0].name} ✅`;
        }

        if (type === "playlist") {
          const playlists = (
            results as { playlists?: { items?: Record<string, unknown>[] } }
          ).playlists?.items;
          if (!playlists?.length) return `No playlist found for "${query}"`;
          const playlist = playlists[0] as { uri: string; name: string };
          await spotify.playContent(accessToken, playlist.uri);
          return `Now playing playlist: "${playlist.name}" ✅`;
        }

        return `No ${type} found for "${query}"`;
      }

      case "play_personalized_recommendations": {
        const mood = toolInput.mood as string;
        const basedOnCurrent = toolInput.based_on_current_track as boolean;

        // Map moods to Spotify audio feature targets
        const moodMap: Record<
          string,
          {
            target_energy?: number;
            target_valence?: number;
            target_danceability?: number;
          }
        > = {
          happy: {
            target_energy: 0.7,
            target_valence: 0.85,
            target_danceability: 0.7,
          },
          sad: { target_energy: 0.3, target_valence: 0.2 },
          energetic: {
            target_energy: 0.9,
            target_valence: 0.7,
            target_danceability: 0.85,
          },
          calm: { target_energy: 0.25, target_valence: 0.55 },
          focus: {
            target_energy: 0.5,
            target_valence: 0.5,
            target_danceability: 0.4,
          },
          party: {
            target_energy: 0.9,
            target_valence: 0.8,
            target_danceability: 0.9,
          },
          chill: {
            target_energy: 0.4,
            target_valence: 0.6,
            target_danceability: 0.55,
          },
          romantic: {
            target_energy: 0.45,
            target_valence: 0.65,
            target_danceability: 0.5,
          },
        };

        const audioFeatures = moodMap[mood] ?? moodMap.chill;

        let seedTracks: string[] = [];
        let seedArtists: string[] = [];

        if (
          basedOnCurrent &&
          currentTrack &&
          (currentTrack as { item?: { id: string; artists: { id: string }[] } })
            .item
        ) {
          const item = (currentTrack as { item: { id: string; artists: { id: string }[] } }).item;
          seedTracks = [item.id];
          seedArtists = item.artists.slice(0, 1).map((a) => a.id);
        } else {
          const topTrackItems = (
            topTracks as { items?: { id: string }[] }
          )?.items;
          const topArtistItems = (
            topArtists as { items?: { id: string }[] }
          )?.items;
          if (topTrackItems?.length) {
            seedTracks = topTrackItems.slice(0, 2).map((t) => t.id);
          }
          if (topArtistItems?.length) {
            seedArtists = topArtistItems.slice(0, 1).map((a) => a.id);
          }
        }

        // Must have at least one seed
        const recParams: Parameters<typeof spotify.getRecommendations>[1] = {
          ...audioFeatures,
          limit: 25,
        };

        if (seedTracks.length) recParams.seed_tracks = seedTracks.slice(0, 3);
        if (seedArtists.length) recParams.seed_artists = seedArtists.slice(0, 2);

        // Fallback seed if we have nothing
        if (!seedTracks.length && !seedArtists.length) {
          recParams.seed_genres = ["pop", "indie"];
        }

        const recs = await spotify.getRecommendations(accessToken, recParams);
        const tracks = (recs as { tracks?: { uri: string; name: string }[] })
          .tracks;

        if (!tracks?.length)
          return "Couldn't find recommendations right now. Try a different mood!";

        const uris = tracks.map((t) => t.uri);
        await spotify.playContent(accessToken, undefined, uris);
        return `Playing ${mood} personalized recommendations (${tracks.length} tracks) ✅`;
      }

      case "set_volume": {
        const vol = toolInput.volume_percent as number;
        const clamped = Math.min(100, Math.max(0, vol));
        await spotify.setVolume(accessToken, clamped);
        return `Volume set to ${clamped}% ✅`;
      }

      default:
        return `Unknown tool: ${toolName}`;
    }

    return "Action completed";
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return `Error: ${message}`;
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const accessToken = (session as Record<string, unknown> | null)
      ?.accessToken as string | undefined;

    if (!accessToken) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await request.json();
    const { prompt, currentTrack, isPlaying } = body;

    // Fetch user taste profile in parallel
    const [topTracksData, topArtistsData] = await Promise.all([
      spotify
        .getTopItems(accessToken, "tracks", "medium_term", 10)
        .catch(() => null),
      spotify
        .getTopItems(accessToken, "artists", "medium_term", 10)
        .catch(() => null),
    ]);

    // Build rich context for Claude
    const contextLines: string[] = [];

    if (currentTrack?.item) {
      const track = currentTrack.item as {
        name: string;
        artists: { name: string }[];
        album: { name: string };
      };
      contextLines.push(
        `Currently ${isPlaying ? "playing" : "paused"}: "${track.name}" by ${track.artists.map((a) => a.name).join(", ")} from "${track.album.name}"`
      );
    } else {
      contextLines.push("Nothing is currently playing.");
    }

    const topTrackItems = (topTracksData as { items?: { name: string; artists: { name: string }[] }[] } | null)?.items;
    if (topTrackItems?.length) {
      const names = topTrackItems
        .slice(0, 5)
        .map((t) => `"${t.name}" by ${t.artists[0].name}`)
        .join(", ");
      contextLines.push(`User's top tracks: ${names}`);
    }

    const topArtistItems = (topArtistsData as { items?: { name: string; genres: string[] }[] } | null)?.items;
    if (topArtistItems?.length) {
      const names = topArtistItems
        .slice(0, 5)
        .map((a) => a.name)
        .join(", ");
      const genres = Array.from(
        new Set(topArtistItems.slice(0, 3).flatMap((a) => (a.genres ?? []).slice(0, 2)))
      )
        .slice(0, 6)
        .join(", ");
      contextLines.push(`User's top artists: ${names}`);
      if (genres) contextLines.push(`Favorite genres: ${genres}`);
    }

    const systemPrompt = `You are a friendly, concise music assistant that controls Spotify. You know the user's taste and respond warmly.

Current context:
${contextLines.join("\n")}

Instructions:
- Use the correct tool for every request
- For mood/vibe requests ("something chill", "pump me up") → play_personalized_recommendations
- For specific songs/artists/albums → search_and_play
- For play/pause/skip/back → control_playback
- For volume changes → set_volume
- Keep your reply short and friendly (1-2 sentences)
- Don't repeat the tool result verbatim, just confirm naturally`;

    let messages: Anthropic.MessageParam[] = [
      { role: "user", content: prompt },
    ];

    const client = getClient();

    // Agentic loop — Claude picks tools, we execute, repeat until done
    let response = await client.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 1024,
      thinking: { type: "adaptive" },
      system: systemPrompt,
      tools: TOOLS,
      messages,
    });

    let iterations = 0;
    const MAX_ITERATIONS = 5;

    while (response.stop_reason === "tool_use" && iterations < MAX_ITERATIONS) {
      iterations++;

      const toolUseBlocks = response.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
      );

      messages = [
        ...messages,
        { role: "assistant", content: response.content },
      ];

      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const toolUse of toolUseBlocks) {
        const result = await executeTool(
          toolUse.name,
          toolUse.input as Record<string, unknown>,
          accessToken,
          currentTrack as Record<string, unknown> | null,
          topTracksData as Record<string, unknown> | null,
          topArtistsData as Record<string, unknown> | null
        );

        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: result,
        });
      }

      messages = [...messages, { role: "user", content: toolResults }];

      response = await client.messages.create({
        model: "claude-opus-4-6",
        max_tokens: 1024,
        thinking: { type: "adaptive" },
        system: systemPrompt,
        tools: TOOLS,
        messages,
      });
    }

    // Extract the text reply
    const textBlock = response.content.find(
      (b): b is Anthropic.TextBlock => b.type === "text"
    );
    const reply = textBlock?.text ?? "Done! 🎵";

    return NextResponse.json({ response: reply });
  } catch (error: unknown) {
    console.error("Claude route error:", error);
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

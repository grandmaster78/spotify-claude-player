const SPOTIFY_BASE = "https://api.spotify.com/v1";

export async function spotifyFetch(
  endpoint: string,
  accessToken: string,
  options: RequestInit = {}
) {
  const response = await fetch(`${SPOTIFY_BASE}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  // No body responses
  if (response.status === 204 || response.status === 202) return null;

  if (!response.ok) {
    const text = await response.text();
    let error: Record<string, unknown> = {};
    try { error = JSON.parse(text); } catch { /* not JSON */ }
    throw new Error(
      (error as { error?: { message?: string } }).error?.message ||
        `Spotify API error: ${response.status}`
    );
  }

  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Non-JSON 2xx body — treat as success (e.g. Spotify returning plain text)
    return null;
  }
}

export async function getCurrentlyPlaying(accessToken: string) {
  return spotifyFetch("/me/player/currently-playing", accessToken);
}

export async function getPlayerState(accessToken: string) {
  return spotifyFetch("/me/player", accessToken);
}

export async function pausePlayback(accessToken: string) {
  return spotifyFetch("/me/player/pause", accessToken, { method: "PUT" });
}

export async function resumePlayback(accessToken: string) {
  return spotifyFetch("/me/player/play", accessToken, { method: "PUT" });
}

export async function skipToNext(accessToken: string) {
  return spotifyFetch("/me/player/next", accessToken, { method: "POST" });
}

export async function skipToPrevious(accessToken: string) {
  return spotifyFetch("/me/player/previous", accessToken, { method: "POST" });
}

export async function setVolume(
  accessToken: string,
  volumePercent: number
) {
  return spotifyFetch(
    `/me/player/volume?volume_percent=${volumePercent}`,
    accessToken,
    { method: "PUT" }
  );
}

export async function searchSpotify(
  accessToken: string,
  query: string,
  type: string = "track,artist,album,playlist",
  limit = 10
) {
  const params = new URLSearchParams({
    q: query,
    type,
    limit: limit.toString(),
  });
  return spotifyFetch(`/search?${params}`, accessToken);
}

export async function playContent(
  accessToken: string,
  contextUri?: string,
  uris?: string[]
) {
  const body: Record<string, unknown> = {};
  if (contextUri) body.context_uri = contextUri;
  if (uris) body.uris = uris;

  return spotifyFetch("/me/player/play", accessToken, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function getTopItems(
  accessToken: string,
  type: "tracks" | "artists",
  timeRange: "short_term" | "medium_term" | "long_term" = "medium_term",
  limit = 20
) {
  return spotifyFetch(
    `/me/top/${type}?time_range=${timeRange}&limit=${limit}`,
    accessToken
  );
}

export async function getArtistTopTracks(
  accessToken: string,
  artistId: string
) {
  return spotifyFetch(
    `/artists/${artistId}/top-tracks?market=from_token`,
    accessToken
  );
}

export async function getRecommendations(
  accessToken: string,
  params: {
    seed_artists?: string[];
    seed_tracks?: string[];
    seed_genres?: string[];
    target_energy?: number;
    target_valence?: number;
    target_danceability?: number;
    limit?: number;
  }
) {
  const searchParams = new URLSearchParams();
  if (params.seed_artists?.length)
    searchParams.set(
      "seed_artists",
      params.seed_artists.slice(0, 5).join(",")
    );
  if (params.seed_tracks?.length)
    searchParams.set(
      "seed_tracks",
      params.seed_tracks.slice(0, 5).join(",")
    );
  if (params.seed_genres?.length)
    searchParams.set(
      "seed_genres",
      params.seed_genres.slice(0, 5).join(",")
    );
  if (params.target_energy !== undefined)
    searchParams.set("target_energy", params.target_energy.toString());
  if (params.target_valence !== undefined)
    searchParams.set("target_valence", params.target_valence.toString());
  if (params.target_danceability !== undefined)
    searchParams.set(
      "target_danceability",
      params.target_danceability.toString()
    );
  searchParams.set("limit", (params.limit ?? 20).toString());

  return spotifyFetch(`/recommendations?${searchParams}`, accessToken);
}

export async function getRecentlyPlayed(
  accessToken: string,
  limit = 20
) {
  return spotifyFetch(
    `/me/player/recently-played?limit=${limit}`,
    accessToken
  );
}

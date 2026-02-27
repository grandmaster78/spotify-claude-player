"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Send,
  Volume2,
  VolumeX,
  Music,
  Loader2,
  Bot,
  User,
} from "lucide-react";
import type {
  CurrentlyPlayingResponse,
  ClaudeMessage,
} from "@/types";

function msToTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function ProgressBar({
  progress,
  duration,
}: {
  progress: number;
  duration: number;
}) {
  const pct = duration > 0 ? (progress / duration) * 100 : 0;
  return (
    <div className="w-full group">
      <div className="w-full bg-spotify-medium-gray rounded-full h-1 overflow-hidden">
        <div
          className="bg-white group-hover:bg-spotify-green h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between mt-1">
        <span className="text-gray-500 text-xs">{msToTime(progress)}</span>
        <span className="text-gray-500 text-xs">{msToTime(duration)}</span>
      </div>
    </div>
  );
}

export default function Player() {
  const [nowPlaying, setNowPlaying] =
    useState<CurrentlyPlayingResponse | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [volume, setVolume] = useState(50);
  const [isMuted, setIsMuted] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);

  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ClaudeMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch current playback state
  const fetchNowPlaying = useCallback(async () => {
    try {
      const res = await fetch("/api/spotify/currently-playing");
      if (!res.ok) return;
      const data: CurrentlyPlayingResponse = await res.json();
      setNowPlaying(data);
      setIsPlaying(data.is_playing ?? false);
      if (data.progress_ms !== null && data.progress_ms !== undefined) {
        setProgress(data.progress_ms);
      }
    } catch {
      // Silently ignore network errors during polling
    }
  }, []);

  // Poll every 3 seconds
  useEffect(() => {
    fetchNowPlaying();
    pollTimerRef.current = setInterval(fetchNowPlaying, 3000);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchNowPlaying]);

  // Local progress ticker (increments every second when playing)
  useEffect(() => {
    if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    if (isPlaying && nowPlaying?.item) {
      progressTimerRef.current = setInterval(() => {
        setProgress((p) => {
          const next = p + 1000;
          return next > (nowPlaying.item?.duration_ms ?? 0) ? 0 : next;
        });
      }, 1000);
    }
    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, [isPlaying, nowPlaying?.item]);

  // Scroll chat to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Call the player API
  async function playerAction(action: string, value?: number) {
    setIsActionLoading(true);
    setPlayerError(null);
    try {
      const res = await fetch("/api/spotify/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, value }),
      });
      if (!res.ok) {
        let msg = "Playback failed";
        try {
          const data = await res.json();
          msg = data.error ?? msg;
        } catch { /* non-JSON error body */ }
        if (msg.toLowerCase().includes("premium")) {
          setPlayerError("Spotify Premium required for playback control.");
        } else if (msg.toLowerCase().includes("device") || res.status === 404) {
          setPlayerError("No active Spotify device — open Spotify on your phone or desktop first.");
        } else {
          setPlayerError(msg);
        }
      }
      // Small delay then re-fetch
      setTimeout(fetchNowPlaying, 400);
    } finally {
      setIsActionLoading(false);
    }
  }

  async function handleTogglePlay() {
    const newState = !isPlaying;
    setIsPlaying(newState);
    await playerAction(newState ? "play" : "pause");
  }

  async function handleNext() {
    await playerAction("next");
  }

  async function handlePrevious() {
    await playerAction("previous");
  }

  async function handleVolumeChange(v: number) {
    setVolume(v);
    setIsMuted(v === 0);
    await playerAction("volume", v);
  }

  async function handleToggleMute() {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    await playerAction("volume", newMuted ? 0 : volume);
  }

  async function handlePromptSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isThinking) return;

    const userMsg: ClaudeMessage = { role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setPrompt("");
    setIsThinking(true);

    try {
      const res = await fetch("/api/claude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          currentTrack: nowPlaying,
          isPlaying,
        }),
      });

      const data = await res.json();
      const assistantMsg: ClaudeMessage = {
        role: "assistant",
        content: data.response ?? data.error ?? "Something went wrong.",
      };
      setMessages((prev) => [...prev, assistantMsg]);

      // Refresh playback state after Claude acts
      setTimeout(fetchNowPlaying, 800);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "⚠️ Failed to reach Claude." },
      ]);
    } finally {
      setIsThinking(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }

  const track = nowPlaying?.item;
  const albumArt = track?.album.images[0]?.url;

  // Suggestion chips for quick prompts
  const suggestions = [
    "Play something chill 😌",
    "Skip this track ⏭️",
    "Play Taylor Swift 🎤",
    "Pump-up music! 💪",
    "Something for focus 🧠",
  ];

  return (
    <div className="min-h-screen bg-spotify-dark-gray flex items-center justify-center p-4">
      {/* Background blur from album art */}
      {albumArt && (
        <div
          className="fixed inset-0 opacity-20 bg-cover bg-center blur-3xl scale-110 transition-all duration-1000"
          style={{ backgroundImage: `url(${albumArt})` }}
        />
      )}

      <div className="relative z-10 w-full max-w-sm mx-auto flex flex-col gap-4">
        {/* Player Card */}
        <div className="bg-spotify-light-gray/90 backdrop-blur-xl rounded-3xl p-6 shadow-2xl">
          {/* Album Art */}
          <div className="aspect-square w-full rounded-2xl overflow-hidden bg-spotify-medium-gray mb-5 shadow-xl">
            {albumArt ? (
              <Image
                src={albumArt}
                alt={track?.album.name ?? "Album art"}
                width={400}
                height={400}
                className="w-full h-full object-cover"
                priority
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Music className="w-20 h-20 text-gray-600" />
              </div>
            )}
          </div>

          {/* Track Info */}
          <div className="mb-4">
            <h2 className="text-white font-bold text-xl truncate leading-tight">
              {track?.name ?? "Nothing playing"}
            </h2>
            <p className="text-gray-400 text-sm truncate mt-0.5">
              {track
                ? track.artists.map((a) => a.name).join(", ")
                : "Open Spotify on a device first"}
            </p>
            {track?.album.name && (
              <p className="text-gray-600 text-xs truncate mt-0.5">
                {track.album.name}
              </p>
            )}
          </div>

          {/* Device / playback error banner */}
          {playerError && (
            <div className="mb-3 bg-red-900/40 border border-red-700/50 text-red-300 text-xs px-3 py-2 rounded-xl">
              ⚠️ {playerError}
            </div>
          )}

          {/* Progress Bar */}
          <div className="mb-4">
            <ProgressBar
              progress={progress}
              duration={track?.duration_ms ?? 0}
            />
          </div>

          {/* Playback Controls */}
          <div className="flex items-center justify-center gap-6 mb-5">
            <button
              onClick={handlePrevious}
              disabled={isActionLoading}
              className="text-gray-400 hover:text-white transition-colors disabled:opacity-50 p-1"
              aria-label="Previous track"
            >
              <SkipBack className="w-6 h-6 fill-current" />
            </button>

            <button
              onClick={handleTogglePlay}
              disabled={isActionLoading}
              className="w-14 h-14 bg-white hover:bg-gray-100 rounded-full flex items-center justify-center shadow-lg transition-all hover:scale-105 active:scale-100 disabled:opacity-60"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isActionLoading ? (
                <Loader2 className="w-6 h-6 text-black animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-6 h-6 text-black fill-current" />
              ) : (
                <Play className="w-6 h-6 text-black fill-current ml-0.5" />
              )}
            </button>

            <button
              onClick={handleNext}
              disabled={isActionLoading}
              className="text-gray-400 hover:text-white transition-colors disabled:opacity-50 p-1"
              aria-label="Next track"
            >
              <SkipForward className="w-6 h-6 fill-current" />
            </button>
          </div>

          {/* Volume Control */}
          <div className="flex items-center gap-3">
            <button
              onClick={handleToggleMute}
              className="text-gray-400 hover:text-white transition-colors flex-shrink-0"
              aria-label={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(parseInt(e.target.value))}
              className="flex-1 h-1 accent-spotify-green cursor-pointer"
              aria-label="Volume"
            />
          </div>
        </div>

        {/* Claude Chat Card */}
        <div className="bg-spotify-light-gray/90 backdrop-blur-xl rounded-3xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-6 h-6 bg-spotify-green rounded-full flex items-center justify-center flex-shrink-0">
              <Bot className="w-3.5 h-3.5 text-black" />
            </div>
            <span className="text-white text-sm font-semibold">
              Ask Claude
            </span>
            <span className="text-gray-500 text-xs">
              — control your music naturally
            </span>
          </div>

          {/* Suggestion chips (only when no messages) */}
          {messages.length === 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setPrompt(s);
                    inputRef.current?.focus();
                  }}
                  className="bg-spotify-medium-gray hover:bg-gray-600 text-gray-300 text-xs px-2.5 py-1 rounded-full transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Message History */}
          {messages.length > 0 && (
            <div className="max-h-40 overflow-y-auto space-y-2 mb-3 pr-1 scrollbar-thin">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex gap-2 items-start ${msg.role === "user" ? "flex-row-reverse" : ""}`}
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                      msg.role === "user"
                        ? "bg-blue-500"
                        : "bg-spotify-green"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <User className="w-3 h-3 text-white" />
                    ) : (
                      <Bot className="w-3 h-3 text-black" />
                    )}
                  </div>
                  <div
                    className={`text-xs px-3 py-2 rounded-2xl max-w-[75%] ${
                      msg.role === "user"
                        ? "bg-blue-600 text-white rounded-tr-sm"
                        : "bg-spotify-medium-gray text-gray-200 rounded-tl-sm"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {isThinking && (
                <div className="flex gap-2 items-center">
                  <div className="w-5 h-5 bg-spotify-green rounded-full flex items-center justify-center flex-shrink-0">
                    <Bot className="w-3 h-3 text-black" />
                  </div>
                  <div className="bg-spotify-medium-gray px-3 py-2 rounded-2xl rounded-tl-sm">
                    <div className="flex gap-1">
                      <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0ms]" />
                      <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:300ms]" />
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}

          {/* Input */}
          <form onSubmit={handlePromptSubmit} className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. play something chill..."
              disabled={isThinking}
              className="flex-1 bg-spotify-medium-gray text-white text-sm px-3 py-2 rounded-full outline-none focus:ring-1 focus:ring-spotify-green placeholder-gray-600 disabled:opacity-50 min-w-0"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || isThinking}
              className="w-9 h-9 bg-spotify-green hover:bg-spotify-green-hover disabled:opacity-40 disabled:cursor-not-allowed rounded-full flex items-center justify-center flex-shrink-0 transition-all hover:scale-105 active:scale-100"
              aria-label="Send"
            >
              {isThinking ? (
                <Loader2 className="w-4 h-4 text-black animate-spin" />
              ) : (
                <Send className="w-4 h-4 text-black" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

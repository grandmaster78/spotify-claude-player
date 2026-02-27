"use client";

import { signIn } from "next-auth/react";
import { Music } from "lucide-react";

export default function LoginScreen() {
  return (
    <div className="min-h-screen bg-spotify-dark-gray flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center">
        {/* Logo area */}
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="w-20 h-20 bg-spotify-green rounded-full flex items-center justify-center shadow-lg shadow-spotify-green/30">
            <Music className="w-10 h-10 text-black" strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-white tracking-tight">
              Spotify × Claude
            </h1>
            <p className="text-gray-400 mt-1 text-sm">
              AI-powered music control
            </p>
          </div>
        </div>

        {/* Features */}
        <div className="bg-spotify-light-gray rounded-2xl p-6 mb-8 text-left space-y-3">
          {[
            { emoji: "🎵", text: "See what's playing in real-time" },
            { emoji: "🤖", text: "Control music with natural language" },
            { emoji: "✨", text: "Get personalized recommendations" },
            { emoji: "🎛️", text: "Play/pause, skip, and adjust volume" },
          ].map(({ emoji, text }) => (
            <div key={text} className="flex items-center gap-3">
              <span className="text-xl">{emoji}</span>
              <span className="text-gray-300 text-sm">{text}</span>
            </div>
          ))}
        </div>

        {/* Sign in button */}
        <button
          onClick={() => signIn("spotify")}
          className="w-full bg-spotify-green hover:bg-spotify-green-hover text-black font-bold py-4 px-8 rounded-full text-base transition-all duration-200 hover:scale-105 active:scale-100 shadow-lg shadow-spotify-green/25"
        >
          Connect with Spotify
        </button>

        <p className="text-gray-600 text-xs mt-4">
          Requires Spotify Premium for playback control
        </p>
      </div>
    </div>
  );
}

import { useState } from "react";
import { Lobby } from "./components/Lobby";
import { CallScreen } from "./components/CallScreen";
import { ShieldCheck, Music4, Sparkles } from "lucide-react";

export default function App() {
  const [screen, setScreen] = useState<"lobby" | "call">("lobby");
  const [username, setUsername] = useState(() => {
    // Pick from a list of cute voice-related defaults
    const names = [
      "Sonic Whisper",
      "Vapor Wave",
      "Echo Stream",
      "Stereo Pulsar",
      "Static Hunter",
      "Bass Sparkle",
      "Audio Rider"
    ];
    const randomIndex = Math.floor(Math.random() * names.length);
    const suffix = Math.floor(100 + Math.random() * 900);
    return `${names[randomIndex]} #${suffix}`;
  });
  const [roomId, setRoomId] = useState("");

  const handleJoinCall = (chosenUsername: string, chosenRoomId: string) => {
    setUsername(chosenUsername);
    setRoomId(chosenRoomId);
    setScreen("call");
  };

  const handleLeaveCall = () => {
    setScreen("lobby");
  };

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col justify-between font-sans selection:bg-emerald-100 selection:text-emerald-900 leading-normal">
      {/* Universal header rail */}
      <header className="border-b border-zinc-200 bg-white/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-zinc-950 flex items-center justify-center text-white">
              <Music4 size={16} className="animate-pulse text-emerald-400" />
            </div>
            <div>
              <span className="text-xs font-bold text-zinc-900 uppercase tracking-tight">
                Voice Call Studio
              </span>
              <span className="ml-1.5 px-1.5 py-0.2 bg-emerald-50 text-[9px] font-bold text-emerald-700 rounded-xs uppercase tracking-wide border border-emerald-100">
                P2P Live
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-zinc-500 font-medium">
              Network Mode: <strong className="font-bold text-zinc-800 uppercase">Signaling Active</strong>
            </span>
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          </div>
        </div>
      </header>

      {/* Main active container view block */}
      <main className="flex-grow flex items-center justify-center p-4 py-8">
        {screen === "lobby" ? (
          <Lobby onJoin={handleJoinCall} initialUsername={username} />
        ) : (
          <CallScreen username={username} roomId={roomId} onLeave={handleLeaveCall} />
        )}
      </main>

      {/* Global footer detail bar */}
      <footer className="border-t border-zinc-200/80 bg-white/50 py-4">
        <div className="max-w-4xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between text-[11px] text-zinc-400 gap-3">
          <div className="flex items-center gap-1.5 font-medium">
            <ShieldCheck size={13} className="text-emerald-600" />
            <span>Encrypted signaling carrier enabled • No call data is saved on servers.</span>
          </div>
          
          <div className="flex items-center gap-3 font-semibold text-zinc-500">
            <span className="hover:text-zinc-700 cursor-help transition-all">STUN-ICE Channel</span>
            <span>•</span>
            <span className="hover:text-zinc-700 cursor-help transition-all">HTML5 Audio Stream</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

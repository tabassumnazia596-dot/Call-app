import React, { useState, useEffect } from "react";
import { Phone, Users, ShieldAlert, Sparkles, Copy, Check, ChevronRight } from "lucide-react";

interface LobbyProps {
  onJoin: (username: string, roomId: string) => void;
  initialUsername: string;
}

interface ActiveRoomListItem {
  roomId: string;
  userCount: number;
}

export function Lobby({ onJoin, initialUsername }: LobbyProps) {
  const [username, setUsername] = useState(initialUsername);
  const [roomId, setRoomId] = useState("");
  const [activeRooms, setActiveRooms] = useState<ActiveRoomListItem[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);

  // Generate a random high-quality short 5-character ID for a room
  const generateRandomRoomId = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // clear readable characters
    let result = "";
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setRoomId(result);
  };

  // Fetch active rooms from server API
  const fetchActiveRooms = async () => {
    try {
      setLoadingRooms(true);
      const res = await fetch("/api/rooms");
      if (res.ok) {
        const data = await res.json();
        setActiveRooms(data);
      }
    } catch (err) {
      console.error("Error fetching rooms:", err);
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    fetchActiveRooms();
    const interval = setInterval(fetchActiveRooms, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !roomId.trim()) return;
    onJoin(username.trim(), roomId.trim().toUpperCase());
  };

  const handleCopy = (txt: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedRoomId(txt);
    setTimeout(() => setCopiedRoomId(null), 2000);
  };

  return (
    <div className="max-w-md w-full mx-auto space-y-6">
      {/* Title & Slogan */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-zinc-100 border border-zinc-200 text-zinc-600 rounded-full text-xs font-medium">
          <Phone size={12} className="text-emerald-500 animate-pulse" />
          <span>WebRTC P2P Stereo Audio</span>
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900 font-sans">
          Voice Call Studio
        </h1>
        <p className="text-sm text-zinc-500 max-w-sm mx-auto">
          Secure, ultra-low latency, peer-to-peer voice channel with no third-party accounts. Keep it anonymous. Keep it live.
        </p>
      </div>

      {/* Main Join Card */}
      <div className="bg-white border border-zinc-200 shadow-xl rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-radial from-emerald-100/30 to-transparent pointer-events-none rounded-full" />
        
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* User Name Field */}
          <div>
            <label htmlFor="username-input" className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
              Your Caller Profile
            </label>
            <input
              id="username-input"
              type="text"
              required
              maxLength={20}
              placeholder="e.g. Echo Wave"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full text-sm py-2.5 px-3 bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-800 placeholder-zinc-400 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/80 transition-all font-sans"
            />
          </div>

          {/* Room ID Field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="room-id-input" className="block text-xs font-bold text-zinc-700 uppercase tracking-wider">
                Call Code / Room ID
              </label>
              <button
                id="generate-code-btn"
                type="button"
                onClick={generateRandomRoomId}
                className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer flex items-center gap-1"
              >
                <Sparkles size={11} />
                Generate Code
              </button>
            </div>
            
            <div className="relative">
              <input
                id="room-id-input"
                type="text"
                required
                maxLength={10}
                placeholder="Enter or generate 5-char code"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                className="w-full text-sm py-2.5 pl-3 pr-16 bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-800 font-mono tracking-wider font-semibold placeholder:font-sans placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/80 transition-all"
              />
              {roomId && (
                <button
                  id="copy-code-btn"
                  type="button"
                  onClick={() => handleCopy(roomId)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-600 rounded-md hover:bg-zinc-100 transition-colors cursor-pointer"
                  title="Copy call code"
                >
                  {copiedRoomId === roomId ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                </button>
              )}
            </div>
          </div>

          {/* Submit Action */}
          <button
            id="join-call-btn"
            type="submit"
            disabled={!username.trim() || !roomId.trim()}
            className="w-full py-3 px-4 bg-zinc-950 hover:bg-zinc-850 active:bg-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            <span>Initialize Voice Carrier</span>
            <ChevronRight size={14} />
          </button>
        </form>
      </div>

      {/* Info Warning/Security Alert */}
      <div className="bg-amber-50/60 border border-amber-200/60 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert size={18} className="text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wide">
            Hardware Permission Requirement
          </h4>
          <p className="text-xs text-amber-700/90 leading-relaxed font-sans">
            To make WebRTC connections work inside this iframe preview, make sure you grant mic permission. If you face connection issues, click the <strong className="font-semibold text-amber-900">Open in new tab</strong> link in AI Studio so standard system media streams boot unrestricted.
          </p>
        </div>
      </div>

      {/* Active public lines list */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 text-zinc-500">
            <Users size={12} />
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider">
              Active Call Rooms On Server
            </span>
          </div>
          {loadingRooms && (
            <span className="text-[9px] text-zinc-400 animate-pulse font-mono uppercase">
              Checking lines...
            </span>
          )}
        </div>

        <div className="bg-zinc-50 border border-zinc-200 rounded-xl max-h-44 overflow-y-auto divide-y divide-zinc-200 p-1">
          {activeRooms.length === 0 ? (
            <div className="text-center py-6 text-xs text-zinc-400 italic">
              No active call lobbies. Create one to begin.
            </div>
          ) : (
            activeRooms.map((room) => (
              <div
                key={room.roomId}
                className="flex items-center justify-between p-2.5 hover:bg-zinc-100 transition-colors rounded-lg group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <div>
                    <div className="text-xs font-mono font-bold text-zinc-700">
                      LINE: {room.roomId}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {room.userCount} {room.userCount === 1 ? "participant online" : "participants online"}
                    </div>
                  </div>
                </div>
                
                <button
                  id={`join-room-${room.roomId}`}
                  onClick={() => onJoin(username, room.roomId)}
                  className="text-xs px-2.5 py-1 bg-zinc-200 text-zinc-700 hover:bg-zinc-950 hover:text-white rounded-md font-medium transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <span>Quick Join</span>
                  <ChevronRight size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

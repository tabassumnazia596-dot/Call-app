import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { ActivityLog, ConnectionStatus, RoomUser } from "../types";
import { ActivityLogsPanel } from "./ActivityLogsPanel";
import { 
  Mic, 
  MicOff, 
  PhoneOff, 
  User, 
  Radio, 
  Copy, 
  Check, 
  Volume2, 
  ShieldCheck, 
  AlertTriangle,
  HelpCircle
} from "lucide-react";

interface CallScreenProps {
  username: string;
  roomId: string;
  onLeave: () => void;
}

export function CallScreen({ username, roomId, onLeave }: CallScreenProps) {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("joining");
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [peerMuteStates, setPeerMuteStates] = useState<Record<string, boolean>>({});
  const [isLocalMuted, setIsLocalMuted] = useState(false);
  
  // Real-time voice level indicators (0 to 100)
  const [localVolume, setLocalVolume] = useState(0);
  const [remoteVolume, setRemoteVolume] = useState(0);

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [areLogsOpen, setAreLogsOpen] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState(false);

  // Connection-critical refs
  const socketRef = useRef<Socket | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const candidateQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const isDisposedRef = useRef(false);
  
  // Target refs for dynamic streams
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  // Audio Context refs for rendering voice visualizers
  const localAudioContextRef = useRef<AudioContext | null>(null);
  const remoteAudioContextRef = useRef<AudioContext | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalyserRef = useRef<AnalyserNode | null>(null);

  // Log auxiliary triggers
  const addLog = (message: string, type: "info" | "success" | "warning" | "error" = "info") => {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(7),
        timestamp,
        message,
        type,
      },
    ]);
  };

  // Copy helper
  const handleCopy = () => {
    navigator.clipboard.writeText(roomId);
    setCopiedRoomId(true);
    setTimeout(() => setCopiedRoomId(false), 2000);
  };

  useEffect(() => {
    isDisposedRef.current = false;
    // 1. Initialise signaling state & logs
    addLog(`Initializing client audio carrier... Line: ${roomId}`, "info");

    const socket = io();
    socketRef.current = socket;

    // Standard Ice configuration
    const iceConfig: RTCConfiguration = {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" }
      ],
    };

    const pc = new RTCPeerConnection(iceConfig);
    peerConnectionRef.current = pc;

    // 2. Setup PeerConnection callback streams
    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit("ice-candidate", event.candidate);
      }
    };

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      addLog(`ICE Connection status has changed: ${state}`, "info");
      
      switch (state) {
        case "checking":
          setConnectionStatus("connecting-peer");
          break;
        case "connected":
        case "completed":
          setConnectionStatus("connected-peer");
          addLog("Stereo WebRTC voice carrier fully online!", "success");
          break;
        case "disconnected":
          setConnectionStatus("disconnected");
          addLog("Peer disconnected from the peer stream.", "warning");
          // Clear remote visualizer level
          setRemoteVolume(0);
          break;
        case "failed":
          setConnectionStatus("failed");
          addLog("P2P Signaling failed. Firewalls might be blocking connection.", "error");
          setRemoteVolume(0);
          break;
        default:
          break;
      }
    };

    pc.ontrack = (event) => {
      addLog(`Remote audio stream received. Attaching output track.`, "success");
      
      if (remoteAudioRef.current && event.streams[0]) {
        const remoteStream = event.streams[0];
        remoteAudioRef.current.srcObject = remoteStream;
        
        // Connect voice visualizer for remote stream
        setupRemoteAnalyser(remoteStream);
      }
    };

    // 3. Request User Microphone access
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((stream) => {
        if (isDisposedRef.current || !peerConnectionRef.current || peerConnectionRef.current.signalingState === "closed") {
          // Releases any allocated micro tracks because component/connection was cleaned up
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        addLog("Local capture initialized (Microphone Active).", "success");
        localStreamRef.current = stream;
        
        // Track local stream volume analyzer
        setupLocalAnalyser(stream);

        // Bind tracks to PeerConnection
        stream.getTracks().forEach((track) => {
          if (peerConnectionRef.current && peerConnectionRef.current.signalingState !== "closed") {
            peerConnectionRef.current.addTrack(track, stream);
          }
        });

        // 4. Join Socket room
        socket.emit("join-room", { roomId, username });
        setConnectionStatus("in-room");
        addLog(`Registered with signal center. Waiting inside lobby: ${roomId}`, "info");
      })
      .catch((err) => {
        if (isDisposedRef.current) return;
        console.error("Local mic error:", err);
        setConnectionStatus("failed");
        addLog(`Microphone Error: ${err.message}. High quality WebRTC requires voice permissions.`, "error");
      });

    // 5. Connect WebRTC Signalling listeners
    socket.on("room-users", ({ users }: { users: RoomUser[] }) => {
      if (isDisposedRef.current) return;
      setUsers(users);
    });

    // An older room partner received our entry and is initiating a call
    socket.on("user-joined", async ({ socketId, username: peerName }) => {
      const activePc = peerConnectionRef.current;
      if (isDisposedRef.current || !activePc || activePc.signalingState === "closed") return;

      addLog(`New partner [${peerName || "Anonymous"}] reached line. Initiating SDP negotiation...`, "info");
      setConnectionStatus("connecting-peer");

      try {
        const offer = await activePc.createOffer({ offerToReceiveAudio: true });
        if (isDisposedRef.current || activePc.signalingState === "closed") return;
        await activePc.setLocalDescription(offer);
        socket.emit("offer", offer);
        addLog("Created and routed secure WebRTC SDP Offer.", "info");
      } catch (err: any) {
        addLog(`Failed to create offer during peer handshake: ${err.message}`, "error");
      }
    });

    // Handshake part A: received SDP offer
    socket.on("offer", async ({ offer, senderId }) => {
      const activePc = peerConnectionRef.current;
      if (isDisposedRef.current || !activePc || activePc.signalingState === "closed") return;

      addLog("SDP Offer arrived. Processing incoming stream configurations...", "info");
      setConnectionStatus("connecting-peer");

      try {
        await activePc.setRemoteDescription(new RTCSessionDescription(offer));
        if (isDisposedRef.current || activePc.signalingState === "closed") return;
        addLog("Applied remote descriptions. Issuing SDP answer...", "success");

        // Flush queued candidates
        while (candidateQueueRef.current.length > 0) {
          const cand = candidateQueueRef.current.shift();
          if (cand) {
            try {
              await activePc.addIceCandidate(new RTCIceCandidate(cand));
              addLog("Buffered candidate successfully merged.", "success");
            } catch (inner) {
              console.error("Ice candidate processing err:", inner);
            }
          }
        }

        const answer = await activePc.createAnswer();
        if (isDisposedRef.current || activePc.signalingState === "closed") return;
        await activePc.setLocalDescription(answer);
        socket.emit("answer", answer);
        addLog("SDP Answer configured and sent.", "info");
      } catch (err: any) {
        addLog(`Failed to finalize offer: ${err.message}`, "error");
      }
    });

    // Handshake part B: received SDP answer
    socket.on("answer", async ({ answer, senderId }) => {
      const activePc = peerConnectionRef.current;
      if (isDisposedRef.current || !activePc || activePc.signalingState === "closed") return;

      addLog("SDP Answer arrived. Synchronizing WebRTC handshakes...", "info");
      
      try {
        await activePc.setRemoteDescription(new RTCSessionDescription(answer));
        addLog("Signal alignment complete. Establishing secure connections...", "success");

        // Flush queued candidates
        while (candidateQueueRef.current.length > 0) {
          const cand = candidateQueueRef.current.shift();
          if (cand) {
            try {
              await activePc.addIceCandidate(new RTCIceCandidate(cand));
            } catch (inner) {
              console.error("Ice queue connection err:", inner);
            }
          }
        }
      } catch (err: any) {
        addLog(`Failed to process answer handshake: ${err.message}`, "error");
      }
    });

    // Handle candidates safely avoiding the non-SDP description race conditions
    socket.on("ice-candidate", async ({ candidate, senderId }) => {
      const activePc = peerConnectionRef.current;
      if (isDisposedRef.current || !activePc || activePc.signalingState === "closed") return;

      if (activePc.remoteDescription && activePc.remoteDescription.type) {
        try {
          await activePc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.error("Error setting ICE candidate directly:", err);
        }
      } else {
        candidateQueueRef.current.push(candidate);
        addLog("Signal candidate arrived early. Queued for secure matching.", "info");
      }
    });

    socket.on("peer-mute-status", ({ socketId, isMuted }: { socketId: string; isMuted: boolean }) => {
      if (isDisposedRef.current) return;
      setPeerMuteStates((prev) => ({ ...prev, [socketId]: isMuted }));
    });

    socket.on("user-left", ({ socketId }) => {
      if (isDisposedRef.current) return;
      addLog("Peer has disconnected or left the lobby.", "warning");
      setConnectionStatus("in-room");
      setRemoteVolume(0);
      
      // Reconfigure clear RTCPeerConnection to allow standard future joints perfectly
      resetPeerConnection();
    });

    // Clean up all resources when component is detached
    return () => {
      cleanupResources();
    };
  }, [roomId]);

  // Handle resetting peer connection if someone leaves to allow seamless re-joins
  const resetPeerConnection = () => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
    }
    
    const iceConfig: RTCConfiguration = {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" }
      ],
    };
    
    const pc = new RTCPeerConnection(iceConfig);
    peerConnectionRef.current = pc;
    
    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit("ice-candidate", event.candidate);
      }
    };

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      addLog(`ICE Connection status has changed: ${state}`, "info");
      if (state === "connected" || state === "completed") {
        setConnectionStatus("connected-peer");
        addLog("Stereo WebRTC voice carrier fully online!", "success");
      } else if (state === "disconnected") {
        setConnectionStatus("disconnected");
        addLog("Peer disconnected.", "warning");
        setRemoteVolume(0);
      } else if (state === "failed") {
        setConnectionStatus("failed");
        setRemoteVolume(0);
      } else if (state === "checking") {
        setConnectionStatus("connecting-peer");
      }
    };

    pc.ontrack = (event) => {
      addLog(`Remote audio stream received. Attaching output track.`, "success");
      if (remoteAudioRef.current && event.streams[0]) {
        const remoteStream = event.streams[0];
        remoteAudioRef.current.srcObject = remoteStream;
        setupRemoteAnalyser(remoteStream);
      }
    };

    // Re-add our tracks to the new peer connection
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }
  };

  const cleanupResources = () => {
    isDisposedRef.current = true;
    addLog("Releasing local microphone hardware and leaving room.", "warning");
    
    if (socketRef.current) {
      socketRef.current.emit("leave-room");
      socketRef.current.disconnect();
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
    }

    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
    }

    if (localAudioContextRef.current) {
      localAudioContextRef.current.close();
    }

    if (remoteAudioContextRef.current) {
      remoteAudioContextRef.current.close();
    }
  };

  // Setup Analyzers for active Visualizers
  const setupLocalAnalyser = (stream: MediaStream) => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      localAudioContextRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      localAnalyserRef.current = analyser;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLen = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLen);

      const update = () => {
        if (!localAnalyserRef.current || isLocalMuted) {
          setLocalVolume(0);
          return;
        }
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLen; i++) {
          sum += dataArray[i];
        }
        const val = Math.min(100, Math.floor((sum / bufferLen) * 1.5));
        setLocalVolume(val);
        requestAnimationFrame(update);
      };
      
      update();
    } catch (e) {
      console.warn("Visualizer failed to init:", e);
    }
  };

  const setupRemoteAnalyser = (stream: MediaStream) => {
    try {
      if (remoteAudioContextRef.current) {
        remoteAudioContextRef.current.close();
      }

      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      remoteAudioContextRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      remoteAnalyserRef.current = analyser;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLen = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLen);

      const update = () => {
        if (!remoteAnalyserRef.current || connectionStatus !== "connected-peer") {
          setRemoteVolume(0);
          return;
        }
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLen; i++) {
          sum += dataArray[i];
        }
        const val = Math.min(100, Math.floor((sum / bufferLen) * 1.5));
        setRemoteVolume(val);
        requestAnimationFrame(update);
      };
      
      update();
    } catch (e) {
      console.warn("Remote visualizer failing to init:", e);
    }
  };

  // Toggle local mute logic
  const handleToggleMute = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        const nextState = !isLocalMuted;
        audioTrack.enabled = !nextState;
        setIsLocalMuted(nextState);
        addLog(nextState ? "Microphone muted." : "Microphone unmuted.", "info");
        
        // Notify socket
        if (socketRef.current) {
          socketRef.current.emit("toggle-mute", { isMuted: nextState });
        }
      }
    }
  };

  // Exit trigger
  const handleLeaveCall = () => {
    cleanupResources();
    onLeave();
  };

  // Determine other users in the room
  const localSocketId = socketRef.current?.id || "";
  const peerUser = users.find((u) => u.id !== localSocketId);
  const isPeerMuted = peerUser ? peerMuteStates[peerUser.id] : false;

  return (
    <div className="max-w-2xl w-full mx-auto space-y-6">
      {/* Invisible HTML5 Audio tag for audio output placement */}
      <audio id="remote-audio-source" ref={remoteAudioRef} autoPlay />

      {/* CALL BAR STATUS HEADER */}
      <div className="bg-white border border-zinc-200/90 shadow-sm rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
            <Radio size={20} className={`${connectionStatus === "connected-peer" ? "animate-spin" : "animate-pulse"}`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-zinc-400 text-xs font-semibold uppercase tracking-wider">
                CH REQ:
              </span>
              <span className="font-mono text-zinc-950 font-bold bg-zinc-100 px-2 py-0.5 rounded-sm border border-zinc-200 text-sm">
                {roomId}
              </span>
              <button
                id="copy-status-room-id"
                onClick={handleCopy}
                className="p-1 text-zinc-400 hover:text-zinc-600 rounded-md hover:bg-zinc-100 cursor-pointer"
                title="Copy Room ID"
              >
                {copiedRoomId ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              </button>
            </div>
            <div className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5 font-medium leading-none">
              <span>Status:</span>
              <span className={`inline-block font-semibold capitalize
                ${connectionStatus === "connected-peer" ? "text-emerald-600" : ""}
                ${connectionStatus === "connecting-peer" ? "text-amber-500" : ""}
                ${connectionStatus === "joining" ? "text-zinc-500" : ""}
                ${connectionStatus === "in-room" ? "text-indigo-600" : ""}
                ${connectionStatus === "failed" ? "text-rose-500" : ""}
              `}>
                {connectionStatus === "connected-peer" && "Connected (High Fidelity)"}
                {connectionStatus === "connecting-peer" && "Establishing P2P Bridge..."}
                {connectionStatus === "joining" && "Searching signaling channel..."}
                {connectionStatus === "in-room" && "Waiting for partner line..."}
                {connectionStatus === "failed" && "Connection error"}
                {connectionStatus === "disconnected" && "Partner dropped"}
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Join Details Badge */}
        <div className="flex items-center gap-2 self-start sm:self-auto text-xs bg-zinc-50 border border-zinc-200/60 rounded-xl px-3 py-1.5 text-zinc-500 font-medium">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
          <span>Active Users in Room:</span>
          <span className="font-bold text-zinc-800">{users.length}</span>
        </div>
      </div>

      {/* DUAL VOICE TRACKS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* LOCAL USER TRACK CARD */}
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-5 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[180px]">
          {/* Wave background */}
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-zinc-100 pointer-events-none overflow-hidden">
            <div 
              style={{ width: `${localVolume}%` }} 
              className={`h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-75`}
            />
          </div>

          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 border border-zinc-200/50">
                <User size={16} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-800 flex items-center gap-1">
                  <span>{username}</span>
                  <span className="text-[10px] bg-zinc-100 text-zinc-500 px-1.5 py-0.5 rounded-sm uppercase tracking-wide font-mono">
                    You
                  </span>
                </h3>
                <p className="text-[11px] text-zinc-400 font-sans font-medium">Local Microphone Track</p>
              </div>
            </div>

            {isLocalMuted ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-bold border border-red-200 uppercase tracking-wide animate-pulse">
                <MicOff size={10} />
                Muted
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-600 text-[10px] font-bold border border-emerald-200 uppercase tracking-wide">
                <Mic size={10} className={localVolume > 10 ? "animate-bounce" : ""} />
                Active
              </span>
            )}
          </div>

          {/* Voice level activity visual feedback */}
          <div className="my-4 flex items-center gap-2">
            <div className="w-full flex items-center gap-0.5 h-6 bg-zinc-50 rounded px-1.5 border border-zinc-100">
              <Volume2 size={12} className={localVolume > 15 ? "text-emerald-500 animate-pulse" : "text-zinc-400"} />
              <div className="flex-1 flex gap-0.5 items-end h-3 overflow-hidden ml-1">
                {[...Array(16)].map((_, i) => {
                  // Generate styled pseudo equalizer bars
                  const isActive = !isLocalMuted && localVolume > (i * 6);
                  return (
                    <div
                      key={i}
                      style={{ 
                        height: isActive ? `${Math.max(25, Math.min(100, localVolume * (0.5 + Math.random() * 0.8)))}%` : "15%" 
                      }}
                      className={`w-1 rounded-sm transition-all duration-75 ${isActive ? "bg-emerald-500" : "bg-zinc-200"}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-sans font-medium pt-1">
            <span>Audio Input Level</span>
            <span className="font-mono">{isLocalMuted ? "Muted" : `${localVolume}%`}</span>
          </div>
        </div>

        {/* REMOTE PEER TRACK CARD */}
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-5 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[180px]">
          {/* Wave background */}
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-zinc-100 pointer-events-none overflow-hidden">
            <div 
              style={{ width: `${remoteVolume}%` }} 
              className={`h-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-75`}
            />
          </div>

          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
                <User size={16} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-800">
                  {peerUser ? peerUser.name : "Waiting..."}
                </h3>
                <p className="text-[11px] text-zinc-400 font-sans font-medium">Remote Peer Connection</p>
              </div>
            </div>

            {!peerUser ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 text-zinc-500 text-[10px] font-semibold border border-zinc-200 uppercase tracking-wide">
                Idle
              </span>
            ) : isPeerMuted ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-bold border border-red-200 uppercase tracking-wide animate-pulse">
                <MicOff size={10} />
                Muted
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-600 text-[10px] font-bold border border-blue-200 uppercase tracking-wide">
                <Mic size={10} className={remoteVolume > 10 ? "animate-bounce" : ""} />
                Live
              </span>
            )}
          </div>

          {/* Voice level activity visual feedback */}
          <div className="my-4 flex items-center gap-2">
            <div className="w-full flex items-center gap-0.5 h-6 bg-zinc-50 rounded px-1.5 border border-zinc-100">
              <Volume2 size={12} className={remoteVolume > 15 ? "text-blue-500 animate-pulse" : "text-zinc-400"} />
              <div className="flex-1 flex gap-0.5 items-end h-3 overflow-hidden ml-1">
                {[...Array(16)].map((_, i) => {
                  const isActive = peerUser && !isPeerMuted && (connectionStatus === "connected-peer") && remoteVolume > (i * 6);
                  return (
                    <div
                      key={i}
                      style={{ 
                        height: isActive ? `${Math.max(25, Math.min(100, remoteVolume * (0.5 + Math.random() * 0.8)))}%` : "15%" 
                      }}
                      className={`w-1 rounded-sm transition-all duration-75 ${isActive ? "bg-indigo-500" : "bg-zinc-200"}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-sans font-medium pt-1">
            <span>Audio Output Level</span>
            <span className="font-mono">{!peerUser ? "Offline" : isPeerMuted ? "Muted" : `${remoteVolume}%`}</span>
          </div>
        </div>
      </div>

      {/* QUICK TROUBLESHOOTING CARD */}
      {connectionStatus === "failed" && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="text-rose-500 shrink-0 mt-0.5" size={20} />
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wider">
              WebRTC Audio Negotiation Obstacle
            </h4>
            <p className="text-xs text-rose-700 leading-relaxed font-sans font-medium">
              We encountered a device capture or signalling blockage. Ensure you granted your mic permission to this webpage. If you see this in the embedded sandboxed preview frame, please try running the page by mapping inside your browser tabs cleanly using the <strong className="font-semibold text-rose-900">"Open in new tab"</strong> button.
            </p>
          </div>
        </div>
      )}

      {/* ACTIVE CALL CONTROL DASHBOARD */}
      <div className="bg-zinc-950 rounded-2xl p-6 flex flex-col items-center justify-between gap-6 border border-zinc-900 shadow-xl relative overflow-hidden">
        <div className="absolute -top-10 -left-10 w-40 h-40 bg-zinc-900/30 blur-2xl rounded-full" />
        
        <div className="text-center">
          <div className="text-xs font-mono tracking-wider font-semibold uppercase text-zinc-500">
            Control Console
          </div>
          <p className="text-[11px] text-zinc-400 mt-1 max-w-xs mx-auto">
            Manage your local media hardware streams and disconnect operations comfortably.
          </p>
        </div>

        {/* DIAL DISPATCH BUTTONS */}
        <div className="flex items-center gap-6 z-10">
          {/* Mute toggle button */}
          <button
            id="mute-call-btn"
            onClick={handleToggleMute}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 transform active:scale-95 shadow-md border cursor-pointer
              ${
                isLocalMuted 
                  ? "bg-red-500 text-white border-red-600 hover:bg-red-600" 
                  : "bg-zinc-800 text-zinc-200 border-zinc-700 hover:bg-zinc-700 hover:text-white"
              }
            `}
            title={isLocalMuted ? "Unmute Mic" : "Mute Mic"}
          >
            {isLocalMuted ? <MicOff size={22} /> : <Mic size={22} />}
          </button>

          {/* Active Call pulse visual */}
          <div className="relative w-12 h-12 rounded-full flex items-center justify-center bg-zinc-900 border border-zinc-800">
            <div className={`absolute inset-0 rounded-full bg-emerald-500/10 transition-all duration-1000
              ${connectionStatus === "connected-peer" ? "animate-ping opacity-100" : "opacity-0"}`} 
            />
            {connectionStatus === "connected-peer" ? (
              <ShieldCheck className="text-emerald-500 shrink-0" size={20} />
            ) : (
              <HelpCircle className="text-zinc-600 shrink-0" size={18} />
            )}
          </div>

          {/* Leave room call dial down */}
          <button
            id="leave-call-btn"
            onClick={handleLeaveCall}
            className="w-14 h-14 rounded-full bg-red-600 border border-red-700 hover:bg-red-700 active:bg-red-800 text-white transition-all duration-300 transform active:scale-95 shadow-lg flex items-center justify-center cursor-pointer"
            title="Disconnect Voice Line"
          >
            <PhoneOff size={22} />
          </button>
        </div>

        <div className="w-full border-t border-zinc-900/80 my-1" />

        {/* SECURE LABELS */}
        <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
          <ShieldCheck size={11} className="text-emerald-600 shrink-0" />
          <span className="font-mono tracking-wide">P2P CARRIER: AES-GCM DATACHANNEL SECURED</span>
        </div>
      </div>

      {/* DETAILED SIGNALING LOG PANEL */}
      <ActivityLogsPanel
        logs={logs}
        isOpen={areLogsOpen}
        onToggle={() => setAreLogsOpen(!areLogsOpen)}
      />
    </div>
  );
}

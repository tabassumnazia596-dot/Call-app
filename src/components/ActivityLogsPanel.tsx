import { useEffect, useRef } from "react";
import { ActivityLog } from "../types";
import { Terminal, Shield, Sparkles, ChevronDown, ChevronUp } from "lucide-react";

interface ActivityLogsPanelProps {
  logs: ActivityLog[];
  isOpen: boolean;
  onToggle: () => void;
}

export function ActivityLogsPanel({ logs, isOpen, onToggle }: ActivityLogsPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="border border-zinc-200 rounded-xl bg-zinc-50 overflow-hidden shadow-xs transition-all duration-300">
      <button
        id="toggle-logs-btn"
        onClick={onToggle}
        className="w-full px-4 py-3 flex items-center justify-between text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Terminal size={16} className="text-zinc-500 animate-pulse" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider">
            WebRTC Signaling & Connection logs
          </span>
          <span className="bg-zinc-200 text-zinc-600 text-[10px] font-mono px-1.5 py-0.5 rounded-sm">
            {logs.length}
          </span>
        </div>
        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {isOpen && (
        <div
          id="logs-container"
          ref={containerRef}
          className="p-3 bg-zinc-950 font-mono text-[11px] text-zinc-300 max-h-48 overflow-y-auto border-t border-zinc-900 leading-relaxed scrollbar-thin"
        >
          {logs.length === 0 ? (
            <p className="text-zinc-500 italic">No events recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-1">
              {logs.map((log) => {
                let badgeColor = "text-zinc-400";
                if (log.type === "success") badgeColor = "text-emerald-400";
                if (log.type === "warning") badgeColor = "text-amber-400";
                if (log.type === "error") badgeColor = "text-rose-400";

                return (
                  <div key={log.id} className="flex items-start gap-2 hover:bg-zinc-900/50 py-0.5 px-1 rounded-xs">
                    <span className="text-zinc-600 shrink-0">{log.timestamp}</span>
                    <span className="shrink-0 font-semibold">[</span>
                    <span className={`shrink-0 font-semibold uppercase tracking-wide text-[9px] ${badgeColor}`}>
                      {log.type}
                    </span>
                    <span className="shrink-0 font-semibold">]</span>
                    <span className="break-all text-zinc-200">{log.message}</span>
                  </div>
                );
              })}
            </div>
          )}
          
          <div className="mt-3 pt-2 border-t border-zinc-900/60 flex items-center justify-between text-[10px] text-zinc-500">
            <div className="flex items-center gap-1">
              <Shield size={10} />
              <span>P2P Encrypted Carrier</span>
            </div>
            <div className="flex items-center gap-1">
              <Sparkles size={10} />
              <span>STUN Server Status: Online</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React from 'react';
import { Zap, AlertTriangle, Wifi, WifiOff, Shield } from 'lucide-react';
import { DashboardStats, UserInfo } from '../../types';

interface HeaderProps {
  stats: DashboardStats | null;
  user: UserInfo | null;
  wsConnected: boolean;
  onQuickSimulate: () => void;
  simulating: boolean;
  onSwitchRole: (role: 'admin' | 'analyst' | 'viewer') => void;
}

export const Header: React.FC<HeaderProps> = ({
  stats,
  user,
  wsConnected,
  onQuickSimulate,
  simulating,
  onSwitchRole,
}) => {
  return (
    <header className="h-16 bg-white/95 backdrop-blur-md border-b border-orange-200 px-6 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-5 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-orange-600/80">Model:</span>
          <span className="px-2 py-0.5 rounded bg-accent-violet/20 border border-accent-violet/30 text-accent-violet font-mono text-[11px] font-semibold">
            {stats?.model_version || 'loading...'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Zap className="w-3.5 h-3.5 text-accent-cyan" />
          <span className="text-xs font-semibold text-orange-600/80">Mean Latency:</span>
          <span className="font-mono text-xs text-orange-900">
            {stats ? `${stats.avg_inference_ms.toFixed(2)} ms` : '—'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-accent-amber" />
          <span className="text-xs font-semibold text-orange-600/80">ADWIN Drift:</span>
          <span className="font-mono text-xs text-orange-900">
            {stats ? `${stats.drift_status.n_drift_events} events (${stats.drift_status.n_obs} obs)` : '—'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          {wsConnected ? (
            <>
              <Wifi className="w-3.5 h-3.5 text-accent-emerald" />
              <span className="text-accent-emerald font-semibold">WS Live</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-orange-500/80" />
              <span className="text-orange-500/80">WS Reconnecting</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={onQuickSimulate}
          disabled={simulating}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-accent-blue hover:bg-orange-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>{simulating ? 'Scoring 5 Synthetic...' : 'Simulate 5 Synthetic Txns'}</span>
        </button>

        <div className="flex items-center gap-2 pl-3 border-l border-orange-200">
          <Shield className="w-4 h-4 text-accent-violet" />
          <select
            value={user?.role || 'admin'}
            onChange={(e) => onSwitchRole(e.target.value as any)}
            title="Switch active RBAC account"
            className="bg-white border border-orange-200 rounded px-2 py-1 text-[11px] font-semibold text-orange-900 focus:outline-none focus:border-accent-blue"
          >
            <option value="admin">Admin Tier</option>
            <option value="analyst">Analyst Tier</option>
            <option value="viewer">Viewer Tier</option>
          </select>
        </div>
      </div>
    </header>
  );
};

import React from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Clock,
  Activity,
  TrendingUp,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { DashboardStats, Transaction } from '../types';

interface DashboardPageProps {
  stats: DashboardStats | null;
  recentTxns: Transaction[];
  onSelectTxn: (id: string) => void;
  onNavigate: (page: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  stats,
  recentTxns,
  onSelectTxn,
  onNavigate,
}) => {
  const volumeData = stats?.volume_series || [];
  const pieData = stats?.risk_distribution || [];
  const suspicious = recentTxns.filter((t) => t.decision === 'BLOCK' || t.decision === 'REVIEW');
  const displayQueue = suspicious.length > 0 ? suspicious.slice(0, 6) : recentTxns.slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Threat & Surveillance Overview</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Live database telemetry across hybrid supervised and unsupervised anomaly streams
          </p>
        </div>
        <button
          onClick={() => onNavigate('live-monitor')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-900 text-xs font-medium transition-all"
        >
          <span>Live Stream</span>
          <ExternalLink className="w-3.5 h-3.5 text-orange-600/80" />
        </button>
      </div>

      {/* Top Stat Cards — purely computed from DB */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Analyzed Volume</span>
            <Activity className="w-4 h-4 text-accent-blue" />
          </div>
          <div className="text-2xl font-bold font-mono text-orange-600">
            {stats ? stats.total_transactions.toLocaleString() : '—'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-accent-emerald mt-2">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Model: {stats?.model_version || '—'}</span>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Blocked (Fraud)</span>
            <ShieldAlert className="w-4 h-4 text-accent-rose" />
          </div>
          <div className="text-2xl font-bold font-mono text-accent-rose">
            {stats ? stats.total_fraud.toLocaleString() : '—'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-orange-600/80 mt-2">
            <span>Detection Rate:</span>
            <span className="text-orange-600 font-mono font-semibold">
              {stats ? `${(stats.fraud_rate * 100).toFixed(2)}%` : '—'}
            </span>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Pending Review</span>
            <Clock className="w-4 h-4 text-accent-amber" />
          </div>
          <div className="text-2xl font-bold font-mono text-accent-amber">
            {stats ? stats.total_review.toLocaleString() : '—'}
          </div>
          <div className="text-[11px] text-orange-600/80 mt-2">Manual verification queue</div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Cleared (Approve)</span>
            <ShieldCheck className="w-4 h-4 text-accent-emerald" />
          </div>
          <div className="text-2xl font-bold font-mono text-accent-emerald">
            {stats ? stats.total_legitimate.toLocaleString() : '—'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-orange-600/80 mt-2">
            <span>Avg Inference:</span>
            <span className="text-orange-600 font-mono font-semibold">
              {stats ? `${stats.avg_inference_ms.toFixed(2)} ms` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-panel rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-orange-600 tracking-wide">Transactions Over Time (Live DB)</h2>
              <p className="text-[11px] text-orange-600/80">Chronological volume vs blocked & flagged instances</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium">
              <span className="flex items-center gap-1.5 text-accent-blue">
                <span className="w-2.5 h-2.5 rounded-full bg-accent-blue" /> Total
              </span>
              <span className="flex items-center gap-1.5 text-accent-rose">
                <span className="w-2.5 h-2.5 rounded-full bg-accent-rose" /> Blocked
              </span>
            </div>
          </div>
          <div className="h-64">
            {volumeData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-orange-500/80">
                No transactions recorded yet — score or simulate transactions to view timeline.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={volumeData}>
                  <defs>
                    <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ea580c" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#ea580c" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="fraudGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="time" stroke="#c2410c" fontSize={11} tickLine={false} />
                  <YAxis stroke="#c2410c" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', borderRadius: '8px', fontSize: '11px' }}
                  />
                  <Area type="monotone" dataKey="total" stroke="#ea580c" strokeWidth={2} fillOpacity={1} fill="url(#totalGrad)" />
                  <Area type="monotone" dataKey="fraud" stroke="#f43f5e" strokeWidth={2} fillOpacity={1} fill="url(#fraudGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-orange-600 tracking-wide">Risk Decision Partition</h2>
            <p className="text-[11px] text-orange-600/80">Distribution across configurable thresholds</p>
          </div>
          <div className="h-48 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', borderRadius: '8px', fontSize: '11px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-lg font-bold font-mono text-orange-600">
                {stats ? stats.total_transactions.toLocaleString() : '0'}
              </span>
              <span className="text-[10px] text-orange-600/80">Total Scored</span>
            </div>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-orange-200">
            {pieData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-orange-800">{item.name}</span>
                </div>
                <span className="font-mono font-semibold text-orange-900">{item.value.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Suspicious Activity Feed */}
      <div className="glass-panel rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-orange-600 tracking-wide">Recent Flagged & Active Transactions</h2>
            <p className="text-[11px] text-orange-600/80">Click Inspect to view live TreeSHAP + LIME forensic attributions</p>
          </div>
          <button
            onClick={() => onNavigate('live-monitor')}
            className="text-xs font-semibold text-accent-blue hover:underline flex items-center gap-1"
          >
            <span>View Full Queue</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-orange-200 text-orange-600/80">
                <th className="pb-3 font-semibold">Txn ID</th>
                <th className="pb-3 font-semibold">Source</th>
                <th className="pb-3 font-semibold">Amount</th>
                <th className="pb-3 font-semibold">Channel</th>
                <th className="pb-3 font-semibold">Fraud Prob</th>
                <th className="pb-3 font-semibold">Anomaly</th>
                <th className="pb-3 font-semibold">Decision</th>
                <th className="pb-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-orange-100 font-mono">
              {displayQueue.map((txn) => {
                const prob = txn.fraud_probability ?? 0;
                const isBlocked = txn.decision === 'BLOCK';
                const isReview = txn.decision === 'REVIEW';
                return (
                  <tr key={txn.id || txn.transaction_id} className="hover:bg-orange-50/70 transition-colors">
                    <td className="py-3 text-orange-900 font-semibold">{txn.transaction_id}</td>
                    <td className="py-3 font-sans">
                      {txn.is_synthetic ? (
                        <span className="px-1.5 py-0.5 rounded bg-accent-violet/15 text-accent-violet text-[10px] font-semibold">
                          SYNTHETIC
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-accent-cyan/15 text-accent-cyan text-[10px] font-semibold">
                          API
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-orange-600">₹{txn.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                    <td className="py-3 text-orange-800 font-sans">{txn.transaction_type}</td>
                    <td className="py-3">
                      <span className={prob > 0.7 ? 'text-accent-rose font-bold' : prob > 0.4 ? 'text-accent-amber' : 'text-accent-emerald'}>
                        {(prob * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-3 text-orange-800">
                      {txn.anomaly_score !== null ? txn.anomaly_score.toFixed(3) : '—'}
                    </td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider ${
                        isBlocked
                          ? 'bg-accent-rose/20 text-accent-rose border border-accent-rose/40'
                          : isReview
                          ? 'bg-accent-amber/20 text-accent-amber border border-accent-amber/40'
                          : 'bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/40'
                      }`}>
                        {txn.decision || 'APPROVE'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => onSelectTxn(txn.transaction_id)}
                        className="px-2.5 py-1 rounded bg-accent-blue/15 hover:bg-accent-blue/25 text-accent-blue font-sans font-semibold text-[11px] transition-all"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

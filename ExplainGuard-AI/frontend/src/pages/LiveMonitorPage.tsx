import React, { useState } from 'react';
import {
  Search,
  RefreshCw,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ArrowUpDown,
} from 'lucide-react';
import { Transaction } from '../types';

interface LiveMonitorPageProps {
  transactions: Transaction[];
  onSelectTxn: (id: string) => void;
  onRefresh: () => void;
  onManualAnalyze: (data: any) => Promise<any>;
}

export const LiveMonitorPage: React.FC<LiveMonitorPageProps> = ({
  transactions,
  onSelectTxn,
  onRefresh,
  onManualAnalyze,
}) => {
  const [search, setSearch] = useState('');
  const [filterDecision, setFilterDecision] = useState<string>('ALL');
  const [sortField, setSortField] = useState<'created_at' | 'amount' | 'fraud_probability'>('created_at');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [showModal, setShowModal] = useState(false);
  const [manualAmount, setManualAmount] = useState('25000');
  const [manualType, setManualType] = useState('TRANSFER');
  const [manualHour, setManualHour] = useState('2');
  const [manualVelocity, setManualVelocity] = useState('8');
  const [manualDistance, setManualDistance] = useState('850');
  const [analyzing, setAnalyzing] = useState(false);

  const filtered = transactions
    .filter((t) => {
      const q = search.toLowerCase();
      const matchSearch =
        t.transaction_id.toLowerCase().includes(q) ||
        t.transaction_type.toLowerCase().includes(q) ||
        (t.merchant || '').toLowerCase().includes(q);
      const matchDecision = filterDecision === 'ALL' || t.decision === filterDecision;
      return matchSearch && matchDecision;
    })
    .sort((a, b) => {
      let va = 0;
      let vb = 0;
      if (sortField === 'amount') {
        va = a.amount;
        vb = b.amount;
      } else if (sortField === 'fraud_probability') {
        va = a.fraud_probability ?? 0;
        vb = b.fraud_probability ?? 0;
      } else {
        va = new Date(a.created_at).getTime();
        vb = new Date(b.created_at).getTime();
      }
      return sortAsc ? va - vb : vb - va;
    });

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (field: 'created_at' | 'amount' | 'fraud_probability') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalyzing(true);
    try {
      const res = await onManualAnalyze({
        amount: parseFloat(manualAmount),
        transaction_type: manualType,
        transaction_hour: parseInt(manualHour, 10),
        velocity_1h: parseFloat(manualVelocity),
        velocity_24h: parseFloat(manualVelocity) * 2,
        distance_from_home_km: parseFloat(manualDistance),
        amount_ratio: Math.max(parseFloat(manualAmount) / 500, 1),
        is_synthetic: false,
      });
      setShowModal(false);
      onRefresh();
      onSelectTxn(res.transaction_id);
    } catch (err: any) {
      alert(`Error: ${err.message || err}`);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Live Transaction Surveillance Stream</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Real-time WebSocket feed with search, sorting, risk filtering, and instant XAI scoring
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-blue hover:bg-orange-700 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Analyze Transaction</span>
          </button>
          <button
            onClick={onRefresh}
            className="p-2 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 hover:text-orange-600 transition-all"
            title="Refresh feed"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="glass-panel rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-orange-600/80 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search Txn ID, Type, Merchant..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full bg-white border border-orange-200 rounded-lg pl-9 pr-3 py-1.5 text-xs text-orange-900 placeholder-orange-300 focus:outline-none focus:border-accent-blue"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto">
          {['ALL', 'BLOCK', 'REVIEW', 'APPROVE'].map((f) => (
            <button
              key={f}
              onClick={() => { setFilterDecision(f); setPage(1); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                filterDecision === f
                  ? 'bg-accent-blue text-white shadow-sm'
                  : 'bg-white text-orange-600/80 hover:text-orange-900 hover:bg-orange-100'
              }`}
            >
              {f === 'ALL' ? 'All Decisions' : f}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-orange-200 bg-orange-50 text-orange-600/80">
                <th className="py-3.5 px-4 font-semibold">Txn ID</th>
                <th className="py-3.5 px-4 font-semibold">
                  <button onClick={() => toggleSort('created_at')} className="flex items-center gap-1 hover:text-orange-600">
                    <span>Timestamp</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 font-semibold">
                  <button onClick={() => toggleSort('amount')} className="flex items-center gap-1 hover:text-orange-600">
                    <span>Amount (₹)</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 font-semibold">Channel</th>
                <th className="py-3.5 px-4 font-semibold">
                  <button onClick={() => toggleSort('fraud_probability')} className="flex items-center gap-1 hover:text-orange-600">
                    <span>Fraud Prob</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 font-semibold">Anomaly</th>
                <th className="py-3.5 px-4 font-semibold">Decision</th>
                <th className="py-3.5 px-4 font-semibold">Latency</th>
                <th className="py-3.5 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-orange-100 font-mono">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-orange-500/80 font-sans">
                    No transactions matching current filter criteria.
                  </td>
                </tr>
              ) : (
                paginated.map((txn) => {
                  const prob = txn.fraud_probability ?? 0;
                  const isBlocked = txn.decision === 'BLOCK';
                  const isReview = txn.decision === 'REVIEW';
                  return (
                    <tr key={txn.id || txn.transaction_id} className="hover:bg-orange-50/70 transition-colors">
                      <td className="py-3.5 px-4 text-orange-900 font-semibold">
                        <div>{txn.transaction_id}</div>
                        {txn.is_synthetic && (
                          <span className="text-[9px] font-sans px-1 py-0.2 rounded bg-accent-violet/15 text-accent-violet">
                            SYNTHETIC
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-orange-600/80 font-sans text-[11px]">
                        {new Date(txn.created_at).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-orange-600 font-semibold">
                        ₹{txn.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-orange-800 font-sans">{txn.transaction_type}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-14 h-1.5 rounded-full bg-orange-100 overflow-hidden">
                            <div
                              className={`h-full ${prob > 0.7 ? 'bg-accent-rose' : prob > 0.4 ? 'bg-accent-amber' : 'bg-accent-emerald'}`}
                              style={{ width: `${Math.min(prob * 100, 100)}%` }}
                            />
                          </div>
                          <span className={prob > 0.7 ? 'text-accent-rose font-bold' : prob > 0.4 ? 'text-accent-amber font-semibold' : 'text-accent-emerald'}>
                            {(prob * 100).toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-orange-800">
                        {txn.anomaly_score !== null ? txn.anomaly_score.toFixed(3) : '—'}
                      </td>
                      <td className="py-3.5 px-4">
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
                      <td className="py-3.5 px-4 text-orange-600/80 text-[11px]">
                        {txn.inference_ms ? `${txn.inference_ms.toFixed(2)} ms` : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => onSelectTxn(txn.transaction_id)}
                          className="px-2.5 py-1 rounded bg-accent-blue/15 hover:bg-accent-blue/25 text-accent-blue font-sans font-semibold text-[11px] transition-all"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-orange-200 flex items-center justify-between text-xs text-orange-600/80">
          <div>
            Showing <span className="text-orange-600 font-mono">{filtered.length === 0 ? 0 : (page - 1) * pageSize + 1}</span> to{' '}
            <span className="text-orange-600 font-mono">{Math.min(page * pageSize, filtered.length)}</span> of{' '}
            <span className="text-orange-600 font-mono">{filtered.length}</span> entries
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={page === 1}
              className="p-1.5 rounded bg-white border border-orange-200 text-orange-800 disabled:opacity-40 hover:bg-orange-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-orange-900">Page {page} of {totalPages}</span>
            <button
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={page === totalPages}
              className="p-1.5 rounded bg-white border border-orange-200 text-orange-800 disabled:opacity-40 hover:bg-orange-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-orange-950/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-orange-300 rounded-xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-orange-200 pb-3">
              <h2 className="text-sm font-bold text-orange-600 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-accent-blue" />
                <span>Analyze Transaction via ML API</span>
              </h2>
              <button onClick={() => setShowModal(false)} className="text-orange-600/80 hover:text-orange-600">✕</button>
            </div>

            <form onSubmit={handleQuickSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-orange-800 font-semibold block mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="w-full bg-white border border-orange-200 rounded px-3 py-1.5 text-orange-600"
                    required
                  />
                </div>
                <div>
                  <label className="text-orange-800 font-semibold block mb-1">Channel Type</label>
                  <select
                    value={manualType}
                    onChange={(e) => setManualType(e.target.value)}
                    className="w-full bg-white border border-orange-200 rounded px-3 py-1.5 text-orange-600"
                  >
                    <option value="TRANSFER">TRANSFER</option>
                    <option value="PURCHASE">PURCHASE</option>
                    <option value="ONLINE">ONLINE</option>
                    <option value="ATM">ATM</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-orange-800 font-semibold block mb-1">Hour of Day (0-23)</label>
                  <input
                    type="number"
                    value={manualHour}
                    onChange={(e) => setManualHour(e.target.value)}
                    className="w-full bg-white border border-orange-200 rounded px-3 py-1.5 text-orange-600"
                    min="0"
                    max="23"
                  />
                </div>
                <div>
                  <label className="text-orange-800 font-semibold block mb-1">Transactions Last 1h</label>
                  <input
                    type="number"
                    value={manualVelocity}
                    onChange={(e) => setManualVelocity(e.target.value)}
                    className="w-full bg-white border border-orange-200 rounded px-3 py-1.5 text-orange-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-orange-800 font-semibold block mb-1">Distance from Home (km)</label>
                <input
                  type="number"
                  value={manualDistance}
                  onChange={(e) => setManualDistance(e.target.value)}
                  className="w-full bg-white border border-orange-200 rounded px-3 py-1.5 text-orange-600"
                />
              </div>

              <div className="pt-3 border-t border-orange-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 rounded bg-orange-100 text-orange-800 hover:bg-orange-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={analyzing}
                  className="px-4 py-1.5 rounded bg-accent-blue text-white font-semibold hover:bg-orange-700 disabled:opacity-50"
                >
                  {analyzing ? 'Evaluating...' : 'Score & Explain'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { Sliders, ShieldCheck, Save, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { UserInfo } from '../types';

interface SettingsPageProps {
  user: UserInfo | null;
  onAuthChanged: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ user, onAuthChanged }) => {
  const [highThresh, setHighThresh] = useState(0.70);
  const [reviewThresh, setReviewThresh] = useState(0.40);
  const [rateLimit, setRateLimit] = useState(300);
  const [appInfo, setAppInfo] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = () => {
    api.getSettings()
      .then((s) => {
        setAppInfo(s);
        setHighThresh(s.risk_threshold_high);
        setReviewThresh(s.risk_threshold_review);
        setRateLimit(s.rate_limit_per_minute);
      })
      .catch(() => {});
    api.getAuditLogs().then(setAuditLogs).catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await api.updateSettings({
        risk_threshold_high: highThresh,
        risk_threshold_review: reviewThresh,
        rate_limit_per_minute: rateLimit,
      });
      setStatusMsg({ type: 'ok', text: 'Production risk thresholds saved & audit-logged.' });
      loadAll();
      onAuthChanged();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Only Admins may modify production settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Risk Thresholds, RBAC & Audit Logs</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Configure decision boundaries (Admin-only) and inspect security audit events
          </p>
        </div>
        <button
          onClick={loadAll}
          className="p-2 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {statusMsg && (
        <div className={`p-3 rounded-lg text-xs font-semibold border ${
          statusMsg.type === 'ok'
            ? 'bg-accent-emerald/20 border-accent-emerald/40 text-accent-emerald'
            : 'bg-accent-rose/20 border-accent-rose/40 text-accent-rose'
        }`}>
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSave} className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-orange-200 pb-3">
            <Sliders className="w-4 h-4 text-accent-blue" />
            <h2 className="text-sm font-bold text-orange-600">Configurable Decision Thresholds</h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-orange-800 font-semibold">BLOCK Threshold (High Risk)</label>
                <span className="font-mono text-accent-rose font-bold">{highThresh.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.10"
                max="0.95"
                step="0.01"
                value={highThresh}
                onChange={(e) => setHighThresh(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-orange-800 font-semibold">REVIEW Threshold (Medium Risk)</label>
                <span className="font-mono text-accent-amber font-bold">{reviewThresh.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.05"
                max="0.90"
                step="0.01"
                value={reviewThresh}
                onChange={(e) => setReviewThresh(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>

            <div>
              <label className="text-orange-800 font-semibold block mb-1">API Rate Limit (req/min)</label>
              <input
                type="number"
                value={rateLimit}
                onChange={(e) => setRateLimit(parseInt(e.target.value, 10) || 300)}
                className="w-full bg-white border border-orange-200 rounded px-3 py-1.5 font-mono text-orange-600"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between">
            <span className="text-[11px] text-orange-600/80">
              Current role: <strong className="text-orange-600 uppercase">{user?.role || 'admin'}</strong>
            </span>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent-blue hover:bg-orange-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Apply Settings'}</span>
            </button>
          </div>
        </form>

        <div className="glass-panel rounded-xl p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 border-b border-orange-200 pb-3">
            <ShieldCheck className="w-4 h-4 text-accent-emerald" />
            <h2 className="text-sm font-bold text-orange-600">Runtime Environment & RBAC</h2>
          </div>

          <div className="space-y-2 font-mono">
            <div className="flex justify-between p-2 rounded bg-white border border-orange-200">
              <span className="text-orange-600/80 font-sans">Application:</span>
              <span className="text-orange-600">{appInfo?.app_name} v{appInfo?.app_version}</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-white border border-orange-200">
              <span className="text-orange-600/80 font-sans">Active Model Version:</span>
              <span className="text-accent-violet">{appInfo?.model_version}</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-white border border-orange-200">
              <span className="text-orange-600/80 font-sans">Database Engine:</span>
              <span className="text-accent-cyan">{appInfo?.database_url}</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-white border border-orange-200">
              <span className="text-orange-600/80 font-sans">Authenticated User:</span>
              <span className="text-orange-600">{user?.email} ({user?.role})</span>
            </div>
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="p-4 border-b border-orange-200 bg-orange-50">
          <h2 className="text-sm font-bold text-orange-600">Security & Governance Audit Trail</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-orange-200 text-orange-600/80 font-sans">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Resource</th>
                <th className="py-2.5 px-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-orange-100">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-orange-500/80 font-sans">No audit entries yet.</td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-orange-50/70">
                    <td className="py-2 px-4 text-orange-600/80">{new Date(log.created_at).toLocaleString()}</td>
                    <td className="py-2 px-4 text-accent-blue font-semibold">{log.action}</td>
                    <td className="py-2 px-4 text-orange-800">{log.resource}:{log.resource_id || ''}</td>
                    <td className="py-2 px-4 text-orange-600/80">{JSON.stringify(log.detail || {})}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

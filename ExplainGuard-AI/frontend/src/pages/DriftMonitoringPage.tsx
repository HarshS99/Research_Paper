import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Cpu,
  Layers,
  Zap,
  Play,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { api } from '../services/api';

export const DriftMonitoringPage: React.FC = () => {
  const [driftData, setDriftData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const fetchDrift = () => {
    setLoading(true);
    api.getDriftStatus()
      .then((data) => setDriftData(data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchDrift();
  }, []);

  const handleSimulateDrift = async () => {
    setSimulating(true);
    setBanner(null);
    try {
      const res = await api.simulateDrift();
      setBanner(`Injected 240 shifted observations into ADWIN — detected ${res.events_detected} drift event(s).`);
      fetchDrift();
    } catch (err: any) {
      setBanner(`Drift simulation failed: ${err.message || err}`);
    } finally {
      setSimulating(false);
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    setBanner(null);
    try {
      const res = await api.triggerTraining(40000);
      setBanner(`Controlled retrain complete — Model ${res.model_version} (Promoted: ${res.promoted ? 'YES' : 'NO'})`);
      fetchDrift();
    } catch (err: any) {
      setBanner(`Retrain failed: ${err.message || err}`);
    } finally {
      setRetraining(false);
    }
  };

  const status = driftData?.status || {};
  const series = driftData?.series || [];
  const events = driftData?.events || [];
  const versions = driftData?.model_versions || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Concept Drift Surveillance (River ADWIN)</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Real-time distribution monitoring ({status.engine || 'River ADWIN'}) and controlled retraining lifecycle
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSimulateDrift}
            disabled={simulating}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-amber/20 hover:bg-accent-amber/30 border border-accent-amber/40 text-accent-amber text-xs font-semibold disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{simulating ? 'Injecting Shift...' : 'Test ADWIN Drift Detection'}</span>
          </button>
          <button
            onClick={handleRetrain}
            disabled={retraining}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-blue hover:bg-orange-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{retraining ? 'Retraining...' : 'Controlled Retrain'}</span>
          </button>
          <button
            onClick={fetchDrift}
            disabled={loading}
            className="p-2 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {banner && (
        <div className="p-3 rounded-lg bg-accent-blue/15 border border-accent-blue/30 text-accent-blue text-xs font-semibold">
          {banner}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Observations Monitored</span>
            <Layers className="w-4 h-4 text-accent-blue" />
          </div>
          <div className="text-2xl font-bold font-mono text-orange-600">{status.n_obs ?? 0}</div>
          <div className="text-[11px] text-orange-600/80 mt-1">{status.engine || 'River ADWIN'}</div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Detected Drift Events</span>
            <AlertTriangle className="w-4 h-4 text-accent-amber" />
          </div>
          <div className="text-2xl font-bold font-mono text-accent-amber">{status.n_drift_events ?? 0}</div>
          <div className="text-[11px] text-orange-600/80 mt-1">
            {status.recent_drift ? `Latest obs #${status.recent_drift.n_obs}` : 'No drift detected yet'}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-orange-600/80 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Model Version</span>
            <Cpu className="w-4 h-4 text-accent-emerald" />
          </div>
          <div className="text-2xl font-bold font-mono text-accent-emerald">{status.model_version || 'v1'}</div>
          <div className="text-[11px] text-orange-600/80 mt-1">
            Status: {status.drift_active ? 'DRIFT ALERT ACTIVE' : 'NOMINAL'}
          </div>
        </div>
      </div>

      {/* Live Observation Chart */}
      <div className="glass-panel rounded-xl p-5">
        <div className="mb-4">
          <h2 className="text-sm font-bold text-orange-600 tracking-wide">Live Prediction Probability Stream (ADWIN Telemetry)</h2>
          <p className="text-[11px] text-orange-600/80">Actual rolling prediction scores observed by the drift detector</p>
        </div>

        <div className="h-64">
          {series.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-orange-500/80">
              Score transactions or click &quot;Test ADWIN Drift Detection&quot; to stream observations.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}>
                <XAxis dataKey="obs" stroke="#c2410c" fontSize={11} />
                <YAxis stroke="#c2410c" fontSize={11} domain={[0, 1]} />
                <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', fontSize: '11px' }} />
                <Line type="monotone" dataKey="value" name="Score" stroke="#ea580c" strokeWidth={1.5} dot={false} />
                <Line type="monotone" dataKey="rolling_mean" name="Rolling Mean" stroke="#f59e0b" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Drift Event History */}
      <div className="glass-panel rounded-xl p-5">
        <h2 className="text-sm font-bold text-orange-600 mb-3">Drift Event Audit History</h2>
        {events.length === 0 ? (
          <div className="text-xs text-orange-500/80">No drift events recorded in database yet.</div>
        ) : (
          <div className="space-y-2 text-xs font-mono">
            {events.map((ev: any, idx: number) => (
              <div key={ev.id || idx} className="p-3 rounded-lg bg-white border border-orange-200 flex justify-between items-center">
                <div>
                  <span className="text-accent-amber font-bold mr-2">OBS #{ev.n_obs}</span>
                  <span className="font-sans text-orange-900">{ev.description}</span>
                </div>
                <span className="text-orange-500/80 text-[11px]">{new Date(ev.detected_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Model Versions */}
      {versions.length > 0 && (
        <div className="glass-panel rounded-xl p-5">
          <h2 className="text-sm font-bold text-orange-600 mb-3">Retraining & Model Promotion History</h2>
          <div className="space-y-2 text-xs">
            {versions.map((v: any) => (
              <div key={v.version} className="p-3 rounded-lg bg-white border border-orange-200 flex justify-between">
                <span>
                  <strong className="font-mono text-orange-600 mr-2">{v.version}</strong>
                  <span className="text-orange-600/80">{v.algorithm}</span>
                </span>
                <span className={v.is_active ? 'text-accent-emerald font-bold' : 'text-orange-500/80'}>
                  {v.is_active ? 'PROMOTED / ACTIVE' : 'ARCHIVED'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

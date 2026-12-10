import React, { useState, useEffect } from 'react';
import { RefreshCw, CheckCircle2, RotateCcw } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { api } from '../services/api';

export const ModelPerformancePage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [selectedModel, setSelectedModel] = useState<string>('Hybrid');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const loadMetrics = () => {
    setLoading(true);
    api.getModelMetrics()
      .then((res) => {
        setData(res);
        const names = Object.keys(res.models || {});
        if (names.length > 0 && !names.includes(selectedModel)) {
          setSelectedModel(names.includes('Hybrid') ? 'Hybrid' : names[0]);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  const handleActivate = async (version: string) => {
    try {
      await api.activateModelVersion(version);
      setMsg(`Activated model version ${version}`);
      loadMetrics();
    } catch (err: any) {
      setMsg(`Error: ${err.message || err}`);
    }
  };

  if (loading || !data) {
    return (
      <div className="glass-panel rounded-xl p-12 text-center text-xs text-orange-600/80">
        Loading actual evaluated model metrics from backend...
      </div>
    );
  }

  const modelsObj = data.models || {};
  const modelNames = Object.keys(modelsObj);
  const selectedData = modelsObj[selectedModel] || {};
  const m = selectedData.test || {};
  const curves = selectedData.curves || { pr_curve: [], roc_curve: [] };
  const meta = data.meta || {};
  const imbalance = data.imbalance_comparison || [];
  const versions = data.versions || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Model Evaluation & Benchmarks</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Actual test split metrics from source: <span className="text-orange-900 font-semibold">{meta.source || 'Dataset'}</span>{' '}
            (Train: {meta.n_train?.toLocaleString() || '—'}, Val: {meta.n_val?.toLocaleString() || '—'}, Test: {meta.n_test?.toLocaleString() || '—'})
          </p>
        </div>
        <button
          onClick={loadMetrics}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-accent-blue/15 border border-accent-blue/30 text-accent-blue text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Comparison Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="p-4 border-b border-orange-200 bg-orange-50 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-orange-600">Held-Out Chronological Test Metrics</h2>
            <p className="text-[11px] text-orange-600/80">Thresholds tuned on validation split; no resampling applied to test data</p>
          </div>
          <span className="text-[10px] font-mono px-2 py-1 rounded bg-white border border-orange-200 text-orange-800">
            Test N = {meta.n_test?.toLocaleString() || '—'} (Frauds: {meta.n_fraud_test ?? '—'})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-orange-200 text-orange-600/80 font-sans">
                <th className="py-3 px-4 font-semibold">Model</th>
                <th className="py-3 px-4 font-semibold">Accuracy</th>
                <th className="py-3 px-4 font-semibold">Precision</th>
                <th className="py-3 px-4 font-semibold">Recall</th>
                <th className="py-3 px-4 font-semibold">F1</th>
                <th className="py-3 px-4 font-semibold">PR-AUC</th>
                <th className="py-3 px-4 font-semibold">ROC-AUC</th>
                <th className="py-3 px-4 font-semibold">FPR / FNR</th>
                <th className="py-3 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-orange-100">
              {modelNames.map((name) => {
                const tm = modelsObj[name]?.test || {};
                const isSelected = name === selectedModel;
                return (
                  <tr key={name} className={`hover:bg-orange-50/70 ${isSelected ? 'bg-accent-blue/10' : ''}`}>
                    <td className="py-3 px-4 text-orange-900 font-sans font-medium">{name}</td>
                    <td className="py-3 px-4 text-orange-800">{tm.accuracy?.toFixed(4) ?? '—'}</td>
                    <td className="py-3 px-4 text-orange-900">{tm.precision?.toFixed(4) ?? '—'}</td>
                    <td className="py-3 px-4 text-accent-emerald font-bold">{tm.recall?.toFixed(4) ?? '—'}</td>
                    <td className="py-3 px-4 text-orange-600 font-bold">{tm.f1?.toFixed(4) ?? '—'}</td>
                    <td className="py-3 px-4 text-accent-cyan">{tm.pr_auc?.toFixed(4) ?? '—'}</td>
                    <td className="py-3 px-4 text-orange-800">{tm.roc_auc?.toFixed(4) ?? '—'}</td>
                    <td className="py-3 px-4 text-orange-600/80">
                      {tm.fpr !== undefined ? `${tm.fpr.toFixed(4)} / ${tm.fnr?.toFixed(4)}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-sans">
                      <button
                        onClick={() => setSelectedModel(name)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                          isSelected ? 'bg-accent-blue text-white' : 'bg-white text-orange-600/80 hover:text-orange-600'
                        }`}
                      >
                        Select
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confusion Matrix + PR & ROC Curves */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-panel rounded-xl p-5">
          <h3 className="text-sm font-bold text-orange-600 mb-1">Confusion Matrix — {selectedModel}</h3>
          <p className="text-[11px] text-orange-600/80 mb-4">Cutoff τ = {m.threshold?.toFixed(4) ?? '—'}</p>

          <div className="grid grid-cols-2 gap-3 font-mono">
            <div className="p-4 rounded-xl bg-white border border-emerald-500/30 text-center">
              <div className="text-[10px] font-sans text-orange-600/80">True Negatives</div>
              <div className="text-xl font-bold text-accent-emerald mt-1">{m.tn?.toLocaleString() ?? 0}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-amber-500/30 text-center">
              <div className="text-[10px] font-sans text-orange-600/80">False Positives</div>
              <div className="text-xl font-bold text-accent-amber mt-1">{m.fp ?? 0}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-rose-500/30 text-center">
              <div className="text-[10px] font-sans text-orange-600/80">False Negatives</div>
              <div className="text-xl font-bold text-accent-rose mt-1">{m.fn ?? 0}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-blue-500/30 text-center">
              <div className="text-[10px] font-sans text-orange-600/80">True Positives</div>
              <div className="text-xl font-bold text-accent-blue mt-1">{m.tp ?? 0}</div>
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <h3 className="text-sm font-bold text-orange-600 mb-1">Precision-Recall Curve</h3>
          <p className="text-[11px] text-orange-600/80 mb-3">PR-AUC: {m.pr_auc?.toFixed(4) ?? '—'}</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curves.pr_curve || []}>
                <XAxis dataKey="x" stroke="#c2410c" fontSize={10} domain={[0, 1]} type="number" />
                <YAxis stroke="#c2410c" fontSize={10} domain={[0, 1]} />
                <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', fontSize: '11px' }} />
                <Line type="monotone" dataKey="y" name="Precision" stroke="#ea580c" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <h3 className="text-sm font-bold text-orange-600 mb-1">ROC Curve</h3>
          <p className="text-[11px] text-orange-600/80 mb-3">ROC-AUC: {m.roc_auc?.toFixed(4) ?? '—'}</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curves.roc_curve || []}>
                <XAxis dataKey="x" stroke="#c2410c" fontSize={10} domain={[0, 1]} type="number" />
                <YAxis stroke="#c2410c" font-Size={10} domain={[0, 1]} />
                <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', fontSize: '11px' }} />
                <Line type="monotone" dataKey="y" name="TPR" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Imbalance Strategy Comparison */}
      {imbalance.length > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="p-4 border-b border-orange-200 bg-orange-50">
            <h2 className="text-sm font-bold text-orange-600">Class Imbalance Handling Comparison (In-Fold Training Only)</h2>
            <p className="text-[11px] text-orange-600/80">Evaluated on identical untouched test split with XGBoost base estimator</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-orange-200 text-orange-600/80 font-sans">
                  <th className="py-3 px-4">Strategy</th>
                  <th className="py-3 px-4">Train Rows</th>
                  <th className="py-3 px-4">Precision</th>
                  <th className="py-3 px-4">Recall</th>
                  <th className="py-3 px-4">F1</th>
                  <th className="py-3 px-4">PR-AUC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100">
                {imbalance.map((row: any) => (
                  <tr key={row.strategy} className="hover:bg-orange-50/70">
                    <td className="py-2.5 px-4 font-sans text-orange-900 font-medium">{row.strategy}</td>
                    <td className="py-2.5 px-4 text-orange-600/80">{row.train_samples?.toLocaleString()}</td>
                    <td className="py-2.5 px-4 text-orange-900">{row.precision?.toFixed(4)}</td>
                    <td className="py-2.5 px-4 text-accent-emerald">{row.recall?.toFixed(4)}</td>
                    <td className="py-2.5 px-4 text-orange-600 font-bold">{row.f1?.toFixed(4)}</td>
                    <td className="py-2.5 px-4 text-accent-cyan">{row.pr_auc?.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Model Version History & Rollback */}
      {versions.length > 0 && (
        <div className="glass-panel rounded-xl p-5">
          <h2 className="text-sm font-bold text-orange-600 mb-3">Model Version Registry & Rollback</h2>
          <div className="space-y-2 text-xs">
            {versions.map((v: any) => (
              <div key={v.version} className="flex items-center justify-between p-3 rounded-lg bg-white border border-orange-200">
                <div>
                  <span className="font-mono font-bold text-orange-600 mr-2">{v.version}</span>
                  <span className="text-orange-600/80">{v.algorithm}</span>
                  {v.is_active && (
                    <span className="ml-2 px-2 py-0.5 rounded bg-accent-emerald/20 text-accent-emerald text-[10px] font-semibold">
                      ACTIVE
                    </span>
                  )}
                  <div className="text-[11px] text-orange-500/80 mt-0.5">{v.notes} · Trained rows: {v.training_rows?.toLocaleString()}</div>
                </div>
                {!v.is_active && (
                  <button
                    onClick={() => handleActivate(v.version)}
                    className="flex items-center gap-1.5 px-3 py-1 rounded bg-orange-100 hover:bg-orange-200 text-orange-900 font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rollback / Activate</span>
                  </button>
                )}
                {v.is_active && <CheckCircle2 className="w-4 h-4 text-accent-emerald" />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

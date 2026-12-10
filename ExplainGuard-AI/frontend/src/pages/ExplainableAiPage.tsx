import React, { useState, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  ReferenceLine,
} from 'recharts';
import { api } from '../services/api';
import { Transaction, TransactionExplainResponse } from '../types';

interface ExplainableAiPageProps {
  transactions: Transaction[];
}

export const ExplainableAiPage: React.FC<ExplainableAiPageProps> = ({ transactions }) => {
  const [globalFeatures, setGlobalFeatures] = useState<any[]>([]);
  const [selectedTxnId, setSelectedTxnId] = useState<string>('');
  const [localXai, setLocalXai] = useState<TransactionExplainResponse | null>(null);
  const [loadingGlobal, setLoadingGlobal] = useState(true);
  const [loadingLocal, setLoadingLocal] = useState(false);

  const loadGlobal = () => {
    setLoadingGlobal(true);
    api.getGlobalExplainability()
      .then((res) => setGlobalFeatures(res.features || []))
      .catch((err) => console.error(err))
      .finally(() => setLoadingGlobal(false));
  };

  useEffect(() => {
    loadGlobal();
  }, []);

  useEffect(() => {
    if (!selectedTxnId && transactions.length > 0) {
      const preferred = transactions.find((t) => t.decision === 'BLOCK') || transactions[0];
      setSelectedTxnId(preferred.transaction_id);
    }
  }, [transactions, selectedTxnId]);

  useEffect(() => {
    if (!selectedTxnId) return;
    setLoadingLocal(true);
    api.explainTransaction(selectedTxnId)
      .then(setLocalXai)
      .catch(() => setLocalXai(null))
      .finally(() => setLoadingLocal(false));
  }, [selectedTxnId]);

  const shapBars = (localXai?.shap?.top_features || []).map((f) => ({
    name: f.label,
    val: f.shap,
  }));

  const limeBars = (localXai?.lime?.lime_features || []).map((f) => ({
    name: f.condition,
    val: f.weight,
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Explainable AI (TreeSHAP & LIME)</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Actual computed global Shapley feature importances and per-transaction local attributions
          </p>
        </div>
        <button
          onClick={loadGlobal}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Global TreeSHAP */}
      <div className="glass-panel rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-orange-600 tracking-wide">Global Feature Importance (Mean |SHAP|)</h2>
            <p className="text-[11px] text-orange-600/80">Computed over held-out test set samples by TreeExplainer</p>
          </div>
          <span className="text-[10px] font-mono px-2 py-1 rounded bg-white border border-orange-200 text-accent-blue font-semibold">
            Exact TreeSHAP
          </span>
        </div>

        <div className="h-72">
          {loadingGlobal ? (
            <div className="h-full flex items-center justify-center text-xs text-orange-500/80">Loading global SHAP...</div>
          ) : globalFeatures.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-orange-500/80">
              No global SHAP artifact found — train the pipeline first.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={globalFeatures.slice(0, 12)} layout="vertical" margin={{ left: 170, right: 20 }}>
                <XAxis type="number" stroke="#c2410c" fontSize={11} />
                <YAxis dataKey="label" type="category" stroke="#9a3412" fontSize={11} tickLine={false} width={165} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', borderRadius: '8px', fontSize: '11px' }}
                  formatter={(val: number) => [val.toFixed(5), 'Mean |SHAP|']}
                />
                <Bar dataKey="mean_abs_shap" radius={[0, 4, 4, 0]}>
                  {globalFeatures.slice(0, 12).map((_, index) => (
                    <Cell key={`g-${index}`} fill={index < 3 ? '#f43f5e' : index < 6 ? '#f97316' : '#ea580c'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Individual Transaction Inspector */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-orange-200 pb-4">
          <div>
            <h2 className="text-sm font-bold text-orange-600">Individual Transaction Attribution Comparison</h2>
            <p className="text-[11px] text-orange-600/80">Select any scored transaction from the database</p>
          </div>
          <select
            value={selectedTxnId}
            onChange={(e) => setSelectedTxnId(e.target.value)}
            className="bg-white border border-orange-200 rounded-lg px-3 py-1.5 text-xs font-mono text-orange-600 focus:outline-none focus:border-accent-blue"
          >
            {transactions.map((t) => (
              <option key={t.transaction_id} value={t.transaction_id}>
                {t.transaction_id} — ₹{t.amount.toFixed(0)} ({t.decision})
              </option>
            ))}
          </select>
        </div>

        {loadingLocal ? (
          <div className="py-12 text-center text-xs text-orange-600/80">Computing live TreeSHAP & LIME...</div>
        ) : localXai ? (
          <>
            <div className="flex flex-wrap gap-4 text-xs font-mono bg-orange-50/80 p-3 rounded-lg border border-orange-200">
              <span>Fraud Prob: <strong className="text-orange-600">{(localXai.fraud_probability * 100).toFixed(2)}%</strong></span>
              <span>Anomaly: <strong className="text-accent-cyan">{localXai.anomaly_score.toFixed(4)}</strong></span>
              <span>Decision: <strong className="text-accent-blue">{localXai.decision}</strong></span>
              <span>Reasons: <span className="font-sans text-orange-800">{localXai.reasons.join(' · ')}</span></span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-bold text-orange-900 mb-2">TreeSHAP Contributions</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={shapBars} layout="vertical" margin={{ left: 140, right: 20 }}>
                      <XAxis type="number" stroke="#c2410c" fontSize={10} />
                      <YAxis dataKey="name" type="category" stroke="#9a3412" fontSize={10} width={135} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', fontSize: '11px' }} />
                      <ReferenceLine x={0} stroke="#c2410c" />
                      <Bar dataKey="val">
                        {shapBars.map((e, i) => (
                          <Cell key={i} fill={e.val >= 0 ? '#f43f5e' : '#10b981'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-orange-900 mb-2">LIME Local Surrogate</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={limeBars} layout="vertical" margin={{ left: 165, right: 20 }}>
                      <XAxis type="number" stroke="#c2410c" fontSize={10} />
                      <YAxis dataKey="name" type="category" stroke="#9a3412" fontSize={10} width={160} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', fontSize: '11px' }} />
                      <ReferenceLine x={0} stroke="#c2410c" />
                      <Bar dataKey="val">
                        {limeBars.map((e, i) => (
                          <Cell key={i} fill={e.val >= 0 ? '#f97316' : '#fb923c'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="py-8 text-center text-xs text-orange-500/80">Select a transaction to compute explanations.</div>
        )}
      </div>
    </div>
  );
};

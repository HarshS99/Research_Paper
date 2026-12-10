import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  ArrowLeft,
  FileCheck2,
  FileX,
  AlertTriangle,
  Info,
} from 'lucide-react';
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
import { Transaction, TransactionExplainResponse } from '../types';
import { api } from '../services/api';

interface InvestigationPageProps {
  transactionId: string | null;
  onBack: () => void;
  onRefresh: () => void;
}

export const InvestigationPage: React.FC<InvestigationPageProps> = ({
  transactionId,
  onBack,
  onRefresh,
}) => {
  const [txn, setTxn] = useState<Transaction | null>(null);
  const [xai, setXai] = useState<TransactionExplainResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!transactionId) return;
    setLoading(true);
    setXai(null);
    Promise.all([
      api.getTransaction(transactionId),
      api.explainTransaction(transactionId).catch(() => null),
    ])
      .then(([data, explainData]) => {
        setTxn(data);
        setXai(explainData);
        setReviewNotes(data.review_notes || '');
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [transactionId]);

  const handleReviewAction = async (decision: 'confirmed_fraud' | 'legitimate' | 'escalated') => {
    if (!txn) return;
    setSubmittingReview(true);
    setReviewMessage(null);
    try {
      const updated = await api.reviewTransaction(txn.transaction_id, decision, reviewNotes);
      setTxn(updated);
      setReviewMessage({ type: 'ok', text: `Human review recorded: ${decision.toUpperCase()} by ${updated.reviewed_by}` });
      onRefresh();
    } catch (err: any) {
      setReviewMessage({ type: 'err', text: err.message || 'Review permission denied (Analyst/Admin required)' });
    } finally {
      setSubmittingReview(false);
    }
  };

  if (!transactionId) {
    return (
      <div className="glass-panel rounded-xl p-12 text-center">
        <ShieldAlert className="w-12 h-12 text-accent-blue mx-auto mb-3 opacity-60" />
        <h2 className="text-base font-bold text-orange-600">No Transaction Selected</h2>
        <p className="text-xs text-orange-600/80 mt-1 mb-4">
          Select any transaction from Command Center or Live Monitor to inspect live SHAP & LIME attributions.
        </p>
        <button onClick={onBack} className="px-4 py-2 rounded-lg bg-accent-blue text-white text-xs font-semibold">
          Open Live Monitor
        </button>
      </div>
    );
  }

  if (loading || !txn) {
    return (
      <div className="glass-panel rounded-xl p-12 text-center text-orange-600/80 text-xs">
        Computing real-time TreeSHAP and LIME attributions for {transactionId}...
      </div>
    );
  }

  const shapChart = (xai?.shap?.top_features || []).map((f) => ({
    feature: f.label,
    val: f.shap,
  }));

  const limeChart = (xai?.lime?.lime_features || []).map((f) => ({
    feature: f.condition,
    val: f.weight,
  }));

  const reasons = xai?.reasons || (Array.isArray(txn.explanation) ? txn.explanation : []);
  const prob = txn.fraud_probability ?? 0;
  const isBlocked = txn.decision === 'BLOCK';
  const isReview = txn.decision === 'REVIEW';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="flex items-center gap-2 text-xs font-semibold text-orange-600/80 hover:text-orange-600">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Live Monitor</span>
        </button>
        <div className="flex items-center gap-2 text-xs">
          {txn.is_synthetic && (
            <span className="px-2 py-0.5 rounded bg-accent-violet/20 text-accent-violet font-semibold text-[10px]">
              SYNTHETIC RECORD
            </span>
          )}
          <span className="text-orange-600/80">Case ID:</span>
          <span className="font-mono text-orange-600 font-bold">{txn.transaction_id}</span>
        </div>
      </div>

      {reviewMessage && (
        <div className={`p-3 rounded-lg text-xs font-semibold border ${
          reviewMessage.type === 'ok'
            ? 'bg-accent-emerald/20 border-accent-emerald/40 text-accent-emerald'
            : 'bg-accent-rose/20 border-accent-rose/40 text-accent-rose'
        }`}>
          {reviewMessage.text}
        </div>
      )}

      {/* Classification + Reasons */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-panel rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600/80">Model Prediction</span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider ${
                isBlocked
                  ? 'bg-accent-rose/20 text-accent-rose border border-accent-rose/40'
                  : isReview
                  ? 'bg-accent-amber/20 text-accent-amber border border-accent-amber/40'
                  : 'bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/40'
              }`}>
                {txn.decision || 'APPROVE'} ({txn.risk_level || 'LOW'})
              </span>
            </div>
            <div className="text-3xl font-extrabold font-mono text-orange-600 mb-1">
              ₹{txn.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-orange-600/80">
              Channel: <span className="text-orange-900 font-semibold">{txn.transaction_type}</span> · {new Date(txn.created_at).toLocaleString()}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] bg-orange-50/80 p-3 rounded-lg border border-orange-200 mt-4 font-mono">
            <div>Hour: <span className="text-orange-600">{txn.transaction_hour}:00</span></div>
            <div>Vel (1h/24h): <span className="text-orange-600">{txn.velocity_1h}/{txn.velocity_24h}</span></div>
            <div>Dist: <span className="text-orange-600">{txn.distance_from_home_km.toFixed(1)} km</span></div>
            <div>Ratio: <span className="text-orange-600">{txn.amount_ratio.toFixed(2)}x</span></div>
            <div>Intl: <span className="text-orange-600">{txn.is_international ? 'Yes' : 'No'}</span></div>
            <div>Device Mismatch: <span className="text-orange-600">{txn.device_mismatch ? 'Yes' : 'No'}</span></div>
          </div>

          <div className="space-y-3 pt-4 border-t border-orange-200 mt-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-orange-600/80">Fraud Probability (XGBoost):</span>
                <span className="font-mono font-bold text-orange-600">{(prob * 100).toFixed(2)}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-orange-100 overflow-hidden">
                <div
                  className={`h-full ${prob > 0.7 ? 'bg-accent-rose' : prob > 0.4 ? 'bg-accent-amber' : 'bg-accent-emerald'}`}
                  style={{ width: `${Math.min(prob * 100, 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-orange-600/80">Isolation Forest Anomaly:</span>
                <span className="font-mono font-bold text-accent-cyan">
                  {txn.anomaly_score !== null ? txn.anomaly_score.toFixed(4) : '0.0000'}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-orange-100 overflow-hidden">
                <div
                  className="h-full bg-accent-cyan"
                  style={{ width: `${Math.min((txn.anomaly_score ?? 0) * 100, 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 glass-panel rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-orange-600 flex items-center gap-2 mb-1">
              <Info className="w-4 h-4 text-accent-blue" />
              <span>Actual TreeSHAP Attribution Reasons</span>
            </h2>
            <p className="text-[11px] text-orange-600/80 mb-3">
              Computed directly from model Shapley values for this transaction
            </p>

            <div className="space-y-2">
              {reasons.length === 0 ? (
                <div className="text-xs text-orange-500/80">No explanation strings recorded.</div>
              ) : (
                reasons.map((reason, i) => (
                  <div key={i} className="flex items-start gap-2.5 p-2.5 rounded-lg bg-orange-50/80 border border-orange-200 text-xs">
                    <span className="w-4 h-4 rounded-full bg-accent-blue/20 text-accent-blue flex items-center justify-center font-bold text-[10px] mt-0.5">
                      {i + 1}
                    </span>
                    <span className="text-orange-900">{reason}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="text-[11px] text-orange-600/80 pt-3 border-t border-orange-200 mt-4 flex items-center justify-between">
            <span>Model: <span className="font-mono text-orange-900">{txn.model_version || 'v1'}</span></span>
            <span>Human Review: <span className="font-mono text-orange-600">{txn.review_decision ? txn.review_decision.toUpperCase() : 'UNREVIEWED'}</span></span>
            <span>Latency: <span className="font-mono text-accent-emerald">{txn.inference_ms ? `${txn.inference_ms.toFixed(2)} ms` : '—'}</span></span>
          </div>
        </div>
      </div>

      {/* Live TreeSHAP & LIME Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-orange-600 tracking-wide">TreeSHAP Local Feature Attributions</h2>
            <p className="text-[11px] text-orange-600/80">Red pushes risk up (+); Green lowers risk (-)</p>
          </div>
          <div className="h-64">
            {shapChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-orange-500/80">No SHAP values returned</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shapChart} layout="vertical" margin={{ left: 135, right: 20 }}>
                  <XAxis type="number" stroke="#c2410c" fontSize={11} />
                  <YAxis dataKey="feature" type="category" stroke="#9a3412" fontSize={10} tickLine={false} width={130} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', borderRadius: '8px', fontSize: '11px' }}
                    formatter={(val: number) => [`${val > 0 ? '+' : ''}${val.toFixed(4)}`, 'SHAP']}
                  />
                  <ReferenceLine x={0} stroke="#c2410c" />
                  <Bar dataKey="val">
                    {shapChart.map((entry, index) => (
                      <Cell key={`shap-${index}`} fill={entry.val >= 0 ? '#f43f5e' : '#10b981'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-orange-600 tracking-wide">LIME Local Surrogate Explanation</h2>
            <p className="text-[11px] text-orange-600/80">Independent local linear perturbation weights</p>
          </div>
          <div className="h-64">
            {limeChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-orange-500/80">
                {xai?.lime?.error || 'LIME background sample not loaded'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={limeChart} layout="vertical" margin={{ left: 165, right: 20 }}>
                  <XAxis type="number" stroke="#c2410c" fontSize={11} />
                  <YAxis dataKey="feature" type="category" stroke="#9a3412" fontSize={10} tickLine={false} width={160} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#ffffff', borderColor: '#fdba74', borderRadius: '8px', fontSize: '11px' }}
                    formatter={(val: number) => [`${val > 0 ? '+' : ''}${val.toFixed(4)}`, 'LIME Weight']}
                  />
                  <ReferenceLine x={0} stroke="#c2410c" />
                  <Bar dataKey="val">
                    {limeChart.map((entry, index) => (
                      <Cell key={`lime-${index}`} fill={entry.val >= 0 ? '#f97316' : '#fb923c'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Analyst Override */}
      <div className="glass-panel rounded-xl p-5">
        <h2 className="text-sm font-bold text-orange-600 mb-1">Human-in-the-Loop Analyst Decision</h2>
        <p className="text-[11px] text-orange-600/80 mb-4">
          Human review label is recorded separately from the model&apos;s original prediction ({txn.decision}) and logged in AuditLogs
        </p>

        <div className="space-y-3">
          <textarea
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            placeholder="Investigation findings, cardholder callback notes, dispute resolution..."
            className="w-full bg-white border border-orange-200 rounded-lg p-3 text-xs text-orange-600 placeholder-orange-300 focus:outline-none focus:border-accent-blue"
            rows={3}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="text-xs text-orange-600/80">
              Human Review Status:{' '}
              <span className="text-orange-600 font-mono font-semibold">
                {txn.review_decision ? txn.review_decision.toUpperCase() : 'PENDING'}
              </span>
              {txn.reviewed_by && <span className="ml-2 text-orange-500/80">by {txn.reviewed_by}</span>}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleReviewAction('legitimate')}
                disabled={submittingReview}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-700 text-xs font-semibold transition-all disabled:opacity-50"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Mark Legitimate</span>
              </button>

              <button
                onClick={() => handleReviewAction('escalated')}
                disabled={submittingReview}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-700 text-xs font-semibold transition-all disabled:opacity-50"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Escalate Investigation</span>
              </button>

              <button
                onClick={() => handleReviewAction('confirmed_fraud')}
                disabled={submittingReview}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-700 text-xs font-semibold transition-all disabled:opacity-50"
              >
                <FileX className="w-3.5 h-3.5" />
                <span>Confirm Fraud</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { PlayCircle, Terminal } from 'lucide-react';
import { api } from '../services/api';

interface SimulatorPageProps {
  onSimulated?: () => void;
}

export const SimulatorPage: React.FC<SimulatorPageProps> = ({ onSimulated }) => {
  const [running, setRunning] = useState(false);
  const [simResults, setSimResults] = useState<any[]>([]);

  const attackScenarios = [
    {
      id: 'velocity',
      name: 'High-Velocity Card Bot Flood (Synthetic)',
      desc: '18 rapid authorization attempts within 1 hour with device mismatch and failed retries',
      data: {
        amount: 3200,
        transaction_type: 'ONLINE',
        transaction_hour: 3,
        velocity_1h: 18,
        velocity_24h: 34,
        amount_ratio: 4.2,
        failed_attempts_24h: 4,
        is_international: true,
        device_mismatch: true,
        is_synthetic: true,
      },
    },
    {
      id: 'high_amount',
      name: 'Large Account Takeover Transfer (Synthetic)',
      desc: '₹42,500 transfer at 20x historical spending ratio from an unrecognized merchant',
      data: {
        amount: 42500,
        transaction_type: 'TRANSFER',
        transaction_hour: 14,
        velocity_1h: 2,
        velocity_24h: 3,
        amount_ratio: 20.0,
        distance_from_home_km: 1200,
        is_new_merchant: true,
        is_synthetic: true,
      },
    },
    {
      id: 'midnight_geo',
      name: 'Cross-Border Midnight ATM Swipe (Synthetic)',
      desc: 'Foreign ATM withdrawal 4,200 km from billing address at 03:00 AM',
      data: {
        amount: 15000,
        transaction_type: 'ATM',
        transaction_hour: 3,
        is_international: true,
        is_high_risk_country: true,
        distance_from_home_km: 4200,
        velocity_1h: 3,
        is_synthetic: true,
      },
    },
    {
      id: 'clean_legit',
      name: 'Normal Cardholder Grocery Purchase (Synthetic)',
      desc: 'Routine evening POS purchase within 5 km of home at normal spending ratio',
      data: {
        amount: 650,
        transaction_type: 'POS',
        transaction_hour: 18,
        velocity_1h: 1,
        velocity_24h: 2,
        amount_ratio: 1.05,
        distance_from_home_km: 4.2,
        is_international: false,
        device_mismatch: false,
        is_synthetic: true,
      },
    },
  ];

  const handleRunScenario = async (scenario: any) => {
    setRunning(true);
    try {
      const res = await api.analyzeTransaction(scenario.data);
      setSimResults((prev) => [
        {
          scenario: scenario.name,
          ...res,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      onSimulated?.();
    } catch (err: any) {
      alert(`Simulation error: ${err.message || err}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-orange-600 tracking-wide">Synthetic Transaction & Attack Simulator</h1>
        <p className="text-xs text-orange-600/80 mt-0.5">
          All scenarios here generate clearly labeled SYNTHETIC transactions scored live by the trained ML ensemble
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {attackScenarios.map((sc) => (
          <div key={sc.id} className="glass-panel rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-orange-600">{sc.name}</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-orange-200 text-orange-600/80">
                  {sc.data.transaction_type}
                </span>
              </div>
              <p className="text-xs text-orange-600/80 mb-4">{sc.desc}</p>
            </div>

            <button
              onClick={() => handleRunScenario(sc)}
              disabled={running}
              className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-orange-100 hover:bg-orange-200 border border-orange-300 text-orange-900 text-xs font-semibold transition-all disabled:opacity-50"
            >
              <PlayCircle className="w-4 h-4 text-accent-blue" />
              <span>Send to Prediction API</span>
            </button>
          </div>
        ))}
      </div>

      <div className="glass-panel rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-accent-cyan" />
            <h2 className="text-sm font-bold text-orange-600">Live Model Prediction Responses</h2>
          </div>
          {simResults.length > 0 && (
            <button onClick={() => setSimResults([])} className="text-xs text-orange-600/80 hover:text-orange-600">
              Clear Logs
            </button>
          )}
        </div>

        {simResults.length === 0 ? (
          <div className="py-12 text-center text-orange-500/80 text-xs">
            No simulation vectors sent yet. Trigger any scenario above to inspect model scores & SHAP reasons.
          </div>
        ) : (
          <div className="space-y-3 font-mono text-xs">
            {simResults.map((r, i) => {
              const isBlocked = r.decision === 'BLOCK';
              const isReview = r.decision === 'REVIEW';
              return (
                <div key={i} className="p-4 rounded-xl bg-white border border-orange-200 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-orange-600 font-sans">{r.scenario}</span>
                        <span className="text-orange-500/80 text-[11px]">[{r.timestamp}]</span>
                      </div>
                      <div className="text-orange-600/80 text-[11px] font-sans">
                        Txn: <span className="text-orange-900 font-mono">{r.transaction_id}</span> · Latency:{' '}
                        <span className="text-accent-emerald font-mono">{r.inference_ms} ms</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-orange-600/80 text-[10px]">Prob / Anomaly</div>
                        <div className="font-bold">
                          <span className={r.fraud_probability > 0.7 ? 'text-accent-rose' : 'text-accent-emerald'}>
                            {(r.fraud_probability * 100).toFixed(1)}%
                          </span>
                          <span className="text-orange-500/80"> / </span>
                          <span className="text-accent-cyan">{r.anomaly_score.toFixed(3)}</span>
                        </div>
                      </div>

                      <span className={`px-3 py-1 rounded text-xs font-bold tracking-wider ${
                        isBlocked
                          ? 'bg-accent-rose/20 text-accent-rose border border-accent-rose/40'
                          : isReview
                          ? 'bg-accent-amber/20 text-accent-amber border border-accent-amber/40'
                          : 'bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/40'
                      }`}>
                        {r.decision}
                      </span>
                    </div>
                  </div>
                  {Array.isArray(r.explanation) && r.explanation.length > 0 && (
                    <div className="text-[11px] font-sans text-orange-800 border-t border-orange-200 pt-2">
                      Reasons: {r.explanation.join(' · ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

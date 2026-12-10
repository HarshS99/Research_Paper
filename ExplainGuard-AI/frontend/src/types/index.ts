export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type Decision = 'APPROVE' | 'REVIEW' | 'BLOCK';

export interface Transaction {
  id: number;
  transaction_id: string;
  amount: number;
  transaction_type: string;
  merchant?: string | null;
  merchant_category?: string | null;
  transaction_hour: number;
  day_of_week: number;
  is_weekend: boolean;
  is_international: boolean;
  is_new_merchant: boolean;
  device_mismatch: boolean;
  is_high_risk_country: boolean;
  velocity_1h: number;
  velocity_24h: number;
  amount_ratio: number;
  distance_from_home_km: number;
  card_age_days: number;
  failed_attempts_24h: number;
  fraud_probability: number | null;
  anomaly_score: number | null;
  risk_level: RiskLevel | null;
  decision: Decision | null;
  model_version: string | null;
  explanation?: string[] | null;
  shap_values?: Record<string, number> | null;
  inference_ms: number | null;
  is_synthetic: boolean;
  true_label: number | null;
  reviewed_by?: string | null;
  review_decision: string | null;
  review_notes?: string | null;
  created_at: string;
}

export interface ShapFeature {
  feature: string;
  label: string;
  shap: number;
  direction: 'risk_increase' | 'risk_decrease';
}

export interface LimeFeature {
  condition: string;
  weight: number;
  direction: 'risk_increase' | 'risk_decrease';
}

export interface TransactionExplainResponse {
  transaction_id: string;
  fraud_probability: number;
  anomaly_score: number;
  hybrid_score: number;
  decision: Decision;
  risk_level: RiskLevel;
  reasons: string[];
  shap: {
    shap_values: Record<string, number>;
    top_features: ShapFeature[];
    expected_value: number;
  };
  lime: {
    lime_features: LimeFeature[];
    error?: string;
  };
}

export interface PredictionResult {
  transaction_id: string;
  fraud_probability: number;
  anomaly_score: number;
  hybrid_score: number;
  risk_level: RiskLevel;
  decision: Decision;
  model_version: string;
  threshold: number;
  inference_ms: number;
  explanation: string[];
  shap_top: ShapFeature[];
  db_id?: number;
}

export interface DashboardStats {
  total_transactions: number;
  total_fraud: number;
  total_legitimate: number;
  total_review: number;
  fraud_rate: number;
  avg_inference_ms: number;
  model_version: string;
  drift_status: {
    n_obs: number;
    n_drift_events: number;
    drift_active?: boolean;
    engine?: string;
    recent_drift: any;
    model_version: string;
  };
  volume_series: Array<{ time: string; total: number; fraud: number; review: number }>;
  risk_distribution: Array<{ name: string; value: number; color: string }>;
}

export interface ModelMetrics {
  accuracy?: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc: number;
  pr_auc: number;
  fpr?: number;
  fnr?: number;
  threshold: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export interface UserInfo {
  id: number;
  email: string;
  full_name: string;
  role: 'admin' | 'analyst' | 'viewer';
}

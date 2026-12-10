import { DashboardStats, PredictionResult, Transaction, TransactionExplainResponse, UserInfo } from '../types';

const API_BASE = 'http://localhost:8000/api/v1';

class ApiService {
  private token: string | null = null;
  private loginPromise: Promise<any> | null = null;

  constructor() {
    this.token = localStorage.getItem('explainguard_token');
  }

  setToken(token: string) {
    this.token = token;
    localStorage.setItem('explainguard_token', token);
  }

  logout() {
    this.token = null;
    localStorage.removeItem('explainguard_token');
  }

  private async ensureAuth() {
    if (this.token) return;
    if (!this.loginPromise) {
      this.loginPromise = this.login('admin@explainGuard.ai', 'admin1234').finally(() => {
        this.loginPromise = null;
      });
    }
    await this.loginPromise;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}, isFormData = false): Promise<T> {
    await this.ensureAuth();
    const headers: Record<string, string> = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    if (response.status === 401) {
      this.token = null;
      localStorage.removeItem('explainguard_token');
      await this.ensureAuth();
      const retryHeaders: Record<string, string> = {
        ...headers,
        Authorization: `Bearer ${this.token}`,
      };
      const retryRes = await fetch(`${API_BASE}${endpoint}`, { ...options, headers: retryHeaders });
      if (!retryRes.ok) {
        const err = await retryRes.json().catch(() => ({ detail: 'Authentication failed' }));
        throw new Error(err.detail || 'Authentication failed');
      }
      return retryRes.json();
    }

    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Network request failed' }));
      throw new Error(err.detail || 'Request failed');
    }

    return response.json();
  }

  async login(email = 'admin@explainGuard.ai', password = 'admin1234') {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) {
      const data = await res.json();
      this.setToken(data.access_token);
      return data;
    }
    const err = await res.json().catch(() => ({ detail: 'Authentication failed' }));
    throw new Error(err.detail || 'Authentication failed');
  }

  async getMe(): Promise<UserInfo> {
    return this.request<UserInfo>('/auth/me');
  }

  async getDashboardStats(): Promise<DashboardStats> {
    return this.request<DashboardStats>('/dashboard/stats');
  }

  async getTransactions(
    page = 1,
    pageSize = 50,
    risk?: string,
    decision?: string,
    search?: string,
    sortBy = 'created_at',
    sortDir = 'desc'
  ): Promise<Transaction[]> {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
      sort_by: sortBy,
      sort_dir: sortDir,
    });
    if (risk && risk !== 'ALL') params.set('risk_level', risk);
    if (decision && decision !== 'ALL') params.set('decision', decision);
    if (search) params.set('search', search);
    return this.request<Transaction[]>(`/transactions/?${params.toString()}`);
  }

  async getTransaction(id: string): Promise<Transaction> {
    return this.request<Transaction>(`/transactions/${id}`);
  }

  async explainTransaction(id: string): Promise<TransactionExplainResponse> {
    return this.request<TransactionExplainResponse>(`/transactions/${id}/explain`);
  }

  async reviewTransaction(id: string, decision: string, notes?: string): Promise<Transaction> {
    return this.request<Transaction>(`/transactions/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ review_decision: decision, review_notes: notes }),
    });
  }

  async analyzeTransaction(data: any): Promise<PredictionResult> {
    return this.request<PredictionResult>('/transactions/analyze', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async analyzeBatch(txns: any[]): Promise<PredictionResult[]> {
    return this.request<PredictionResult[]>('/transactions/analyze/batch', {
      method: 'POST',
      body: JSON.stringify(txns),
    });
  }

  async getModelMetrics(): Promise<any> {
    return this.request<any>('/dashboard/model-metrics');
  }

  async getGlobalExplainability(): Promise<{ features: any[] }> {
    return this.request<{ features: any[] }>('/dashboard/explainability/global');
  }

  async getDriftStatus(): Promise<any> {
    return this.request<any>('/dashboard/drift');
  }

  async simulateDrift(): Promise<any> {
    return this.request<any>('/dashboard/drift/simulate', { method: 'POST' });
  }

  async triggerTraining(nSynthetic = 40000): Promise<any> {
    return this.request<any>('/dashboard/train', {
      method: 'POST',
      body: JSON.stringify({ n_synthetic: nSynthetic }),
    });
  }

  async activateModelVersion(version: string): Promise<any> {
    return this.request<any>(`/dashboard/models/${version}/activate`, { method: 'POST' });
  }

  async uploadDataset(file: File): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);
    return this.request<any>('/dashboard/datasets/upload', {
      method: 'POST',
      body: formData,
    }, true);
  }

  async previewDataset(): Promise<any> {
    return this.request<any>('/dashboard/datasets/preview');
  }

  async getSettings(): Promise<any> {
    return this.request<any>('/dashboard/settings');
  }

  async updateSettings(data: { risk_threshold_high?: number; risk_threshold_review?: number; rate_limit_per_minute?: number }): Promise<any> {
    return this.request<any>('/dashboard/settings', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async getAuditLogs(): Promise<any[]> {
    return this.request<any[]>('/dashboard/audit-logs');
  }

  async getSimulatedTransactions(n = 5): Promise<any[]> {
    return this.request<any[]>(`/dashboard/simulation/transactions?n=${n}`);
  }
}

export const api = new ApiService();

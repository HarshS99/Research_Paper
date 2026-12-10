import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardPage } from './pages/DashboardPage';
import { LiveMonitorPage } from './pages/LiveMonitorPage';
import { InvestigationPage } from './pages/InvestigationPage';
import { ModelPerformancePage } from './pages/ModelPerformancePage';
import { ExplainableAiPage } from './pages/ExplainableAiPage';
import { DriftMonitoringPage } from './pages/DriftMonitoringPage';
import { DatasetManagementPage } from './pages/DatasetManagementPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { SettingsPage } from './pages/SettingsPage';
import { DashboardStats, Transaction, UserInfo } from './types';
import { api } from './services/api';

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<string>('dashboard');
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const refreshAll = useCallback(() => {
    api.getDashboardStats().then(setStats).catch(() => {});
    api.getTransactions(1, 60).then(setTransactions).catch(() => {});
    api.getMe().then(setUser).catch(() => {});
  }, []);

  useEffect(() => {
    refreshAll();
    const interval = setInterval(refreshAll, 15000);
    return () => clearInterval(interval);
  }, [refreshAll]);

  // Real-time WebSocket stream
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const connect = () => {
      try {
        ws = new WebSocket('ws://localhost:8000/ws/live-feed');
        ws.onopen = () => {
          setWsConnected(true);
          pingTimer = window.setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) ws.send('ping');
          }, 20000);
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'transaction_scored') {
              refreshAll();
            }
          } catch {}
        };
        ws.onclose = () => {
          setWsConnected(false);
          if (pingTimer) clearInterval(pingTimer);
          reconnectTimer = window.setTimeout(connect, 5000);
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {}
    };

    connect();
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      ws?.close();
    };
  }, [refreshAll]);

  const handleSelectTxn = (id: string) => {
    setSelectedTxnId(id);
    setActivePage('investigation');
  };

  const handleQuickSimulate = async () => {
    setSimulating(true);
    try {
      const mockTxns = await api.getSimulatedTransactions(5);
      await api.analyzeBatch(mockTxns);
      refreshAll();
    } catch (err) {
      console.error(err);
    } finally {
      setSimulating(false);
    }
  };

  const handleSwitchRole = async (role: 'admin' | 'analyst' | 'viewer') => {
    const creds = {
      admin: ['admin@explainGuard.ai', 'admin1234'],
      analyst: ['analyst@explainGuard.ai', 'analyst1234'],
      viewer: ['viewer@explainGuard.ai', 'viewer1234'],
    }[role];
    try {
      await api.login(creds[0], creds[1]);
      refreshAll();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="flex h-screen bg-white text-orange-950 overflow-hidden font-['Plus_Jakarta_Sans',sans-serif]">
      <Sidebar activePage={activePage} setActivePage={setActivePage} />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header
          stats={stats}
          user={user}
          wsConnected={wsConnected}
          onQuickSimulate={handleQuickSimulate}
          simulating={simulating}
          onSwitchRole={handleSwitchRole}
        />

        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-7xl mx-auto">
            {activePage === 'dashboard' && (
              <DashboardPage
                stats={stats}
                recentTxns={transactions}
                onSelectTxn={handleSelectTxn}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'live-monitor' && (
              <LiveMonitorPage
                transactions={transactions}
                onSelectTxn={handleSelectTxn}
                onRefresh={refreshAll}
                onManualAnalyze={(data) => api.analyzeTransaction(data)}
              />
            )}

            {activePage === 'investigation' && (
              <InvestigationPage
                transactionId={selectedTxnId}
                onBack={() => setActivePage('live-monitor')}
                onRefresh={refreshAll}
              />
            )}

            {activePage === 'model-performance' && <ModelPerformancePage />}

            {activePage === 'explainability' && <ExplainableAiPage transactions={transactions} />}

            {activePage === 'drift' && <DriftMonitoringPage />}

            {activePage === 'simulator' && <SimulatorPage onSimulated={refreshAll} />}

            {activePage === 'datasets' && <DatasetManagementPage />}

            {activePage === 'settings' && <SettingsPage user={user} onAuthChanged={refreshAll} />}
          </div>
        </main>
      </div>
    </div>
  );
};

export default App;

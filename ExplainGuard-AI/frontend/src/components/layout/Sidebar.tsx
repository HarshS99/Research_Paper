import React from 'react';
import {
  LayoutDashboard,
  Activity,
  SearchCheck,
  Cpu,
  Eye,
  GitBranch,
  Database,
  Sliders,
  PlayCircle,
  ShieldAlert,
} from 'lucide-react';

interface SidebarProps {
  activePage: string;
  setActivePage: (page: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activePage, setActivePage }) => {
  const navItems = [
    { id: 'dashboard', label: 'Command Center', icon: LayoutDashboard },
    { id: 'live-monitor', label: 'Live Monitor', icon: Activity, badge: 'WS' },
    { id: 'investigation', label: 'Investigation', icon: SearchCheck },
    { id: 'model-performance', label: 'Model Benchmarks', icon: Cpu },
    { id: 'explainability', label: 'Explainable AI', icon: Eye },
    { id: 'drift', label: 'Drift Monitoring', icon: GitBranch },
    { id: 'simulator', label: 'Attack Simulator', icon: PlayCircle },
    { id: 'datasets', label: 'Dataset & Retrain', icon: Database },
    { id: 'settings', label: 'Settings & RBAC', icon: Sliders },
  ];

  return (
    <aside className="w-64 bg-white border-r border-orange-200 flex flex-col justify-between select-none shrink-0">
      <div>
        <div className="h-16 flex items-center px-6 gap-3 border-b border-orange-200">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-tr from-accent-blue to-accent-violet flex items-center justify-center glow-blue">
            <ShieldAlert className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-extrabold text-sm tracking-wider text-orange-600">
              EXPLAINGUARD<span className="text-accent-blue">.AI</span>
            </div>
            <div className="text-[10px] text-orange-600/80 tracking-wider">FRAUD DEFENSE SOC</div>
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="px-3 py-2 text-[10px] font-semibold text-orange-600/80 uppercase tracking-wider">
            Surveillance & Governance
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-accent-blue/15 text-accent-blue border border-accent-blue/30 shadow-sm'
                    : 'text-orange-800 hover:text-orange-600 hover:bg-orange-100/70'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-accent-blue' : 'text-orange-600/80'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/40">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4 border-t border-orange-200 bg-orange-50/50">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="w-2 h-2 rounded-full bg-accent-emerald animate-ping" />
          <span className="text-[11px] font-medium text-orange-800">Hybrid Scorer Active</span>
        </div>
        <div className="text-[10px] text-orange-600/80">
          XGBoost + SMOTE-ENN + IF + SHAP<br />
          River ADWIN Concept Drift Engine
        </div>
      </div>
    </aside>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { Play, CheckCircle2, AlertCircle, Upload, RefreshCw } from 'lucide-react';
import { api } from '../services/api';

export const DatasetManagementPage: React.FC = () => {
  const [preview, setPreview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [training, setTraining] = useState(false);
  const [trainStatus, setTrainStatus] = useState<any>(null);
  const [nRows, setNRows] = useState(40000);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadPreview = () => {
    setLoading(true);
    api.previewDataset()
      .then(setPreview)
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPreview();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setTrainStatus(null);
    try {
      const report = await api.uploadDataset(file);
      setPreview(report);
    } catch (err: any) {
      alert(`CSV upload failed: ${err.message || err}`);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleStartTraining = async () => {
    setTraining(true);
    setTrainStatus(null);
    try {
      const res = await api.triggerTraining(nRows);
      setTrainStatus({ success: true, data: res });
      loadPreview();
    } catch (err: any) {
      setTrainStatus({ success: false, error: err.message || err });
    } finally {
      setTraining(false);
    }
  };

  const cols: string[] = preview?.columns || [];
  const previewRows: any[] = preview?.preview || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-orange-600 tracking-wide">Dataset Ingestion, Schema Validation & Training</h1>
          <p className="text-xs text-orange-600/80 mt-0.5">
            Upload ULB Credit Card, PaySim, or custom fraud CSVs — adapts columns and validates missing/duplicate records
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept=".csv" onChange={handleUpload} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-violet hover:bg-orange-600 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Validating CSV...' : 'Upload CSV Dataset'}</span>
          </button>
          <button
            onClick={loadPreview}
            className="p-2 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Actual Dataset Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-4">
          <div className="text-[10px] uppercase font-bold text-orange-600/80 tracking-wider">Rows & Columns</div>
          <div className="text-2xl font-bold font-mono text-orange-600 mt-1">
            {preview ? preview.n_rows.toLocaleString() : '—'}
          </div>
          <div className="text-[11px] text-orange-600/80 mt-1">
            {preview ? `${preview.n_columns} cols · ${preview.schema_detected}` : 'Loading...'}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="text-[10px] uppercase font-bold text-orange-600/80 tracking-wider">Class Distribution</div>
          <div className="text-2xl font-bold font-mono text-accent-rose mt-1">
            {preview ? preview.n_fraud.toLocaleString() : '—'}
          </div>
          <div className="text-[11px] text-orange-600/80 mt-1">
            {preview ? `${(preview.fraud_rate * 100).toFixed(3)}% fraud (${preview.n_legitimate.toLocaleString()} legit)` : '—'}
          </div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="text-[10px] uppercase font-bold text-orange-600/80 tracking-wider">Data Quality Checks</div>
          <div className="text-2xl font-bold font-mono text-accent-blue mt-1">
            {preview ? `${preview.total_missing} / ${preview.duplicate_rows}` : '—'}
          </div>
          <div className="text-[11px] text-orange-600/80 mt-1">Missing cells / Duplicate rows</div>
        </div>

        <div className="glass-panel rounded-xl p-4">
          <div className="text-[10px] uppercase font-bold text-orange-600/80 tracking-wider">Schema Validation</div>
          <div className={`text-2xl font-bold font-mono mt-1 ${preview?.is_valid ? 'text-accent-emerald' : 'text-accent-amber'}`}>
            {preview ? (preview.is_valid ? 'VALID' : 'CHECK') : '—'}
          </div>
          <div className="text-[11px] text-orange-600/80 mt-1">Chronological 70/10/20 leakage guard</div>
        </div>
      </div>

      {/* Training Trigger */}
      <div className="glass-panel rounded-xl p-5">
        <h2 className="text-sm font-bold text-orange-600 mb-1">Train Models on Active Dataset</h2>
        <p className="text-[11px] text-orange-600/80 mb-4">
          Executes chronological splitting, fits StandardScaler on training fold only, applies SMOTE-ENN inside training, trains Isolation Forest + XGBoost + LightGBM + Random Forest + Logistic Regression, and computes TreeSHAP.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-orange-800 font-semibold">Synthetic Fallback Size:</span>
            <input
              type="number"
              value={nRows}
              onChange={(e) => setNRows(parseInt(e.target.value, 10) || 40000)}
              className="bg-white border border-orange-200 rounded px-3 py-1.5 font-mono text-orange-600 text-xs w-28"
            />
          </div>

          <button
            onClick={handleStartTraining}
            disabled={training}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-blue hover:bg-orange-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
          >
            <Play className={`w-3.5 h-3.5 ${training ? 'animate-spin' : ''}`} />
            <span>{training ? 'Training Pipeline Running...' : 'Run Training & Evaluation Pipeline'}</span>
          </button>
        </div>

        {trainStatus && (
          <div className="mt-4 p-4 rounded-xl bg-white border border-orange-200">
            {trainStatus.success ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2 text-accent-emerald font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Training Complete — Version {trainStatus.data.model_version} (Promoted: {String(trainStatus.data.promoted)})
                  </span>
                </div>
                <pre className="font-mono text-orange-800 bg-white/95 p-3 rounded-lg overflow-x-auto text-[11px]">
                  {JSON.stringify(trainStatus.data.metrics, null, 2)}
                </pre>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-accent-rose text-xs font-semibold">
                <AlertCircle className="w-4 h-4" />
                <span>Error: {trainStatus.error}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dataset Preview Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="p-4 border-b border-orange-200 bg-orange-50">
          <h2 className="text-sm font-bold text-orange-600">Dataset Preview (First 10 Rows)</h2>
          <p className="text-[11px] text-orange-600/80">File: {preview?.file_path || '—'}</p>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-orange-600/80">Loading dataset preview...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] font-mono">
              <thead>
                <tr className="border-b border-orange-200 text-orange-600/80">
                  {cols.slice(0, 10).map((c) => (
                    <th key={c} className="py-2.5 px-3 font-semibold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100">
                {previewRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-orange-50/70">
                    {cols.slice(0, 10).map((c) => (
                      <td key={c} className="py-2 px-3 text-orange-800">{String(row[c])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

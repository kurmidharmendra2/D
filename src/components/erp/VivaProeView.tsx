import React, { useCallback, useEffect, useState } from 'react';
import { FlaskConical, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { VIVA_SUBMODULES } from '../../config/vivaProeReference.config';
import type { ModuleKey } from '../../types/erp';
import type { VivaSubmoduleKey } from '../../types/vivaProe';
import { BTN_SECONDARY_CLS, CARD_CLS, vivaRequest, type VivaBootstrapPayload } from './viva/vivaApi';
import {
  VivaAccessioningPanel,
  VivaAssayMasterPanel,
  VivaCategoryWorkspacePanel,
  VivaDashboardPanel,
  VivaSampleRegistrationPanel,
  VivaTestRequestsPanel,
} from './viva/VivaPanelsPart1';
import {
  VivaAnalyzersPanel,
  VivaCalibrationPanel,
  VivaQcPanel,
  VivaQueuePanel,
  VivaReagentsPanel,
} from './viva/VivaPanelsPart2';
import {
  VivaAuditPanel,
  VivaConfigIntegrationPanel,
  VivaMaintenancePanel,
  VivaReportsPanel,
  VivaResultsPanel,
  VivaReviewApprovalPanel,
} from './viva/VivaPanelsPart3';

interface VivaProeViewProps {
  onNavigateModule?: (key: ModuleKey) => void;
}

export const VivaProeView: React.FC<VivaProeViewProps> = ({ onNavigateModule }) => {
  const { authToken, activeOrgId, can, isSuperSuperAdmin } = useErp();
  const [activeTab, setActiveTab] = useState<VivaSubmoduleKey>('dashboard');
  const [data, setData] = useState<VivaBootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);

  const canAdd = isSuperSuperAdmin || can('viva_proe', 'add') || can('qm', 'add');
  const canEdit = isSuperSuperAdmin || can('viva_proe', 'edit') || can('qm', 'edit');
  const canApprove = isSuperSuperAdmin || can('viva_proe', 'approve') || can('qm', 'approve');

  const notify = useCallback((msg: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setBanner({ msg, tone });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.msg === msg ? null : prev));
    }, 6000);
  }, []);

  const loadData = useCallback(async () => {
    if (!authToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = await vivaRequest<VivaBootstrapPayload>(
        `/api/viva/bootstrap?orgId=${encodeURIComponent(activeOrgId)}`,
        authToken
      );
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load VIVA-ProE laboratory module.');
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const panelProps = data
    ? {
        data,
        token: authToken,
        orgId: activeOrgId,
        canAdd,
        canEdit,
        canApprove,
        onRefresh: loadData,
        notify,
        onNavigateModule: (mod: string) => onNavigateModule?.(mod as ModuleKey),
      }
    : null;

  const renderPanel = () => {
    if (!panelProps) return null;
    switch (activeTab) {
      case 'dashboard':
        return <VivaDashboardPanel {...panelProps} />;
      case 'registration':
        return <VivaSampleRegistrationPanel {...panelProps} />;
      case 'accessioning':
        return <VivaAccessioningPanel {...panelProps} />;
      case 'test_requests':
        return <VivaTestRequestsPanel {...panelProps} />;
      case 'assays':
        return <VivaAssayMasterPanel {...panelProps} />;
      case 'doa_tox':
        return (
          <VivaCategoryWorkspacePanel
            {...panelProps}
            categories={['DOA_TOXICOLOGY', 'SERUM_TOXICOLOGY']}
            title="Drug Testing & Toxicology (F)"
            subtitle="Screening & serum toxicology workflow. Presumptive screening results require confirmation where applicable."
          />
        );
      case 'tdm':
        return (
          <VivaCategoryWorkspacePanel
            {...panelProps}
            categories={['TDM']}
            title="Therapeutic Drug Monitoring (G)"
            subtitle="Configurable quantitative TDM assays linked to approved calibration and QC records."
          />
        );
      case 'isd':
        return (
          <VivaCategoryWorkspacePanel
            {...panelProps}
            categories={['ISD']}
            title="Immunosuppressant Drug Testing (H)"
            subtitle="Whole-blood immunosuppressant assay workspace (e.g., Cyclosporine, Tacrolimus — validation required)."
          />
        );
      case 'svt':
        return (
          <VivaCategoryWorkspacePanel
            {...panelProps}
            categories={['SPECIMEN_VALIDITY']}
            title="Specimen Validity Testing (I)"
            subtitle="Creatinine, Nitrite, Oxidants, pH, and Specific Gravity checks to flag invalid or adulterated specimens."
          />
        );
      case 'reagents':
        return <VivaReagentsPanel {...panelProps} />;
      case 'calibration':
        return <VivaCalibrationPanel {...panelProps} />;
      case 'qc':
        return <VivaQcPanel {...panelProps} />;
      case 'analyzers':
        return <VivaAnalyzersPanel {...panelProps} />;
      case 'queue':
        return <VivaQueuePanel {...panelProps} />;
      case 'results':
        return <VivaResultsPanel {...panelProps} />;
      case 'review_approval':
        return <VivaReviewApprovalPanel {...panelProps} />;
      case 'reports':
        return <VivaReportsPanel {...panelProps} />;
      case 'maintenance':
        return <VivaMaintenancePanel {...panelProps} />;
      case 'audit':
        return <VivaAuditPanel {...panelProps} />;
      case 'config':
        return <VivaConfigIntegrationPanel {...panelProps} />;
    }
  };

  return (
    <div className="space-y-4">
      {/* Module Header matching unified enterprise design system */}
      <div className="erp-card erp-header-wash p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold font-display text-slate-900 dark:text-white truncate">
              VIVA-ProE | Drug Testing &amp; Toxicology Laboratory
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tenant: <span className="font-mono font-semibold text-blue-700 dark:text-sky-400">{activeOrgId}</span> · Integrated with SAP QM, LIMS, SAP MM, EDMS, SAP PM &amp; BI
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <WifiOff className="w-3 h-3 text-amber-600" /> Manual / File Import Mode
          </span>
          <button type="button" onClick={() => void loadData()} className="erp-btn-secondary">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between ${
            banner.tone === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800'
              : banner.tone === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800'
                : 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-200 dark:border-blue-800'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {/* 20 Submodules (A–T) Compact Navigation Grid */}
      <div className={`${CARD_CLS} p-2.5`}>
        <div className="flex flex-wrap gap-1">
          {VIVA_SUBMODULES.map((sub) => {
            const active = activeTab === sub.key;
            return (
              <button
                key={sub.key}
                type="button"
                onClick={() => setActiveTab(sub.key)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <span className="font-mono opacity-75 mr-1">{sub.code}.</span>
                {sub.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className={`${CARD_CLS} p-8 text-center text-xs text-slate-500`}>Loading laboratory workspace...</div>
      ) : (
        renderPanel()
      )}
    </div>
  );
};

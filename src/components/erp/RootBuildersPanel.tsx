import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Database,
  Eye,
  EyeOff,
  FilePlus2,
  GripVertical,
  LayoutGrid,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  ACCENT_COLOR_CLASSES,
  type RootFieldDef,
  type RootFieldType,
  type RootFormDef,
  type RootImpactResult,
  type RootLayoutConfig,
  type RootLayoutWidget,
  type RootMasterDef,
  type RootModuleConfig,
} from '../../config/rootControl.config';

const FIELD_TYPES: Array<{ value: RootFieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'radio', label: 'Radio' },
  { value: 'file', label: 'File Upload' },
  { value: 'qr_barcode', label: 'QR / Barcode' },
  { value: 'signature', label: 'E-Signature' },
  { value: 'textarea', label: 'Multi-line Text' },
];

const ACCENT_OPTIONS: Array<RootLayoutConfig['accentColor']> = [
  'blue', 'indigo', 'emerald', 'teal', 'amber', 'rose', 'slate',
];

// =============================================================================
// 1. MODULE BUILDER
// =============================================================================
export const RootModuleBuilder: React.FC<{
  modules: RootModuleConfig[];
  saving: boolean;
  onSave: (next: RootModuleConfig[], summary: string) => void;
  onCheckImpact: (key: string) => Promise<RootImpactResult | null>;
}> = ({ modules, saving, onSave, onCheckImpact }) => {
  const [draft, setDraft] = useState<RootModuleConfig[]>(modules);
  const [newLabel, setNewLabel] = useState('');
  const [newCat, setNewCat] = useState('Custom Modules');
  const [newDesc, setNewDesc] = useState('');
  const [impact, setImpact] = useState<RootImpactResult | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);

  const visible = [...draft]
    .filter((m) => showDeleted || !m.deleted)
    .sort((a, b) => a.order - b.order);

  const move = (key: string, dir: -1 | 1) => {
    const sorted = [...draft].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((m) => m.key === key);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const tmpOrder = sorted[idx].order;
    sorted[idx] = { ...sorted[idx], order: sorted[swapIdx].order };
    sorted[swapIdx] = { ...sorted[swapIdx], order: tmpOrder };
    setDraft(sorted);
  };

  const addCustomModule = () => {
    const clean = newLabel.trim();
    if (!clean) return;
    const slug = `custom_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28)}`;
    const maxOrder = draft.reduce((m, x) => Math.max(m, x.order), 0);
    setDraft([
      ...draft,
      {
        id: `mod-${slug}-${Date.now().toString(36).slice(-4)}`,
        key: draft.some((x) => x.key === slug) ? `${slug}_${draft.length + 1}` : slug,
        label: clean,
        category: newCat.trim() || 'Custom Modules',
        order: maxOrder + 1,
        enabled: true,
        isCustom: true,
        description: newDesc.trim() || 'Custom module created via Module 12 Root Control.',
        submodules: [],
        dependencies: [],
      },
    ]);
    setNewLabel('');
    setNewDesc('');
  };

  const lockedKeys = new Set(['admin', 'my_rights', 'root_control', 'purge']);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Module Builder & Navigation Sequence</h3>
          <p className="text-xs text-slate-500">Add custom modules, rename, reorder, move categories, toggle visibility, or inspect dependencies.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {showDeleted ? 'Hide Deleted' : 'Show Deleted'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave(draft, `Updated module registry (${draft.filter((m) => m.enabled && !m.deleted).length} active)`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Publish Modules (Re-auth)
          </button>
        </div>
      </div>

      {/* Add Custom Module */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
        <input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="New module name (e.g. Fleet Ops)"
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
        />
        <input
          value={newCat}
          onChange={(e) => setNewCat(e.target.value)}
          placeholder="Category"
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
        />
        <input
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          placeholder="Short description"
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
        />
        <button
          type="button"
          onClick={addCustomModule}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" /> Add Custom Module
        </button>
      </div>

      {impact && (
        <div className={`p-3 rounded-xl border text-xs space-y-1 ${impact.safeToDisable ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'}`}>
          <div className="flex items-center justify-between font-bold">
            <span className="inline-flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> Impact Check: {impact.targetKey}</span>
            <button type="button" onClick={() => setImpact(null)} className="underline text-[11px]">Dismiss</button>
          </div>
          {impact.warnings.length > 0 ? impact.warnings.map((w, i) => <div key={i}>• {w}</div>) : <div>No downstream active dependencies found. Safe to modify.</div>}
          {impact.dependentModules.length > 0 && <div className="font-mono text-[11px]">Dependent modules: {impact.dependentModules.join(', ')}</div>}
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-3 py-2">Order</th>
              <th className="px-3 py-2">Key</th>
              <th className="px-3 py-2">Display Name</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {visible.map((m) => {
              const locked = lockedKeys.has(m.key);
              return (
                <tr key={m.id} className={m.deleted ? 'opacity-50 bg-rose-50/40 dark:bg-rose-950/20' : ''}>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <span className="font-mono w-6">{m.order}</span>
                      <button type="button" onClick={() => move(m.key, -1)} className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700" title="Move up"><ArrowUp className="w-3 h-3" /></button>
                      <button type="button" onClick={() => move(m.key, 1)} className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700" title="Move down"><ArrowDown className="w-3 h-3" /></button>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                    {m.key} {m.isCustom && <span className="ml-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">CUSTOM</span>}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={m.label}
                      onChange={(e) => setDraft(draft.map((x) => (x.id === m.id ? { ...x, label: e.target.value } : x)))}
                      className="w-full min-w-[160px] px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={m.category}
                      onChange={(e) => setDraft(draft.map((x) => (x.id === m.id ? { ...x, category: e.target.value } : x)))}
                      className="w-full min-w-[180px] px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => setDraft(draft.map((x) => (x.id === m.id ? { ...x, enabled: !x.enabled } : x)))}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold ${
                        m.enabled
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      } ${locked ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      {m.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      {locked ? 'Locked' : m.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={async () => setImpact(await onCheckImpact(m.key))}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Impact
                    </button>
                    {!locked && (
                      m.deleted ? (
                        <button
                          type="button"
                          onClick={() => setDraft(draft.map((x) => (x.id === m.id ? { ...x, deleted: false, enabled: true } : x)))}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[11px]"
                        >
                          <RotateCcw className="w-3 h-3" /> Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDraft(draft.map((x) => (x.id === m.id ? { ...x, deleted: true, enabled: false } : x)))}
                          className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                          title="Soft-delete module"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// =============================================================================
// 2. MASTER BUILDER
// =============================================================================
export const RootMasterBuilder: React.FC<{
  masters: RootMasterDef[];
  saving: boolean;
  onSave: (next: RootMasterDef[], summary: string) => void;
}> = ({ masters, saving, onSave }) => {
  const [draft, setDraft] = useState<RootMasterDef[]>(masters);
  const [selectedId, setSelectedId] = useState<string>(masters[0]?.id ?? '');
  const [newMasterName, setNewMasterName] = useState('');
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<RootFieldType>('text');

  const selected = draft.find((m) => m.id === selectedId) ?? draft[0];

  const createMaster = () => {
    const clean = newMasterName.trim();
    if (!clean) return;
    const code = clean.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20);
    const id = `mst-${Date.now().toString(36)}`;
    const next: RootMasterDef = {
      id,
      code,
      name: clean,
      category: 'Custom',
      description: `Custom master created via Module 12 Root Control.`,
      numberingSeries: `${code.slice(0, 4)}-2026-0001`,
      relationships: [],
      enabled: true,
      isCore: false,
      fields: [
        { id: `f-${Date.now()}-1`, key: 'code', label: `${clean} Code`, type: 'text', required: true, order: 1, columnSpan: 1 },
        { id: `f-${Date.now()}-2`, key: 'name', label: `${clean} Name`, type: 'text', required: true, order: 2, columnSpan: 1 },
      ],
    };
    setDraft([...draft, next]);
    setSelectedId(id);
    setNewMasterName('');
  };

  const addField = () => {
    if (!selected || !newFieldLabel.trim()) return;
    const field: RootFieldDef = {
      id: `f-${Date.now().toString(36)}`,
      key: newFieldLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      label: newFieldLabel.trim(),
      type: newFieldType,
      required: false,
      options: newFieldType === 'dropdown' || newFieldType === 'radio' ? ['Option A', 'Option B'] : undefined,
      order: selected.fields.length + 1,
      columnSpan: 1,
    };
    setDraft(draft.map((m) => (m.id === selected.id ? { ...m, fields: [...m.fields, field] } : m)));
    setNewFieldLabel('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Master Data Schema Builder</h3>
          <p className="text-xs text-slate-500">Manage core & custom masters, custom fields, numbering series, mandatory flags, relationships & restore deleted masters.</p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSave(draft, `Published master definitions (${draft.filter((m) => !m.deleted).length} active)`)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" /> Publish Masters (Re-auth)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
          <div className="flex gap-1.5">
            <input
              value={newMasterName}
              onChange={(e) => setNewMasterName(e.target.value)}
              placeholder="New master name..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <button type="button" onClick={createMaster} className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="max-h-[420px] overflow-y-auto space-y-1">
            {draft.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 ${
                  selected?.id === m.id
                    ? 'bg-blue-600 text-white'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                } ${m.deleted ? 'opacity-50 line-through' : ''}`}
              >
                <span className="truncate font-semibold flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 shrink-0" /> {m.name}
                </span>
                <span className="font-mono text-[10px] opacity-80">{m.fields.length}f</span>
              </button>
            ))}
          </div>
        </div>

        {selected && (
          <div className="lg:col-span-2 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">{selected.name}</div>
                <div className="text-[11px] font-mono text-slate-500">Code: {selected.code} · {selected.isCore ? 'Core ERP Master' : 'Custom Master'}</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft(
                    draft.map((m) =>
                      m.id === selected.id
                        ? { ...m, deleted: !m.deleted, enabled: Boolean(m.deleted), deletedAt: !m.deleted ? new Date().toISOString() : undefined }
                        : m
                    )
                  )
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  selected.deleted
                    ? 'bg-emerald-600 text-white'
                    : 'border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                }`}
              >
                {selected.deleted ? <><RotateCcw className="w-3.5 h-3.5" /> Restore Master</> : <><Trash2 className="w-3.5 h-3.5" /> Soft-Archive</>}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="text-xs space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-400">Master Name</span>
                <input
                  value={selected.name}
                  onChange={(e) => setDraft(draft.map((m) => (m.id === selected.id ? { ...m, name: e.target.value } : m)))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-400">Numbering Series</span>
                <input
                  value={selected.numberingSeries}
                  onChange={(e) => setDraft(draft.map((m) => (m.id === selected.id ? { ...m, numberingSeries: e.target.value } : m)))}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-400">Relationships (comma)</span>
                <input
                  value={selected.relationships.join(', ')}
                  onChange={(e) =>
                    setDraft(
                      draft.map((m) =>
                        m.id === selected.id
                          ? { ...m, relationships: e.target.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) }
                          : m
                      )
                    )
                  }
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Fields & Validation Rules</div>
              <div className="flex flex-wrap gap-2">
                <input
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="New field label..."
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <select
                  value={newFieldType}
                  onChange={(e) => setNewFieldType(e.target.value as RootFieldType)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <button type="button" onClick={addField} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold">
                  <Plus className="w-3.5 h-3.5" /> Add Field
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left">Label</th>
                      <th className="px-2.5 py-1.5 text-left">Type</th>
                      <th className="px-2.5 py-1.5 text-left">Options / Default</th>
                      <th className="px-2.5 py-1.5 text-center">Required</th>
                      <th className="px-2.5 py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selected.fields.map((f) => (
                      <tr key={f.id}>
                        <td className="px-2.5 py-1.5">
                          <input
                            value={f.label}
                            onChange={(e) =>
                              setDraft(draft.map((m) => (m.id === selected.id ? { ...m, fields: m.fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) } : m)))
                            }
                            className="w-full px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <select
                            value={f.type}
                            onChange={(e) =>
                              setDraft(draft.map((m) => (m.id === selected.id ? { ...m, fields: m.fields.map((x) => (x.id === f.id ? { ...x, type: e.target.value as RootFieldType } : x)) } : m)))
                            }
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            {FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                          </select>
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            value={f.type === 'dropdown' || f.type === 'radio' ? (f.options ?? []).join(', ') : f.defaultValue || ''}
                            placeholder={f.type === 'dropdown' || f.type === 'radio' ? 'Opt1, Opt2' : 'Default value'}
                            onChange={(e) =>
                              setDraft(
                                draft.map((m) =>
                                  m.id === selected.id
                                    ? {
                                        ...m,
                                        fields: m.fields.map((x) =>
                                          x.id === f.id
                                            ? f.type === 'dropdown' || f.type === 'radio'
                                              ? { ...x, options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }
                                              : { ...x, defaultValue: e.target.value }
                                            : x
                                        ),
                                      }
                                    : m
                                )
                              )
                            }
                            className="w-full px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={f.required}
                            onChange={() =>
                              setDraft(draft.map((m) => (m.id === selected.id ? { ...m, fields: m.fields.map((x) => (x.id === f.id ? { ...x, required: !x.required } : x)) } : m)))
                            }
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft(draft.map((m) => (m.id === selected.id ? { ...m, fields: m.fields.filter((x) => x.id !== f.id) } : m)))
                            }
                            className="text-rose-500 hover:text-rose-700 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =============================================================================
// 3. DRAG-AND-DROP LAYOUT BUILDER WITH LIVE PREVIEW
// =============================================================================
export const RootLayoutBuilder: React.FC<{
  layout: RootLayoutConfig;
  saving: boolean;
  onSave: (next: RootLayoutConfig, summary: string) => void;
}> = ({ layout, saving, onSave }) => {
  const [draft, setDraft] = useState<RootLayoutConfig>(layout);
  const [dragId, setDragId] = useState<string | null>(null);
  const [newWidgetTitle, setNewWidgetTitle] = useState('');

  const sortedWidgets = [...draft.widgets].sort((a, b) => a.order - b.order);

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const arr = [...sortedWidgets];
    const fromIdx = arr.findIndex((w) => w.id === dragId);
    const toIdx = arr.findIndex((w) => w.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = arr.splice(fromIdx, 1);
    arr.splice(toIdx, 0, moved);
    setDraft({ ...draft, widgets: arr.map((w, i) => ({ ...w, order: i + 1 })) });
    setDragId(null);
  };

  const addWidget = () => {
    if (!newWidgetTitle.trim()) return;
    const widget: RootLayoutWidget = {
      id: `w-${Date.now().toString(36)}`,
      title: newWidgetTitle.trim(),
      type: 'KPI_CARD',
      visible: true,
      span: 2,
      order: draft.widgets.length + 1,
      description: 'Custom layout widget.',
    };
    setDraft({ ...draft, widgets: [...draft.widgets, widget] });
    setNewWidgetTitle('');
  };

  const accentMeta = ACCENT_COLOR_CLASSES[draft.accentColor] || ACCENT_COLOR_CLASSES.blue;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Visual Drag-and-Drop Layout & Theme Builder</h3>
          <p className="text-xs text-slate-500">Drag cards to reorder, resize column spans, customize branding, sidebar, header, footer, typography & theme with live preview.</p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSave(draft, `Published UI layout (${draft.accentColor} / ${draft.fontScale} / ${draft.widgets.filter((w) => w.visible).length} widgets)`)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" /> Save & Publish Layout
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Controls */}
        <div className="space-y-4 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Brand Name</span>
              <input value={draft.brandName} onChange={(e) => setDraft({ ...draft, brandName: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Header Subtitle</span>
              <input value={draft.headerSubtitle} onChange={(e) => setDraft({ ...draft, headerSubtitle: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Footer Text</span>
              <input value={draft.footerText} onChange={(e) => setDraft({ ...draft, footerText: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Sidebar Theme</span>
              <select value={draft.sidebarStyle} onChange={(e) => setDraft({ ...draft, sidebarStyle: e.target.value as RootLayoutConfig['sidebarStyle'] })} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                <option value="DARK_SLATE">Dark Slate</option>
                <option value="MIDNIGHT_BLUE">Midnight Blue</option>
                <option value="CARBON">Carbon</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Font Scale</span>
              <select value={draft.fontScale} onChange={(e) => setDraft({ ...draft, fontScale: e.target.value as RootLayoutConfig['fontScale'] })} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                <option value="SM">Small (Compact)</option>
                <option value="MD">Medium (Standard)</option>
                <option value="LG">Large (Comfortable)</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">Accent Color</div>
            <div className="flex flex-wrap gap-2">
              {ACCENT_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDraft({ ...draft, accentColor: c })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize border-2 ${
                    draft.accentColor === c ? 'border-slate-900 dark:border-white' : 'border-transparent'
                  } text-white ${ACCENT_COLOR_CLASSES[c].bg}`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {[
              { k: 'showFavorites', label: 'Sidebar Favorites' },
              { k: 'showRecent', label: 'Sidebar Recent' },
              { k: 'showGlobalSearch', label: 'Global Search' },
              { k: 'showFooter', label: 'Show Footer' },
              { k: 'tableShowGridLines', label: 'Table Grid Lines' },
            ].map((opt) => (
              <label key={opt.k} className="inline-flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft[opt.k as keyof RootLayoutConfig])}
                  onChange={() =>
                    setDraft({
                      ...draft,
                      [opt.k]: !draft[opt.k as keyof RootLayoutConfig],
                    } as RootLayoutConfig)
                  }
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Widgets (Drag rows to reorder)</div>
            <div className="flex gap-2">
              <input value={newWidgetTitle} onChange={(e) => setNewWidgetTitle(e.target.value)} placeholder="Add new card/widget title..." className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
              <button type="button" onClick={addWidget} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            <div className="space-y-1.5">
              {sortedWidgets.map((w) => (
                <div
                  key={w.id}
                  draggable
                  onDragStart={() => setDragId(w.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDrop(w.id)}
                  className={`flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 cursor-move text-xs ${
                    dragId === w.id ? 'opacity-50 ring-2 ring-blue-500' : ''
                  }`}
                >
                  <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="flex-1 font-medium truncate">{w.title}</span>
                  <select
                    value={w.span}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        widgets: draft.widgets.map((x) => (x.id === w.id ? { ...x, span: Number(e.target.value) as 1 | 2 | 3 | 4 } : x)),
                      })
                    }
                    className="px-1.5 py-0.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value={1}>1 col</option>
                    <option value={2}>2 col</option>
                    <option value={3}>3 col</option>
                    <option value={4}>Full</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, widgets: draft.widgets.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)) })}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
                    title="Toggle visibility"
                  >
                    {w.visible ? <Eye className="w-3.5 h-3.5 text-emerald-600" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, widgets: draft.widgets.filter((x) => x.id !== w.id) })}
                    className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete widget"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Live Preview */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col bg-slate-100 dark:bg-slate-950">
          <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
            <span className="font-bold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"><LayoutGrid className="w-3.5 h-3.5" /> Live Preview</span>
            <span className="font-mono text-slate-500">{draft.sidebarStyle} · {draft.fontScale} · {draft.accentColor}</span>
          </div>
          <div className="flex flex-1 min-h-[340px]">
            <div className={`w-28 p-2.5 text-white shrink-0 space-y-2 ${draft.sidebarStyle === 'MIDNIGHT_BLUE' ? 'bg-blue-950' : draft.sidebarStyle === 'CARBON' ? 'bg-zinc-950' : 'bg-slate-950'}`}>
              <div className="flex items-center gap-1.5">
                <div className={`w-5 h-5 rounded ${accentMeta.bg} text-[9px] font-bold flex items-center justify-center`}>DH</div>
                <div className="text-[10px] font-bold truncate">{draft.brandName}</div>
              </div>
              {draft.showFavorites && <div className="text-[9px] uppercase text-slate-400 pt-1">★ Favorites</div>}
              <div className={`text-[10px] px-1.5 py-1 rounded ${accentMeta.bg}`}>Dashboard</div>
              <div className="text-[10px] px-1.5 py-1 text-slate-300">MM / WM</div>
              <div className="text-[10px] px-1.5 py-1 text-slate-300">QM / eLog</div>
              {draft.showRecent && <div className="text-[9px] uppercase text-slate-500 pt-2">Recent</div>}
            </div>
            <div className="flex-1 flex flex-col min-w-0">
              <div className="h-9 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 flex items-center justify-between text-[10px]">
                <span className={`font-semibold truncate ${accentMeta.text}`}>{draft.headerSubtitle}</span>
                {draft.showGlobalSearch && <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">Ctrl+K</span>}
              </div>
              <div className="p-3 grid grid-cols-4 gap-2 flex-1 content-start">
                {sortedWidgets.filter((w) => w.visible).map((w) => (
                  <div
                    key={w.id}
                    style={{ gridColumn: `span ${w.span} / span ${w.span}` }}
                    className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm"
                  >
                    <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100 truncate">{w.title}</div>
                    <div className="text-[9px] text-slate-400 mt-0.5">{w.type} · {w.span}/4 width</div>
                  </div>
                ))}
              </div>
              {draft.showFooter && (
                <div className="px-3 py-1.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-[9px] text-slate-500 truncate">
                  {draft.footerText}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 4. FORM & FIELD BUILDER WITH LIVE INTERACTIVE PREVIEW
// =============================================================================
export const RootFormBuilder: React.FC<{
  forms: RootFormDef[];
  saving: boolean;
  onSave: (next: RootFormDef[], summary: string) => void;
}> = ({ forms, saving, onSave }) => {
  const [draft, setDraft] = useState<RootFormDef[]>(forms);
  const [selectedId, setSelectedId] = useState<string>(forms[0]?.id ?? '');
  const [newFormName, setNewFormName] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<RootFieldType>('text');
  const [previewValues, setPreviewValues] = useState<Record<string, string | boolean>>({});

  const selected = draft.find((f) => f.id === selectedId) ?? draft[0];

  const createForm = () => {
    if (!newFormName.trim()) return;
    const id = `frm-${Date.now().toString(36)}`;
    const next: RootFormDef = {
      id,
      name: newFormName.trim(),
      targetModuleKey: 'dashboard',
      description: 'Reusable custom form built in Module 12.',
      isTemplate: true,
      enabled: true,
      fields: [],
    };
    setDraft([...draft, next]);
    setSelectedId(id);
    setNewFormName('');
  };

  const addField = () => {
    if (!selected || !newLabel.trim()) return;
    const field: RootFieldDef = {
      id: `cf-${Date.now().toString(36)}`,
      key: newLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      label: newLabel.trim(),
      type: newType,
      required: false,
      options: newType === 'dropdown' || newType === 'radio' ? ['Option 1', 'Option 2'] : undefined,
      order: selected.fields.length + 1,
      columnSpan: newType === 'textarea' || newType === 'signature' ? 2 : 1,
    };
    setDraft(draft.map((f) => (f.id === selected.id ? { ...f, fields: [...f.fields, field] } : f)));
    setNewLabel('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Form & Field Builder (10 Field Types + Live Preview)</h3>
          <p className="text-xs text-slate-500">Build reusable forms with text, number, date, dropdown, checkbox, radio, file, QR/barcode, signature & conditional visibility.</p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSave(draft, `Published ${draft.length} custom form template(s)`)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" /> Save Forms
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-3 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
          <div className="flex gap-1.5">
            <input value={newFormName} onChange={(e) => setNewFormName(e.target.value)} placeholder="New form name..." className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            <button type="button" onClick={createForm} className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"><FilePlus2 className="w-3.5 h-3.5" /></button>
          </div>
          {draft.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSelectedId(f.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs flex justify-between items-center ${
                selected?.id === f.id ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="truncate font-semibold">{f.name}</span>
              <span className="font-mono text-[10px] opacity-80">{f.fields.length}f</span>
            </button>
          ))}
        </div>

        {selected && (
          <>
            <div className="lg:col-span-5 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Field label..." className="flex-1 min-w-[120px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <select value={newType} onChange={(e) => setNewType(e.target.value as RootFieldType)} className="px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  {FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <button type="button" onClick={addField} className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"><Plus className="w-3.5 h-3.5" /></button>
              </div>
              <div className="space-y-1.5 max-h-[360px] overflow-y-auto">
                {selected.fields.map((fld) => (
                  <div key={fld.id} className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs">
                    <span className="font-semibold flex-1 truncate">{fld.label}</span>
                    <span className="font-mono text-[10px] text-slate-500">{fld.type}</span>
                    <label className="text-[10px] inline-flex items-center gap-1">
                      <input type="checkbox" checked={fld.required} onChange={() => setDraft(draft.map((f) => (f.id === selected.id ? { ...f, fields: f.fields.map((x) => (x.id === fld.id ? { ...x, required: !x.required } : x)) } : f)))} />
                      Req
                    </label>
                    <button type="button" onClick={() => setDraft(draft.map((f) => (f.id === selected.id ? { ...f, fields: f.fields.filter((x) => x.id !== fld.id) } : f)))} className="text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
                {selected.fields.length === 0 && <div className="text-xs text-slate-400 py-6 text-center">Add fields above to populate this form.</div>}
              </div>
            </div>

            <div className="lg:col-span-4 border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50 dark:bg-slate-950/60 space-y-3">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">Interactive Preview: {selected.name}</div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {selected.fields.map((fld) => {
                  if (fld.dependsOnFieldKey && String(previewValues[fld.dependsOnFieldKey] ?? '') !== (fld.visibleWhenValue ?? 'true')) {
                    return null;
                  }
                  const spanCls = fld.columnSpan === 2 ? 'col-span-2' : 'col-span-1';
                  return (
                    <label key={fld.id} className={`${spanCls} space-y-1`}>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {fld.label} {fld.required && <span className="text-rose-500">*</span>}
                      </span>
                      {fld.type === 'checkbox' ? (
                        <div className="flex items-center gap-2 pt-0.5">
                          <input
                            type="checkbox"
                            checked={Boolean(previewValues[fld.key])}
                            onChange={(e) => setPreviewValues({ ...previewValues, [fld.key]: e.target.checked })}
                          />
                          <span className="text-[11px] text-slate-500">Yes</span>
                        </div>
                      ) : fld.type === 'dropdown' ? (
                        <select className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                          {(fld.options ?? ['Option 1']).map((o) => <option key={o}>{o}</option>)}
                        </select>
                      ) : fld.type === 'textarea' ? (
                        <textarea rows={2} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                      ) : fld.type === 'qr_barcode' ? (
                        <input placeholder="Scan QR / Barcode..." className="w-full px-2 py-1.5 font-mono rounded border border-dashed border-blue-400 bg-white dark:bg-slate-900" />
                      ) : fld.type === 'signature' ? (
                        <div className="p-2 rounded border border-dashed border-emerald-500 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20">
                          Password-Verified E-Sign Capture Field
                        </div>
                      ) : (
                        <input
                          type={fld.type === 'file' ? 'file' : fld.type === 'number' ? 'number' : fld.type === 'date' ? 'date' : 'text'}
                          placeholder={fld.placeholder}
                          className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

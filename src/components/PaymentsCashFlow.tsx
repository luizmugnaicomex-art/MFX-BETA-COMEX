import React, { useEffect, useMemo, useState } from 'react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  LabelList,
} from 'recharts';
import {
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  DollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  RotateCcw,
  Search,
  Ship,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  CashFlowBucketType,
  FinancialCashFlowLine,
  FupItemRow,
  FxSimulatorRates,
  PaymentLineOverride,
  ShipmentProcessRow,
} from '../types/comex';
import {
  buildCashFlowData,
  buildFinancialCashFlowReport,
  DEFAULT_FX_SIMULATOR_RATES,
} from '../utils/comexEngine';
import { formatCurrency, formatDateBr, formatNumber } from '../utils/sapParser';
import {
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
  formatAxisBrl,
  formatCompactBrl,
} from '../utils/chartFormatters';
import {
  exportCashFlowExcel,
  exportCashFlowPdf,
  exportFinancialDepartmentWorkbook,
} from '../utils/exportReports';
import { StatusBadge, getFinancialStatusTone } from './StatusBadge';
import { useI18n } from '../i18n/I18nContext';
import {
  translateFinancialCategory,
  translateFinancialSource,
  translateFinancialStatus,
} from '../i18n/helpers';

interface PaymentsCashFlowProps {
  items: FupItemRow[];
  processes: ShipmentProcessRow[];
}

type SubViewId = 'MONTHLY_MATRIX' | 'SUPPLIER_REPORT' | 'LANDED_COSTS';
type PivotCurrencyMode = 'BRL' | 'ORIGINAL';

const LS_PAYMENT_FX_KEY = 'mfx_comex_payment_fx_rates_v1';
const LS_PAYMENT_OVERRIDES_KEY = 'mfx_comex_payment_line_overrides_v1';
const LS_PAYMENT_DEFAULT_TERM_KEY = 'mfx_comex_payment_default_term_v1';

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function formatMultiCurrencyMap(map: Record<string, number> | undefined): string {
  if (!map) return '-';
  const entries = Object.entries(map).filter(([, val]) => Math.abs(val) > 0.005);
  if (entries.length === 0) return '-';
  return entries
    .map(([curr, val]) => formatCurrency(val, curr))
    .join(' + ');
}

function getBucketBadgeStyle(bucket: CashFlowBucketType): string {
  switch (bucket) {
    case 'FI_OPEN_MIRO':
      return 'bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 border-amber-500/25';
    case 'SHIPPED_IN_PROCESS':
      return 'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300 border-cyan-500/25';
    case 'OPEN_PO_FORECAST':
      return 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border-indigo-500/25';
  }
}

function getCashFlowLineStatusTone(
  status: FinancialCashFlowLine['status']
): 'rose' | 'amber' | 'cyan' | 'slate' {
  switch (status) {
    case 'VENCIDO':
      return 'rose';
    case 'A VENCER':
      return 'amber';
    case 'EMBARCADO':
      return 'cyan';
    case 'PO ABERTO':
    default:
      return 'slate';
  }
}

export const PaymentsCashFlow: React.FC<PaymentsCashFlowProps> = ({ items, processes }) => {
  const { lang, tr, fmt } = useI18n();

  const [activeSubView, setActiveSubView] = useState<SubViewId>('MONTHLY_MATRIX');
  const [pivotCurrencyMode, setPivotCurrencyMode] = useState<PivotCurrencyMode>('BRL');

  // FX Rate Simulator Bar state
  const [fxRates, setFxRates] = useState<FxSimulatorRates>(() =>
    readLocalJson<FxSimulatorRates>(LS_PAYMENT_FX_KEY, DEFAULT_FX_SIMULATOR_RATES)
  );
  const [useCustomFx, setUseCustomFx] = useState<boolean>(false);
  const [defaultOpenPoTermDays, setDefaultOpenPoTermDays] = useState<number>(() =>
    readLocalJson<number>(LS_PAYMENT_DEFAULT_TERM_KEY, 30)
  );
  const [paymentOverrides, setPaymentOverrides] = useState<Record<string, PaymentLineOverride>>(() =>
    readLocalJson<Record<string, PaymentLineOverride>>(LS_PAYMENT_OVERRIDES_KEY, {})
  );

  // Filters
  const [pepFilter, setPepFilter] = useState<string>('ALL');
  const [supplierSearch, setSupplierSearch] = useState<string>('');
  const [bucketFilter, setBucketFilter] = useState<'ALL' | CashFlowBucketType>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  // Expandable rows in View 1 (Pivot Matrix) and View 2 (Supplier Report)
  const [expandedPivotSuppliers, setExpandedPivotSuppliers] = useState<Record<string, boolean>>({});
  const [selectedSupplierName, setSelectedSupplierName] = useState<string>('ALL');

  // Legacy View 3 ledger filters
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PAGO' | 'A VENCER' | 'VENCIDA' | 'PROJETADO'
  >('ALL');
  const [sourceFilter, setSourceFilter] = useState<
    'ALL' | 'MIRO/FI' | 'LOGISTICS' | 'CUSTOMS/TAXES'
  >('ALL');

  useEffect(() => {
    try {
      localStorage.setItem(LS_PAYMENT_FX_KEY, JSON.stringify(fxRates));
    } catch {
      // Ignore storage quota
    }
  }, [fxRates]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_PAYMENT_DEFAULT_TERM_KEY, JSON.stringify(defaultOpenPoTermDays));
    } catch {
      // Ignore storage quota
    }
  }, [defaultOpenPoTermDays]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_PAYMENT_OVERRIDES_KEY, JSON.stringify(paymentOverrides));
    } catch {
      // Ignore storage quota
    }
  }, [paymentOverrides]);

  const allEntries = useMemo(() => buildCashFlowData(items, processes), [items, processes]);

  const pepOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      const code =
        item.ELEMENTO_PEP ||
        item.projectCode ||
        item.ELEMENTO_PEP_INTERNO ||
        'SEM ELEMENTO PEP';
      const label = item.projectDisplayLabel || code;
      if (!map.has(code) || map.get(code) === code) {
        map.set(code, label);
      }
    }
    for (const entry of allEntries) {
      if (entry.elementoPep && !map.has(entry.elementoPep)) {
        map.set(entry.elementoPep, entry.pepDisplayLabel || entry.elementoPep);
      }
    }
    return Array.from(map.entries())
      .map(([code, label]) => ({ code, label }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [items, allEntries]);

  const matchesPep = (codeOrLinha: string, targetPep: string): boolean => {
    if (targetPep === 'ALL') return true;
    if (codeOrLinha === targetPep) return true;
    return codeOrLinha
      .split('/')
      .map((s) => s.trim())
      .some(
        (part) =>
          part === targetPep ||
          part.startsWith(`${targetPep} -`) ||
          part.startsWith(`${targetPep} —`)
      );
  };

  const pepScopedItems = useMemo(() => {
    if (pepFilter === 'ALL') return items;
    return items.filter((i) => {
      const code =
        i.ELEMENTO_PEP || i.projectCode || i.ELEMENTO_PEP_INTERNO || 'SEM ELEMENTO PEP';
      return matchesPep(code, pepFilter);
    });
  }, [items, pepFilter]);

  const filteredProcesses = useMemo(
    () =>
      processes.filter((p) => {
        if (pepFilter === 'ALL') return true;
        return (
          matchesPep(p.linha, pepFilter) ||
          p.items.some(
            (i) =>
              (i.ELEMENTO_PEP ||
                i.projectCode ||
                i.ELEMENTO_PEP_INTERNO ||
                'SEM ELEMENTO PEP') === pepFilter
          )
        );
      }),
    [processes, pepFilter]
  );

  // Unified Cash Flow Forecast & Supplier Payment Report
  const cashFlowReport = useMemo(
    () =>
      buildFinancialCashFlowReport(pepScopedItems, filteredProcesses, {
        fxRates,
        useCustomFx,
        defaultOpenPoTermDays,
        paymentOverrides,
        lang,
      }),
    [
      pepScopedItems,
      filteredProcesses,
      fxRates,
      useCustomFx,
      defaultOpenPoTermDays,
      paymentOverrides,
      lang,
    ]
  );

  const filteredPivotRows = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return cashFlowReport.pivotRows;
    return cashFlowReport.pivotRows.filter(
      (row) =>
        row.supplierName.toLowerCase().includes(q) ||
        row.supplierCode.toLowerCase().includes(q) ||
        row.lines.some(
          (l) =>
            l.poNumber.toLowerCase().includes(q) ||
            l.processRef.toLowerCase().includes(q) ||
            l.elementoPep.toLowerCase().includes(q) ||
            l.materialDesc.toLowerCase().includes(q)
        )
    );
  }, [cashFlowReport.pivotRows, supplierSearch]);

  const filteredSupplierSummaries = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return cashFlowReport.supplierSummaries.filter((s) => {
      if (selectedSupplierName !== 'ALL' && s.supplierName !== selectedSupplierName) {
        return false;
      }
      if (!q) return true;
      return (
        s.supplierName.toLowerCase().includes(q) ||
        s.supplierCode.toLowerCase().includes(q) ||
        s.lines.some(
          (l) =>
            l.poNumber.toLowerCase().includes(q) ||
            l.processRef.toLowerCase().includes(q) ||
            l.elementoPep.toLowerCase().includes(q) ||
            l.materialDesc.toLowerCase().includes(q)
        )
      );
    });
  }, [cashFlowReport.supplierSummaries, supplierSearch, selectedSupplierName]);

  const filteredDrilldownLines = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return cashFlowReport.ledger.filter((line) => {
      if (selectedSupplierName !== 'ALL' && line.supplierName !== selectedSupplierName) {
        return false;
      }
      if (bucketFilter !== 'ALL' && line.bucket !== bucketFilter) {
        return false;
      }
      if (monthFilter !== 'ALL') {
        if (monthFilter === 'OVERDUE' && !line.isOverdue) return false;
        if (
          monthFilter !== 'OVERDUE' &&
          line.paymentMonthKey !== monthFilter &&
          line.pivotColKey !== monthFilter
        ) {
          return false;
        }
      }
      if (q) {
        const hay = [
          line.supplierName,
          line.supplierCode,
          line.poNumber,
          line.processRef,
          line.miroDoc,
          line.fiDoc,
          line.elementoPep,
          line.pepDisplayLabel,
          line.materialCode,
          line.materialDesc,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    cashFlowReport.ledger,
    selectedSupplierName,
    bucketFilter,
    monthFilter,
    supplierSearch,
  ]);

  const filteredEntries = useMemo(
    () =>
      allEntries.filter(
        (e) =>
          (statusFilter === 'ALL' || e.status === statusFilter) &&
          (sourceFilter === 'ALL' || e.source === sourceFilter) &&
          matchesPep(e.elementoPep || 'SEM ELEMENTO PEP', pepFilter)
      ),
    [allEntries, statusFilter, sourceFilter, pepFilter]
  );

  const pepFinancialSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        pepCode: string;
        pepLabel: string;
        fiMiroBrl: number;
        shippedBrl: number;
        openPoBrl: number;
        overdueBrl: number;
        totalPendingBrl: number;
        supplierCount: number;
        suppliers: Set<string>;
      }
    >();
    for (const line of cashFlowReport.ledger) {
      const code = line.elementoPep || 'SEM ELEMENTO PEP';
      const label = line.pepDisplayLabel || code;
      const row = map.get(code) || {
        pepCode: code,
        pepLabel: label,
        fiMiroBrl: 0,
        shippedBrl: 0,
        openPoBrl: 0,
        overdueBrl: 0,
        totalPendingBrl: 0,
        supplierCount: 0,
        suppliers: new Set<string>(),
      };
      if (line.bucket === 'FI_OPEN_MIRO') row.fiMiroBrl += line.estimatedBrl;
      else if (line.bucket === 'SHIPPED_IN_PROCESS') row.shippedBrl += line.estimatedBrl;
      else row.openPoBrl += line.estimatedBrl;
      if (line.isOverdue) row.overdueBrl += line.estimatedBrl;
      row.totalPendingBrl += line.estimatedBrl;
      row.suppliers.add(line.supplierName);
      row.supplierCount = row.suppliers.size;
      map.set(code, row);
    }
    return Array.from(map.values()).sort((a, b) => b.totalPendingBrl - a.totalPendingBrl);
  }, [cashFlowReport.ledger]);

  const togglePivotSupplier = (supplierName: string) => {
    setExpandedPivotSuppliers((prev) => ({
      ...prev,
      [supplierName]: !prev[supplierName],
    }));
  };

  const expandAllPivotSuppliers = () => {
    const allExpanded = filteredPivotRows.every((r) => expandedPivotSuppliers[r.supplierName]);
    if (allExpanded) {
      setExpandedPivotSuppliers({});
    } else {
      const next: Record<string, boolean> = {};
      for (const r of filteredPivotRows) {
        next[r.supplierName] = true;
      }
      setExpandedPivotSuppliers(next);
    }
  };

  const handleUpdateLineDueDate = (lineId: string, dueDate: string) => {
    setPaymentOverrides((prev) => ({
      ...prev,
      [lineId]: {
        ...(prev[lineId] || {}),
        dueDate: dueDate || undefined,
      },
    }));
  };

  const handleUpdateLineTermDays = (lineId: string, termDays: number) => {
    setPaymentOverrides((prev) => ({
      ...prev,
      [lineId]: {
        ...(prev[lineId] || {}),
        termDays,
        dueDate: undefined,
      },
    }));
  };

  const handleResetOverrides = () => {
    setPaymentOverrides({});
    setFxRates(DEFAULT_FX_SIMULATOR_RATES);
    setUseCustomFx(false);
    setDefaultOpenPoTermDays(30);
  };

  const hasCustomOverrides =
    Object.keys(paymentOverrides).length > 0 ||
    useCustomFx ||
    defaultOpenPoTermDays !== 30;

  return (
    <div className="space-y-5">
      {/* Top Executive Toolbar: Sub-View Switcher + FX Simulator Bar + One-Click Financial Department Export */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Sub-View Switcher */}
          <div
            role="tablist"
            aria-label="Financial Cash Flow Sub-Views"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSubView === 'MONTHLY_MATRIX'}
              onClick={() => setActiveSubView('MONTHLY_MATRIX')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeSubView === 'MONTHLY_MATRIX'
                  ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Fluxo de Caixa Mensal — Visão Financeiro</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeSubView === 'SUPPLIER_REPORT'}
              onClick={() => setActiveSubView('SUPPLIER_REPORT')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeSubView === 'SUPPLIER_REPORT'
                  ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Relatório por Fornecedor — POs Abertos &amp; Embarcados</span>
              <span
                className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                  activeSubView === 'SUPPLIER_REPORT'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {cashFlowReport.kpis.supplierCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeSubView === 'LANDED_COSTS'}
              onClick={() => setActiveSubView('LANDED_COSTS')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeSubView === 'LANDED_COSTS'
                  ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Ship className="w-3.5 h-3.5" />
              <span>Custos por Embarque</span>
              <span
                className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                  activeSubView === 'LANDED_COSTS'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {filteredProcesses.length}
              </span>
            </button>
          </div>

          {/* Right Action Bar: ELEMENTO PEP Filter + One-Click Financial Department Excel Export */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Financial Cash Flow by ELEMENTO PEP"
              value={pepFilter}
              onChange={(e) => setPepFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-medium"
            >
              <option value="ALL">ELEMENTO PEP: {tr.app.allProjects}</option>
              {pepOptions.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => exportFinancialDepartmentWorkbook(cashFlowReport, filteredProcesses)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Relatório Financeiro (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => exportCashFlowPdf(filteredEntries)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{tr.payments.exportPdf}</span>
            </button>
          </div>
        </div>

        {/* Currency / FX Rate Bar (USD, EUR, GBP editable Ptax rates for forward BRL cash projection) */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Simulador Ptax / Câmbio Forward:</span>
            </span>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <span className="font-mono font-bold text-[11px] text-slate-600 dark:text-slate-400">
                USD R$
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                max="20"
                aria-label="Taxa Ptax USD"
                value={fxRates.USD}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    setFxRates((prev) => ({ ...prev, USD: val }));
                    setUseCustomFx(true);
                  }
                }}
                className="w-16 font-mono tabular-nums font-semibold text-xs bg-transparent text-slate-900 dark:text-white focus:outline-none text-right"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <span className="font-mono font-bold text-[11px] text-slate-600 dark:text-slate-400">
                EUR R$
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                max="25"
                aria-label="Taxa Ptax EUR"
                value={fxRates.EUR}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    setFxRates((prev) => ({ ...prev, EUR: val }));
                    setUseCustomFx(true);
                  }
                }}
                className="w-16 font-mono tabular-nums font-semibold text-xs bg-transparent text-slate-900 dark:text-white focus:outline-none text-right"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <span className="font-mono font-bold text-[11px] text-slate-600 dark:text-slate-400">
                GBP R$
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                max="30"
                aria-label="Taxa Ptax GBP"
                value={fxRates.GBP}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    setFxRates((prev) => ({ ...prev, GBP: val }));
                    setUseCustomFx(true);
                  }
                }}
                className="w-16 font-mono tabular-nums font-semibold text-xs bg-transparent text-slate-900 dark:text-white focus:outline-none text-right"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useCustomFx}
                onChange={(e) => setUseCustomFx(e.target.checked)}
                className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
              />
              <span>Sobrescrever Taxa SAP pelos valores acima</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
              <span>Prazo Padrão POs Abertos (ZTERM):</span>
              <select
                aria-label="Default Payment Term for Open POs"
                value={defaultOpenPoTermDays}
                onChange={(e) => setDefaultOpenPoTermDays(Number(e.target.value))}
                className="px-2 py-1 text-xs font-mono font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value={0}>0d Advance (À Vista)</option>
                <option value={30}>Z030 (+30 dias EINDT)</option>
                <option value={45}>Z045 (+45 dias EINDT)</option>
                <option value={60}>Z060 (+60 dias EINDT)</option>
                <option value={90}>Z090 (+90 dias EINDT)</option>
              </select>
            </label>

            {hasCustomOverrides && (
              <button
                type="button"
                onClick={handleResetOverrides}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restaurar Padrão SAP</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Executive KPI Summary Strip (4 Cards aligned to the 3 Financial Buckets + Total Cash Requirement) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              1. Faturas FI / MIRO em Aberto
            </span>
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25">
              {cashFlowReport.bucket1Lines.length} faturas
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
            {formatCurrency(cashFlowReport.kpis.totalFiMiroPendingBrl, 'BRL')}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Vencido:</span>
            <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
              {formatCurrency(cashFlowReport.kpis.totalOverdueBrl, 'BRL')}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              2. Embarcados / Em Processo (MFX)
            </span>
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25">
              {cashFlowReport.bucket2Lines.length} processos
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
            {formatCurrency(cashFlowReport.kpis.totalShippedPendingBrl, 'BRL')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Saldo embarcado + Impostos DI, Armazenagem &amp; AFRMM
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              3. POs Abertos (Não Embarcados)
            </span>
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25">
              {cashFlowReport.bucket3Lines.length} itens PO
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
            {formatCurrency(cashFlowReport.kpis.totalOpenPoForecastBrl, 'BRL')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Previsão EINDT + prazo ({defaultOpenPoTermDays}d padrão)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Necessidade de Caixa Comex
            </span>
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
              {cashFlowReport.kpis.supplierCount} fornecedores
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(cashFlowReport.kpis.totalPendingAllBrl, 'BRL')}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {formatMultiCurrencyMap(cashFlowReport.grandTotalByCurrency)}
          </div>
        </div>
      </div>

      {/* =====================================================================
          VIEW 1: MONTHLY CASH FLOW MATRIX (Fluxo de Caixa Mensal — Visão Financeiro)
         ===================================================================== */}
      {activeSubView === 'MONTHLY_MATRIX' && (
        <div className="space-y-5">
          {/* Stacked Monthly Bar Chart (Recharts) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Projeção Mensal de Desembolso de Caixa — Departamento Financeiro (BRL)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Necessidade de caixa empilhada por Faturas FI/MIRO Confirmadas, Processos MFX Embarcados e Previsão de POs Abertos
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  1. FI / MIRO A Vencer &amp; Vencidas
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 font-medium">
                  <span className="w-2 h-2 rounded-full bg-cyan-500" />
                  2. Shipped / Processos MFX
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-medium">
                  <span className="w-2 h-2 rounded-full bg-indigo-500" />
                  3. Open POs Forecast
                </span>
              </div>
            </div>

            <div className="h-[270px] text-slate-700 dark:text-slate-200">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={cashFlowReport.monthlyChart}
                  margin={{ top: 24, right: 18, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatAxisBrl}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatCurrency(Number(val) || 0, 'BRL')}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="fiMiroBrl"
                    name="FI / MIRO A Vencer (Faturas)"
                    stackId="cashflow"
                    fill="#f59e0b"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="shippedMfxBrl"
                    name="Shipped / MFX Processes (Embarcado)"
                    stackId="cashflow"
                    fill="#06b6d4"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="openPoBrl"
                    name="Open POs Forecast (Pedidos Abertos)"
                    stackId="cashflow"
                    fill="#6366f1"
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalBrl"
                    stroke="none"
                    dot={false}
                    activeDot={false}
                    legendType="none"
                    tooltipType="none"
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="totalBrl"
                      position="top"
                      offset={8}
                      fill="currentColor"
                      fontSize={10.5}
                      fontWeight={600}
                      formatter={(val) => formatCompactBrl(Number(val) || 0)}
                    />
                  </Line>
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Monthly Pivot Table (Months as Columns × Suppliers as Rows) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Matriz Mensal de Alocação de Caixa por Fornecedor (Fornecedor × Mês de Pagamento)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Clique em qualquer fornecedor (`NOME_FORNECEDOR`) para expandir os `POs`, `Processos MFX` e `ELEMENTO PEP` que compõem cada mês
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Buscar Fornecedor, PO, MFX ou PEP na Matriz Financeira"
                    placeholder="Buscar Fornecedor, PO, MFX ou PEP..."
                    value={supplierSearch}
                    onChange={(e) => setSupplierSearch(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>

                {/* Currency Toggle: Consolidated BRL vs Original Currency Breakdown */}
                <div
                  role="group"
                  aria-label="Modo de Moeda da Matriz Mensal"
                  className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setPivotCurrencyMode('BRL')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                      pivotCurrencyMode === 'BRL'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Consolidado BRL (R$)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPivotCurrencyMode('ORIGINAL')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                      pivotCurrencyMode === 'ORIGINAL'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Moeda Original (USD / EUR / GBP / BRL)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={expandAllPivotSuppliers}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {filteredPivotRows.every((r) => expandedPivotSuppliers[r.supplierName]) &&
                  filteredPivotRows.length > 0
                    ? 'Recolher Todos'
                    : 'Expandir Todos'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/70 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-semibold min-w-[260px]">
                      Fornecedor (NOME_FORNECEDOR)
                    </th>
                    {cashFlowReport.pivotColumns.map((col) => (
                      <th
                        key={col.key}
                        className={`py-2.5 px-3 font-semibold text-right min-w-[130px] ${
                          col.isOverdue
                            ? 'text-rose-600 dark:text-rose-400 bg-rose-500/5'
                            : ''
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 font-bold text-right min-w-[150px] text-slate-900 dark:text-white bg-slate-100/70 dark:bg-slate-900">
                      Total Pendente
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 whitespace-nowrap">
                  {filteredPivotRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={cashFlowReport.pivotColumns.length + 2}
                        className="py-8 px-4 text-center text-slate-500 dark:text-slate-400"
                      >
                        Nenhum compromisso pendente encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredPivotRows.map((row) => {
                      const isExpanded = Boolean(expandedPivotSuppliers[row.supplierName]);
                      return (
                        <React.Fragment key={row.supplierName}>
                          <tr
                            onClick={() => togglePivotSupplier(row.supplierName)}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                                    {row.supplierName}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                    {row.supplierCode ? `LIFNR ${row.supplierCode} · ` : ''}
                                    {row.lines.length}{' '}
                                    {row.lines.length === 1 ? 'compromisso' : 'compromissos'}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {cashFlowReport.pivotColumns.map((col) => {
                              const cellBrl = row.monthCellsBrl[col.key] || 0;
                              const cellOrigMap = row.monthCellsByCurrency[col.key];
                              const hasVal = cellBrl > 0;
                              return (
                                <td
                                  key={col.key}
                                  className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                                    col.isOverdue
                                      ? hasVal
                                        ? 'font-bold text-rose-600 dark:text-rose-400 bg-rose-500/5'
                                        : 'text-slate-300 dark:text-slate-700 bg-rose-500/5'
                                      : hasVal
                                        ? 'font-medium text-slate-800 dark:text-slate-200'
                                        : 'text-slate-300 dark:text-slate-700'
                                  }`}
                                >
                                  {!hasVal
                                    ? '-'
                                    : pivotCurrencyMode === 'BRL'
                                      ? formatCurrency(cellBrl, 'BRL')
                                      : formatMultiCurrencyMap(cellOrigMap)}
                                </td>
                              );
                            })}

                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white bg-slate-50/70 dark:bg-slate-900/60">
                              {pivotCurrencyMode === 'BRL'
                                ? formatCurrency(row.totalPendingBrl, 'BRL')
                                : formatMultiCurrencyMap(row.totalByCurrency)}
                            </td>
                          </tr>

                          {/* Expandable sub-rows showing each PO and MFX Ref # + ELEMENTO PEP */}
                          {isExpanded &&
                            row.lines.map((line) => (
                              <tr
                                key={line.id}
                                className="bg-slate-50/80 dark:bg-slate-950/60 text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                <td className="py-2 pl-9 pr-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.5 rounded font-semibold text-[10px] border ${getBucketBadgeStyle(
                                        line.bucket
                                      )}`}
                                    >
                                      {line.bucket === 'FI_OPEN_MIRO'
                                        ? 'FI/MIRO'
                                        : line.bucket === 'SHIPPED_IN_PROCESS'
                                          ? 'EMBARCADO'
                                          : 'PO ABERTO'}
                                    </span>
                                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                                      PO {line.poNumber}
                                    </span>
                                    {line.processRef !== '-' && (
                                      <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                                        ({line.processRef})
                                      </span>
                                    )}
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded font-mono font-bold text-[10px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border border-indigo-500/25">
                                      {line.elementoPep}
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                                      {line.materialDesc}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-400">
                                      Venc: {formatDateBr(line.dueDateIso)} ({line.zterm})
                                    </span>
                                  </div>
                                </td>

                                {cashFlowReport.pivotColumns.map((col) => {
                                  const isTargetCol = line.pivotColKey === col.key;
                                  return (
                                    <td
                                      key={col.key}
                                      className={`py-2 px-3 text-right font-mono tabular-nums ${
                                        col.isOverdue ? 'bg-rose-500/5' : ''
                                      } ${
                                        isTargetCol
                                          ? line.isOverdue
                                            ? 'font-semibold text-rose-600 dark:text-rose-400'
                                            : 'font-semibold text-cyan-700 dark:text-cyan-300'
                                          : 'text-slate-300 dark:text-slate-700'
                                      }`}
                                    >
                                      {!isTargetCol
                                        ? '-'
                                        : pivotCurrencyMode === 'BRL'
                                          ? formatCurrency(line.estimatedBrl, 'BRL')
                                          : `${formatCurrency(line.originalAmount, line.currency)}${
                                              line.customsLogisticsBrl > 0 &&
                                              line.currency !== 'BRL'
                                                ? ` + ${formatCurrency(line.customsLogisticsBrl, 'BRL')}`
                                                : ''
                                            }`}
                                    </td>
                                  );
                                })}

                                <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 bg-slate-100/50 dark:bg-slate-900/40">
                                  {pivotCurrencyMode === 'BRL'
                                    ? formatCurrency(line.estimatedBrl, 'BRL')
                                    : formatCurrency(line.originalAmount, line.currency)}
                                </td>
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>

                {/* Monthly Grand Total Footer */}
                <tfoot>
                  <tr className="bg-slate-100 dark:bg-slate-950 font-bold text-slate-900 dark:text-white border-t-2 border-slate-300 dark:border-slate-700 whitespace-nowrap">
                    <td className="py-3 px-3">
                      TOTAL MENSAL ALOCAÇÃO DE CAIXA ({filteredPivotRows.length} Fornecedores)
                    </td>
                    {cashFlowReport.pivotColumns.map((col) => {
                      const colBrl = cashFlowReport.pivotTotalsBrl[col.key] || 0;
                      const colOrig = cashFlowReport.pivotTotalsByCurrency[col.key];
                      return (
                        <td
                          key={col.key}
                          className={`py-3 px-3 text-right font-mono tabular-nums ${
                            col.isOverdue ? 'text-rose-600 dark:text-rose-400' : ''
                          }`}
                        >
                          {colBrl <= 0
                            ? formatCurrency(0, 'BRL')
                            : pivotCurrencyMode === 'BRL'
                              ? formatCurrency(colBrl, 'BRL')
                              : formatMultiCurrencyMap(colOrig)}
                        </td>
                      );
                    })}
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                      {pivotCurrencyMode === 'BRL'
                        ? formatCurrency(cashFlowReport.grandTotalPendingBrl, 'BRL')
                        : formatMultiCurrencyMap(cashFlowReport.grandTotalByCurrency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Breakdown per Project (ELEMENTO PEP) for Financial Allocation */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Alocação de Caixa Pendente por Projeto (ELEMENTO PEP)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Abertura de compromissos financeiros por `ELEMENTO PEP` separando Faturas FI/MIRO, Embarcados MFX e POs Abertos
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">ELEMENTO PEP</th>
                    <th className="py-2.5 px-3 font-medium">Descrição do Projeto</th>
                    <th className="py-2.5 px-3 font-medium text-center">Fornecedores</th>
                    <th className="py-2.5 px-3 font-medium text-right">1. FI / MIRO Aberta</th>
                    <th className="py-2.5 px-3 font-medium text-right">2. Embarcado MFX</th>
                    <th className="py-2.5 px-3 font-medium text-right">3. POs Abertos</th>
                    <th className="py-2.5 px-3 font-medium text-right text-rose-600 dark:text-rose-400">
                      Vencido (Overdue)
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">Total Pendente (BRL)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 whitespace-nowrap">
                  {pepFinancialSummary.map((row) => (
                    <tr
                      key={row.pepCode}
                      onClick={() =>
                        setPepFilter((prev) => (prev === row.pepCode ? 'ALL' : row.pepCode))
                      }
                      className={`cursor-pointer transition-colors ${
                        pepFilter === row.pepCode
                          ? 'bg-indigo-500/12 dark:bg-indigo-500/18'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-bold text-[11px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border border-indigo-500/25">
                          {row.pepCode}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                        {row.pepLabel}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                        {row.supplierCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                        {formatCurrency(row.fiMiroBrl, 'BRL')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                        {formatCurrency(row.shippedBrl, 'BRL')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                        {formatCurrency(row.openPoBrl, 'BRL')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                        {formatCurrency(row.overdueBrl, 'BRL')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatCurrency(row.totalPendingBrl, 'BRL')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 2: PENDING PAYMENTS BY SUPPLIER (Relatório por Fornecedor — POs Abertos & Embarcados)
         ===================================================================== */}
      {activeSubView === 'SUPPLIER_REPORT' && (
        <div className="space-y-5">
          {/* Supplier Summary Table Grouped by NOME_FORNECEDOR */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Posição Consolidada de Pagamentos Pendentes por Fornecedor (`NOME_FORNECEDOR`)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Visão completa por fornecedor separando POs Abertos (não embarcados), Embarcados (`MFX-00XX`) e Faturas MIRO/FI Lançadas
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Filtrar Fornecedor ou PO no Relatório por Fornecedor"
                    placeholder="Filtrar NOME_FORNECEDOR, PO, MFX..."
                    value={supplierSearch}
                    onChange={(e) => setSupplierSearch(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>

                {selectedSupplierName !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedSupplierName('ALL')}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 cursor-pointer"
                  >
                    Fornecedor: {selectedSupplierName} ✕
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-semibold">Fornecedor (NOME_FORNECEDOR)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      POs Abertos (Não Embarcados)
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      Embarcado (MFX-00XX) Pendente
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      Faturas MIRO / FI em Aberto
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Próximo Vencimento &amp; Mês</th>
                    <th className="py-2.5 px-3 font-bold text-right text-slate-900 dark:text-white">
                      Total Líquido a Pagar (BRL)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 whitespace-nowrap">
                  {filteredSupplierSummaries.map((sup) => {
                    const isSelected = selectedSupplierName === sup.supplierName;
                    return (
                      <tr
                        key={sup.supplierName}
                        onClick={() =>
                          setSelectedSupplierName((prev) =>
                            prev === sup.supplierName ? 'ALL' : sup.supplierName
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-cyan-500/12 dark:bg-cyan-500/18'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {sup.supplierName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {sup.supplierCode ? `LIFNR ${sup.supplierCode} · ` : ''}
                            {sup.lines.length} lançamentos
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                            {formatCurrency(sup.openPoBrl, 'BRL')}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatMultiCurrencyMap(sup.openPoByCurrency)}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-cyan-700 dark:text-cyan-300">
                            {formatCurrency(sup.shippedPendingBrl, 'BRL')}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatMultiCurrencyMap(sup.shippedByCurrency)}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-amber-700 dark:text-amber-300">
                            {formatCurrency(sup.postedUnpaidMiroBrl, 'BRL')}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatMultiCurrencyMap(sup.postedMiroByCurrency)}
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                              {formatDateBr(sup.nextDueDateIso)}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md font-mono font-bold text-[10px] border ${
                                sup.overdueBrl > 0
                                  ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
                                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                              }`}
                            >
                              {sup.nextPaymentMonthLabel}
                            </span>
                          </div>
                          {sup.overdueBrl > 0 && (
                            <div className="text-[10px] font-mono font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                              Vencido: {formatCurrency(sup.overdueBrl, 'BRL')}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatCurrency(sup.totalNetPendingBrl, 'BRL')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Drill-down Line-by-Line Schedule of Open POs, Shipped MFX & FI Invoices with Inline Payment Term / Due Date Override */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cronograma Analítico de Pagamentos — POs Abertos, Embarcados (`MFX-00XX`) &amp; Faturas FI/MIRO
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sempre exibindo o Fornecedor (`NOME_FORNECEDOR`), `ELEMENTO PEP`, valor na moeda original, valor BRL e mês de desembolso (editável inline)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar Cronograma por Tipo de Compromisso"
                  value={bucketFilter}
                  onChange={(e) => setBucketFilter(e.target.value as typeof bucketFilter)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="ALL">Todos os Tipos (FI + Embarcados + POs)</option>
                  <option value="FI_OPEN_MIRO">1. Faturas FI / MIRO em Aberto</option>
                  <option value="SHIPPED_IN_PROCESS">2. Embarcados / Processos MFX</option>
                  <option value="OPEN_PO_FORECAST">3. POs Abertos (Não Embarcados)</option>
                </select>

                <select
                  aria-label="Filtrar Cronograma por Mês de Pagamento"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="ALL">Todos os Meses de Pagamento</option>
                  {cashFlowReport.pivotColumns.map((col) => (
                    <option key={col.key} value={col.key}>
                      {col.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">Tipo</th>
                    <th className="py-2.5 px-3 font-medium">Fornecedor (NOME_FORNECEDOR)</th>
                    <th className="py-2.5 px-3 font-medium">PO / Ref MFX / MIRO</th>
                    <th className="py-2.5 px-3 font-medium">ELEMENTO PEP</th>
                    <th className="py-2.5 px-3 font-medium">Material</th>
                    <th className="py-2.5 px-3 font-medium text-right">Qtd. Aberta</th>
                    <th className="py-2.5 px-3 font-medium text-right">Valor Original</th>
                    <th className="py-2.5 px-3 font-medium text-right">Impostos / Log.</th>
                    <th className="py-2.5 px-3 font-bold text-right">Total BRL Estimado</th>
                    <th className="py-2.5 px-3 font-medium">Prazo / Vencimento (Editável)</th>
                    <th className="py-2.5 px-3 font-medium">Mês Caixa</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 whitespace-nowrap">
                  {filteredDrilldownLines.map((line) => (
                    <tr
                      key={line.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-[10px] border ${getBucketBadgeStyle(
                            line.bucket
                          )}`}
                        >
                          {line.bucket === 'FI_OPEN_MIRO'
                            ? 'Fatura FI / MIRO'
                            : line.bucket === 'SHIPPED_IN_PROCESS'
                              ? 'Embarcado MFX'
                              : 'PO Aberto'}
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {line.supplierName}
                        </div>
                        {line.supplierCode && (
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            LIFNR {line.supplierCode}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          PO {line.poNumber}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            #{line.itemNumber}
                          </span>
                        </div>
                        {line.processRef !== '-' && (
                          <div className="font-mono text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                            {line.processRef}
                          </div>
                        )}
                        {(line.miroDoc !== '-' || line.fiDoc !== '-') && (
                          <div className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                            MIRO {line.miroDoc} / FI {line.fiDoc}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3" title={line.pepDisplayLabel}>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-bold text-[10px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border border-indigo-500/25">
                          {line.elementoPep}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 max-w-[200px] truncate" title={line.materialDesc}>
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {line.materialCode}
                        </div>
                        <div className="truncate text-slate-800 dark:text-slate-200">
                          {line.materialDesc}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(line.pendingQty, 0)} {line.unit}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(line.originalAmount, line.currency)}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {line.customsLogisticsBrl > 0
                          ? formatCurrency(line.customsLogisticsBrl, 'BRL')
                          : '-'}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatCurrency(line.estimatedBrl, 'BRL')}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            aria-label={`Data prevista pagamento ${line.poNumber}`}
                            value={line.dueDateIso}
                            onChange={(e) => handleUpdateLineDueDate(line.id, e.target.value)}
                            className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                          {line.bucket !== 'FI_OPEN_MIRO' && (
                            <select
                              aria-label={`Prazo dias ${line.poNumber}`}
                              value={line.termDays}
                              onChange={(e) =>
                                handleUpdateLineTermDays(line.id, Number(e.target.value))
                              }
                              className="px-1.5 py-1 text-[10px] font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                            >
                              <option value={0}>0d (Vista)</option>
                              <option value={30}>+30d</option>
                              <option value={45}>+45d</option>
                              <option value={60}>+60d</option>
                              <option value={90}>+90d</option>
                            </select>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono font-bold text-[11px] border ${
                            line.isOverdue
                              ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {line.paymentMonthLabel}
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <StatusBadge
                          label={line.status}
                          tone={getCashFlowLineStatusTone(line.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 3: SHIPMENT LANDED COST & LOGISTICS EXPENSES (Custos por Embarque)
         ===================================================================== */}
      {activeSubView === 'LANDED_COSTS' && (
        <div className="space-y-5">
          {/* Shipment Landed Cost Breakdown Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr.payments.breakdownTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr.payments.breakdownSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportCashFlowExcel(filteredEntries)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {tr.payments.exportExcel}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colRefMfx}</th>
                    <th className="py-2.5 px-3 font-medium">ELEMENTO PEP</th>
                    <th className="py-2.5 px-3 font-medium">Fornecedor (NOME_FORNECEDOR)</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colFobOrig}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colFobBrl}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colFreightBrl}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colWarehouse}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colServices}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colTaxesBrl}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colTotalLanded}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{tr.payments.colLogFob}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 whitespace-nowrap">
                  {filteredProcesses.map((p) => {
                    const services =
                      p.brokerFee + p.trucking + p.liFee + p.demurrageTotal + p.afrmm;
                    const landed = p.brlFob + p.totalCostBrl + p.impostos;
                    return (
                      <tr key={p.ref} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                          {p.ref}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-bold text-[10px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border border-indigo-500/25">
                            {p.linha}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                          {p.exporter}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(p.invoiceValue, p.currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(p.brlFob, 'BRL')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(p.freightTotal, 'BRL')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(p.warehouse, 'BRL')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(services, 'BRL')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(p.impostos, 'BRL')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatCurrency(landed, 'BRL')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {p.pctCostFob}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Historical & Settled MIRO / FI & Logistics Cash Flow Ledger */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tr.payments.ledgerTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr.payments.ledgerSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={tr.payments.filterSourceAria}
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as typeof sourceFilter)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="ALL">{tr.payments.allSources}</option>
                  <option value="MIRO/FI">{tr.enums.financialSource.MIRO_FI}</option>
                  <option value="LOGISTICS">{tr.enums.financialSource.LOGISTICS}</option>
                  <option value="CUSTOMS/TAXES">{tr.enums.financialSource.CUSTOMS_TAXES}</option>
                </select>
                <select
                  aria-label={tr.payments.filterStatusAria}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="ALL">{tr.common.allStatuses}</option>
                  <option value="PAGO">{tr.enums.financialStatus.PAGO}</option>
                  <option value="A VENCER">{tr.enums.financialStatus.A_VENCER}</option>
                  <option value="VENCIDA">{tr.enums.financialStatus.VENCIDA}</option>
                  <option value="PROJETADO">{tr.enums.financialStatus.PROJETADO}</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colSource}</th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colPoRef}</th>
                    <th className="py-2.5 px-3 font-medium">ELEMENTO PEP</th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colPartner}</th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colDoc}</th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colCategory}</th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colDueDate}</th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colClearing}</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      {tr.payments.colOrigAmount}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      {tr.payments.colBrlValue}
                    </th>
                    <th className="py-2.5 px-3 font-medium">{tr.payments.colStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 whitespace-nowrap">
                  {filteredEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {translateFinancialSource(entry.source, lang)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {entry.reference}
                        </div>
                        {entry.processRef !== '-' && (
                          <div className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                            {entry.processRef}
                          </div>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3"
                        title={entry.pepDisplayLabel || entry.elementoPep}
                      >
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-bold text-[10px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border border-indigo-500/25">
                          {entry.elementoPep || 'SEM ELEMENTO PEP'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium">{entry.partner}</td>
                      <td className="py-2.5 px-3 font-mono">{entry.documentNumber}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {translateFinancialCategory(entry.category, lang)}
                      </td>
                      <td className="py-2.5 px-3 font-mono">{formatDateBr(entry.dueDate)}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400">
                        {entry.clearingDoc
                          ? `${entry.clearingDoc} (${formatDateBr(entry.clearingDate)})`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(entry.amount, entry.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(entry.amountBrl, 'BRL')}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge
                          label={translateFinancialStatus(entry.status, lang)}
                          tone={getFinancialStatusTone(entry.status)}
                        />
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
  );
};

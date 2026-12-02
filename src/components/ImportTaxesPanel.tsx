import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calculator,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FolderKanban,
  Landmark,
  Layers,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  FupItemRow,
  ImportTaxRegimeType,
  ImportTaxSimulatorAssumptions,
  ImportTaxStatusType,
  NcmTaxRateConfig,
  ShipmentProcessRow,
} from '../types/comex';
import {
  DEFAULT_IMPORT_TAX_ASSUMPTIONS,
  buildEstimatedImportTaxesReport,
} from '../utils/comexEngine';
import { formatCurrency, formatDateBr } from '../utils/sapParser';
import { exportImportTaxesWorkbook } from '../utils/exportReports';
import { useI18n } from '../i18n/I18nContext';

interface ImportTaxesPanelProps {
  items: FupItemRow[];
  allItems: FupItemRow[];
  processes: ShipmentProcessRow[];
  onSelectProcess?: (ref: string) => void;
}

type SubViewTab = 'monthly' | 'detailed' | 'summary';

const LS_TAX_ASSUMPTIONS_KEY = 'mfx_comex_import_tax_assumptions_v1';
const LS_NCM_RATES_KEY = 'mfx_comex_ncm_rate_overrides_v1';

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const ImportTaxesPanel: React.FC<ImportTaxesPanelProps> = ({
  items,
  allItems,
  processes,
  onSelectProcess,
}) => {
  const { lang } = useI18n();

  const [assumptions, setAssumptions] = useState<ImportTaxSimulatorAssumptions>(() => {
    const saved = readLocalJson<Partial<ImportTaxSimulatorAssumptions>>(
      LS_TAX_ASSUMPTIONS_KEY,
      {}
    );
    return {
      ...DEFAULT_IMPORT_TAX_ASSUMPTIONS,
      ...saved,
    };
  });

  const [ncmRateOverrides, setNcmRateOverrides] = useState<
    Record<string, Partial<NcmTaxRateConfig>>
  >(() => readLocalJson<Record<string, Partial<NcmTaxRateConfig>>>(LS_NCM_RATES_KEY, {}));

  const [activeSubView, setActiveSubView] = useState<SubViewTab>('monthly');
  const [ncmModalOpen, setNcmModalOpen] = useState<boolean>(false);
  const [ncmModalSearch, setNcmModalSearch] = useState<string>('');

  // Detailed view local filters
  const [detailSearch, setDetailSearch] = useState<string>('');
  const [regimeFilter, setRegimeFilter] = useState<'ALL' | ImportTaxRegimeType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ImportTaxStatusType>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  useEffect(() => {
    try {
      localStorage.setItem(LS_TAX_ASSUMPTIONS_KEY, JSON.stringify(assumptions));
    } catch {
      // ignore storage quota errors
    }
  }, [assumptions]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_NCM_RATES_KEY, JSON.stringify(ncmRateOverrides));
    } catch {
      // ignore storage quota errors
    }
  }, [ncmRateOverrides]);

  const report = useMemo(
    () =>
      buildEstimatedImportTaxesReport(items, processes, {
        allItems,
        assumptions,
        ncmRateOverrides,
        lang,
      }),
    [items, allItems, processes, assumptions, ncmRateOverrides, lang]
  );

  const filteredDetailLines = useMemo(() => {
    const q = detailSearch.trim().toLowerCase();
    return report.lines.filter((line) => {
      if (regimeFilter !== 'ALL' && line.taxRegime !== regimeFilter) return false;
      if (statusFilter !== 'ALL' && line.taxStatus !== statusFilter) return false;
      if (monthFilter !== 'ALL' && line.disbursementMonthKey !== monthFilter) return false;
      if (q) {
        const hay = [
          line.processRef,
          line.poNumber,
          line.supplierName,
          line.elementoPep,
          line.pepDisplayLabel,
          line.ncm,
          line.materialCode,
          line.materialDesc,
          line.atoConcessorio,
          line.diNumber,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.lines, detailSearch, regimeFilter, statusFilter, monthFilter]);

  const filteredTotals = useMemo(() => {
    const round2 = (v: number) => Math.round(v * 100) / 100;
    return {
      vaBrl: round2(filteredDetailLines.reduce((s, l) => s + l.valorAduaneiroBrl, 0)),
      iiBrl: round2(filteredDetailLines.reduce((s, l) => s + l.iiBrl, 0)),
      ipiBrl: round2(filteredDetailLines.reduce((s, l) => s + l.ipiBrl, 0)),
      pisBrl: round2(filteredDetailLines.reduce((s, l) => s + l.pisBrl, 0)),
      cofinsBrl: round2(filteredDetailLines.reduce((s, l) => s + l.cofinsBrl, 0)),
      icmsBrl: round2(filteredDetailLines.reduce((s, l) => s + l.icmsBrl, 0)),
      afrmmBrl: round2(filteredDetailLines.reduce((s, l) => s + l.afrmmBrl, 0)),
      siscomexBrl: round2(filteredDetailLines.reduce((s, l) => s + l.siscomexBrl, 0)),
      totalTaxesBrl: round2(filteredDetailLines.reduce((s, l) => s + l.totalTaxesBrl, 0)),
      drawbackSavingsBrl: round2(
        filteredDetailLines.reduce((s, l) => s + l.drawbackSavingsBrl, 0)
      ),
    };
  }, [filteredDetailLines]);

  const filteredNcmCatalog = useMemo(() => {
    const q = ncmModalSearch.trim().toLowerCase();
    if (!q) return report.ncmRateCatalog;
    return report.ncmRateCatalog.filter(
      (c) =>
        c.ncm.toLowerCase().includes(q) ||
        (c.sampleDescription || '').toLowerCase().includes(q)
    );
  }, [report.ncmRateCatalog, ncmModalSearch]);

  const customOverrideCount = Object.keys(ncmRateOverrides).length;

  const handleUpdateNcmField = (
    ncm: string,
    field: 'iiPct' | 'ipiPct' | 'pisPct' | 'cofinsPct' | 'icmsPct',
    rawVal: string,
    currentConfig: NcmTaxRateConfig
  ) => {
    const parsed = parseFloat(rawVal);
    const val = Number.isFinite(parsed) ? Math.max(0, Math.min(90, parsed)) : 0;
    setNcmRateOverrides((prev) => ({
      ...prev,
      [ncm]: {
        iiPct: currentConfig.iiPct,
        ipiPct: currentConfig.ipiPct,
        pisPct: currentConfig.pisPct,
        cofinsPct: currentConfig.cofinsPct,
        icmsPct: currentConfig.icmsPct,
        ...(prev[ncm] || {}),
        [field]: val,
      },
    }));
  };

  const handleResetSingleNcm = (ncm: string) => {
    setNcmRateOverrides((prev) => {
      const next = { ...prev };
      delete next[ncm];
      return next;
    });
  };

  const breakdownTotal = Math.max(1, report.kpis.totalEstimatedTaxesBrl);
  const icmsSharePct = Math.round((report.kpis.breakdown.icmsBrl / breakdownTotal) * 100);
  const iiIpiSharePct = Math.round((report.kpis.breakdown.iiIpiBrl / breakdownTotal) * 100);
  const pisCofinsSharePct = Math.round(
    (report.kpis.breakdown.pisCofinsBrl / breakdownTotal) * 100
  );
  const afrmmSiscSharePct = Math.max(
    0,
    100 - icmsSharePct - iiIpiSharePct - pisCofinsSharePct
  );

  return (
    <div className="space-y-5">
      {/* Top Simulator & Filter Strip */}
      <section className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-4 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Previsão de Impostos de Importação &amp; Desembolso Aduaneiro (DI / Numerário)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cálculo em cascata (II, IPI, PIS, COFINS, ICMS por dentro, AFRMM e Siscomex) combinando DIs registradas no SAP com estimativa futura por NCM e suspensão via Drawback (Ato Concessório).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Ocultar Recebidos (MIGO OK) Toggle */}
            <button
              type="button"
              onClick={() =>
                setAssumptions((prev) => ({
                  ...prev,
                  hideReceivedMigo: !prev.hideReceivedMigo,
                }))
              }
              aria-pressed={assumptions.hideReceivedMigo}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                assumptions.hideReceivedMigo
                  ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200 shadow-2xs'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {assumptions.hideReceivedMigo ? (
                <EyeOff className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span>
                {assumptions.hideReceivedMigo
                  ? 'Ocultar Recebidos (MIGO OK): ATIVO'
                  : 'Exibindo Histórico Completo (Incl. MIGO OK)'}
              </span>
              <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300">
                {report.hiddenReceivedMigoCount} MIGO
              </span>
            </button>

            {/* Button: Configurar Alíquotas por NCM */}
            <button
              type="button"
              onClick={() => setNcmModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Configurar Alíquotas por NCM</span>
              <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md bg-indigo-600 text-white">
                {report.ncmRateCatalog.length} NCMs
                {customOverrideCount > 0 ? ` · ${customOverrideCount} edit.` : ''}
              </span>
            </button>

            {/* One-Click Export (.xlsx) */}
            <button
              type="button"
              onClick={() => exportImportTaxesWorkbook(report)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Exportar Previsão de Impostos (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Live Ptax & Assumptions Bar */}
        <div className="pt-3 border-t border-slate-200/75 dark:border-slate-800/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
              <label
                htmlFor="tax-sim-usd-ptax"
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                USD Ptax (R$):
              </label>
              <input
                id="tax-sim-usd-ptax"
                type="number"
                step="0.01"
                min="1"
                max="20"
                value={assumptions.usdPtax}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    setAssumptions((p) => ({ ...p, usdPtax: val }));
                  }
                }}
                className="w-18 px-2 py-0.5 text-xs font-mono tabular-nums font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
              <label
                htmlFor="tax-sim-eur-ptax"
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                EUR Ptax (R$):
              </label>
              <input
                id="tax-sim-eur-ptax"
                type="number"
                step="0.01"
                min="1"
                max="25"
                value={assumptions.eurPtax}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    setAssumptions((p) => ({ ...p, eurPtax: val }));
                  }
                }}
                className="w-18 px-2 py-0.5 text-xs font-mono tabular-nums font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
              <label
                htmlFor="tax-sim-freight-pct"
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                Default Freight+Ins (% FOB):
              </label>
              <input
                id="tax-sim-freight-pct"
                type="number"
                step="0.5"
                min="0"
                max="50"
                value={assumptions.defaultFreightInsPct}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val) && val >= 0) {
                    setAssumptions((p) => ({ ...p, defaultFreightInsPct: val }));
                  }
                }}
                className="w-16 px-2 py-0.5 text-xs font-mono tabular-nums font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
              <label
                htmlFor="tax-sim-siscomex"
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                Taxa Siscomex (R$/Adição):
              </label>
              <input
                id="tax-sim-siscomex"
                type="number"
                step="1"
                min="0"
                max="2000"
                value={assumptions.siscomexFeePerAdditionBrl}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val) && val >= 0) {
                    setAssumptions((p) => ({ ...p, siscomexFeePerAdditionBrl: val }));
                  }
                }}
                className="w-20 px-2 py-0.5 text-xs font-mono tabular-nums font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            {/* ICMS State Rule Preset & Drawback ICMS toggle */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                ICMS Padrão:
              </span>
              <button
                type="button"
                onClick={() => setAssumptions((p) => ({ ...p, defaultIcmsPct: 18 }))}
                className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-semibold cursor-pointer ${
                  assumptions.defaultIcmsPct === 18
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                18%
              </button>
              <button
                type="button"
                onClick={() => setAssumptions((p) => ({ ...p, defaultIcmsPct: 20.5 }))}
                className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-semibold cursor-pointer ${
                  assumptions.defaultIcmsPct === 20.5
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                20.5% (BA)
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={assumptions.chargeIcmsOnDrawback}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    chargeIcmsOnDrawback: e.target.checked,
                  }))
                }
                className="accent-cyan-600 rounded"
              />
              <span>Cobrar ICMS no Drawback</span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              setAssumptions(DEFAULT_IMPORT_TAX_ASSUMPTIONS);
              setNcmRateOverrides({});
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Premissas</span>
          </button>
        </div>
      </section>

      {/* 4 Executive Tax KPI Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Estimated Taxes (Pending / Upcoming) */}
        <div className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                Total Impostos Previstos (Numerário DI)
              </span>
              <div className="font-display font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {formatCurrency(report.kpis.totalEstimatedTaxesBrl, 'BRL')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Previsão:{' '}
              <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(report.kpis.totalForecastOnlyTaxesBrl, 'BRL')}
              </strong>
            </span>
            <span>·</span>
            <span>
              Carga Efetiva:{' '}
              <strong className="font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
                {report.kpis.effectiveTaxBurdenPct.toFixed(1)}% s/ VA
              </strong>
            </span>
          </div>
        </div>

        {/* Card 2: Next 30 Days / Current Month Tax Cash Needed */}
        <div className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                Caixa p/ Impostos (Próx. 30 Dias / {report.kpis.currentMonthLabel})
              </span>
              <div className="font-display font-mono tabular-nums text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                {formatCurrency(report.kpis.next30DaysTaxesBrl, 'BRL')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Valor Aduaneiro Total:{' '}
              <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(report.kpis.totalValorAduaneiroBrl, 'BRL')}
              </strong>
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">{report.lines.length} itens</span>
          </div>
        </div>

        {/* Card 3: Drawback Tax Savings (Ato Concessório) */}
        <div className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                Economia Drawback (Ato Concessório)
              </span>
              <div className="font-display font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(report.kpis.drawbackSavingsBrl, 'BRL')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Drawback:{' '}
              <strong className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {report.kpis.drawbackItemCount} itens
              </strong>
            </span>
            <span>·</span>
            <span>
              Integral:{' '}
              <strong className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {report.kpis.integralItemCount} itens
              </strong>
            </span>
          </div>
        </div>

        {/* Card 4: Breakdown by Tax Type */}
        <div className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Composição por Tributo (BRL)
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                4 Grupos
              </span>
            </div>

            {/* Proportional Visual Bar */}
            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex mt-2.5">
              <div
                style={{ width: `${icmsSharePct}%` }}
                className="bg-violet-500 h-full"
                title={`ICMS: ${formatCurrency(report.kpis.breakdown.icmsBrl, 'BRL')}`}
              />
              <div
                style={{ width: `${iiIpiSharePct}%` }}
                className="bg-cyan-500 h-full"
                title={`II + IPI: ${formatCurrency(report.kpis.breakdown.iiIpiBrl, 'BRL')}`}
              />
              <div
                style={{ width: `${pisCofinsSharePct}%` }}
                className="bg-amber-500 h-full"
                title={`PIS + COFINS: ${formatCurrency(report.kpis.breakdown.pisCofinsBrl, 'BRL')}`}
              />
              <div
                style={{ width: `${afrmmSiscSharePct}%` }}
                className="bg-emerald-500 h-full"
                title={`AFRMM + Siscomex: ${formatCurrency(report.kpis.breakdown.afrmmSiscomexBrl, 'BRL')}`}
              />
            </div>
          </div>

          <div className="space-y-1 mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-violet-600 dark:text-violet-400 font-semibold">ICMS (Por Dentro)</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(report.kpis.breakdown.icmsBrl, 'BRL')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-cyan-600 dark:text-cyan-400 font-semibold">II + IPI</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(report.kpis.breakdown.iiIpiBrl, 'BRL')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-600 dark:text-amber-400 font-semibold">PIS + COFINS</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(report.kpis.breakdown.pisCofinsBrl, 'BRL')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                AFRMM + Siscomex
              </span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatCurrency(report.kpis.breakdown.afrmmSiscomexBrl, 'BRL')}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Sub-Views Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sub-visões de Impostos de Importação"
          className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'monthly'}
            onClick={() => setActiveSubView('monthly')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeSubView === 'monthly'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>1. Cronograma Mensal de Impostos (Financeiro)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'detailed'}
            onClick={() => setActiveSubView('detailed')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeSubView === 'detailed'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>2. Detalhamento por Embarque / PO / NCM ({report.lines.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'summary'}
            onClick={() => setActiveSubView('summary')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeSubView === 'summary'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>3. Resumo por NCM &amp; Elemento PEP</span>
          </button>
        </div>

        {monthFilter !== 'ALL' && (
          <button
            type="button"
            onClick={() => setMonthFilter('ALL')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 cursor-pointer"
          >
            <span>Filtro Mês: {monthFilter}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* SUB-VIEW 1: MONTHLY TAX CASH FLOW */}
      {activeSubView === 'monthly' && (
        <div className="space-y-5">
          {/* Stacked Bar Chart */}
          <section className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Projeção Mensal de Desembolso de Impostos (BRL) — Empilhado por Tributo
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Competência baseada na Data de Desembaraço / ETA dos embarques ou Entrega Prevista do PO (-7 dias p/ nacionalização).
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {report.monthlySchedule.length} meses com desembolso
              </div>
            </div>

            {report.monthlySchedule.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                Nenhum desembolso de imposto projetado para os filtros selecionados.
              </div>
            ) : (
              <div className="h-76 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={report.monthlySchedule}
                    margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis
                      dataKey="monthLabel"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v: number) =>
                        v >= 1000000
                          ? `R$ ${(v / 1000000).toFixed(1)}M`
                          : v >= 1000
                            ? `R$ ${(v / 1000).toFixed(0)}k`
                            : `R$ ${v}`
                      }
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        formatCurrency(Number(val) || 0, 'BRL'),
                        String(name || ''),
                      ]}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid rgba(148,163,184,0.3)',
                        backgroundColor: 'rgba(15, 23, 42, 0.95)',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="iiBrl"
                      name="II (Imp. Importação)"
                      stackId="taxes"
                      fill="#06b6d4"
                    />
                    <Bar
                      dataKey="ipiBrl"
                      name="IPI"
                      stackId="taxes"
                      fill="#3b82f6"
                    />
                    <Bar
                      dataKey="pisCofinsBrl"
                      name="PIS + COFINS"
                      stackId="taxes"
                      fill="#f59e0b"
                    />
                    <Bar
                      dataKey="icmsBrl"
                      name="ICMS (Por Dentro)"
                      stackId="taxes"
                      fill="#8b5cf6"
                    />
                    <Bar
                      dataKey="afrmmSiscomexBrl"
                      name="AFRMM + Siscomex"
                      stackId="taxes"
                      fill="#10b981"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Monthly Tax Table (Columns for each month MMM/YYYY + Breakdown per Tax) */}
          <section className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Matriz Mensal de Desembolso Aduaneiro por Tributo (MMM/YYYY)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Clique no cabeçalho de qualquer mês para filtrar os itens daquele mês no Detalhamento.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Total Numerário: {formatCurrency(report.kpis.totalEstimatedTaxesBrl, 'BRL')}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-3 text-left font-semibold sticky left-0 bg-slate-50 dark:bg-slate-950 z-10 min-w-[200px]">
                      Tributo / Rubrica Aduaneira
                    </th>
                    {report.monthlySchedule.map((m) => (
                      <th
                        key={m.monthKey}
                        className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold min-w-[125px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMonthFilter(m.monthKey);
                            setActiveSubView('detailed');
                          }}
                          className="hover:text-cyan-600 dark:hover:text-cyan-400 underline-offset-2 hover:underline cursor-pointer"
                          title={`Ver ${m.itemCount} itens de ${m.monthLabel}`}
                        >
                          {m.monthLabel}
                        </button>
                        <div className="text-[10px] font-normal text-slate-400">
                          {m.processOrPoCount} proc/PO · {m.itemCount} it.
                        </div>
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white bg-slate-100/80 dark:bg-slate-800/60 min-w-[140px]">
                      Total Acumulado
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                  <tr className="bg-slate-50/50 dark:bg-slate-900/40 text-slate-500 dark:text-slate-400">
                    <td className="py-2 px-3 font-sans font-medium sticky left-0 bg-white dark:bg-slate-900">
                      Valor Aduaneiro Base (CIF BRL)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.valorAduaneiroBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.totalValorAduaneiroBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-cyan-700 dark:text-cyan-300 sticky left-0 bg-white dark:bg-slate-900">
                      II (Imposto de Importação)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.iiBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.iiBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-blue-700 dark:text-blue-300 sticky left-0 bg-white dark:bg-slate-900">
                      IPI (Imp. Prod. Industrializados)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.ipiBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.ipiBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-amber-700 dark:text-amber-300 sticky left-0 bg-white dark:bg-slate-900">
                      PIS Importação
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.pisBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.pisBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-amber-700 dark:text-amber-300 sticky left-0 bg-white dark:bg-slate-900">
                      COFINS Importação
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.cofinsBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.cofinsBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-violet-700 dark:text-violet-300 sticky left-0 bg-white dark:bg-slate-900">
                      ICMS (Cálculo Por Dentro)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.icmsBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.icmsBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-emerald-700 dark:text-emerald-300 sticky left-0 bg-white dark:bg-slate-900">
                      AFRMM (8% Frete Marítimo)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.afrmmBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.afrmmBrl, 'BRL')}
                    </td>
                  </tr>

                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-semibold text-slate-700 dark:text-slate-300 sticky left-0 bg-white dark:bg-slate-900">
                      Taxa Siscomex
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right">
                        {formatCurrency(m.siscomexBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-semibold bg-slate-50 dark:bg-slate-800/40">
                      {formatCurrency(report.kpis.breakdown.siscomexBrl, 'BRL')}
                    </td>
                  </tr>

                  {/* Total Cash Needed Row */}
                  <tr className="bg-cyan-500/10 dark:bg-cyan-500/15 font-bold text-slate-900 dark:text-white border-t-2 border-cyan-500/40">
                    <td className="py-2.5 px-3 font-sans font-bold sticky left-0 bg-cyan-50 dark:bg-slate-900">
                      Total Numerário Impostos (BRL)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2.5 px-3 text-right text-cyan-800 dark:text-cyan-200">
                        {formatCurrency(m.totalTaxesBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-right text-cyan-900 dark:text-cyan-100 bg-cyan-500/20">
                      {formatCurrency(report.kpis.totalEstimatedTaxesBrl, 'BRL')}
                    </td>
                  </tr>

                  {/* Drawback Savings Row */}
                  <tr className="bg-emerald-500/5 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                    <td className="py-2 px-3 font-sans font-semibold sticky left-0 bg-white dark:bg-slate-900">
                      Economia Drawback Suspenso (ROI AC)
                    </td>
                    {report.monthlySchedule.map((m) => (
                      <td key={m.monthKey} className="py-2 px-3 text-right font-semibold">
                        {formatCurrency(m.drawbackSavingsBrl, 'BRL')}
                      </td>
                    ))}
                    <td className="py-2 px-3 text-right font-bold bg-emerald-500/10">
                      {formatCurrency(report.kpis.drawbackSavingsBrl, 'BRL')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUB-VIEW 2: DETAILED TAX SCHEDULE BY SHIPMENT / PO / NCM */}
      {activeSubView === 'detailed' && (
        <section className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Filtrar tabela detalhada de impostos"
                placeholder="Filtrar por PO, Ref MFX, Fornecedor, Elemento PEP, NCM, AC..."
                value={detailSearch}
                onChange={(e) => setDetailSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar por Regime Tributário"
                value={regimeFilter}
                onChange={(e) =>
                  setRegimeFilter(e.target.value as 'ALL' | ImportTaxRegimeType)
                }
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Todos Regimes (Drawback + Integral)</option>
                <option value="DRAWBACK">Somente DRAWBACK (Suspensão/Isenção)</option>
                <option value="INTEGRAL">Somente RECOLHIMENTO INTEGRAL</option>
              </select>

              <select
                aria-label="Filtrar por Status do Cálculo"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | ImportTaxStatusType)
                }
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Todos Status (Estimado + Realizado DI)</option>
                <option value="ESTIMADO">Somente ESTIMADO (Previsão)</option>
                <option value="REALIZADO_DI">Somente REALIZADO (DI Registrada)</option>
              </select>

              <select
                aria-label="Filtrar por Mês de Desembolso"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Todos os Meses ({report.monthlySchedule.length})</option>
                {report.monthlySchedule.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.monthLabel} ({m.itemCount} itens)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    Status
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    Mês Previsão
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    Ref MFX
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    PO
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    Fornecedor
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    Elemento PEP
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    NCM
                  </th>
                  <th className="py-2.5 px-2.5 text-left font-semibold whitespace-nowrap">
                    Regime
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    Valor Aduaneiro
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    II
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    IPI
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    PIS
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    COFINS
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    ICMS
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    AFRMM
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                    Siscomex
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-bold whitespace-nowrap text-slate-900 dark:text-white">
                    Total Impostos
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
                    Economia Drawback
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {filteredDetailLines.length === 0 ? (
                  <tr>
                    <td
                      colSpan={18}
                      className="py-10 text-center text-slate-400 text-xs"
                    >
                      Nenhum item encontrado para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  filteredDetailLines.map((line) => (
                    <tr
                      key={line.id}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            line.taxStatus === 'REALIZADO_DI'
                              ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300'
                              : 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-300'
                          }`}
                        >
                          {line.taxStatusLabel}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {line.disbursementMonthLabel}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatDateBr(line.disbursementDateIso)}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap">
                        {line.processRef !== '-' && onSelectProcess ? (
                          <button
                            type="button"
                            onClick={() => onSelectProcess(line.processRef)}
                            className="font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                          >
                            {line.processRef}
                          </button>
                        ) : (
                          <span className="text-slate-400">{line.processRef}</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                        {line.poNumber}
                        <span className="text-[10px] text-slate-400 ml-1">
                          /{line.itemNumber}
                        </span>
                      </td>
                      <td
                        className="py-2 px-2.5 max-w-[170px] truncate text-slate-800 dark:text-slate-200"
                        title={line.supplierName}
                      >
                        {line.supplierName}
                      </td>
                      <td
                        className="py-2 px-2.5 max-w-[180px] truncate font-mono tabular-nums text-slate-700 dark:text-slate-300"
                        title={line.pepDisplayLabel}
                      >
                        {line.pepDisplayLabel}
                      </td>
                      <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setNcmModalSearch(line.ncm);
                            setNcmModalOpen(true);
                          }}
                          className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          title={`Alíquotas NCM ${line.ncm}: II ${line.iiRatePct}% | IPI ${line.ipiRatePct}% | PIS ${line.pisRatePct}% | COF ${line.cofinsRatePct}% | ICMS ${line.icmsRatePct}%`}
                        >
                          {line.ncm}
                        </button>
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            line.taxRegime === 'DRAWBACK'
                              ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {line.taxRegimeLabel}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.valorAduaneiroBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.iiBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.ipiBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.pisBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.cofinsBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.icmsBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.afrmmBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(line.siscomexBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap font-bold text-slate-900 dark:text-white">
                        {formatCurrency(line.totalTaxesBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-300">
                        {line.drawbackSavingsBrl > 0
                          ? formatCurrency(line.drawbackSavingsBrl, 'BRL')
                          : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredDetailLines.length > 0 && (
                <tfoot className="bg-slate-100 dark:bg-slate-950 border-t-2 border-slate-300 dark:border-slate-700 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  <tr>
                    <td colSpan={8} className="py-2.5 px-2.5 font-sans">
                      Total Filtrado ({filteredDetailLines.length} itens)
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.vaBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.iiBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.ipiBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.pisBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.cofinsBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.icmsBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.afrmmBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      {formatCurrency(filteredTotals.siscomexBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-cyan-700 dark:text-cyan-300">
                      {formatCurrency(filteredTotals.totalTaxesBrl, 'BRL')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-emerald-700 dark:text-emerald-300">
                      {formatCurrency(filteredTotals.drawbackSavingsBrl, 'BRL')}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* SUB-VIEW 3: SUMMARY BY NCM & ELEMENTO PEP */}
      {activeSubView === 'summary' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Summary by ELEMENTO PEP (Project Number) */}
          <section className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Resumo Tributário &amp; Drawback por Projeto (ELEMENTO PEP)
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {report.pepSummaries.length} projetos
              </span>
            </div>

            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold">
                      Projeto (ELEMENTO PEP)
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">
                      Itens (DB / Int)
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">
                      Cobertura AC
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">
                      Valor Aduaneiro
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-bold text-slate-900 dark:text-white">
                      Impostos (BRL)
                    </th>
                    <th className="py-2.5 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                      Economia Drawback
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                  {report.pepSummaries.map((pep) => (
                    <tr
                      key={pep.elementoPep}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2 px-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {pep.pepDisplayLabel}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {pep.poCount} POs · {pep.shipmentCount} Embarques
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        {pep.itemCount} ({pep.drawbackItemCount} DB / {pep.integralItemCount} Int)
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            pep.drawbackCoveragePct >= 75
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : pep.drawbackCoveragePct > 0
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {pep.drawbackCoveragePct.toFixed(0)}%
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        {formatCurrency(pep.valorAduaneiroBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-bold text-slate-900 dark:text-white">
                        {formatCurrency(pep.totalTaxesBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatCurrency(pep.drawbackSavingsBrl, 'BRL')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Summary by NCM */}
          <section className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Carga Tributária &amp; Alíquotas Aplicadas por NCM
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNcmModalOpen(true)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Editar Alíquotas NCM
              </button>
            </div>

            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold">NCM / Material</th>
                    <th className="py-2.5 px-2 text-right font-semibold">
                      Alíquotas (II/IPI/PIS/COF/ICMS)
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">
                      Valor Aduaneiro
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-bold text-slate-900 dark:text-white">
                      Impostos (BRL)
                    </th>
                    <th className="py-2.5 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                      Economia DB
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                  {report.ncmSummaries.map((row) => (
                    <tr
                      key={row.ncm}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {row.ncm}
                          </span>
                          <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {row.itemCount} it.
                          </span>
                        </div>
                        <div
                          className="text-[10px] font-sans text-slate-400 max-w-[200px] truncate"
                          title={row.sampleDescription}
                        >
                          {row.sampleDescription}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right text-[11px] text-slate-600 dark:text-slate-300">
                        {row.iiRatePct}% / {row.ipiRatePct}% / {row.pisRatePct}% /{' '}
                        {row.cofinsRatePct}% / {row.icmsRatePct}%
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        {formatCurrency(row.valorAduaneiroBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-2.5 text-right font-bold text-slate-900 dark:text-white">
                        {formatCurrency(row.totalTaxesBrl, 'BRL')}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatCurrency(row.drawbackSavingsBrl, 'BRL')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* NCM TAX RATE SIMULATOR MODAL */}
      {ncmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Configurar Alíquotas por NCM"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col max-h-[86vh] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Simulador &amp; Configuração de Alíquotas por NCM (FUP_NCMS)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ajuste as alíquotas de II %, IPI %, PIS %, COFINS % e ICMS % por NCM. As alterações são salvas automaticamente e recalculam toda a previsão em tempo real.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNcmModalOpen(false)}
                aria-label="Fechar modal de alíquotas por NCM"
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Buscar NCM no simulador"
                  placeholder="Buscar código NCM ou descrição do material..."
                  value={ncmModalSearch}
                  onChange={(e) => setNcmModalSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {customOverrideCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setNcmRateOverrides({})}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar Todas NCMs ({customOverrideCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNcmModalOpen(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Concluir e Aplicar</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4 text-left font-semibold">Código NCM</th>
                    <th className="py-2.5 px-3 text-left font-semibold">
                      Descrição Amostra / Itens
                    </th>
                    <th className="py-2.5 px-2.5 text-left font-semibold">Origem</th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">II (%)</th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">IPI (%)</th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">PIS (%)</th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">COFINS (%)</th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">ICMS (%)</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {filteredNcmCatalog.map((cfg) => {
                    const hasCustom = Boolean(ncmRateOverrides[cfg.ncm]);
                    return (
                      <tr
                        key={cfg.ncm}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2 px-4 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {cfg.ncm}
                        </td>
                        <td className="py-2 px-3">
                          <div
                            className="max-w-[260px] truncate text-slate-700 dark:text-slate-200"
                            title={cfg.sampleDescription}
                          >
                            {cfg.sampleDescription}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {cfg.itemCount || 0} itens na planilha FUP
                          </div>
                        </td>
                        <td className="py-2 px-2.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                              cfg.source === 'OVERRIDE_USUARIO'
                                ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                : cfg.source === 'HISTORICO_SAP'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {cfg.source === 'OVERRIDE_USUARIO'
                              ? 'Editado Manual'
                              : cfg.source === 'HISTORICO_SAP'
                                ? 'Histórico SAP'
                                : 'Padrão Brasil'}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="60"
                            aria-label={`Alíquota II para NCM ${cfg.ncm}`}
                            value={cfg.iiPct}
                            onChange={(e) =>
                              handleUpdateNcmField(cfg.ncm, 'iiPct', e.target.value, cfg)
                            }
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="60"
                            aria-label={`Alíquota IPI para NCM ${cfg.ncm}`}
                            value={cfg.ipiPct}
                            onChange={(e) =>
                              handleUpdateNcmField(cfg.ncm, 'ipiPct', e.target.value, cfg)
                            }
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            max="20"
                            aria-label={`Alíquota PIS para NCM ${cfg.ncm}`}
                            value={cfg.pisPct}
                            onChange={(e) =>
                              handleUpdateNcmField(cfg.ncm, 'pisPct', e.target.value, cfg)
                            }
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            max="30"
                            aria-label={`Alíquota COFINS para NCM ${cfg.ncm}`}
                            value={cfg.cofinsPct}
                            onChange={(e) =>
                              handleUpdateNcmField(
                                cfg.ncm,
                                'cofinsPct',
                                e.target.value,
                                cfg
                              )
                            }
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="40"
                            aria-label={`Alíquota ICMS para NCM ${cfg.ncm}`}
                            value={cfg.icmsPct}
                            onChange={(e) =>
                              handleUpdateNcmField(cfg.ncm, 'icmsPct', e.target.value, cfg)
                            }
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-4 text-right">
                          {hasCustom ? (
                            <button
                              type="button"
                              onClick={() => handleResetSingleNcm(cfg.ncm)}
                              className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                            >
                              Restaurar
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Auto</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

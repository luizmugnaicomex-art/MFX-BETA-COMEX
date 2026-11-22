import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  Edit3,
  FileCheck2,
  FolderKanban,
  Layers,
  Plus,
  Search,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AtoConcessorioMeta,
  DrawbackAcSummaryCard,
  DrawbackCoverageStatus,
  DrawbackItemBalanceRow,
  DrawbackItemGovernance,
  EngineeringGateStatus,
  FupItemRow,
} from '../types/comex';
import { buildDrawbackAnalytics } from '../utils/comexEngine';
import { formatCurrency } from '../utils/sapParser';
import { exportDrawbackBrokerPackage } from '../utils/exportReports';
import { useI18n } from '../i18n/I18nContext';

const formatBrl = (val: number) => formatCurrency(val, 'BRL');
const formatUsd = (val: number) => formatCurrency(val, 'USD');
const formatNumber = (val: number) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(val || 0);

interface DrawbackControlPanelProps {
  items: FupItemRow[];
  acMetaMap: Record<string, AtoConcessorioMeta>;
  qtdAcOverrides: Record<string, number>;
  governanceMap: Record<string, DrawbackItemGovernance>;
  onSaveAcMeta: (acNumber: string, meta: AtoConcessorioMeta) => void;
  onUpdateQtdAc: (key: string, value: number) => void;
  onSaveGovernance: (itemKey: string, gov: DrawbackItemGovernance) => void;
  onSelectProcess: (processRef: string) => void;
}

type SubTabId = 'acs' | 'items' | 'peps';
type ItemQuickFilter = 'ALL' | 'OVERBOOKED' | 'PENDING_LAUDO' | 'MISSING_AC';

const GATE_ORDER: EngineeringGateStatus[] = [
  'PRELIMINARY_BOM',
  'FROZEN_BOM',
  'REPORT_PENDING',
  'REPORT_READY',
  'APPROVED_IN_AC',
];

function gateBadgeClass(gate: EngineeringGateStatus): string {
  switch (gate) {
    case 'APPROVED_IN_AC':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'REPORT_READY':
      return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30';
    case 'FROZEN_BOM':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case 'REPORT_PENDING':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'PRELIMINARY_BOM':
    default:
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30';
  }
}

function coverageBadgeClass(status: DrawbackCoverageStatus): string {
  switch (status) {
    case 'OVERBOOKED':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40 font-bold';
    case 'PENDING_LAUDO':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'LOW_BALANCE':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'OK':
    default:
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
}

export const DrawbackControlPanel: React.FC<DrawbackControlPanelProps> = ({
  items,
  acMetaMap,
  qtdAcOverrides,
  governanceMap,
  onSaveAcMeta,
  onUpdateQtdAc,
  onSaveGovernance,
  onSelectProcess,
}) => {
  const { tr, fmt } = useI18n();
  const [subTab, setSubTab] = useState<SubTabId>('acs');
  const [quickFilter, setQuickFilter] = useState<ItemQuickFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal state for Register / Edit Ato Concessório
  const [modalOpen, setModalOpen] = useState(false);
  const [formAcNumber, setFormAcNumber] = useState('');
  const [formModality, setFormModality] = useState<'SUSPENSAO' | 'ISENCAO'>('SUSPENSAO');
  const [formExpiration, setFormExpiration] = useState('');
  const [formNextCut, setFormNextCut] = useState('');
  const [formExportCommit, setFormExportCommit] = useState('0');
  const [formExportRealized, setFormExportRealized] = useState('0');
  const [formLinkedPeps, setFormLinkedPeps] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const analytics = useMemo(
    () => buildDrawbackAnalytics(items, acMetaMap, qtdAcOverrides, governanceMap),
    [items, acMetaMap, qtdAcOverrides, governanceMap]
  );

  const openAcModal = (card?: DrawbackAcSummaryCard) => {
    if (card) {
      const existing = acMetaMap[card.acNumber];
      setFormAcNumber(card.acNumber);
      setFormModality(card.modality);
      setFormExpiration(card.expirationDate);
      setFormNextCut(card.nextAmendmentWindowDate || analytics.kpis.nextBiweeklyCutDate);
      setFormExportCommit(String(Math.round(card.exportCommitmentUsd)));
      setFormExportRealized(String(Math.round(card.exportRealizedUsd)));
      setFormLinkedPeps(card.linkedPeps.join(', '));
      setFormNotes(card.notes || existing?.notes || '');
    } else {
      setFormAcNumber('20260045000');
      setFormModality('SUSPENSAO');
      setFormExpiration('2027-06-30');
      setFormNextCut(analytics.kpis.nextBiweeklyCutDate);
      setFormExportCommit('450000');
      setFormExportRealized('120000');
      setFormLinkedPeps('PETROBRAS LOTE 2 - RO300-P3');
      setFormNotes('');
    }
    setModalOpen(true);
  };

  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAc = formAcNumber.trim();
    if (!cleanAc) return;
    const peps = formLinkedPeps
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onSaveAcMeta(cleanAc, {
      acNumber: cleanAc,
      modality: formModality,
      expirationDate: formExpiration || '2027-06-30',
      linkedPeps: peps,
      exportCommitmentUsd: Math.max(0, Number(formExportCommit) || 0),
      exportRealizedUsd: Math.max(0, Number(formExportRealized) || 0),
      nextAmendmentWindowDate: formNextCut || analytics.kpis.nextBiweeklyCutDate,
      notes: formNotes.trim(),
    });
    setModalOpen(false);
  };

  const updateItemGovernance = (
    row: DrawbackItemBalanceRow,
    patch: Partial<DrawbackItemGovernance>
  ) => {
    const current = governanceMap[row.itemKey];
    const todayIso = new Date().toISOString().slice(0, 10);
    onSaveGovernance(row.itemKey, {
      itemKey: row.itemKey,
      engineeringStatus: patch.engineeringStatus ?? current?.engineeringStatus ?? row.engineeringStatus,
      technicalLossPct:
        patch.technicalLossPct !== undefined
          ? patch.technicalLossPct
          : current?.technicalLossPct ?? row.technicalLossPct,
      safetyBufferPct:
        patch.safetyBufferPct !== undefined
          ? patch.safetyBufferPct
          : current?.safetyBufferPct ?? row.safetyBufferPct,
      standardizedSiscomexDesc:
        patch.standardizedSiscomexDesc !== undefined
          ? patch.standardizedSiscomexDesc
          : current?.standardizedSiscomexDesc ?? row.standardizedSiscomexDesc,
      lastReportRevisionDate: todayIso,
    });
  };

  const filteredItemRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return analytics.allItems.filter((row) => {
      if (quickFilter === 'OVERBOOKED' && row.coverageStatus !== 'OVERBOOKED') return false;
      if (
        quickFilter === 'PENDING_LAUDO' &&
        row.engineeringStatus !== 'PRELIMINARY_BOM' &&
        row.engineeringStatus !== 'REPORT_PENDING'
      ) {
        return false;
      }
      if (quickFilter === 'MISSING_AC' && row.acNumber !== '__MISSING__') return false;

      if (q) {
        const hay = [
          row.acNumber,
          row.materialCode,
          row.descPt,
          row.descEn,
          row.standardizedSiscomexDesc,
          row.ncm,
          ...row.pepList,
          ...row.processRefs,
          ...row.poList,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analytics.allItems, quickFilter, searchTerm]);

  const counts = useMemo(() => {
    let overbooked = 0;
    let pendingLaudo = 0;
    let missingAc = 0;
    for (const r of analytics.allItems) {
      if (r.coverageStatus === 'OVERBOOKED') overbooked += 1;
      if (
        r.engineeringStatus === 'PRELIMINARY_BOM' ||
        r.engineeringStatus === 'REPORT_PENDING'
      ) {
        pendingLaudo += 1;
      }
      if (r.acNumber === '__MISSING__') missingAc += 1;
    }
    return {
      all: analytics.allItems.length,
      overbooked,
      pendingLaudo,
      missingAc,
    };
  }, [analytics.allItems]);

  return (
    <div className="space-y-5">
      {/* 1. Header & Biweekly Governance Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-cyan-600 dark:text-cyan-400">
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>{tr.drawback.headerEyebrow}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {tr.drawback.headerTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr.drawback.headerSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs">
              <CalendarClock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{tr.drawback.biweeklyWindowLabel}</span>
              <strong className="font-mono tabular-nums font-bold">
                {analytics.kpis.nextBiweeklyCutDate}
              </strong>
            </div>

            <button
              type="button"
              onClick={() => openAcModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>{tr.drawback.registerAcBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => exportDrawbackBrokerPackage(analytics)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {fmt(tr.drawback.exportBrokerBtn, {
                  count: analytics.kpis.readyForBrokerExportCount,
                })}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. 4 Executive KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Active ACs & Expiration Watch */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr.drawback.kpiActiveAcsTitle}
            </span>
            <FileCheck2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {analytics.kpis.activeAcCount}
            </span>
            {analytics.kpis.expiringSoonAcCount > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">
                {fmt(tr.drawback.kpiActiveAcsSub, {
                  expiring: analytics.kpis.expiringSoonAcCount,
                })}
              </span>
            )}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {tr.drawback.nextCutLabel} {analytics.kpis.nextBiweeklyCutDate}
          </div>
        </div>

        {/* KPI 2: Project (PEP) Drawback Coverage */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr.drawback.kpiPepCoverageTitle}
            </span>
            <FolderKanban className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {analytics.kpis.pepCoveragePct}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatBrl(analytics.kpis.totalCoveredValueBrl)}
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {fmt(tr.drawback.kpiPepCoverageSub, {
              covered: formatBrl(analytics.kpis.totalCoveredValueBrl),
              missing: analytics.kpis.missingAcItemCount,
            })}
          </div>
        </div>

        {/* KPI 3: Engineering / Laudo Bottleneck */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr.drawback.kpiLaudoBottleneckTitle}
            </span>
            <Wrench className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {analytics.kpis.pendingLaudoItemCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {analytics.allItems.length} SKUs
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {tr.drawback.kpiLaudoBottleneckSub}
          </div>
        </div>

        {/* KPI 4: Overbooked / Missing AC Alert */}
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 dark:bg-rose-950/20 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
              {tr.drawback.kpiOverbookedTitle}
            </span>
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {analytics.kpis.criticalAlertCount}
            </span>
            <span className="text-xs text-rose-700/80 dark:text-rose-300/80 font-mono tabular-nums">
              ({analytics.kpis.overbookedItemCount} Saldo &lt; 0 · {analytics.kpis.missingAcItemCount}{' '}
              Sem AC)
            </span>
          </div>
          <div className="mt-2 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
            {fmt(tr.drawback.kpiOverbookedSub, {
              risk: formatBrl(analytics.kpis.totalFinancialRiskBrl),
            })}
          </div>
        </div>
      </section>

      {/* 3. Sub-tab Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2">
        <div className="inline-flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('acs')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'acs'
                ? 'bg-cyan-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tr.drawback.tabAcPanel} ({analytics.acSummaries.length})
          </button>

          <button
            type="button"
            onClick={() => setSubTab('items')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'items'
                ? 'bg-cyan-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tr.drawback.tabItemMatrix} ({analytics.allItems.length})
          </button>

          <button
            type="button"
            onClick={() => setSubTab('peps')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'peps'
                ? 'bg-cyan-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tr.drawback.tabPepTrace} ({analytics.pepTraceability.length})
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: Painel de Atos Concessórios */}
      {subTab === 'acs' && (
        <div className="space-y-4">
          {analytics.kpis.missingAcItemCount > 0 && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-rose-800 dark:text-rose-200">
                    {tr.drawback.missingAcBannerTitle}
                  </h3>
                  <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
                    {fmt(tr.drawback.missingAcBannerSub, {
                      count: analytics.kpis.missingAcItemCount,
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuickFilter('MISSING_AC');
                  setSubTab('items');
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {fmt(tr.drawback.filterMissingAc, { count: analytics.kpis.missingAcItemCount })}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {analytics.acSummaries.map((card) => {
              return (
                <div
                  key={card.acNumber}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-base font-bold text-slate-900 dark:text-white">
                            AC #{card.acNumber}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                            {card.modality === 'SUSPENSAO'
                              ? tr.drawback.modalitySuspensao
                              : tr.drawback.modalityIsencao}
                          </span>
                          {card.isExpiringSoon && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40">
                              {tr.drawback.expiringAlertBadge}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-3 font-mono tabular-nums">
                          <span>
                            Venc: <strong>{card.expirationDate}</strong> (
                            {card.daysToExpiration >= 0
                              ? fmt(tr.drawback.daysRemaining, { days: card.daysToExpiration })
                              : fmt(tr.drawback.expiredDays, {
                                  days: Math.abs(card.daysToExpiration),
                                })}
                            )
                          </span>
                          <span>
                            {tr.drawback.nextCutLabel} <strong>{card.nextAmendmentWindowDate}</strong>
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openAcModal(card)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{tr.drawback.editAcBtn}</span>
                      </button>
                    </div>

                    {/* Import Consumption Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          {tr.drawback.importConsumptionLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {formatUsd(card.importConsumedUsd)} / {formatUsd(card.importPlannedUsd)} (
                          {card.importConsumptionPct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            card.importConsumptionPct >= 95
                              ? 'bg-rose-500'
                              : card.importConsumptionPct >= 80
                              ? 'bg-amber-500'
                              : 'bg-cyan-500'
                          }`}
                          style={{ width: `${Math.min(100, card.importConsumptionPct)}%` }}
                        />
                      </div>
                    </div>

                    {/* Export Commitment & DUE Proof Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          {tr.drawback.exportDueLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {formatUsd(card.exportRealizedUsd)} / {formatUsd(card.exportCommitmentUsd)} (
                          {card.dueCompletionPct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${Math.min(100, card.dueCompletionPct)}%` }}
                        />
                      </div>
                    </div>

                    {/* Linked PEPs */}
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr.drawback.linkedPepsLabel}
                      </span>
                      {card.linkedPeps.map((pep) => (
                        <span
                          key={pep}
                          className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                        >
                          {pep}
                        </span>
                      ))}
                    </div>

                    {card.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic border-l-2 border-cyan-500/40 pl-2">
                        {card.notes}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {card.itemCount} SKUs
                      </span>
                      {card.overbookedItemCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold">
                          {fmt(tr.drawback.overbookedCountBadge, {
                            count: card.overbookedItemCount,
                          })}
                        </span>
                      )}
                      {card.pendingLaudoCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                          {fmt(tr.drawback.pendingLaudoBadge, { count: card.pendingLaudoCount })}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {card.processRefs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onSelectProcess(ref)}
                          className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 cursor-pointer"
                        >
                          {ref}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: Controle de Saldos & Laudos por Item (Matriz Operacional) */}
      {subTab === 'items' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {/* Filter Bar */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setQuickFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  quickFilter === 'ALL'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {fmt(tr.drawback.filterAll, { count: counts.all })}
              </button>
              <button
                type="button"
                onClick={() => setQuickFilter('OVERBOOKED')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  quickFilter === 'OVERBOOKED'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {fmt(tr.drawback.filterOverbooked, { count: counts.overbooked })}
              </button>
              <button
                type="button"
                onClick={() => setQuickFilter('PENDING_LAUDO')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  quickFilter === 'PENDING_LAUDO'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                {fmt(tr.drawback.filterPendingLaudo, { count: counts.pendingLaudo })}
              </button>
              <button
                type="button"
                onClick={() => setQuickFilter('MISSING_AC')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  quickFilter === 'MISSING_AC'
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400'
                }`}
              >
                {fmt(tr.drawback.filterMissingAc, { count: counts.missingAc })}
              </button>
            </div>

            <div className="relative min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={tr.drawback.searchPlaceholder}
                aria-label={tr.drawback.searchPlaceholder}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Operational Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2">{tr.drawback.colAcNumber}</th>
                  <th className="py-2.5 px-2 min-w-[175px] max-w-[195px]">{tr.drawback.colMaterialDesc}</th>
                  <th className="py-2.5 px-1.5">{tr.drawback.colNcmUm}</th>
                  <th className="py-2.5 px-1.5 min-w-[125px]">{tr.drawback.colEngGate}</th>
                  <th className="py-2.5 px-1.5 text-right">{tr.drawback.colTechLoss}</th>
                  <th className="py-2.5 px-1.5 text-right">{tr.drawback.colQtdAuth}</th>
                  <th className="py-2.5 px-1.5 text-right">{tr.drawback.colQtdNat}</th>
                  <th className="py-2.5 px-1.5 text-right">{tr.drawback.colQtdTransit}</th>
                  <th className="py-2.5 px-1.5 text-right">{tr.drawback.colQtdOpenPo}</th>
                  <th className="py-2.5 px-2 text-right">{tr.drawback.colRealBalance}</th>
                  <th className="py-2.5 px-2">{tr.drawback.colCoverage}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredItemRows.map((row) => {
                  const isNegative = row.realAvailableBalance < 0;
                  const isMissingAc = row.acNumber === '__MISSING__';
                  return (
                    <tr
                      key={row.itemKey}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        row.coverageStatus === 'OVERBOOKED'
                          ? 'bg-rose-500/5 dark:bg-rose-950/15'
                          : ''
                      }`}
                    >
                      {/* AC Number */}
                      <td className="py-2.5 px-2 align-top font-mono whitespace-nowrap">
                        {isMissingAc ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40">
                            {tr.drawback.noAcAssigned}
                          </span>
                        ) : (
                          <span className="font-bold text-cyan-700 dark:text-cyan-300">
                            {row.acNumber}
                          </span>
                        )}
                        {row.pepList.length > 0 && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 truncate max-w-[100px]">
                            {row.pepList.join(', ')}
                          </div>
                        )}
                      </td>

                      {/* Material & Standardized Siscomex Description */}
                      <td className="py-2.5 px-2 align-top space-y-1 max-w-[195px]">
                        <div className="flex items-center gap-1">
                          <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                            {row.materialCode}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 truncate">
                            {row.descPt}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={row.standardizedSiscomexDesc}
                          aria-label={`Siscomex description for ${row.materialCode}`}
                          onChange={(e) =>
                            updateItemGovernance(row, {
                              standardizedSiscomexDesc: e.target.value,
                            })
                          }
                          className="w-full px-1.5 py-1 text-[10px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                        />
                      </td>

                      {/* NCM / UM */}
                      <td className="py-2.5 px-2 align-top font-mono whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">
                          {row.ncm}
                        </div>
                        <div className="text-[10px] text-slate-500">{row.um}</div>
                      </td>

                      {/* Engineering / Laudo Gate Select */}
                      <td className="py-2.5 px-2 align-top">
                        <select
                          aria-label={`Engineering gate for ${row.materialCode}`}
                          value={row.engineeringStatus}
                          onChange={(e) =>
                            updateItemGovernance(row, {
                              engineeringStatus: e.target.value as EngineeringGateStatus,
                            })
                          }
                          className={`w-full px-1.5 py-1 rounded border text-[11px] font-semibold cursor-pointer ${gateBadgeClass(
                            row.engineeringStatus
                          )}`}
                        >
                          {GATE_ORDER.map((g) => (
                            <option
                              key={g}
                              value={g}
                              className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            >
                              {tr.drawback.gateLabels[g]}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Tech Loss % */}
                      <td className="py-2.5 px-2 align-top text-right">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="50"
                          aria-label={`Technical loss % for ${row.materialCode}`}
                          value={row.technicalLossPct}
                          onChange={(e) =>
                            updateItemGovernance(row, {
                              technicalLossPct: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-13 px-1 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[11px]"
                        />
                      </td>

                      {/* Authorized AC Qty */}
                      <td className="py-2.5 px-2 align-top text-right">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Authorized AC Qty for ${row.materialCode}`}
                          value={row.qtdAuthorized}
                          onChange={(e) =>
                            onUpdateQtdAc(
                              row.qtdAcKey,
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                          className="w-16 px-1.5 py-1 text-right font-mono tabular-nums font-bold rounded border border-cyan-500/40 bg-cyan-500/5 text-cyan-800 dark:text-cyan-200 text-[11px]"
                        />
                      </td>

                      {/* Nationalized */}
                      <td className="py-2.5 px-2 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatNumber(row.qtdNationalized)}
                      </td>

                      {/* In Transit */}
                      <td className="py-2.5 px-2 align-top text-right font-mono tabular-nums text-cyan-600 dark:text-cyan-400 font-semibold whitespace-nowrap">
                        {formatNumber(row.qtdInTransit)}
                      </td>

                      {/* Open PO */}
                      <td className="py-2.5 px-2 align-top text-right font-mono tabular-nums text-amber-600 dark:text-amber-400 font-semibold whitespace-nowrap">
                        {formatNumber(row.qtdOpenPo)}
                      </td>

                      {/* Real Available Balance */}
                      <td className="py-2.5 px-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded font-bold text-[11px] ${
                            isNegative
                              ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatNumber(row.realAvailableBalance)} {row.um}
                        </span>
                      </td>

                      {/* Coverage Badge + Process Chips */}
                      <td className="py-2.5 px-2.5 align-top space-y-1 whitespace-nowrap">
                        <div>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] ${coverageBadgeClass(
                              row.coverageStatus
                            )}`}
                          >
                            {tr.drawback.coverageLabels[row.coverageStatus]}
                          </span>
                        </div>
                        {row.processRefs.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {row.processRefs.map((ref) => (
                              <button
                                key={ref}
                                type="button"
                                onClick={() => onSelectProcess(ref)}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 cursor-pointer"
                              >
                                {ref}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: Rastreabilidade por Projeto (PEP vs. AC) */}
      {subTab === 'peps' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{tr.drawback.pepColProject}</th>
                  <th className="py-3 px-4">{tr.drawback.pepColLinkedAcs}</th>
                  <th className="py-3 px-4 min-w-[200px]">{tr.drawback.pepColCoverage}</th>
                  <th className="py-3 px-4 text-right">{tr.drawback.pepColCoveredVal}</th>
                  <th className="py-3 px-4 text-right">{tr.drawback.pepColRiskVal}</th>
                  <th className="py-3 px-4">{tr.drawback.pepColProcesses}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {analytics.pepTraceability.map((pepRow) => {
                  const isFull = pepRow.missingAcItemsCount === 0 && pepRow.overbookedItemsCount === 0;
                  return (
                    <tr
                      key={pepRow.pepDescription}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-2">
                          <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                          <div>
                            <div>{pepRow.pepDescription}</div>
                            {pepRow.pepCode !== '-' && (
                              <div className="text-[10px] font-mono text-slate-500">
                                {pepRow.pepCode}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {pepRow.linkedAcs.length > 0 ? (
                            pepRow.linkedAcs.map((ac) => (
                              <span
                                key={ac}
                                className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
                              >
                                AC {ac}
                              </span>
                            ))
                          ) : (
                            <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              {tr.drawback.noAcAssigned}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                isFull
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {isFull ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              )}
                              {isFull ? tr.drawback.pepFullCovered : tr.drawback.pepPartialRisk}
                            </span>
                            <span className="font-mono tabular-nums">
                              {pepRow.coveredItemsCount}/{pepRow.totalItems} ({pepRow.coveragePct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isFull ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                              style={{ width: `${pepRow.coveragePct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatBrl(pepRow.coveredValueBrl)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                        {formatBrl(pepRow.uncoveredValueBrl)}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {pepRow.processRefs.map((ref) => (
                            <button
                              key={ref}
                              type="button"
                              onClick={() => onSelectProcess(ref)}
                              className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 cursor-pointer"
                            >
                              {ref}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Register / Edit Ato Concessório */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={tr.drawback.modalTitle}
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {tr.drawback.modalTitle}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr.drawback.modalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr.drawback.fieldAcNumber}
                  </label>
                  <input
                    type="text"
                    required
                    value={formAcNumber}
                    onChange={(e) => setFormAcNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr.drawback.fieldModality}
                  </label>
                  <select
                    value={formModality}
                    onChange={(e) =>
                      setFormModality(e.target.value as 'SUSPENSAO' | 'ISENCAO')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="SUSPENSAO">{tr.drawback.modalitySuspensao}</option>
                    <option value="ISENCAO">{tr.drawback.modalityIsencao}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr.drawback.fieldExpiration}
                  </label>
                  <input
                    type="date"
                    required
                    value={formExpiration}
                    onChange={(e) => setFormExpiration(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr.drawback.fieldNextCut}
                  </label>
                  <input
                    type="date"
                    value={formNextCut}
                    onChange={(e) => setFormNextCut(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr.drawback.fieldExportCommit}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formExportCommit}
                    onChange={(e) => setFormExportCommit(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr.drawback.fieldExportRealized}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formExportRealized}
                    onChange={(e) => setFormExportRealized(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr.drawback.fieldLinkedPeps}
                </label>
                <input
                  type="text"
                  value={formLinkedPeps}
                  onChange={(e) => setFormLinkedPeps(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr.drawback.fieldNotes}
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr.drawback.cancelBtn}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold cursor-pointer"
                >
                  {tr.drawback.saveAcBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

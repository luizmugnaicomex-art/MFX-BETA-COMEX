import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutGrid,
  MapPin,
  Package,
  PackageCheck,
  Plane,
  RotateCcw,
  Search,
  ShieldAlert,
  Ship,
  Truck,
  X,
} from 'lucide-react';
import type {
  FupItemRow,
  ShipmentProcessRow,
  WeeklyDeliveryCardOverride,
  WeeklyDeliveryCardTone,
  WeeklyDeliveryTaskCard,
} from '../types/comex';
import {
  addDaysToIsoDate,
  buildMonthCalendarGrid,
  buildWeeklyDeliverySchedule,
  getMondayOfWeekIso,
} from '../utils/comexEngine';
import { formatCurrency, formatDateBr } from '../utils/sapParser';
import {
  exportWeeklyDeliverySchedulePdf,
  exportWeeklyDeliveryScheduleWorkbook,
} from '../utils/exportReports';
import { useI18n } from '../i18n/I18nContext';

interface WeeklyDeliveryScheduleProps {
  items: FupItemRow[];
  processes: ShipmentProcessRow[];
  onSelectProcess?: (processRef: string) => void;
}

type CalendarViewMode = 'WEEKLY_BOARD' | 'MONTHLY_CALENDAR';

const LS_WEEKLY_DELIVERY_OVERRIDES_KEY = 'mfx_comex_weekly_delivery_overrides_v1';

function readStoredOverrides(): Record<string, WeeklyDeliveryCardOverride> {
  try {
    const raw = localStorage.getItem(LS_WEEKLY_DELIVERY_OVERRIDES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, WeeklyDeliveryCardOverride>) : {};
  } catch {
    return {};
  }
}

const STEP_LABELS = [
  '1. PO / Prontidão',
  '2. Embarcado (ETD/ETA)',
  '3. Desembaraço (DI/Canal)',
  '4. Entrega MFX (MIGO)',
] as const;

function getToneStripeClasses(tone: WeeklyDeliveryCardTone): {
  stripe: string;
  cardBorder: string;
  badge: string;
  progressActive: string;
  qtyBox: string;
} {
  switch (tone) {
    case 'emerald':
      return {
        stripe: 'bg-emerald-500',
        cardBorder:
          'border-emerald-500/30 hover:border-emerald-500/60 dark:border-emerald-500/30 dark:hover:border-emerald-400/60',
        badge:
          'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
        progressActive: 'bg-emerald-500',
        qtyBox:
          'bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-200',
      };
    case 'cyan':
      return {
        stripe: 'bg-cyan-500',
        cardBorder:
          'border-cyan-500/30 hover:border-cyan-500/60 dark:border-cyan-500/30 dark:hover:border-cyan-400/60',
        badge:
          'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/25',
        progressActive: 'bg-cyan-500',
        qtyBox:
          'bg-cyan-500/10 border-cyan-500/25 text-cyan-900 dark:text-cyan-200',
      };
    case 'rose':
      return {
        stripe: 'bg-rose-500',
        cardBorder:
          'border-rose-500/35 hover:border-rose-500/70 dark:border-rose-500/35 dark:hover:border-rose-400/70',
        badge:
          'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
        progressActive: 'bg-rose-500',
        qtyBox:
          'bg-rose-500/10 border-rose-500/25 text-rose-900 dark:text-rose-200',
      };
    case 'amber':
    default:
      return {
        stripe: 'bg-amber-500',
        cardBorder:
          'border-amber-500/30 hover:border-amber-500/60 dark:border-amber-500/30 dark:hover:border-amber-400/60',
        badge:
          'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
        progressActive: 'bg-amber-500',
        qtyBox:
          'bg-amber-500/10 border-amber-500/25 text-amber-900 dark:text-amber-200',
      };
  }
}

export const WeeklyDeliverySchedule: React.FC<WeeklyDeliveryScheduleProps> = ({
  items,
  processes,
  onSelectProcess,
}) => {
  const { lang } = useI18n();

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentWeekMondayIso = useMemo(() => getMondayOfWeekIso(todayIso), [todayIso]);

  const [selectedWeekStartIso, setSelectedWeekStartIso] =
    useState<string>(currentWeekMondayIso);
  const [hideReceivedMigo, setHideReceivedMigo] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('WEEKLY_BOARD');
  const [backlogOpen, setBacklogOpen] = useState<boolean>(false);
  const [localSearch, setLocalSearch] = useState<string>('');
  const [toneFilter, setToneFilter] = useState<'ALL' | WeeklyDeliveryCardTone>('ALL');

  const [cardOverrides, setCardOverrides] = useState<
    Record<string, WeeklyDeliveryCardOverride>
  >(() => readStoredOverrides());

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        LS_WEEKLY_DELIVERY_OVERRIDES_KEY,
        JSON.stringify(cardOverrides)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [cardOverrides]);

  // Filter items by local search if user typed in the module search box
  const locallyFilteredItems = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.PEDIDO.toLowerCase().includes(q) ||
        i.NOME_FORNECEDOR.toLowerCase().includes(q) ||
        i.ULTIMO_PROCESSO_IMPORTACAO.toLowerCase().includes(q) ||
        i.ELEMENTO_PEP.toLowerCase().includes(q) ||
        i.projectDisplayLabel.toLowerCase().includes(q) ||
        i.DESCRICAO_MATERIAL.toLowerCase().includes(q) ||
        i.FUP_NCMS.toLowerCase().includes(q)
    );
  }, [items, localSearch]);

  const schedule = useMemo(
    () =>
      buildWeeklyDeliverySchedule(locallyFilteredItems, processes, {
        selectedWeekStartIso,
        hideReceivedMigo,
        overrides: cardOverrides,
        referenceTodayIso: todayIso,
        lang,
      }),
    [
      locallyFilteredItems,
      processes,
      selectedWeekStartIso,
      hideReceivedMigo,
      cardOverrides,
      todayIso,
      lang,
    ]
  );

  // Apply optional semantic tone filter to days and backlog
  const filteredDays = useMemo(() => {
    if (toneFilter === 'ALL') return schedule.days;
    return schedule.days.map((d) => {
      const cards = d.cards.filter((c) => c.tone === toneFilter);
      return {
        ...d,
        cards,
        totalCards: cards.length,
      };
    });
  }, [schedule.days, toneFilter]);

  const filteredBacklogCards = useMemo(() => {
    if (toneFilter === 'ALL') return schedule.overdueBacklogCards;
    return schedule.overdueBacklogCards.filter((c) => c.tone === toneFilter);
  }, [schedule.overdueBacklogCards, toneFilter]);

  const activeMonthYm = useMemo(
    () => addDaysToIsoDate(selectedWeekStartIso, 3).slice(0, 7),
    [selectedWeekStartIso]
  );

  const monthGrid = useMemo(() => {
    const cardsForMonth =
      toneFilter === 'ALL'
        ? schedule.allVisibleCards
        : schedule.allVisibleCards.filter((c) => c.tone === toneFilter);
    return buildMonthCalendarGrid(activeMonthYm, cardsForMonth, todayIso);
  }, [activeMonthYm, schedule.allVisibleCards, toneFilter, todayIso]);

  const selectedCard = useMemo(
    () =>
      selectedCardId
        ? schedule.allVisibleCards.find((c) => c.cardId === selectedCardId) || null
        : null,
    [selectedCardId, schedule.allVisibleCards]
  );

  const handlePrevWeek = () => {
    setSelectedWeekStartIso((prev) => addDaysToIsoDate(prev, -7));
  };

  const handleNextWeek = () => {
    setSelectedWeekStartIso((prev) => addDaysToIsoDate(prev, 7));
  };

  const handleThisWeek = () => {
    setSelectedWeekStartIso(currentWeekMondayIso);
  };

  const handleDatePickerJump = (isoDate: string) => {
    if (!isoDate) return;
    setSelectedWeekStartIso(getMondayOfWeekIso(isoDate));
  };

  const handleRescheduleCardDate = (cardId: string, newDateIso: string) => {
    if (!newDateIso) return;
    setCardOverrides((prev) => ({
      ...prev,
      [cardId]: {
        ...(prev[cardId] || {}),
        customDate: newDateIso,
        updatedAtIso: new Date().toISOString(),
      },
    }));
  };

  const handleMoveCardToActiveWeek = (card: WeeklyDeliveryTaskCard, targetDayOffset = 0) => {
    // If active week is the current week, default to Today (or Monday + offset)
    const isCurrentWeek = schedule.weekStartIso === currentWeekMondayIso;
    const targetIso =
      targetDayOffset > 0
        ? addDaysToIsoDate(schedule.weekStartIso, targetDayOffset)
        : isCurrentWeek
          ? todayIso
          : schedule.weekStartIso;
    handleRescheduleCardDate(card.cardId, targetIso);
  };

  const handleBatchMoveTopBacklogToThisWeek = () => {
    const toMove = filteredBacklogCards.slice(0, 7);
    if (toMove.length === 0) return;
    setCardOverrides((prev) => {
      const next = { ...prev };
      toMove.forEach((card, idx) => {
        // Distribute across Mon..Fri (0..4) of the active week
        const dayOffset = idx % 5;
        const targetDate = addDaysToIsoDate(schedule.weekStartIso, dayOffset);
        next[card.cardId] = {
          ...(next[card.cardId] || {}),
          customDate: targetDate,
          updatedAtIso: new Date().toISOString(),
        };
      });
      return next;
    });
  };

  const handleUpdateCardOverride = (
    cardId: string,
    patch: Partial<WeeklyDeliveryCardOverride>
  ) => {
    setCardOverrides((prev) => ({
      ...prev,
      [cardId]: {
        ...(prev[cardId] || {}),
        ...patch,
        updatedAtIso: new Date().toISOString(),
      },
    }));
  };

  const handleResetCardOverride = (cardId: string) => {
    setCardOverrides((prev) => {
      const next = { ...prev };
      delete next[cardId];
      return next;
    });
  };

  const handleResetAllOverrides = () => {
    setCardOverrides({});
  };

  const overrideCount = Object.keys(cardOverrides).length;

  return (
    <div className="space-y-5">
      {/* =====================================================================
          1. TOP HEADER & SMART WEEK NAVIGATION BAR
      ===================================================================== */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Title & Active Week Range Header */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20 shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  Semana: {schedule.weekRangeLabel}
                </h2>
                {schedule.weekStartIso === currentWeekMondayIso && (
                  <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-lg bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                    SEMANA ATUAL
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Programação Semanal de Entregas & Recebimento Planta 0003 (Seg → Dom) · Cruzamento Automático MIGO × Desembaraço × ETA × PO
              </p>
            </div>
          </div>

          {/* Right Controls: View Switcher + Smart MIGO Toggle + Export Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Smart Toggle: Ocultar Já Recebidos (MIGO OK) */}
            <div
              role="group"
              aria-label="Filtro de entregas recebidas via MIGO"
              className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-100/90 dark:bg-slate-950 p-1"
            >
              <button
                type="button"
                onClick={() => setHideReceivedMigo(true)}
                aria-pressed={hideReceivedMigo}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  hideReceivedMigo
                    ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Ocultar Já Recebidos (MIGO OK)</span>
              </button>
              <button
                type="button"
                onClick={() => setHideReceivedMigo(false)}
                aria-pressed={!hideReceivedMigo}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  !hideReceivedMigo
                    ? 'bg-slate-800 text-white dark:bg-slate-700 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Incluir Histórico MIGO</span>
              </button>
            </div>

            {/* View Switcher: 7-Day Weekly Task Board vs Monthly Calendar Overview */}
            <div
              role="group"
              aria-label="Modo de visualização do calendário"
              className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-100/90 dark:bg-slate-950 p-1"
            >
              <button
                type="button"
                onClick={() => setViewMode('WEEKLY_BOARD')}
                aria-pressed={viewMode === 'WEEKLY_BOARD'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'WEEKLY_BOARD'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                <span>Quadro Semanal (7 Dias)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('MONTHLY_CALENDAR')}
                aria-pressed={viewMode === 'MONTHLY_CALENDAR'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'MONTHLY_CALENDAR'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Calendário Mensal</span>
              </button>
            </div>

            {/* Export Weekly Schedule (.xlsx & PDF Print View) */}
            <button
              type="button"
              onClick={() => exportWeeklyDeliveryScheduleWorkbook(schedule)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Programação (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => exportWeeklyDeliverySchedulePdf(schedule)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Imprimir / PDF Planta 0003</span>
            </button>
          </div>
        </div>

        {/* Week Navigation Bar + Date Picker Jump + Quick Active Week Pills */}
        <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          {/* Week Prev / This Week / Next + Date Picker */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={handlePrevWeek}
                aria-label="Semana Anterior"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Semana Anterior</span>
              </button>
              <button
                type="button"
                onClick={handleThisWeek}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  schedule.weekStartIso === currentWeekMondayIso
                    ? 'bg-cyan-600 text-white shadow-2xs'
                    : 'text-cyan-700 dark:text-cyan-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                Esta Semana (Hoje)
              </button>
              <button
                type="button"
                onClick={handleNextWeek}
                aria-label="Próxima Semana"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Próxima Semana</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Date Picker Jump */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs">
              <CalendarClock className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <label
                htmlFor="weekly-delivery-date-jump"
                className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                Ir para data:
              </label>
              <input
                id="weekly-delivery-date-jump"
                type="date"
                aria-label="Selecionar data para abrir a semana correspondente"
                value={selectedWeekStartIso}
                onChange={(e) => handleDatePickerJump(e.target.value)}
                className="font-mono tabular-nums text-xs bg-transparent text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              />
            </div>

            {/* Local Search Input */}
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Filtrar entregas por fornecedor, PO, MFX ou PEP"
                placeholder="Buscar Fornecedor, PO, MFX, PEP..."
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Semantic Stage / Color Legend & Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setToneFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                toneFilter === 'ALL'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Todos ({schedule.allVisibleCards.length})
            </button>
            <button
              type="button"
              onClick={() =>
                setToneFilter((t) => (t === 'emerald' ? 'ALL' : 'emerald'))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                toneFilter === 'emerald'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-emerald-500" />
              <span>Liberado / Fábrica</span>
            </button>
            <button
              type="button"
              onClick={() => setToneFilter((t) => (t === 'cyan' ? 'ALL' : 'cyan'))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                toneFilter === 'cyan'
                  ? 'bg-cyan-600 text-white border-cyan-600'
                  : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-cyan-500" />
              <span>Em Trânsito (MFX)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setToneFilter((t) => (t === 'amber' ? 'ALL' : 'amber'))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                toneFilter === 'amber'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-amber-500" />
              <span>PO Aberto</span>
            </button>
            <button
              type="button"
              onClick={() => setToneFilter((t) => (t === 'rose' ? 'ALL' : 'rose'))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                toneFilter === 'rose'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-rose-500" />
              <span>Atrasado / Urgente</span>
            </button>

            {overrideCount > 0 && (
              <button
                type="button"
                onClick={handleResetAllOverrides}
                title="Restaurar todas as datas reagendadas manualmente para as datas originais do SAP"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpar Reagendamentos ({overrideCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Jump Strip: Semanas com Entregas Programadas */}
        {schedule.activeWeeksSummary.length > 0 && (
          <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              Semanas c/ Entregas:
            </span>
            {schedule.activeWeeksSummary.slice(0, 10).map((wk) => {
              const isSelected = wk.weekStartIso === schedule.weekStartIso;
              return (
                <button
                  key={wk.weekStartIso}
                  type="button"
                  onClick={() => setSelectedWeekStartIso(wk.weekStartIso)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white border-transparent shadow-2xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  <span>{wk.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[10px] px-1.5 py-0.2 rounded-md ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300'
                    }`}
                  >
                    {wk.cardCount}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* =====================================================================
          2. WEEKLY SUMMARY STRIP (4 EXECUTIVE KPIS)
      ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* KPI 1: Total Deliveries This Week */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Entregas nesta Semana
            </span>
            <div className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {schedule.kpis.totalDeliveriesThisWeek}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {schedule.kpis.totalLineItemsThisWeek} itens de PO agendados ({schedule.weekRangeLabel})
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 2: Total Incoming Qty */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Qtd Total Programada (Semana)
            </span>
            <div
              className="font-display text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate"
              title={schedule.kpis.totalIncomingQtyThisWeekFormatted}
            >
              {schedule.kpis.totalIncomingQtyThisWeekFormatted}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {schedule.kpis.clearedReadyThisWeek} liberadas p/ Recebimento Planta 0003
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <PackageCheck className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 3: In-Transit MFX Shipments vs Open POs */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Embarques MFX na Semana
            </span>
            <div className="font-display text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
              {schedule.kpis.inTransitMfxThisWeek}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Em trânsito / desembaraço · {schedule.kpis.openPoDueThisWeek} POs abertos
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Ship className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 4: Overdue Backlog */}
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 dark:bg-rose-950/20 p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
              Backlog Atrasados (Semanas Anteriores)
            </span>
            <div className="font-display text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {schedule.kpis.overdueBacklogCount}
            </div>
            <div className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
              {schedule.kpis.overdueBacklogItemsCount} itens sem MIGO aguardando reagendamento
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBacklogOpen((o) => !o)}
            className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
          >
            {backlogOpen ? 'Ocultar' : 'Ver Backlog'}
          </button>
        </div>
      </div>

      {/* =====================================================================
          3. OVERDUE / RESCHEDULE BACKLOG STRIP (Atrasados / Aguardando Reagendamento)
      ===================================================================== */}
      {filteredBacklogCards.length > 0 && (
        <div className="rounded-2xl border border-rose-500/35 bg-white/95 dark:bg-slate-900/95 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-rose-500/10 dark:bg-rose-950/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="font-display text-xs sm:text-sm font-bold text-rose-900 dark:text-rose-200">
                Atrasados / Aguardando Reagendamento ({filteredBacklogCards.length} entregas de semanas anteriores sem MIGO)
              </span>
              {!backlogOpen && (
                <div className="hidden xl:flex items-center gap-1.5">
                  {filteredBacklogCards.slice(0, 3).map((c) => (
                    <button
                      key={c.cardId}
                      type="button"
                      onClick={() => handleMoveCardToActiveWeek(c, 0)}
                      title={`Clique para mover ${c.primaryRef} (${c.supplierName}) para esta semana`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold bg-white/90 dark:bg-slate-900/90 text-rose-800 dark:text-rose-200 border border-rose-500/25 hover:border-cyan-500 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>+ {c.primaryRef}</span>
                      <span className="text-slate-500 dark:text-slate-400 max-w-[110px] truncate">
                        ({c.supplierName})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleBatchMoveTopBacklogToThisWeek}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                <span>Trazer Top {Math.min(7, filteredBacklogCards.length)} p/ Esta Semana</span>
              </button>
              <button
                type="button"
                onClick={() => setBacklogOpen((o) => !o)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-500/30 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-500/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{backlogOpen ? 'Recolher Backlog' : `Expandir Backlog (${filteredBacklogCards.length})`}</span>
                {backlogOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {backlogOpen && (
            <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 max-h-[340px] overflow-y-auto">
              {filteredBacklogCards.slice(0, 24).map((card) => (
                <div
                  key={card.cardId}
                  className="rounded-xl border border-rose-500/30 bg-rose-500/[0.03] dark:bg-slate-950/70 p-3 flex flex-col justify-between gap-2.5 hover:border-rose-500/60 transition-all"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold ${
                          card.groupType === 'MFX'
                            ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {card.groupType === 'MFX' ? card.processRef : `PO ${card.primaryPo}`}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        Prev: {formatDateBr(card.deliveryDate)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedCardId(card.cardId)}
                      className="text-left w-full group cursor-pointer"
                    >
                      <div className="font-display text-xs font-bold text-slate-900 dark:text-white group-hover:text-cyan-600 dark:group-hover:text-cyan-400 truncate">
                        {card.supplierName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        PO: {card.primaryPo} · PEP: {card.pepDisplayLabel}
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px]">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {card.formattedQtySummary}
                        </span>
                        {card.hasDiDeclaredQty && (
                          <span
                            className="px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/35"
                            title="Quantidade declarada na DI (FUP_QUANTIDADE_DI)"
                          >
                            Qtd DI
                            {(card.totalOverToleranceDelta || 0) !== 0
                              ? ` (${(card.totalOverToleranceDelta || 0) > 0 ? '+' : ''}${card.totalOverToleranceDelta})`
                              : ''}
                          </span>
                        )}
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                        {card.primaryMaterialDesc}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMoveCardToActiveWeek(card, 0)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowRight className="w-3 h-3" />
                      <span>Mover p/ Esta Semana</span>
                    </button>

                    <input
                      type="date"
                      aria-label={`Reagendar data de ${card.primaryRef}`}
                      value={card.deliveryDate}
                      onChange={(e) =>
                        handleRescheduleCardDate(card.cardId, e.target.value)
                      }
                      className="font-mono tabular-nums text-[11px] px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 cursor-pointer"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          4A. HYBRID WEEKLY CALENDAR + TASK PANEL UI (MONDAY TO SUNDAY)
      ===================================================================== */}
      {viewMode === 'WEEKLY_BOARD' && (
        <div
          data-testid="weekly-delivery-board"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 items-start"
        >
          {filteredDays.map((day) => {
            return (
              <div
                key={day.dateIso}
                className={`rounded-2xl border flex flex-col min-h-[540px] transition-all ${
                  day.isToday
                    ? 'border-cyan-500 dark:border-cyan-400 bg-white dark:bg-slate-900 shadow-md shadow-cyan-500/10 ring-1 ring-cyan-500/30'
                    : day.isWeekend
                      ? 'border-slate-200/80 dark:border-slate-800/80 bg-slate-50/75 dark:bg-slate-950/60'
                      : 'border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-slate-900/90'
                }`}
              >
                {/* Column Header (Each Day of the Week) */}
                <div
                  className={`p-3 border-b rounded-t-2xl ${
                    day.isToday
                      ? 'bg-gradient-to-r from-cyan-500/15 to-indigo-500/15 border-cyan-500/30'
                      : 'border-slate-200/80 dark:border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {day.dayShortLabel}
                      </span>
                      <span className="font-mono tabular-nums text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {day.dayMonthBr}
                      </span>
                      {day.isToday && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-cyan-600 text-white shadow-2xs">
                          HOJE
                        </span>
                      )}
                    </div>

                    {/* Card count badge */}
                    <span
                      className={`font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded-lg ${
                        day.totalCards > 0
                          ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {day.totalCards}
                    </span>
                  </div>

                  {/* Total scheduled quantity for that day */}
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Qtd Agendada:</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[125px]">
                      {day.totalCards > 0 ? day.formattedTotalQty : '—'}
                    </span>
                  </div>
                </div>

                {/* Day Column Body: Task Cards */}
                <div className="p-2.5 flex-1 space-y-2.5">
                  {day.cards.length === 0 ? (
                    <div className="h-44 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center p-4 text-center">
                      <Package className="w-5 h-5 text-slate-300 dark:text-slate-700 mb-1.5" />
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-600">
                        Sem entregas agendadas para {day.dayShortLabel} ({day.dayMonthBr})
                      </span>
                    </div>
                  ) : (
                    day.cards.map((card) => {
                      const styles = getToneStripeClasses(card.tone);
                      return (
                        <div
                          key={card.cardId}
                          onClick={() => setSelectedCardId(card.cardId)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedCardId(card.cardId);
                            }
                          }}
                          className={`group relative overflow-hidden rounded-xl border ${styles.cardBorder} bg-white dark:bg-slate-950/90 pl-3.5 pr-3 py-3 shadow-2xs hover:shadow-md transition-all cursor-pointer text-left space-y-2.5`}
                        >
                          {/* Semantic Left Color Stripe */}
                          <div
                            className={`absolute inset-y-0 left-0 w-1.5 ${styles.stripe}`}
                            aria-hidden="true"
                          />

                          {/* 1. Header Row: MFX Reference Pill OR PO # Pill + Date badge */}
                          <div className="flex items-center justify-between gap-1">
                            {card.groupType === 'MFX' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-mono font-bold bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-2xs whitespace-nowrap shrink-0">
                                {card.modal === 'A' ? (
                                  <Plane className="w-2.5 h-2.5 shrink-0" />
                                ) : (
                                  <Ship className="w-2.5 h-2.5 shrink-0" />
                                )}
                                <span>{card.processRef}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap shrink-0">
                                <span>PO {card.primaryPo}</span>
                              </span>
                            )}

                            <span className="font-mono tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                              {formatDateBr(card.deliveryDate)}
                            </span>
                          </div>

                          {/* 2. Supplier Name (NOME_FORNECEDOR) */}
                          <div>
                            <div
                              className="font-display text-xs font-bold text-slate-900 dark:text-white group-hover:text-cyan-600 dark:group-hover:text-cyan-400 leading-snug line-clamp-2"
                              title={card.supplierName}
                            >
                              {card.supplierName}
                            </div>
                          </div>

                          {/* 3. PO & Project (ELEMENTO PEP) + NCM badge */}
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                            <div className="truncate" title={`PO: ${card.poList.join(', ')} • PEP: ${card.pepDisplayLabel}`}>
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                PO:
                              </span>{' '}
                              <span className="font-mono">{card.primaryPo}</span>
                              {card.poList.length > 1 && ` (+${card.poList.length - 1})`}
                              {' • '}
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                PEP:
                              </span>{' '}
                              <span>{card.pepDisplayLabel}</span>
                            </div>

                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                NCM {card.primaryNcm}
                              </span>
                              {card.totalItemsCount > 1 && (
                                <span className="font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                                  {card.totalItemsCount} itens agrupados
                                </span>
                              )}
                            </div>
                          </div>

                          {/* 4. Quantity & Material Highlight Box */}
                          <div
                            className={`rounded-lg border p-2 ${styles.qtyBox} space-y-0.5`}
                          >
                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <div className="inline-flex items-center gap-1.5">
                                <span className="font-mono tabular-nums text-xs font-extrabold">
                                  {card.formattedQtySummary}
                                </span>
                                {card.hasDiDeclaredQty && (
                                  <span
                                    className="px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 border border-cyan-500/40"
                                    title="Quantidade declarada na DI (FUP_QUANTIDADE_DI)"
                                  >
                                    Qtd DI
                                    {(card.totalOverToleranceDelta || 0) !== 0
                                      ? ` (${(card.totalOverToleranceDelta || 0) > 0 ? '+' : ''}${card.totalOverToleranceDelta})`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              {card.terminal && card.terminal !== '-' && (
                                <span className="text-[10px] font-semibold opacity-80 truncate">
                                  {card.terminal}
                                </span>
                              )}
                            </div>
                            <div
                              className="text-[11px] font-medium opacity-90 line-clamp-1"
                              title={card.primaryMaterialDesc}
                            >
                              {card.primaryMaterialDesc}
                            </div>
                          </div>

                          {/* 5. 4-Step Mini Progress Bar at Card Footer */}
                          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                            <div
                              className="grid grid-cols-4 gap-1"
                              title={STEP_LABELS.join(' → ')}
                            >
                              {[1, 2, 3, 4].map((step) => {
                                const reached = card.progressStep >= step;
                                return (
                                  <div
                                    key={step}
                                    className={`h-1.5 rounded-full transition-all ${
                                      reached
                                        ? styles.progressActive
                                        : 'bg-slate-200 dark:bg-slate-800'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[10px]">
                              <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                                {card.progressStageLabel}
                              </span>
                              {card.hasManualOverride && (
                                <span className="text-cyan-600 dark:text-cyan-400 font-bold shrink-0">
                                  Editado
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          4B. MONTHLY CALENDAR OVERVIEW (Calendário Mensal)
      ===================================================================== */}
      {viewMode === 'MONTHLY_CALENDAR' && (
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Visão Mensal de Entregas — {monthGrid.yearMonth}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {monthGrid.totalMonthCards} entregas programadas no mês · Clique em qualquer card para abrir os detalhes ou em &ldquo;Ver Semana&rdquo; para abrir o quadro de 7 dias
              </p>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800">
            <div>Seg</div>
            <div>Ter</div>
            <div>Qua</div>
            <div>Qui</div>
            <div>Sex</div>
            <div>Sáb</div>
            <div>Dom</div>
          </div>

          <div className="space-y-2">
            {monthGrid.weeks.map((weekRow, wIdx) => (
              <div key={wIdx} className="grid grid-cols-7 gap-2">
                {weekRow.map((cell) => (
                  <div
                    key={cell.dateIso}
                    className={`min-h-[120px] rounded-xl border p-2 flex flex-col justify-between transition-all ${
                      cell.isToday
                        ? 'border-cyan-500 bg-cyan-500/5 ring-1 ring-cyan-500/30'
                        : cell.isCurrentMonth
                          ? 'border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-950/70'
                          : 'border-slate-100 dark:border-slate-900 bg-slate-50/50 dark:bg-slate-950/30 opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span
                        className={`font-mono tabular-nums text-xs font-bold ${
                          cell.isToday
                            ? 'px-1.5 py-0.5 rounded bg-cyan-600 text-white'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {cell.cards.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWeekStartIso(cell.weekMondayIso);
                            setViewMode('WEEKLY_BOARD');
                          }}
                          className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                        >
                          Ver Semana
                        </button>
                      )}
                    </div>

                    <div className="space-y-1 flex-1">
                      {cell.cards.slice(0, 3).map((c) => {
                        const st = getToneStripeClasses(c.tone);
                        return (
                          <button
                            key={c.cardId}
                            type="button"
                            onClick={() => setSelectedCardId(c.cardId)}
                            className={`w-full text-left px-1.5 py-1 rounded-md border text-[10px] transition-colors cursor-pointer truncate ${st.badge}`}
                            title={`${c.primaryRef} · ${c.supplierName} · ${c.formattedQtySummary}`}
                          >
                            <span className="font-mono font-bold">
                              {c.primaryRef}
                            </span>{' '}
                            · {c.supplierName} ({c.formattedQtySummary})
                          </button>
                        );
                      })}
                      {cell.cards.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWeekStartIso(cell.weekMondayIso);
                            setViewMode('WEEKLY_BOARD');
                          }}
                          className="w-full text-left px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:text-cyan-600 cursor-pointer"
                        >
                          + {cell.cards.length - 3} mais...
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          5. INTERACTIVE DETAIL DRAWER (Click Any Task Card)
      ===================================================================== */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes da Entrega ${selectedCard.primaryRef}`}
        >
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/80 dark:bg-slate-950/60">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-xs font-mono font-bold ${
                      selectedCard.groupType === 'MFX'
                        ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white'
                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {selectedCard.groupType === 'MFX'
                      ? selectedCard.processRef
                      : `PO ${selectedCard.primaryPo}`}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                    Entrega Programada: {formatDateBr(selectedCard.deliveryDate)}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${
                      getToneStripeClasses(selectedCard.tone).badge
                    }`}
                  >
                    {selectedCard.toneLabel}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                  {selectedCard.supplierName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Projeto (ELEMENTO PEP):{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCard.pepDisplayLabel}
                  </span>{' '}
                  · Fonte da Data: {selectedCard.dateSourceLabel}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedCard.processRef && onSelectProcess && (
                  <button
                    type="button"
                    onClick={() => onSelectProcess(selectedCard.processRef)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Embarque</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCardId(null)}
                  aria-label="Fechar detalhes da entrega"
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Drawer Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 4-Step Pipeline Tracker */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Rastreamento de Etapa (Quality Gate & Recebimento Planta 0003)
                  </span>
                  <span className="text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400">
                    {selectedCard.progressStageLabel}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STEP_LABELS.map((label, idx) => {
                    const stepNum = (idx + 1) as 1 | 2 | 3 | 4;
                    const active = selectedCard.progressStep === stepNum;
                    const completed = selectedCard.progressStep > stepNum;
                    return (
                      <div
                        key={label}
                        className={`p-2.5 rounded-xl border text-xs transition-all ${
                          active
                            ? 'border-cyan-500 bg-cyan-500/10 text-cyan-900 dark:text-cyan-200 font-bold'
                            : completed
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <div className="text-[11px] leading-tight">{label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Customs, Terminal, Broker & Logistics Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                    Ato Concessório (Drawback)
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {selectedCard.atoConcessorio || 'SEM AC (INTEGRAL)'}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                    BL / AWB (Conhecimento)
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {selectedCard.blAwb}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                    Terminal (TECA / TECON / GRU)
                  </span>
                  <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300">
                    {selectedCard.terminal}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                    Despachante Aduaneiro
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {selectedCard.broker}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                    Declaração Importação (DI / Canal)
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {selectedCard.diNumber}{' '}
                    {selectedCard.canal ? `(${selectedCard.canal})` : ''}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                    Qtd Total Programada
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                      {selectedCard.formattedQtySummary}
                    </span>
                    {selectedCard.hasDiDeclaredQty && (
                      <span className="px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/35">
                        Qtd DI
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Date / Status Override Controls (Saved in localStorage) */}
              <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/[0.04] dark:bg-slate-950/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Reagendamento Rápido & Controle Operacional (Salvo no Navegador)
                  </span>
                  {selectedCard.hasManualOverride && (
                    <button
                      type="button"
                      onClick={() => handleResetCardOverride(selectedCard.cardId)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar Data Original ({formatDateBr(selectedCard.baseDeliveryDate)})</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="drawer-delivery-date"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Nova Data Prevista na Fábrica:
                    </label>
                    <input
                      id="drawer-delivery-date"
                      type="date"
                      value={selectedCard.deliveryDate}
                      onChange={(e) =>
                        handleRescheduleCardDate(selectedCard.cardId, e.target.value)
                      }
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-tone-select"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Prioridade / Cor do Card:
                    </label>
                    <select
                      id="drawer-tone-select"
                      value={selectedCard.tone}
                      onChange={(e) =>
                        handleUpdateCardOverride(selectedCard.cardId, {
                          customTone: e.target.value as WeeklyDeliveryCardTone,
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="emerald">Verde — Liberado / Pronto Fábrica</option>
                      <option value="cyan">Azul — Embarque MFX em Trânsito</option>
                      <option value="amber">Âmbar — PO Aberto Programado</option>
                      <option value="rose">Vermelho — Atrasado / Urgente</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-stage-note"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Observação / Status no Card:
                    </label>
                    <input
                      id="drawer-stage-note"
                      type="text"
                      placeholder={selectedCard.progressStageLabel}
                      value={selectedCard.customStageNote || ''}
                      onChange={(e) =>
                        handleUpdateCardOverride(selectedCard.cardId, {
                          customStageNote: e.target.value,
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Line Items Table in this Delivery */}
              <div className="space-y-2">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Itens de Pedido (PO) Agrupados nesta Entrega ({selectedCard.lineItems.length})
                </h4>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3">PO / Item</th>
                        <th className="py-2 px-3">Material & Descrição</th>
                        <th className="py-2 px-3">ELEMENTO PEP</th>
                        <th className="py-2 px-3">NCM</th>
                        <th className="py-2 px-3 text-right">Qtd Programada</th>
                        <th className="py-2 px-3">Status MIGO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {selectedCard.lineItems.map((li) => (
                        <tr
                          key={li.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                        >
                          <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {li.poNumber} / {li.itemNumber}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {li.materialDesc}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              Cód: {li.materialCode} · Valor:{' '}
                              {formatCurrency(li.netValue, li.currency)}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-[11px] text-slate-700 dark:text-slate-300">
                            {li.pepDisplayLabel}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {li.ncm}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <div className="inline-flex items-center gap-1">
                                {li.qtySource === 'DI' && (
                                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/35">
                                    Qtd DI
                                  </span>
                                )}
                                <span>
                                  {li.openOrIncomingQty.toLocaleString('pt-BR')} {li.unit}
                                </span>
                              </div>
                              {li.qtySource === 'DI' && (li.overToleranceDelta || 0) !== 0 && (
                                <span className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                                  {(li.overToleranceDelta || 0) > 0 ? '+' : ''}
                                  {li.overToleranceDelta} vs PO ({li.orderedQty})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {li.statusMigo}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

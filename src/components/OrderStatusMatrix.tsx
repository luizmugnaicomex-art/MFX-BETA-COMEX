import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Filter, Layers } from 'lucide-react';
import type { AuditReceiptStatus, FupItemRow, ShipmentOverrides } from '../types/comex';
import { buildOrderStatusMatrix } from '../utils/comexEngine';
import { formatCurrency, formatDateBr, formatNumber } from '../utils/sapParser';
import { exportOrderStatusMatrix } from '../utils/exportReports';
import { useI18n } from '../i18n/I18nContext';

interface OrderStatusMatrixProps {
  items: FupItemRow[];
  overrides: Record<string, ShipmentOverrides>;
  qtdAcOverrides: Record<string, number>;
  onUpdateQtdAc: (key: string, value: number) => void;
}

export const OrderStatusMatrix: React.FC<OrderStatusMatrixProps> = ({
  items,
  overrides,
  qtdAcOverrides,
  onUpdateQtdAc,
}) => {
  const { tr, fmt } = useI18n();
  const [localProjectFilter, setLocalProjectFilter] = useState('');
  const [localAuditFilter, setLocalAuditFilter] = useState<'' | AuditReceiptStatus>('');
  const [localMaterialSearch, setLocalMaterialSearch] = useState('');
  const [separateByEtaDate, setSeparateByEtaDate] = useState(false);
  // DEFAULT ON: Somente Pendentes (Ocultar Recebidos MIGO)
  const [pendingOnly, setPendingOnly] = useState(true);

  const matrix = useMemo(
    () => buildOrderStatusMatrix(items, overrides, separateByEtaDate, pendingOnly),
    [items, overrides, separateByEtaDate, pendingOnly]
  );

  const effectiveProjectFilter = useMemo(
    () =>
      matrix.sections.some((s) => s.sectionKey === localProjectFilter)
        ? localProjectFilter
        : '',
    [matrix.sections, localProjectFilter]
  );

  const hasLocalFilter = Boolean(
    effectiveProjectFilter || localAuditFilter || localMaterialSearch.trim()
  );

  const rawFilteredSections = useMemo(() => {
    const q = localMaterialSearch.trim().toLowerCase();
    return matrix.sections
      .filter((s) => !effectiveProjectFilter || s.sectionKey === effectiveProjectFilter)
      .map((s) => ({
        ...s,
        materials: s.materials.filter(
          (m) =>
            (!localAuditFilter || m.auditReceiptStatus === localAuditFilter) &&
            (!q ||
              m.materialCode.toLowerCase().includes(q) ||
              m.descPt.toLowerCase().includes(q) ||
              m.descEn.toLowerCase().includes(q) ||
              m.ncm.toLowerCase().includes(q) ||
              m.elementoPep.toLowerCase().includes(q) ||
              m.elementoPepCode.toLowerCase().includes(q) ||
              m.statusMigo.toLowerCase().includes(q) ||
              m.statusMiro.toLowerCase().includes(q) ||
              m.auditReceiptStatus.toLowerCase().includes(q))
        ),
      }))
      .filter((s) => s.materials.length > 0);
  }, [matrix.sections, effectiveProjectFilter, localAuditFilter, localMaterialSearch]);

  // Dynamic Column Pruning:
  // When pendingOnly is ON (or when a local project/search filter is active), only keep columns with > 0 quantity across visible rows
  const visibleColumns = useMemo(() => {
    if (!pendingOnly && !hasLocalFilter) {
      return matrix.columns;
    }
    return matrix.columns.filter((col) => {
      if (pendingOnly && col.isMigoReceived) return false;
      const colSum = rawFilteredSections.reduce(
        (acc, sec) =>
          acc + sec.materials.reduce((mAcc, m) => mAcc + (m.quantities[col.key] || 0), 0),
        0
      );
      return colSum > 0;
    });
  }, [matrix.columns, rawFilteredSections, pendingOnly, hasLocalFilter]);

  // Dynamic Row & Project Pruning:
  // When pendingOnly is ON, hide any Material row or Project section with 0 pending quantity across visibleColumns
  const filteredSections = useMemo(() => {
    if (!pendingOnly) return rawFilteredSections;
    const colKeys = visibleColumns.map((c) => c.key);
    return rawFilteredSections
      .map((sec) => ({
        ...sec,
        materials: sec.materials.filter((mat) => {
          const rowSum = colKeys.reduce((s, k) => s + (mat.quantities[k] || 0), 0);
          return mat.pendingQty > 0 && rowSum > 0;
        }),
      }))
      .filter((sec) => sec.materials.length > 0);
  }, [rawFilteredSections, visibleColumns, pendingOnly]);

  const visibleMaterialCount = useMemo(
    () => filteredSections.reduce((sum, s) => sum + s.materials.length, 0),
    [filteredSections]
  );

  const hiddenReceivedCount = matrix.hiddenReceivedColumnCount ?? 0;

  const totalQtdAc = useMemo(() => {
    let sum = 0;
    for (const sec of filteredSections) {
      for (const m of sec.materials) {
        sum += qtdAcOverrides[m.rowKey] ?? m.qtdAcDefault;
      }
    }
    return sum;
  }, [filteredSections, qtdAcOverrides]);

  return (
    <div className="space-y-4">
      {/* Matrix Controls & Smart Pending-Only Toggle Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Live Matrix Counter Pill */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-mono font-semibold border transition-colors ${
                pendingOnly
                  ? 'bg-emerald-500/12 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200 border-emerald-500/35'
                  : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  pendingOnly ? 'bg-emerald-500 animate-pulse' : 'bg-cyan-500'
                }`}
              />
              <span>
                {pendingOnly
                  ? `Exibindo ${visibleColumns.length} POs/BLs Pendentes • ${visibleMaterialCount} Materiais (${hiddenReceivedCount} Recebidos Ocultos)`
                  : `Exibindo ${visibleColumns.length} POs/BLs (Visão Completa) • ${visibleMaterialCount} Materiais (${hiddenReceivedCount} MIGO OK)`}
              </span>
            </div>

            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {tr.matrix.totalAllocatedQtdAc}{' '}
              <strong className="text-slate-900 dark:text-white">{formatNumber(totalQtdAc, 0)}</strong>
            </span>
          </div>

          {/* Right: Sleek High-Visibility Segmented Toggle Pill + Excel Export */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Modo de exibição da Matriz de Pedidos (MIGO x ETA)"
              className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200/90 dark:border-slate-800"
            >
              <button
                type="button"
                aria-pressed={pendingOnly}
                onClick={() => setPendingOnly(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  pendingOnly
                    ? 'bg-gradient-to-r from-emerald-600 to-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Somente Pendentes (Ocultar Recebidos MIGO)</span>
              </button>

              <button
                type="button"
                aria-pressed={!pendingOnly}
                onClick={() => setPendingOnly(false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  !pendingOnly
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Visão Completa (Incluir Recebidos / Anual)</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                exportOrderStatusMatrix(
                  {
                    ...matrix,
                    columns: visibleColumns,
                    sections: filteredSections,
                    pendingOnly,
                  },
                  qtdAcOverrides
                )
              }
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr.matrix.exportBtn}
            </button>
          </div>
        </div>

        {/* Bottom Filter Bar: PEP Project, SAP Audit Status, Material Search, Separate by ETA Date */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <select
            aria-label={tr.matrix.filterProjectAria}
            value={effectiveProjectFilter}
            onChange={(e) => setLocalProjectFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">{fmt(tr.matrix.allProjects, { count: matrix.sections.length })}</option>
            {matrix.sections.map((s) => (
              <option key={s.sectionKey} value={s.sectionKey}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Matrix by SAP Receipt Audit Status"
            value={localAuditFilter}
            onChange={(e) => setLocalAuditFilter(e.target.value as '' | AuditReceiptStatus)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">All SAP Receipt Audit Statuses</option>
            <option value="Action Required: Cleared/Invoiced, Missing MIGO">
              Action Required: Cleared/Invoiced, Missing MIGO
            </option>
            <option value="Confirmed Received (MIGO)">Confirmed Received (MIGO)</option>
            <option value="Partial Receipt (Open Balance)">Partial Receipt (Open Balance)</option>
            <option value="True Open / Pending Shipment">True Open / Pending Shipment</option>
            <option value="Audit: Closed Without MIGO (ELIKZ = X)">
              Audit: Closed Without MIGO (ELIKZ = X)
            </option>
          </select>

          <input
            type="text"
            placeholder={tr.matrix.searchPlaceholder}
            value={localMaterialSearch}
            onChange={(e) => setLocalMaterialSearch(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-64"
          />

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none hover:border-cyan-500/60 transition-colors">
            <input
              type="checkbox"
              checked={separateByEtaDate}
              onChange={(e) => setSeparateByEtaDate(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-700 text-cyan-600 focus:ring-cyan-500"
            />
            <span>{tr.matrix.separateByEtaDate}</span>
          </label>
        </div>
      </div>

      {/* Exact Metadata Header + Project Section Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredSections.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
            <div>{tr.matrix.emptyState}</div>
            {pendingOnly && hiddenReceivedCount > 0 && (
              <button
                type="button"
                onClick={() => setPendingOnly(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-900 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Ver Visão Completa ({hiddenReceivedCount} POs/BLs Recebidos via MIGO)</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[680px]">
            <table className="w-max min-w-full border-collapse text-[11px]">
              <thead className="sticky top-0 z-20 bg-white dark:bg-slate-900">
                {/* Row 1: N# (plus inline PO & BL/AWB summary for BL cargo and ETA header when separated by date) */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80">
                  <td colSpan={8} className="py-1.5 px-3 text-slate-400 italic">
                    {tr.matrix.reportSubtitle}
                  </td>
                  <th className="py-1.5 px-3 text-right font-semibold text-slate-600 dark:text-slate-300 border-x border-slate-200 dark:border-slate-800">
                    N#
                  </th>
                  {visibleColumns.map((col) => {
                    const isHistoricalMigo = !pendingOnly && Boolean(col.isMigoReceived);
                    return (
                      <th
                        key={col.key}
                        className={`py-1.5 px-3 text-center font-mono border-r border-slate-200 dark:border-slate-800 min-w-[155px] ${
                          isHistoricalMigo
                            ? 'bg-emerald-500/8 dark:bg-emerald-950/30 opacity-85'
                            : ''
                        }`}
                      >
                        {separateByEtaDate && (
                          <div className="mb-1 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 text-[10px] font-bold tracking-tight">
                            ETA: {col.eta}
                          </div>
                        )}
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              col.kind === 'BL'
                                ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {col.kind}
                          </span>
                          <span className="text-slate-900 dark:text-white">{col.number}</span>
                          {isHistoricalMigo && (
                            <span
                              title="Pedido/Embarque 100% Recebido via SAP MIGO"
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-emerald-500/20 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200 border border-emerald-500/35"
                            >
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              <span>MIGO OK</span>
                            </span>
                          )}
                        </div>
                        {col.kind === 'BL' && (
                          <div className="mt-1 space-y-0.5 text-[10px] font-normal leading-tight text-slate-500 dark:text-slate-400">
                            <div className="truncate max-w-[155px] mx-auto" title={`PO: ${col.poNumbers}`}>
                              <span className="font-semibold text-slate-600 dark:text-slate-300">PO:</span>{' '}
                              {col.poNumbers}
                            </div>
                            <div className="truncate max-w-[155px] mx-auto" title={`BL/AWB: ${col.blAwb}`}>
                              <span className="font-semibold text-cyan-700 dark:text-cyan-300">BL/AWB:</span>{' '}
                              {col.blAwb}
                            </div>
                            <div
                              className="truncate max-w-[155px] mx-auto"
                              title={`${tr.matrix.nfDocnumRow}: ${
                                col.nfDocnum !== '-' ? col.nfDocnum : tr.matrix.nfPending
                              }`}
                            >
                              <span className="font-semibold text-slate-600 dark:text-slate-300">
                                {tr.matrix.nfDocnumRow}:
                              </span>{' '}
                              {col.nfDocnum !== '-' ? (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                  {col.nfDocnum}
                                </span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400">
                                  {tr.matrix.nfPending}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </th>
                    );
                  })}
                  <th className="py-1.5 px-3 text-center font-semibold text-slate-600 dark:text-slate-300">
                    DRAWBACK
                  </th>
                </tr>

                {/* Row 2: PO # */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                    {tr.matrix.poRow}
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 max-w-[160px] truncate ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20'
                          : ''
                      }`}
                      title={col.poNumbers}
                    >
                      {col.poNumbers}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 3: BL / AWB */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                    {tr.matrix.blAwbRow}
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono text-cyan-700 dark:text-cyan-300 border-r border-slate-200 dark:border-slate-800 max-w-[160px] truncate ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20'
                          : ''
                      }`}
                      title={col.blAwb}
                    >
                      {col.blAwb}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 4: NF (DOCNUM) from Col AQ PROCESSOS_JSON */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    {tr.matrix.nfDocnumRow}
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono border-r border-slate-200 dark:border-slate-800 max-w-[160px] truncate ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20 '
                          : ''
                      }${
                        col.nfDocnum !== '-'
                          ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                          : col.kind === 'BL'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-600'
                      }`}
                      title={
                        col.nfDocnum !== '-'
                          ? `${tr.matrix.nfDocnumRow}: ${col.nfDocnum}`
                          : col.kind === 'BL'
                            ? `${tr.matrix.nfDocnumRow}: ${tr.matrix.nfPending}`
                            : '-'
                      }
                    >
                      {col.nfDocnum !== '-'
                        ? col.nfDocnum
                        : col.kind === 'BL'
                          ? tr.matrix.nfPending
                          : '-'}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 5: Supplier */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                    {tr.matrix.supplierRow}
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 max-w-[160px] truncate ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20'
                          : ''
                      }`}
                      title={col.supplier}
                    >
                      {col.supplier}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 6: Payment */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                    {tr.matrix.paymentRow}
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20'
                          : ''
                      }`}
                    >
                      {col.payment}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 7: Adv Value */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                    {tr.matrix.advValueRow}
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono tabular-nums text-slate-900 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800 ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20'
                          : ''
                      }`}
                    >
                      {formatCurrency(col.advValue, col.currency)}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 8: ETD */}
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <td colSpan={8} />
                  <th className="py-1 px-3 text-right font-medium text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                    ETD
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 ${
                        !pendingOnly && col.isMigoReceived
                          ? 'bg-emerald-500/5 dark:bg-emerald-950/20'
                          : ''
                      }`}
                    >
                      {col.etd}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 9: ETA */}
                <tr
                  className={`border-b border-slate-300 dark:border-slate-700 ${
                    separateByEtaDate
                      ? 'bg-cyan-500/10 dark:bg-cyan-500/15'
                      : 'bg-slate-50/70 dark:bg-slate-950/60'
                  }`}
                >
                  <td colSpan={8} />
                  <th
                    className={`py-1 px-3 text-right font-semibold border-x border-slate-200 dark:border-slate-800 ${
                      separateByEtaDate
                        ? 'text-cyan-700 dark:text-cyan-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ETA
                  </th>
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-1 px-2 text-center font-mono border-r border-slate-200 dark:border-slate-800 ${
                        separateByEtaDate
                          ? 'font-bold text-cyan-800 dark:text-cyan-200'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {col.eta}
                    </td>
                  ))}
                  <td />
                </tr>

                {/* Row 10: Material Columns Header */}
                <tr className="bg-slate-900 text-slate-100 dark:bg-slate-800 border-b border-slate-700 whitespace-nowrap">
                  <th className="py-2 px-3 text-left font-semibold">{tr.matrix.codMaterial}</th>
                  <th className="py-2 px-3 text-left font-semibold">{tr.matrix.descPt}</th>
                  <th className="py-2 px-3 text-left font-semibold">{tr.matrix.descEn}</th>
                  <th className="py-2 px-3 text-left font-semibold">{tr.common.ncm}</th>
                  <th className="py-2 px-3 text-center font-semibold">UM</th>
                  <th className="py-2 px-3 text-right font-semibold">{tr.matrix.estoque}</th>
                  <th className="py-2 px-3 text-left font-semibold">{tr.matrix.elementoPep}</th>
                  <th className="py-2 px-3 text-left font-semibold">
                    QTD PEND. &amp; SAP AUDIT (MIGO / MIRO / DI)
                  </th>
                  <th className="py-2 px-3 text-center font-semibold border-x border-slate-700">{tr.matrix.acRef}</th>
                  {visibleColumns.map((col) => (
                    <th key={col.key} className="py-2 px-3 text-right font-mono font-semibold border-r border-slate-700">
                      {separateByEtaDate && col.eta !== '-'
                        ? `${col.eta} · ${fmt(tr.matrix.qtdHeader, { kind: col.kind })}`
                        : fmt(tr.matrix.qtdHeader, { kind: col.kind })}
                    </th>
                  ))}
                  <th className="py-2 px-3 text-right font-semibold">QTD AC</th>
                </tr>
              </thead>

              <tbody>
                {filteredSections.map((sec) => {
                  const sectionQtdAcSum = sec.materials.reduce(
                    (sum, m) => sum + (qtdAcOverrides[m.rowKey] ?? m.qtdAcDefault),
                    0
                  );
                  return (
                    <React.Fragment key={sec.sectionKey}>
                      {/* Bold Full-Width Project Section Header Row (${ELEMENTO PEP} - ${DESCRICAO_ELEMENTO_PEP}) */}
                      <tr className="bg-indigo-50/90 dark:bg-indigo-950/45 border-y border-indigo-200/80 dark:border-indigo-800/60">
                        <td
                          colSpan={9}
                          className="py-2 px-3 font-bold text-indigo-950 dark:text-indigo-200 whitespace-nowrap"
                        >
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-bold text-[11px] bg-indigo-600 text-white shadow-2xs">
                              {sec.pepCode}
                            </span>
                            <span className="tracking-tight">{sec.label}</span>
                            <span className="text-[10px] font-mono font-normal text-indigo-700/80 dark:text-indigo-300/80">
                              ({sec.materials.length} {sec.materials.length === 1 ? 'item' : 'itens'})
                            </span>
                          </div>
                        </td>
                        {visibleColumns.map((col) => {
                          const colSum = sec.materials.reduce(
                            (s, m) => s + (m.quantities[col.key] || 0),
                            0
                          );
                          return (
                            <td
                              key={col.key}
                              className="py-2 px-3 text-right font-mono tabular-nums font-bold text-indigo-900 dark:text-indigo-200 border-r border-indigo-200/60 dark:border-indigo-800/50"
                            >
                              {colSum > 0 ? formatNumber(colSum, 0) : '-'}
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-indigo-900 dark:text-indigo-200">
                          {formatNumber(sectionQtdAcSum, 0)}
                        </td>
                      </tr>

                      {sec.materials.map((mat) => {
                        const acKey = mat.rowKey;
                        const qtdAc = qtdAcOverrides[acKey] ?? mat.qtdAcDefault;
                        const isMissingMigoAlert =
                          mat.auditReceiptStatus === 'Action Required: Cleared/Invoiced, Missing MIGO';
                        const isClosedWithoutMigo =
                          mat.auditReceiptStatus === 'Audit: Closed Without MIGO (ELIKZ = X)';
                        const isConfirmedMigo =
                          mat.auditReceiptStatus === 'Confirmed Received (MIGO)';
                        const isPartialReceipt =
                          mat.auditReceiptStatus === 'Partial Receipt (Open Balance)';

                        return (
                          <tr
                            key={mat.rowKey}
                            className={`border-b border-slate-100 dark:border-slate-800/80 ${
                              isMissingMigoAlert
                                ? 'bg-amber-500/5 dark:bg-purple-500/10 hover:bg-amber-500/12 dark:hover:bg-purple-500/18'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {mat.materialCode}
                            </td>
                            <td className="py-2 px-3 text-slate-800 dark:text-slate-200 max-w-[260px] truncate" title={mat.descPt}>
                              {mat.descPt}
                            </td>
                            <td className="py-2 px-3 text-slate-500 dark:text-slate-400 max-w-[240px] truncate" title={mat.descEn}>
                              {mat.descEn}
                            </td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap text-slate-700 dark:text-slate-300">
                              {mat.ncm}
                            </td>
                            <td className="py-2 px-3 text-center font-mono">{mat.um}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-300">
                              {formatNumber(mat.estoque, 0)}
                            </td>
                            <td
                              className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300 max-w-[230px] truncate"
                              title={mat.elementoPep}
                            >
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded font-mono font-bold text-[10px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border border-indigo-500/25 mr-1.5">
                                {mat.elementoPepCode || sec.pepCode}
                              </span>
                              {sec.pepDescription && sec.pepDescription !== (mat.elementoPepCode || sec.pepCode) && (
                                <span className="text-slate-600 dark:text-slate-300 text-[11px]">
                                  {sec.pepDescription}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 min-w-[265px]">
                              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                                <span className="font-mono font-bold text-slate-900 dark:text-white">
                                  Pend: {formatNumber(mat.pendingQty, 0)} {mat.um}
                                </span>
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold tracking-tight border ${
                                    isMissingMigoAlert
                                      ? 'bg-gradient-to-r from-amber-500/20 to-purple-500/20 text-amber-900 dark:text-purple-200 border-amber-500/45 dark:border-purple-400/45'
                                      : isClosedWithoutMigo
                                        ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/35'
                                        : isConfirmedMigo
                                          ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                                          : isPartialReceipt
                                            ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-500/35'
                                            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                  }`}
                                >
                                  {mat.auditReceiptStatus}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 font-mono text-[9.5px]">
                                <span
                                  className={`px-1.5 py-0.5 rounded border ${
                                    mat.statusMigo.startsWith('RECEBIDO')
                                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                      : mat.statusMigo === 'RECEBIMENTO PARCIAL'
                                        ? 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/30'
                                        : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  MIGO: {mat.statusMigo}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded border ${
                                    mat.statusMiro === 'COM MIRO'
                                      ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30 font-semibold'
                                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  MIRO: {mat.statusMiro}
                                </span>
                                {mat.elikz === 'X' && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-semibold">
                                    ELIKZ=X
                                  </span>
                                )}
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                  Últ. Rec: {formatDateBr(mat.ultimaDataRecebimento)}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded border ${
                                    mat.dataDesembaraco
                                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35 font-semibold'
                                      : 'bg-slate-100 dark:bg-slate-800/90 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  Desemb.: {formatDateBr(mat.dataDesembaraco)}
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center font-mono text-[10px] text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800">
                              {mat.acNumber || '-'}
                            </td>
                            {visibleColumns.map((col) => {
                              const qty = mat.quantities[col.key] || 0;
                              const isCellMigoReceived =
                                !pendingOnly &&
                                Boolean(mat.receivedCells?.[col.key] || col.isMigoReceived);
                              const cellSource = mat.qtySources?.[col.key];
                              const isDiSource = cellSource === 'DI';
                              const cellOverTol = mat.overToleranceByCol?.[col.key] || 0;
                              const cellPoQty = mat.poOrderedByCol?.[col.key] || 0;
                              const cellDiQty = mat.diDeclaredByCol?.[col.key] || 0;
                              return (
                                <td
                                  key={col.key}
                                  title={
                                    qty > 0 && isDiSource
                                      ? `Qtd Declarada na DI (FUP_QUANTIDADE_DI): ${formatNumber(cellDiQty || qty, 0)} vs Qtd PO (MENGE): ${formatNumber(cellPoQty, 0)}${cellOverTol !== 0 ? ` (${cellOverTol > 0 ? '+' : ''}${formatNumber(cellOverTol, 0)} tol. UEBTO)` : ''}`
                                      : undefined
                                  }
                                  className={`py-2 px-3 text-right font-mono tabular-nums border-r border-slate-100 dark:border-slate-800 ${
                                    qty > 0
                                      ? isCellMigoReceived
                                        ? 'font-medium text-emerald-800/80 dark:text-emerald-300/80 bg-emerald-500/8 dark:bg-emerald-950/30'
                                        : 'font-semibold text-slate-900 dark:text-white bg-cyan-500/5'
                                      : 'text-slate-300 dark:text-slate-700'
                                  }`}
                                >
                                  {qty > 0 ? (
                                    <div className="inline-flex flex-col items-end gap-0.5">
                                      <div className="inline-flex items-center justify-end gap-1">
                                        {isDiSource && (
                                          <span className="px-1 py-0.2 rounded text-[8.5px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/35">
                                            DI
                                          </span>
                                        )}
                                        <span>{formatNumber(qty, 0)}</span>
                                        {isCellMigoReceived && (
                                          <span className="px-1 py-0.2 rounded text-[8.5px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                            MIGO OK
                                          </span>
                                        )}
                                      </div>
                                      {isDiSource && cellOverTol !== 0 && (
                                        <span className="text-[9px] font-semibold text-cyan-700 dark:text-cyan-300">
                                          {cellOverTol > 0 ? '+' : ''}
                                          {formatNumber(cellOverTol, 0)} vs PO ({formatNumber(cellPoQty, 0)})
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    '-'
                                  )}
                                </td>
                              );
                            })}
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                aria-label={fmt(tr.matrix.qtdAcInputAria, { code: mat.materialCode })}
                                value={qtdAc}
                                onChange={(e) => onUpdateQtdAc(acKey, Number(e.target.value) || 0)}
                                className="w-20 px-2 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

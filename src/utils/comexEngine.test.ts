import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanValidIsoDate,
  computeAuditReceiptStatus,
  formatAtoConcessorio,
  formatDateBr,
  getItemQtyProfile,
  normalizeFupRow,
  normalizeNcmList,
  parseExcelDate,
  resolveEffectiveQuantities,
  sanitizeHydratedFupRows,
  stripLeadingZeros,
} from './sapParser';
import {
  addDaysToIsoDate,
  buildCashFlowData,
  buildDrawbackAnalytics,
  buildFinancialCashFlowReport,
  buildMaterialAnalytics,
  buildMonthCalendarGrid,
  buildNumerarioAnalysis,
  buildOrderStatusMatrix,
  buildPartnerScorecards,
  buildShipmentProcesses,
  buildShipmentWorthinessAnalysis,
  buildWeeklyDeliverySchedule,
  calculateBrazilianImportTaxes,
  cleanClearingDoc,
  computeDirectorChartMetrics,
  computeExecutiveKpis,
  detectSimilarMaterials,
  extractAvailableYears,
  filterFupItems,
  formatPaymentMonthLabel,
  buildEstimatedImportTaxesReport,
  computeCascadingImportTaxes,
  formatWeekRangeLabel,
  getMatrixItemPendingQty,
  getMondayOfWeekIso,
  inferShipmentStatus,
  isDeletedMatrixItem,
  isItemOrOrderReceived,
  parseContainerCounts,
  parseZtermDays,
  resolveFupItemDeliveryDate,
  resolveItemFilterDate,
} from './comexEngine';
import {
  buildFinancialDepartmentWorkbookSheets,
  buildImportTaxesWorkbookSheets,
  buildOrderStatusMatrixAoa,
  buildWeeklyDeliveryScheduleSheets,
} from './exportReports';
import type { ComexFilters } from '../types/comex';
import { INITIAL_MFX_SEED_DATA } from '../data/mfxSeedData';

const BASE_FILTERS: ComexFilters = {
  search: '',
  pep: '',
  atoConcessorio: '',
  supplier: '',
  ncm: '',
  buyer: '',
  status: '',
  year: '',
  month: '',
  dateField: 'OPS',
  hideDeleted: true,
};

test('stripLeadingZeros and formatAtoConcessorio handle SAP formatting quirks', () => {
  assert.equal(stripLeadingZeros('000000000030001421'), '30001421');
  assert.equal(formatAtoConcessorio(20240024150), '20240024150');
  assert.equal(formatAtoConcessorio('20260037400.0'), '20260037400');
  assert.equal(formatAtoConcessorio('2.024002415e+10'), '20240024150');
});

test('parseExcelDate converts Excel serial dates, ISO, and BR dates', () => {
  assert.equal(parseExcelDate('2026-03-15'), '2026-03-15');
  assert.equal(parseExcelDate('15/03/2026'), '2026-03-15');
  assert.equal(parseExcelDate(46096), '2026-03-15');
});

test('normalizeFupRow supports raw SAP field names and malformed JSON gracefully', () => {
  const row = normalizeFupRow(
    {
      EBELN: '4500009999',
      EBELP: '10',
      MATNR: '00000012345',
      TXZ01: 'VALVULA SUBMARINA',
      MENGE: 20,
      WEMNG: 5,
      NETWR: 10000,
      WAERS: 'USD',
      LOEKZ: '',
      PROCESSOS_JSON: '{invalid json',
      FINANCEIRO_JSON: '[]',
    },
    0
  );
  assert.equal(row.PEDIDO, '4500009999');
  assert.equal(row.MATERIAL, '12345');
  assert.equal(row.QUANTIDADE_PENDENTE, 15);
  assert.deepEqual(row.processos, []);
});

test('filterFupItems hides deleted SAP items by default and shows when toggled off', () => {
  const visibleDefault = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  assert.equal(visibleDefault.length, 7);
  const visibleAll = filterFupItems(INITIAL_MFX_SEED_DATA, {
    ...BASE_FILTERS,
    hideDeleted: false,
  });
  assert.equal(visibleAll.length, 8);
});

test('buildShipmentProcesses aggregates MFX processes and applies operational overrides', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {
    'MFX-00003/25': { resp: 'MUGNAI', brokerFee: 2500, status: 'PARADO AG. DRAWBACK' },
  });
  assert.equal(processes.length, 5);
  const proc03 = processes.find((p) => p.ref === 'MFX-00003/25');
  assert.ok(proc03);
  assert.equal(proc03.resp, 'MUGNAI');
  assert.equal(proc03.brokerFee, 2500);
  assert.equal(proc03.status, 'PARADO AG. DRAWBACK');
  assert.equal(proc03.canal, 'AMARELO');
});

test('computeExecutiveKpis, OrderStatusMatrix, CashFlow, and PartnerScorecards run cleanly', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});
  const kpis = computeExecutiveKpis(active, processes);
  assert.ok(kpis.activePoCount >= 4);
  assert.ok(kpis.ncmSummary.some((n) => n.ncm === '84818099' && n.missingAcAlert));

  const matrix = buildOrderStatusMatrix(active, {});
  assert.ok(matrix.columns.some((c) => c.kind === 'PO'));
  assert.ok(matrix.columns.some((c) => c.kind === 'BL'));
  assert.ok(matrix.sections.length >= 4);

  const cashFlow = buildCashFlowData(active, processes);
  assert.ok(cashFlow.length >= 6);

  const partners = buildPartnerScorecards(active, processes);
  assert.ok(partners.some((p) => p.category === 'SUPPLIER'));
  assert.ok(partners.some((p) => p.category === 'FORWARDER'));
  assert.ok(partners.some((p) => p.category === 'BROKER'));
});

test('buildOrderStatusMatrix generates unique sectionKey and rowKey when PEP descriptions repeat across PEP codes', () => {
  const rowA = normalizeFupRow(
    {
      PEDIDO: '4500002001',
      ITEM_PEDIDO: '10',
      MATERIAL: '30009999',
      DESCRICAO_MATERIAL: 'ENGATE RAPIDO A',
      ELEMENTO_PEP_INTERNO: 'PEP-0100-QC',
      DESCRICAO_ELEMENTO_PEP: 'QUICK COUPLING',
      QUANTIDADE_PEDIDA: 5,
    },
    0
  );
  const rowB = normalizeFupRow(
    {
      PEDIDO: '4500002002',
      ITEM_PEDIDO: '10',
      MATERIAL: '30009999',
      DESCRICAO_MATERIAL: 'ENGATE RAPIDO A',
      ELEMENTO_PEP_INTERNO: 'PEP-0200-QC',
      DESCRICAO_ELEMENTO_PEP: 'QUICK COUPLING',
      QUANTIDADE_PEDIDA: 8,
    },
    1
  );

  const matrix = buildOrderStatusMatrix([rowA, rowB], {});
  assert.equal(matrix.sections.length, 2);
  const sectionKeys = new Set(matrix.sections.map((s) => s.sectionKey));
  assert.equal(sectionKeys.size, 2);
  const rowKeys = new Set(matrix.sections.flatMap((s) => s.materials.map((m) => m.rowKey)));
  assert.equal(rowKeys.size, 2);
  assert.equal(matrix.sections[0].materials[0].elementoPep, 'PEP-0100-QC - QUICK COUPLING');
  assert.equal(matrix.sections[0].materials[0].elementoPepCode, 'PEP-0100-QC');
  assert.equal(matrix.sections[0].label, 'PEP-0100-QC - QUICK COUPLING');
});

test('parseContainerCounts parses multiplier container strings and computeDirectorChartMetrics aggregates KPIs', () => {
  assert.deepEqual(parseContainerCounts('2x40HC'), { c20: 0, c40: 2 });
  assert.deepEqual(parseContainerCounts("3 x 20' DV"), { c20: 3, c40: 0 });
  assert.deepEqual(parseContainerCounts('1x20 + 2x40HQ'), { c20: 1, c40: 2 });
  assert.deepEqual(parseContainerCounts('20 DV'), { c20: 1, c40: 0 });
  assert.deepEqual(parseContainerCounts('LCL/AIR'), { c20: 0, c40: 0 });

  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});
  const metrics = computeDirectorChartMetrics(processes);

  assert.equal(metrics.totalProcesses, 5);
  assert.equal(
    metrics.channelBreakdown.reduce((sum, ch) => sum + ch.count, 0),
    metrics.totalProcesses
  );
  assert.equal(
    metrics.processPipeline.reduce((sum, st) => sum + st.count, 0),
    metrics.totalProcesses
  );
  assert.equal(
    metrics.containerAndModal.totalTeus,
    metrics.containerAndModal.total20 + metrics.containerAndModal.total40 * 2
  );
  assert.ok(metrics.timingMetrics.avgTransitDays > 0);
  assert.equal(metrics.timingMetrics.perProcess.length, 5);
});

test('normalizeNcmList, formatAtoConcessorio, and filterFupItems handle real SAP quirks and SEM NCM clicks', () => {
  assert.equal(normalizeNcmList('7217.20.10, 7217.20.10, 7217.20.10'), '7217.20.10');
  assert.equal(normalizeNcmList('00000000'), '');
  assert.equal(normalizeNcmList('8481.80.99, 7307.29.00, 8481.80.99'), '8481.80.99, 7307.29.00');

  assert.equal(formatAtoConcessorio('00000000000'), '');
  assert.equal(formatAtoConcessorio('00000000000, 20260037354'), '20260037354');
  assert.equal(formatAtoConcessorio('00020260023'), '20260023');

  const noNcmRow = normalizeFupRow(
    {
      PEDIDO: '4500003001',
      ITEM_PEDIDO: '10',
      MATERIAL: '10001',
      DESCRICAO_MATERIAL: 'ITEM SEM NCM',
      FUP_NCMS: '',
      FUP_ATO_CONCESSORIO: '00000000000',
      QUANTIDADE_PEDIDA: 100,
      QUANTIDADE_PENDENTE: -153,
      VALOR_LIQUIDO: 5000,
    },
    0
  );
  const multiNcmRow = normalizeFupRow(
    {
      PEDIDO: '4500003002',
      ITEM_PEDIDO: '10',
      MATERIAL: '10002',
      DESCRICAO_MATERIAL: 'VALVULA COM NCM DUPLICADO',
      FUP_NCMS: '8481.80.99, 8481.80.99, 7307.29.00',
      FUP_ATO_CONCESSORIO: '00000000000, 20260037354',
      QUANTIDADE_PEDIDA: 20,
      QUANTIDADE_PENDENTE: 20,
      VALOR_LIQUIDO: 9000,
    },
    1
  );

  assert.equal(noNcmRow.FUP_NCMS, '');
  assert.equal(noNcmRow.FUP_ATO_CONCESSORIO, '');
  assert.equal(multiNcmRow.FUP_NCMS, '8481.80.99, 7307.29.00');
  assert.equal(multiNcmRow.FUP_ATO_CONCESSORIO, '20260037354');

  // Clicking "SEM NCM" or "__MISSING__" returns the missing-NCM rows instead of 0 rows
  assert.equal(filterFupItems([noNcmRow, multiNcmRow], { ...BASE_FILTERS, ncm: 'SEM NCM' }).length, 1);
  assert.equal(filterFupItems([noNcmRow, multiNcmRow], { ...BASE_FILTERS, ncm: '__MISSING__' }).length, 1);
  assert.equal(filterFupItems([noNcmRow, multiNcmRow], { ...BASE_FILTERS, ncm: '8481.80.99' }).length, 1);

  const kpis = computeExecutiveKpis([noNcmRow, multiNcmRow], []);
  const semNcmSummary = kpis.ncmSummary.find((n) => n.ncm === 'SEM NCM');
  assert.ok(semNcmSummary);
  assert.equal(semNcmSummary.openQty, 0);
});

test('extractAvailableYears, resolveItemFilterDate, and filterFupItems filter POs and Shipments by year, month, and date basis', () => {
  assert.deepEqual(extractAvailableYears(INITIAL_MFX_SEED_DATA, 'OPS'), ['2026', '2025']);
  assert.deepEqual(extractAvailableYears(INITIAL_MFX_SEED_DATA, 'PO'), ['2026', '2025']);

  // Row 2 (MFX-00003/25): PO in 2025-11, shipped ETD 2026-01
  const row2 = INITIAL_MFX_SEED_DATA[1];
  assert.equal(resolveItemFilterDate(row2, 'OPS'), '2026-01-18');
  assert.equal(resolveItemFilterDate(row2, 'PO'), '2025-11-20');
  assert.equal(resolveItemFilterDate(row2, 'ETD'), '2026-01-18');
  assert.equal(resolveItemFilterDate(row2, 'ETA'), '2026-02-07');
  assert.equal(resolveItemFilterDate(row2, 'DI'), '2026-02-10');

  // Filtering by Year=2026 under OPS excludes old 2025 shipment (4500001082) and keeps 6 active 2026 records
  const ops2026 = filterFupItems(INITIAL_MFX_SEED_DATA, {
    ...BASE_FILTERS,
    year: '2026',
    dateField: 'OPS',
  });
  assert.equal(ops2026.length, 6);
  assert.equal(buildShipmentProcesses(ops2026, {}).length, 4);

  // Filtering by Year=2026 & Month=03 under OPS returns March 2026 shipments + March 2026 open POs
  const ops2026Mar = filterFupItems(INITIAL_MFX_SEED_DATA, {
    ...BASE_FILTERS,
    year: '2026',
    month: '03',
    dateField: 'OPS',
  });
  assert.equal(ops2026Mar.length, 4);

  // Filtering by Year=2026 & Month=10 under OPS narrows to MFX-00018/25
  const ops2026Oct = filterFupItems(INITIAL_MFX_SEED_DATA, {
    ...BASE_FILTERS,
    year: '2026',
    month: '10',
    dateField: 'OPS',
  });
  assert.equal(ops2026Oct.length, 1);
  assert.equal(ops2026Oct[0].ULTIMO_PROCESSO_IMPORTACAO, 'MFX-00018/25');

  // Filtering strictly by PO Date for 2025 matches 2025 POs (4500001082 & 4500001105)
  const po2025 = filterFupItems(INITIAL_MFX_SEED_DATA, {
    ...BASE_FILTERS,
    year: '2025',
    dateField: 'PO',
  });
  assert.equal(po2025.length, 2);

  // Month-only filter (All Years + Oct) matches both Oct 2025 and Oct 2026 under OPS
  const opsOctAllYears = filterFupItems(INITIAL_MFX_SEED_DATA, {
    ...BASE_FILTERS,
    year: '',
    month: '10',
    dateField: 'OPS',
  });
  assert.equal(opsOctAllYears.length, 2);
});

test('buildMaterialAnalytics computes PQR/ABC classes, Most Bought/Used/Expensive highlights, and Kraljic Matrix quadrants', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const analytics = buildMaterialAnalytics(active);

  assert.equal(analytics.totalSkus, 7);
  assert.ok(analytics.totalSpendBrl > 2000000);
  assert.ok(analytics.mostBought);
  assert.ok(analytics.mostUsed);
  assert.ok(analytics.mostExpensive);
  assert.equal(analytics.mostBought.materialCode, '20008812'); // 2,400 KG aramid yarn
  assert.equal(analytics.mostUsed.materialCode, '30002890'); // 800 M received / Plant 0003
  assert.equal(analytics.mostExpensive.materialCode, '30004100'); // R$ 547.200 Inconel pipe

  // Every material has P/Q/R, A/B/C, and one of the 4 Kraljic quadrants
  assert.ok(analytics.materials.every((m) => ['P', 'Q', 'R'].includes(m.pqrClass)));
  assert.ok(analytics.materials.every((m) => ['A', 'B', 'C'].includes(m.abcClass)));
  assert.ok(analytics.quadrantSummary.STRATEGIC.count >= 1);
  assert.ok(analytics.quadrantSummary.LEVERAGE.count >= 1);
  assert.ok(analytics.quadrantSummary.NON_CRITICAL.count >= 1);

  // Manual Kraljic override reclassifies the item cleanly
  const overridden = buildMaterialAnalytics(active, {
    '30004100': { quadrant: 'LEVERAGE', note: 'Dual-source contract signed' },
  });
  const inconel = overridden.materials.find((m) => m.materialCode === '30004100');
  assert.ok(inconel);
  assert.equal(inconel.kraljicQuadrant, 'LEVERAGE');
  assert.equal(inconel.computedQuadrant, 'STRATEGIC');
  assert.equal(inconel.overrideNote, 'Dual-source contract signed');

  // Empty input produces clean zeroed analytics
  const empty = buildMaterialAnalytics([]);
  assert.equal(empty.totalSkus, 0);
  assert.equal(empty.mostBought, null);
});

test('detectSimilarMaterials clusters same/similar items with different SAP codes and tracks spec diffs & decisions', () => {
  const rows = [
    // Exact duplicate PT description with different SAP material codes & unit price difference
    normalizeFupRow(
      {
        PEDIDO: '4500009001',
        ITEM_PEDIDO: '10',
        MATERIAL: '000000000030009001',
        DESCRICAO_MATERIAL: 'VALVULA ESFERA ACO INOX 316L 1/2 POL',
        DESCRICAO_MATERIAL_INGLES: 'BALL VALVE STAINLESS STEEL 316L 1/2 INCH',
        FUP_NCMS: '84818099',
        UNIDADE: 'UND',
        MOEDA: 'USD',
        PRECO_UNITARIO: 100,
        VALOR_LIQUIDO: 1000,
        QUANTIDADE_PEDIDA: 10,
        NOME_FORNECEDOR: 'WALTHER PRAZISION',
      },
      0
    ),
    normalizeFupRow(
      {
        PEDIDO: '4500009002',
        ITEM_PEDIDO: '10',
        MATERIAL: '000000000030009002',
        DESCRICAO_MATERIAL: 'VÁLVULA DE ESFERA INOXIDAVEL 316L 1/2"',
        DESCRICAO_MATERIAL_INGLES: 'BALL VALVE SS 316L 1/2 IN',
        FUP_NCMS: '84818099',
        UNIDADE: 'UND',
        MOEDA: 'USD',
        PRECO_UNITARIO: 150,
        VALOR_LIQUIDO: 1500,
        QUANTIDADE_PEDIDA: 10,
        NOME_FORNECEDOR: 'WALTHER PRAZISION',
      },
      1
    ),
    // Third code with identical PT text -> joins the same 3-code cluster transitively
    normalizeFupRow(
      {
        PEDIDO: '4500009003',
        ITEM_PEDIDO: '10',
        MATERIAL: '000000000030009003',
        DESCRICAO_MATERIAL: 'VALVULA ESFERA ACO INOX 316L 1/2 POL',
        DESCRICAO_MATERIAL_INGLES: 'BALL VALVE 316L 1/2 INCH',
        FUP_NCMS: '84818099',
        UNIDADE: 'UND',
        MOEDA: 'USD',
        PRECO_UNITARIO: 120,
        VALOR_LIQUIDO: 1200,
        QUANTIDADE_PEDIDA: 10,
        NOME_FORNECEDOR: 'PARKER HANNIFIN CORP',
      },
      2
    ),
    // Different rating variant (10K PSI vs 15K PSI) -> flags spec difference
    normalizeFupRow(
      {
        PEDIDO: '4500009004',
        ITEM_PEDIDO: '10',
        MATERIAL: '000000000030009100',
        DESCRICAO_MATERIAL: 'MANGUEIRA TERMOPLASTICA ALTA PRESSAO 10K PSI',
        FUP_NCMS: '39173290',
        UNIDADE: 'M',
        MOEDA: 'USD',
        PRECO_UNITARIO: 20,
        VALOR_LIQUIDO: 2000,
        QUANTIDADE_PEDIDA: 100,
      },
      3
    ),
    normalizeFupRow(
      {
        PEDIDO: '4500009005',
        ITEM_PEDIDO: '10',
        MATERIAL: '000000000030009101',
        DESCRICAO_MATERIAL: 'MANGUEIRA TERMOPLASTICA ALTA PRESSAO 15K PSI',
        FUP_NCMS: '39173290',
        UNIDADE: 'M',
        MOEDA: 'USD',
        PRECO_UNITARIO: 25,
        VALOR_LIQUIDO: 2500,
        QUANTIDADE_PEDIDA: 100,
      },
      4
    ),
    // Completely unrelated item
    normalizeFupRow(
      {
        PEDIDO: '4500009006',
        ITEM_PEDIDO: '10',
        MATERIAL: '000000000010009999',
        DESCRICAO_MATERIAL: 'TRANFORMADOR TRIFASICO ALTA TENSAO 13.8KV',
        FUP_NCMS: '85042200',
        UNIDADE: 'UND',
        MOEDA: 'USD',
        PRECO_UNITARIO: 5000,
        VALOR_LIQUIDO: 5000,
        QUANTIDADE_PEDIDA: 1,
      },
      5
    ),
  ];

  const analytics = buildMaterialAnalytics(rows);
  const res = detectSimilarMaterials(analytics.materials, {}, 55);

  assert.equal(res.totalGroups, 2);
  assert.equal(res.totalMaterialsInvolved, 5);
  assert.equal(res.exactDuplicateGroups, 1);

  const valveCluster = res.groups.find((g) => g.materials.some((m) => m.materialCode === '30009001'));
  assert.ok(valveCluster);
  assert.equal(valveCluster.materials.length, 3);
  assert.equal(valveCluster.tier, 'EXACT_DUPLICATE');
  assert.equal(valveCluster.maxSimilarity, 100);
  assert.equal(valveCluster.unitPriceSpreadPct, 50); // 100 vs 150 USD -> +50% spread

  const hoseCluster = res.groups.find((g) => g.materials.some((m) => m.materialCode === '30009100'));
  assert.ok(hoseCluster);
  assert.equal(hoseCluster.materials.length, 2);
  assert.ok(hoseCluster.specDifferences.some((d) => d.includes('10k') && d.includes('15k')));

  // Audit decision persistence
  const withDecision = detectSimilarMaterials(
    analytics.materials,
    {
      [valveCluster.groupId]: {
        status: 'CONFIRMED_DUPLICATE',
        primaryMaterialCode: '30009001',
        note: 'Block 30009002 and 30009003 in SAP MM02',
      },
    },
    55
  );
  assert.equal(withDecision.confirmedDuplicateGroups, 1);
  assert.equal(withDecision.pendingGroups, 1);
  const updatedValve = withDecision.groups.find((g) => g.groupId === valveCluster.groupId);
  assert.equal(updatedValve?.auditStatus, 'CONFIRMED_DUPLICATE');
  assert.equal(updatedValve?.primaryMaterialCode, '30009001');
});

test('calculateBrazilianImportTaxes and buildNumerarioAnalysis follow uploaded SAP values without guessing taxes and support manual simulation', () => {
  const tax = calculateBrazilianImportTaxes({
    valorAduaneiroBrl: 100000,
    iiRatePct: 12,
    ipiRatePct: 5,
    pisRatePct: 2.1,
    cofinsRatePct: 9.65,
    icmsRatePct: 18,
    siscomexBrl: 185,
  });
  assert.equal(tax.iiBrl, 12000);
  assert.equal(tax.ipiBrl, 5600); // 5% of (100000 + 12000)
  assert.equal(tax.pisBrl, 2100);
  assert.equal(tax.cofinsBrl, 9650);
  // ICMS gross-up: (100000+12000+5600+2100+9650+185) / 0.82 * 0.18
  assert.equal(tax.icmsBrl, 28434.51);

  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});
  const res = buildNumerarioAnalysis(active, processes, {}, true);

  assert.equal(res.counts.shipmentRows, 5);
  assert.equal(res.counts.openPoRows, 2);
  assert.equal(res.counts.totalRows, 7);

  // MFX-00037/26 has recorded SAP DI taxes
  const mfx37 = res.rows.find((r) => r.id === 'MFX-00037/26');
  assert.ok(mfx37);
  assert.equal(mfx37.sourceType, 'SAP_DI');
  assert.equal(mfx37.iiBrl, 62808);
  assert.equal(mfx37.ipiBrl, 27844);
  assert.equal(mfx37.pisBrl, 10991);
  assert.equal(mfx37.cofinsBrl, 50508);
  assert.equal(mfx37.icmsBrl, 118420);
  assert.equal(mfx37.siscomexBrl, 185);
  assert.equal(mfx37.totalTaxesBrl, 270756);
  // Clearance fees use exact SAP Armazenagem + Capatazia (no guessed trucking/broker fees)
  assert.equal(mfx37.totalClearanceExpensesBrl, 6460);

  // MFX-00002/25 has Drawback Suspensão -> II/IPI/PIS/COFINS/ICMS = 0, Siscomex = 185 from SAP
  const mfx02 = res.rows.find((r) => r.id === 'MFX-00002/25');
  assert.ok(mfx02);
  assert.equal(mfx02.taxRegime, 'DRAWBACK_SUSP');
  assert.equal(mfx02.sourceType, 'DRAWBACK_SUSPENDED');
  assert.equal(mfx02.iiBrl, 0);
  assert.equal(mfx02.siscomexBrl, 185);
  assert.equal(mfx02.potentialDrawbackSavingsBrl, 0);

  // MFX-00042/26 is Pre-DI Aguardando AC with 0 taxes in Excel -> follows 0 without guessing
  const mfx42 = res.rows.find((r) => r.id === 'MFX-00042/26');
  assert.ok(mfx42);
  assert.equal(mfx42.taxRegime, 'AGUARDANDO_AC');
  assert.equal(mfx42.sourceType, 'SAP_DI');
  assert.equal(mfx42.iiBrl, 0);
  assert.equal(mfx42.ipiBrl, 0);
  assert.equal(mfx42.pisBrl, 0);
  assert.equal(mfx42.cofinsBrl, 0);
  assert.equal(mfx42.icmsBrl, 0);
  assert.equal(mfx42.siscomexBrl, 0);
  assert.equal(mfx42.totalTaxesBrl, 0);
  assert.equal(mfx42.totalClearanceExpensesBrl, 12290); // 11800 armazenagem + 490 capatazia

  // Open POs strictly follow Excel values (0 taxes, 0 guessed freight/insurance/broker)
  const openPo = res.rows.find((r) => r.kind === 'OPEN_PO');
  assert.ok(openPo);
  assert.equal(openPo.sourceType, 'PRE_DI_SAP');
  assert.equal(openPo.totalTaxesBrl, 0);
  assert.equal(openPo.totalClearanceExpensesBrl, 0);

  // Explicit manual rate simulation computes simulated taxes & persists finance approvals
  const simulated = buildNumerarioAnalysis(
    active,
    processes,
    {
      'MFX-00042/26': {
        regimeOverride: 'RECOLHIMENTO_INTEGRAL',
        iiRatePct: 12.6,
        ipiRatePct: 5,
        pisRatePct: 2.1,
        cofinsRatePct: 9.65,
        icmsRatePct: 18,
        siscomexBrl: 185,
        financeStatus: 'APPROVED',
        financeNote: 'What-if full tax simulation',
      },
    },
    false
  );
  const sim42 = simulated.rows.find((r) => r.id === 'MFX-00042/26');
  assert.ok(sim42);
  assert.equal(sim42.sourceType, 'SIMULATED');
  assert.ok(sim42.totalTaxesBrl > 150000);
  assert.equal(sim42.financeStatus, 'APPROVED');
  assert.equal(sim42.financeNote, 'What-if full tax simulation');
});

test('Uploaded FUP Excel with explicit 0 taxes (e.g. MFX-00157/26) never triggers guessed II/PIS/COFINS/ICMS', () => {
  const row194 = normalizeFupRow(
    {
      PEDIDO: '6000000128',
      ITEM_PEDIDO: '00010',
      NOME_FORNECEDOR: 'ARROW SWITZERLAND AG',
      DESCRICAO_MATERIAL: 'FIO ARAMIDA 5402.11.00',
      FUP_NCMS: '5402.11.00',
      MOEDA: 'USD',
      VALOR_LIQUIDO: 1413.0,
      QUANTIDADE_PEDIDA: 97,
      QUANTIDADE_PENDENTE: 97,
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00157/26',
      FUP_QUANTIDADE_DI: 97,
      FUP_VALOR_ADUANEIRO: 12860.3472,
      FUP_VALOR_MERCADORIA: 12854.2572,
      FUP_TOTAL_II_ITEM: 0,
      FUP_TOTAL_IPI_ITEM: 0,
      FUP_TOTAL_PIS_ITEM: 0,
      FUP_TOTAL_COFINS_ITEM: 0,
      FUP_TOTAL_ICMS_ITEM: 0,
      FUP_TOTAL_SISCOMEX_ITEM: 5.26,
      FUP_ARMAZENAGEM_PROCESSO: 15800.0,
      FUP_CAPATAZIA_PROCESSO: 768.19,
      FUP_AFRMM_PROCESSO: 0,
      // Even if JSON fallback contains stale non-zero values, explicit flat 0 must win
      DETALHES_FISCAIS_JSON: JSON.stringify([{ NCM: '5402.11.00', II: 999, IPI: 888 }]),
    },
    0
  );

  const row204 = normalizeFupRow(
    {
      PEDIDO: '6000000128',
      ITEM_PEDIDO: '00020',
      NOME_FORNECEDOR: 'ARROW SWITZERLAND AG',
      DESCRICAO_MATERIAL: 'FIO ARAMIDA ALTA TENACIDADE',
      FUP_NCMS: '5402.11.00',
      MOEDA: 'USD',
      VALOR_LIQUIDO: 192801.24,
      QUANTIDADE_PEDIDA: 13236.4,
      QUANTIDADE_PENDENTE: 13236.4,
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00157/26',
      FUP_QUANTIDADE_DI: 13236.4,
      FUP_VALOR_ADUANEIRO: 1754893.812,
      FUP_VALOR_MERCADORIA: 1754062.79,
      FUP_TOTAL_II_ITEM: 0,
      FUP_TOTAL_IPI_ITEM: 0,
      FUP_TOTAL_PIS_ITEM: 0,
      FUP_TOTAL_COFINS_ITEM: 0,
      FUP_TOTAL_ICMS_ITEM: 0,
      FUP_TOTAL_SISCOMEX_ITEM: 717.65,
      FUP_ARMAZENAGEM_PROCESSO: 15800.0,
      FUP_CAPATAZIA_PROCESSO: 768.19,
      FUP_AFRMM_PROCESSO: 0,
    },
    1
  );

  assert.equal(row194.FUP_TOTAL_II_ITEM, 0);
  assert.equal(row194.FUP_TOTAL_IPI_ITEM, 0);
  assert.equal(row194.hasExplicitSapTaxes, true);

  const processes = buildShipmentProcesses([row194, row204], {});
  const analysis = buildNumerarioAnalysis([row194, row204], processes, {}, true);
  const mfx157 = analysis.rows.find((r) => r.id === 'MFX-00157/26');

  assert.ok(mfx157);
  assert.equal(mfx157.sourceType, 'SAP_DI');
  assert.equal(mfx157.valorAduaneiroBrl, 1767754.16);
  assert.equal(mfx157.iiBrl, 0);
  assert.equal(mfx157.ipiBrl, 0);
  assert.equal(mfx157.pisBrl, 0);
  assert.equal(mfx157.cofinsBrl, 0);
  assert.equal(mfx157.icmsBrl, 0);
  assert.equal(mfx157.iiRatePct, 0);
  assert.equal(mfx157.pisRatePct, 0);
  assert.equal(mfx157.cofinsRatePct, 0);
  assert.equal(mfx157.icmsRatePct, 0);
  assert.equal(mfx157.siscomexBrl, 722.91);
  assert.equal(mfx157.afrmmBrl, 0);
  assert.equal(mfx157.totalTaxesBrl, 722.91);
  assert.equal(mfx157.totalClearanceExpensesBrl, 16568.19);
  assert.equal(mfx157.totalNumerarioBrl, 17291.1);
});

test('buildShipmentWorthinessAnalysis evaluates order cost ratios, Air vs Sea ROI, and cross-order SKU troubles without guessing taxes', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});
  const worth = buildShipmentWorthinessAnalysis(processes, active, INITIAL_MFX_SEED_DATA);

  assert.equal(worth.rows.length, 5);
  assert.ok(worth.summary.totalFobBrl > 0);
  assert.ok(worth.summary.airShipmentCount >= 2);

  // MFX-00042/26 (Air, missing AC on 84818099, delayed +22d, stalled PARADO AG. DRAWBACK) -> AVOIDABLE_AIR & NOT_WORTH_IT
  const mfx42 = worth.rows.find((r) => r.ref === 'MFX-00042/26');
  assert.ok(mfx42);
  assert.equal(mfx42.airEvaluation.isAir, true);
  assert.equal(mfx42.airEvaluation.verdict, 'AVOIDABLE_AIR');
  assert.equal(mfx42.worthinessVerdict, 'NOT_WORTH_IT');
  assert.equal(mfx42.customsTaxesBrl, 0); // Strictly preserves SAP 0 taxes
  assert.ok(mfx42.recommendations.some((rec) => rec.code === 'LINK_DRAWBACK_AC'));
  assert.ok(mfx42.recommendations.some((rec) => rec.code === 'SHIFT_AIR_TO_SEA'));

  // MFX-00037/26 (SIEMENS Air EXW, 5.4% freight/FOB, 3d transit, on-time green channel) -> JUSTIFIED_AIR + REVIEW (statutory tax burden) + EXW advice
  const mfx37 = worth.rows.find((r) => r.ref === 'MFX-00037/26');
  assert.ok(mfx37);
  assert.equal(mfx37.airEvaluation.isAir, true);
  assert.equal(mfx37.airEvaluation.verdict, 'JUSTIFIED_AIR');
  assert.equal(mfx37.worthinessVerdict, 'REVIEW');
  assert.ok(mfx37.recommendations.some((rec) => rec.code === 'INCOTERM_EXW_TO_FCA'));

  // Cross-order recurring SKU trouble check even when filtered to a single recent shipment
  const histPo1 = normalizeFupRow(
    {
      PEDIDO: '4500008001',
      ITEM_PEDIDO: '10',
      DATA_PEDIDO: '2025-05-10',
      NOME_FORNECEDOR: 'CHRONO PARTS GMBH',
      MATERIAL: '000000000099001122',
      DESCRICAO_MATERIAL: 'VALVULA SUBMARINA RECORRENTE',
      FUP_NCMS: '84818099',
      MOEDA: 'USD',
      VALOR_LIQUIDO: 20000,
      QUANTIDADE_PEDIDA: 10,
      DIAS_ATRASO_ENTREGA: 18,
      STATUS_PRAZO_ENTREGA: 'ATRASADO',
      FUP_TIPO_EMBARQUE: 'A',
      FUP_INCOTERM: 'EXW',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00001/25',
      FUP_VALOR_MERCADORIA: 113000,
      FUP_TOTAL_FRETE_FISCAL_ITEM: 18000,
    },
    0
  );
  const currentPo2 = normalizeFupRow(
    {
      PEDIDO: '4500008099',
      ITEM_PEDIDO: '10',
      DATA_PEDIDO: '2026-06-10',
      NOME_FORNECEDOR: 'CHRONO PARTS GMBH',
      MATERIAL: '000000000099001122',
      DESCRICAO_MATERIAL: 'VALVULA SUBMARINA RECORRENTE',
      FUP_NCMS: '84818099',
      MOEDA: 'USD',
      VALOR_LIQUIDO: 25000,
      QUANTIDADE_PEDIDA: 10,
      DIAS_ATRASO_ENTREGA: 12,
      STATUS_PRAZO_ENTREGA: 'ATRASADO',
      FUP_TIPO_EMBARQUE: 'A',
      FUP_INCOTERM: 'EXW',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00099/26',
      ETD: '2026-06-20',
      ETA: '2026-06-24',
      FUP_VALOR_MERCADORIA: 141250,
      FUP_TOTAL_FRETE_FISCAL_ITEM: 22000,
      FUP_TOTAL_II_ITEM: 0,
      FUP_TOTAL_IPI_ITEM: 0,
      FUP_TOTAL_PIS_ITEM: 0,
      FUP_TOTAL_COFINS_ITEM: 0,
      FUP_TOTAL_ICMS_ITEM: 0,
    },
    1
  );

  const filteredProcs = buildShipmentProcesses([currentPo2], {});
  const crossWorth = buildShipmentWorthinessAnalysis(
    filteredProcs,
    [currentPo2],
    [histPo1, currentPo2]
  );

  assert.equal(crossWorth.rows.length, 1);
  const row99 = crossWorth.rows[0];
  assert.equal(row99.customsTaxesBrl, 0);
  assert.equal(row99.itemTroubleSummary.hasRecurringTrouble, true);
  assert.equal(row99.itemTroubleSummary.lateOrderCount, 2);
  assert.equal(row99.itemTroubleSummary.repeatAirCount, 2);
  assert.equal(row99.airEvaluation.verdict, 'AVOIDABLE_AIR');
  assert.equal(row99.worthinessVerdict, 'NOT_WORTH_IT');
  assert.ok(crossWorth.materialTroubles[0].severity === 'HIGH');
  assert.ok(crossWorth.materialTroubles[0].troubleSignals.some((s) => s.includes('Repeat delays')));
});

test('buildOrderStatusMatrixAoa places PEP column directly after Estoque without duplicate PROJETO rows and includes PO #, BL / AWB, and NF (DOCNUM) metadata rows', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const matrix = buildOrderStatusMatrix(active, {});
  const aoa = buildOrderStatusMatrixAoa(matrix, {});

  // Top 9 metadata rows: Cols A-G blank, Col H (index 7) has label
  assert.equal(aoa[0][7], 'N#');
  assert.equal(aoa[1][7], 'PO #');
  assert.equal(aoa[2][7], 'BL / AWB');
  assert.equal(aoa[3][7], 'NF (DOCNUM)');
  assert.equal(aoa[4][7], 'Supplier');
  assert.equal(aoa[8][7], 'ETA');

  // Row 10 header: Estoque at index 5 (F), PEP at index 6 (G), TIPO at index 7 (H)
  const headerRow = aoa[9];
  assert.equal(headerRow[5], 'Estoque');
  assert.equal(headerRow[6], 'PEP');
  assert.equal(headerRow[7], 'TIPO');

  // First material row is directly at aoa[10] (no duplicate PROJETO separator rows)
  const firstMaterialRow = aoa[10];
  assert.ok(!String(firstMaterialRow[0]).startsWith('PROJETO:'));
  assert.ok(String(firstMaterialRow[6]).length > 0);
});

test('buildOrderStatusMatrix populates poNumbers, blAwb, and nfDocnum (from Col AQ PROCESSOS_JSON) for BL columns and separates/orders columns by ETA date when separateByEtaDate is true', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const defaultMatrix = buildOrderStatusMatrix(active, {}, false);
  const blCols = defaultMatrix.columns.filter((c) => c.kind === 'BL');
  assert.ok(blCols.length > 0);
  for (const col of blCols) {
    assert.ok(col.poNumbers.length > 0 && col.poNumbers !== '-');
    assert.ok(col.blAwb.length > 0 && col.blAwb !== '-');
  }
  const mfx02Col = blCols.find((c) => c.number === 'MFX-00002/25');
  assert.equal(mfx02Col?.nfDocnum, '0000048192');
  const mfx03Col = blCols.find((c) => c.number === 'MFX-00003/25');
  assert.equal(mfx03Col?.nfDocnum, '-'); // DOCNUM '0000000000' in PROCESSOS_JSON is treated as not issued

  // Test separateByEtaDate = true sorts chronologically and splits multi-ETA POs + extracts DOCNUM from Col AQ PROCESSOS_JSON
  const itemEarly = normalizeFupRow(
    {
      PEDIDO: '4500999001',
      ITEM_PEDIDO: '10',
      MATERIAL: '10099901',
      DESCRICAO_MATERIAL: 'CABO TESTE A',
      QUANTIDADE_PEDIDA: 100,
      QUANTIDADE_ENTREGUE: 0,
      DATA_ENTREGA_PREVISTA: '2026-10-15',
    },
    0
  );
  const itemLateSamePo = normalizeFupRow(
    {
      PEDIDO: '4500999001',
      ITEM_PEDIDO: '20',
      MATERIAL: '10099902',
      DESCRICAO_MATERIAL: 'CABO TESTE B',
      QUANTIDADE_PEDIDA: 50,
      QUANTIDADE_ENTREGUE: 0,
      DATA_ENTREGA_PREVISTA: '2026-12-20',
    },
    1
  );
  const itemMidBl = normalizeFupRow(
    {
      PEDIDO: '4500999002',
      ITEM_PEDIDO: '10',
      MATERIAL: '10099901',
      DESCRICAO_MATERIAL: 'CABO TESTE A',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00043/26',
      CONHECIMENTO_EMBARQUE: '05758486993',
      QUANTIDADE_PEDIDA: 80,
      QUANTIDADE_ENTREGUE: 80,
      FUP_QUANTIDADE_PROCESSO: 80,
      ETD: '2026-10-20',
      ETA: '2026-11-05',
      PROCESSOS_JSON: JSON.stringify([
        {
          MANDT: '400',
          NUM_PROCESSO: 'MFX-00043/26',
          CONHECIMENTO_EMBARQUE: '05758486993',
          NUM_DI: '26/0246304-2',
          DT_DI: '20260210',
          DOCNUM: '0000039644',
          NFENUM: '',
          SERIES: '005',
          NF_CRIADO_POR: 'OALONSO',
          NF_DATA_CRIACAO: '20260213',
        },
      ]),
    },
    2
  );

  const byPoMatrix = buildOrderStatusMatrix([itemEarly, itemLateSamePo, itemMidBl], {}, false);
  // When not separated by ETA, PO 4500999001 is 1 column + MFX-00043/26 is 1 column = 2 columns
  assert.equal(byPoMatrix.columns.length, 2);

  const byEtaMatrix = buildOrderStatusMatrix([itemEarly, itemLateSamePo, itemMidBl], {}, true);
  // When separated by ETA date, PO 4500999001 splits into 2 ETA columns + MFX-00043/26 = 3 columns sorted chronologically
  assert.equal(byEtaMatrix.columns.length, 3);
  assert.deepEqual(
    byEtaMatrix.columns.map((c) => c.etaIso),
    ['2026-10-15', '2026-11-05', '2026-12-20']
  );
  assert.equal(byEtaMatrix.columns[1].kind, 'BL');
  assert.equal(byEtaMatrix.columns[1].poNumbers, '4500999002');
  assert.equal(byEtaMatrix.columns[1].blAwb, '05758486993');
  assert.equal(byEtaMatrix.columns[1].nfDocnum, '0000039644');
});

test('buildDrawbackAnalytics computes AC summaries, real available balance (Authorized - Nationalized - InTransit - OpenPO), quality gates, and PEP traceability', () => {
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const analytics = buildDrawbackAnalytics(active, {}, {}, {});

  // Baseline MFX seed data has 2 active ACs (20240024150 and 20260037400) + 3 uncovered items (__MISSING__)
  assert.equal(analytics.kpis.activeAcCount, 2);
  assert.equal(analytics.kpis.expiringSoonAcCount, 1); // AC 20240024150 expires in < 180 days
  assert.equal(analytics.kpis.missingAcItemCount, 3);
  assert.equal(analytics.kpis.overbookedItemCount, 0);
  assert.equal(analytics.kpis.criticalAlertCount, 3);

  const ac2026 = analytics.acSummaries.find((c) => c.acNumber === '20260037400');
  assert.ok(ac2026);
  assert.equal(ac2026.itemCount, 3);

  // Verify realAvailableBalance = qtdAuthorized - (qtdNationalized + qtdInTransit + qtdOpenPo)
  for (const row of analytics.allItems) {
    const expectedBalance = Number(
      (
        row.qtdAuthorized -
        (row.qtdNationalized + row.qtdInTransit + row.qtdOpenPo)
      ).toFixed(2)
    );
    assert.equal(row.realAvailableBalance, expectedBalance);
  }

  // Test inline override of qtdAcOverrides + engineering governance gate update
  const aramidRow = analytics.allItems.find((r) => r.materialCode === '20008812');
  assert.ok(aramidRow);

  const updatedAnalytics = buildDrawbackAnalytics(
    active,
    {
      '20260037400': {
        acNumber: '20260037400',
        modality: 'SUSPENSAO',
        expirationDate: '2027-08-30',
        linkedPeps: ['PETROBRAS LOTE 2 - RO300-P3'],
        exportCommitmentUsd: 900000,
        exportRealizedUsd: 450000,
        nextAmendmentWindowDate: '2026-04-15',
      },
    },
    {
      [aramidRow.qtdAcKey]: 1000, // Force overbooked on 2400 KG aramid yarn (2400 > 1000 -> -1400 real balance)
    },
    {
      [aramidRow.itemKey]: {
        itemKey: aramidRow.itemKey,
        engineeringStatus: 'REPORT_PENDING',
        technicalLossPct: 4.5,
        safetyBufferPct: 12,
        standardizedSiscomexDesc: 'NCM 54021100 - FIO ARAMIDA KEVLAR PADRAO SISCOMEX',
      },
    }
  );

  const updatedAramid = updatedAnalytics.allItems.find((r) => r.materialCode === '20008812');
  assert.ok(updatedAramid);
  assert.equal(updatedAramid.qtdAuthorized, 1000);
  assert.equal(updatedAramid.realAvailableBalance, -1400);
  assert.equal(updatedAramid.coverageStatus, 'OVERBOOKED');
  assert.equal(updatedAramid.engineeringStatus, 'REPORT_PENDING');
  assert.equal(updatedAramid.technicalLossPct, 4.5);
  assert.equal(
    updatedAramid.standardizedSiscomexDesc,
    'NCM 54021100 - FIO ARAMIDA KEVLAR PADRAO SISCOMEX'
  );
  assert.equal(updatedAnalytics.kpis.overbookedItemCount, 1);
  assert.equal(updatedAnalytics.kpis.criticalAlertCount, 4);
  assert.ok(updatedAnalytics.pepTraceability.length >= 4);
});

test('parseExcelDate, cleanValidIsoDate, formatDateBr, and inferShipmentStatus reject SAP 00000000 empty dates and accurately classify all 5 shipment statuses from PROCESSOS_JSON', () => {
  // 1. Empty SAP DATS values must never parse into truthy "0000-00-00"
  assert.equal(parseExcelDate('00000000'), '');
  assert.equal(parseExcelDate('0000-00-00'), '');
  assert.equal(parseExcelDate('00/00/0000'), '');
  assert.equal(parseExcelDate('00.00.0000'), '');
  assert.equal(parseExcelDate('0'), '');
  assert.equal(parseExcelDate(0), '');
  assert.equal(cleanValidIsoDate('0000-00-00'), '');
  assert.equal(formatDateBr('00000000'), '-');
  assert.equal(formatDateBr('0000-00-00'), '-');
  assert.equal(parseExcelDate('20260210'), '2026-02-10');
  assert.equal(formatDateBr('20260210'), '10/02/2026');

  // 2. Open PO with QUANTIDADE_PENDENTE > 0, DATA_ENTREGA_MFX = "00000000", and an older partial receipt ULTIMA_DATA_RECEBIMENTO
  // must NOT be falsely marked ENTREGUE when the current process is still in transit
  const inTransitPartialPo = normalizeFupRow(
    {
      PEDIDO: '4500009001',
      ITEM_PEDIDO: '10',
      NOME_FORNECEDOR: 'ARROW SWITZERLAND AG',
      QUANTIDADE_PEDIDA: 1000,
      QUANTIDADE_RECEBIDA_LIQUIDA: 400,
      QUANTIDADE_PENDENTE: 600,
      ULTIMA_DATA_RECEBIMENTO: '20260115',
      DATA_ENTREGA_MFX: '00000000',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00157/26',
      PROCESSOS_JSON: JSON.stringify([
        {
          NUM_PROCESSO: 'MFX-00157/26',
          CONHECIMENTO_EMBARQUE: 'SWISS-BL-991',
          DT_CONFIRM_EMBARQUE: '20261002',
          DT_PREV_CHEG_NAV: '20261026',
          DATA_PRES_CARGA: '00000000',
          DT_DESEMBARACO: '00000000',
          DATA_ENTREGA_MFX: '00000000',
          DOCNUM: '0000000000',
        },
      ]),
    },
    0
  );
  assert.equal(inTransitPartialPo.DATA_ENTREGA_MFX, '');
  assert.equal(inTransitPartialPo.ETD, '2026-10-02');
  assert.equal(inTransitPartialPo.ETA, '2026-10-26');
  assert.equal(inferShipmentStatus([inTransitPartialPo], 'MFX-00157/26'), 'EM TRÂNSITO');

  // 3. Shipment with ARMAZENAGEM > 0 and DATA_PRES_CARGA in PROCESSOS_JSON while PO is still open (QUANTIDADE_PENDENTE > 0)
  // must be classified as AG. DESEMBARAÇO instead of falling backwards to EM TRÂNSITO
  const atCustomsWithStorage = normalizeFupRow(
    {
      PEDIDO: '4500009002',
      ITEM_PEDIDO: '10',
      NOME_FORNECEDOR: 'TRATOS CAVI SPA',
      FUP_NCMS: '85446000',
      FUP_ATO_CONCESSORIO: '20260037400',
      QUANTIDADE_PEDIDA: 500,
      QUANTIDADE_RECEBIDA_LIQUIDA: 0,
      QUANTIDADE_PENDENTE: 500,
      ULTIMA_DATA_RECEBIMENTO: '00000000',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00001/26',
      FUP_VALOR_ADUANEIRO: 616563.08,
      FUP_VALOR_MERCADORIA: 616271.1,
      VALOR_LIQUIDO: 128001.09,
      MOEDA: 'USD',
      PROCESSOS_JSON: JSON.stringify([
        {
          NUM_PROCESSO: 'MFX-00001/26',
          CONHECIMENTO_EMBARQUE: 'MEDU8821902',
          ARMAZENAGEM: '3951.59',
          DATA_PRES_CARGA: '20260131',
          NUM_DI: '26/0246304-2',
          DT_DI: '20260210',
          CANAL_PARAMETRIZ: 'VD',
          DT_DESEMBARACO: '20260210',
          DATA_ENTREGA_MFX: '00000000',
          DOCNUM: '0000000000',
        },
      ]),
    },
    1
  );
  assert.equal(atCustomsWithStorage.FUP_DATA_PRESENCA_CARGA, '2026-01-31');
  assert.equal(atCustomsWithStorage.DATA_DESEMBARACO, '2026-02-10');
  assert.equal(atCustomsWithStorage.NUM_DI, '26/0246304-2');
  assert.equal(atCustomsWithStorage.FUP_CANAL_PARAMETRIZACAO, 'VD');
  assert.equal(atCustomsWithStorage.FUP_ARMAZENAGEM_PROCESSO, 3951.59);
  assert.equal(inferShipmentStatus([atCustomsWithStorage], 'MFX-00001/26'), 'AG. DESEMBARAÇO');

  // 4. Shipment with completed PO receipt, DT_DESEMBARACO, and DOCNUM NF in PROCESSOS_JSON (even with DATA_ENTREGA_MFX = "00000000") is ENTREGUE
  const completedWithNfInJson = normalizeFupRow(
    {
      PEDIDO: '4500009003',
      ITEM_PEDIDO: '10',
      NOME_FORNECEDOR: 'TRATOS CAVI SPA',
      QUANTIDADE_PEDIDA: 200,
      QUANTIDADE_RECEBIDA_LIQUIDA: 200,
      QUANTIDADE_PENDENTE: 0,
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00043/26',
      PROCESSOS_JSON: JSON.stringify([
        {
          NUM_PROCESSO: 'MFX-00043/26',
          CONHECIMENTO_EMBARQUE: '05758486993',
          ARMAZENAGEM: '277.98',
          DATA_PRES_CARGA: '20260131',
          NUM_DI: '26/0246304-2',
          DT_DI: '20260210',
          CANAL_PARAMETRIZ: 'VD',
          DT_DESEMBARACO: '20260210',
          DOCNUM: '000003964',
          NF_DATA_CRIACAO: '20260213',
          DATA_ENTREGA_MFX: '00000000',
        },
      ]),
    },
    2
  );
  assert.equal(inferShipmentStatus([completedWithNfInJson], 'MFX-00043/26'), 'ENTREGUE');

  // 5. sanitizeHydratedFupRows cleans cached "0000-00-00" dates and filterFupItems supports SHIPMENT:: status filtering
  const dirtyCached = [{ ...inTransitPartialPo, DATA_ENTREGA_MFX: '0000-00-00' }];
  const cleaned = sanitizeHydratedFupRows(dirtyCached);
  assert.equal(cleaned[0].DATA_ENTREGA_MFX, '');

  const allThree = [inTransitPartialPo, atCustomsWithStorage, completedWithNfInJson];
  const onlyInTransit = filterFupItems(allThree, {
    ...BASE_FILTERS,
    status: 'SHIPMENT::EM TRÂNSITO',
  });
  assert.equal(onlyInTransit.length, 1);
  assert.equal(onlyInTransit[0].ULTIMO_PROCESSO_IMPORTACAO, 'MFX-00157/26');

  const onlyClearance = filterFupItems(allThree, {
    ...BASE_FILTERS,
    status: 'SHIPMENT::AG. DESEMBARAÇO',
  });
  assert.equal(onlyClearance.length, 1);
  assert.equal(onlyClearance[0].ULTIMO_PROCESSO_IMPORTACAO, 'MFX-00001/26');
});

test('ELEMENTO PEP (Column FM) primary project number extraction, fallback, filtering, matrix grouping, and cash flow attribution', () => {
  // 1. Exact header "ELEMENTO PEP" and fallback "ELEMENTO_PEP"
  const rowWithPep = normalizeFupRow(
    {
      PEDIDO: '4500010001',
      ITEM_PEDIDO: '10',
      MATERIAL: '70001001',
      DESCRICAO_MATERIAL: 'VALVULA SUBSEA 10K',
      'ELEMENTO PEP': '  PVP-2024-0003  ',
      DESCRICAO_ELEMENTO_PEP: 'WEATHERFORD - DPR 10K II',
      ELEMENTO_PEP_INTERNO: 'PEP-WFT-10K',
      QUANTIDADE_PEDIDA: 10,
      QUANTIDADE_PENDENTE: 4,
      QUANTIDADE_RECEBIDA_LIQUIDA: 6,
      VALOR_LIQUIDO: 50000,
      MOEDA: 'USD',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00901/26',
    },
    0
  );
  assert.equal(rowWithPep.ELEMENTO_PEP, 'PVP-2024-0003');
  assert.equal(rowWithPep.projectCode, 'PVP-2024-0003');
  assert.equal(rowWithPep.projectDescription, 'WEATHERFORD - DPR 10K II');
  assert.equal(rowWithPep.projectDisplayLabel, 'PVP-2024-0003 — WEATHERFORD - DPR 10K II');

  // 2. Empty ELEMENTO PEP and no internal/description normalizes to "SEM ELEMENTO PEP"
  const rowWithoutPep = normalizeFupRow(
    {
      PEDIDO: '4500010002',
      ITEM_PEDIDO: '10',
      MATERIAL: '70001002',
      DESCRICAO_MATERIAL: 'FLANGE CEGO',
      'ELEMENTO PEP': '   ',
      QUANTIDADE_PEDIDA: 5,
      QUANTIDADE_PENDENTE: 5,
      VALOR_LIQUIDO: 1000,
      MOEDA: 'EUR',
    },
    1
  );
  assert.equal(rowWithoutPep.ELEMENTO_PEP, 'SEM ELEMENTO PEP');
  assert.equal(rowWithoutPep.projectCode, 'SEM ELEMENTO PEP');
  assert.equal(rowWithoutPep.projectDisplayLabel, 'SEM ELEMENTO PEP');

  // 3. Filtering by ELEMENTO PEP (Project Number) or DESCRICAO_ELEMENTO_PEP
  const byCode = filterFupItems([rowWithPep, rowWithoutPep], {
    ...BASE_FILTERS,
    pep: 'PVP-2024-0003',
  });
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0].PEDIDO, '4500010001');

  const byDesc = filterFupItems([rowWithPep, rowWithoutPep], {
    ...BASE_FILTERS,
    pep: 'WEATHERFORD - DPR 10K II',
  });
  assert.equal(byDesc.length, 1);

  // 4. Shipments Linha column & Order Status Matrix Section Header & Cash Flow ELEMENTO PEP
  const procs = buildShipmentProcesses([rowWithPep], {});
  assert.equal(procs[0].linha, 'PVP-2024-0003 - WEATHERFORD - DPR 10K II');

  const matrix = buildOrderStatusMatrix([rowWithPep], {});
  assert.equal(matrix.sections[0].pepCode, 'PVP-2024-0003');
  assert.equal(matrix.sections[0].label, 'PVP-2024-0003 - WEATHERFORD - DPR 10K II');
  assert.equal(
    matrix.sections[0].materials[0].elementoPep,
    'PVP-2024-0003 - WEATHERFORD - DPR 10K II'
  );

  const cashFlow = buildCashFlowData([rowWithPep], procs);
  assert.ok(cashFlow.length > 0);
  assert.equal(cashFlow[0].elementoPep, 'PVP-2024-0003');
  assert.equal(cashFlow[0].pepDisplayLabel, 'PVP-2024-0003 — WEATHERFORD - DPR 10K II');
});

test('SAP Receipt & Ghost Order Audit (MIGO / MIRO / DI Cross-Check) accurately classifies all 5 auditReceiptStatus rules, sapHygieneAudit KPIs, and OrderStatusMatrix fields', () => {
  // 1. Confirmed Received (MIGO) -> STATUS_MIGO = "RECEBIDO" or "RECEBIDO ACIMA DO PEDIDO"
  const receivedMigo = normalizeFupRow(
    {
      PEDIDO: '4500020001',
      ITEM_PEDIDO: '10',
      MATERIAL: '80001001',
      DESCRICAO_MATERIAL: 'CABO RECEBIDO MIGO',
      STATUS_MIGO: 'RECEBIDO',
      STATUS_MIRO: 'COM MIRO',
      ULTIMA_DATA_RECEBIMENTO: '2026-03-10',
      DATA_DESEMBARACO: '2026-03-05',
      QUANTIDADE_PEDIDA: 100,
      QUANTIDADE_RECEBIDA_LIQUIDA: 100,
      QUANTIDADE_PENDENTE: 0,
    },
    0
  );
  assert.equal(receivedMigo.auditReceiptStatus, 'Confirmed Received (MIGO)');
  assert.equal(receivedMigo.ULTIMA_DATA_RECEBIMENTO, '2026-03-10');

  const overReceivedMigo = computeAuditReceiptStatus({
    statusMigo: 'RECEBIDO ACIMA DO PEDIDO',
    statusMiro: 'COM MIRO',
    dataDesembaraco: '2026-03-05',
    elikz: '',
  });
  assert.equal(overReceivedMigo, 'Confirmed Received (MIGO)');

  // 2. Action Required: Cleared/Invoiced, Missing MIGO -> STATUS_MIGO === "SEM RECEBIMENTO" AND (DATA_DESEMBARACO present OR STATUS_MIRO === "COM MIRO")
  const clearedMissingMigo = normalizeFupRow(
    {
      PEDIDO: '4500020002',
      ITEM_PEDIDO: '10',
      MATERIAL: '80001002',
      DESCRICAO_MATERIAL: 'VALVULA DESEMBARACADA SEM MIGO',
      STATUS_MIGO: 'SEM RECEBIMENTO',
      STATUS_MIRO: 'SEM MIRO',
      DATA_DESEMBARACO: '2026-03-15',
      QUANTIDADE_PEDIDA: 50,
      QUANTIDADE_RECEBIDA_LIQUIDA: 0,
      QUANTIDADE_PENDENTE: 50,
      VALOR_LIQUIDO: 20000,
      MOEDA: 'BRL',
    },
    1
  );
  assert.equal(
    clearedMissingMigo.auditReceiptStatus,
    'Action Required: Cleared/Invoiced, Missing MIGO'
  );

  const miroMissingMigo = normalizeFupRow(
    {
      PEDIDO: '4500020003',
      ITEM_PEDIDO: '10',
      MATERIAL: '80001003',
      DESCRICAO_MATERIAL: 'SENSOR COM MIRO SEM MIGO',
      STATUS_MIGO: 'SEM RECEBIMENTO',
      STATUS_MIRO: 'COM MIRO',
      FUP_DOCUMENTOS_MIRO: '5105609912',
      DATA_DESEMBARACO: '',
      QUANTIDADE_PEDIDA: 25,
      QUANTIDADE_RECEBIDA_LIQUIDA: 0,
      QUANTIDADE_PENDENTE: 25,
      VALOR_LIQUIDO: 15000,
      MOEDA: 'BRL',
    },
    2
  );
  assert.equal(
    miroMissingMigo.auditReceiptStatus,
    'Action Required: Cleared/Invoiced, Missing MIGO'
  );

  // 3. Audit: Closed Without MIGO (ELIKZ = X) -> STATUS_MIGO === "SEM RECEBIMENTO" AND ELIKZ === "X"
  const closedWithoutMigo = normalizeFupRow(
    {
      PEDIDO: '4500020004',
      ITEM_PEDIDO: '10',
      MATERIAL: '80001004',
      DESCRICAO_MATERIAL: 'ITEM FECHADO ELIKZ X SEM MIGO',
      STATUS_MIGO: 'SEM RECEBIMENTO',
      STATUS_MIRO: 'SEM MIRO',
      DATA_DESEMBARACO: '',
      ELIKZ: 'X',
      QUANTIDADE_PEDIDA: 10,
      QUANTIDADE_RECEBIDA_LIQUIDA: 0,
      QUANTIDADE_PENDENTE: 0,
    },
    3
  );
  assert.equal(closedWithoutMigo.ELIKZ, 'X');
  assert.equal(closedWithoutMigo.auditReceiptStatus, 'Audit: Closed Without MIGO (ELIKZ = X)');

  // 4. Partial Receipt (Open Balance) -> STATUS_MIGO === "RECEBIMENTO PARCIAL"
  const partialReceipt = normalizeFupRow(
    {
      PEDIDO: '4500020005',
      ITEM_PEDIDO: '10',
      MATERIAL: '80001005',
      DESCRICAO_MATERIAL: 'TUBO INOX PARCIAL',
      STATUS_MIGO: 'RECEBIMENTO PARCIAL',
      STATUS_MIRO: 'COM MIRO',
      ULTIMA_DATA_RECEBIMENTO: '2026-04-02',
      QUANTIDADE_PEDIDA: 100,
      QUANTIDADE_RECEBIDA_LIQUIDA: 40,
      QUANTIDADE_PENDENTE: 60,
    },
    4
  );
  assert.equal(partialReceipt.auditReceiptStatus, 'Partial Receipt (Open Balance)');

  // 5. True Open / Pending Shipment -> STATUS_MIGO === "SEM RECEBIMENTO", no DATA_DESEMBARACO, STATUS_MIRO === "SEM MIRO", ELIKZ !== "X"
  const trueOpen = normalizeFupRow(
    {
      PEDIDO: '4500020006',
      ITEM_PEDIDO: '10',
      MATERIAL: '80001006',
      DESCRICAO_MATERIAL: 'CONECTOR PENDENTE REAL',
      STATUS_MIGO: 'SEM RECEBIMENTO',
      STATUS_MIRO: 'SEM MIRO',
      DATA_DESEMBARACO: '',
      ELIKZ: '',
      QUANTIDADE_PEDIDA: 80,
      QUANTIDADE_RECEBIDA_LIQUIDA: 0,
      QUANTIDADE_PENDENTE: 80,
    },
    5
  );
  assert.equal(trueOpen.auditReceiptStatus, 'True Open / Pending Shipment');

  // Verify Executive KPIs sapHygieneAudit aggregation
  const allAuditItems = [
    receivedMigo,
    clearedMissingMigo,
    miroMissingMigo,
    closedWithoutMigo,
    partialReceipt,
    trueOpen,
  ];
  const kpis = computeExecutiveKpis(allAuditItems, []);
  assert.equal(kpis.sapHygieneAudit.confirmedReceivedCount, 1);
  assert.equal(kpis.sapHygieneAudit.missingMigoTotalCount, 2);
  assert.equal(kpis.sapHygieneAudit.missingMigoPoCount, 2);
  assert.equal(kpis.sapHygieneAudit.clearedMissingMigoCount, 1);
  assert.equal(kpis.sapHygieneAudit.invoicedMissingMigoCount, 1);
  assert.equal(kpis.sapHygieneAudit.closedWithoutMigoCount, 1);
  assert.equal(kpis.sapHygieneAudit.partialReceiptOpenCount, 1);
  assert.equal(kpis.sapHygieneAudit.trueOpenPendingCount, 1);
  assert.equal(kpis.sapHygieneAudit.missingMigoValueBrl, 35000);

  // Verify OrderStatusMatrix material row receipt audit fields
  const matrix = buildOrderStatusMatrix([clearedMissingMigo, partialReceipt], {});
  const allMatrixMats = matrix.sections.flatMap((s) => s.materials);
  const matCleared = allMatrixMats.find((m) => m.materialCode === '80001002');
  assert.ok(matCleared);
  assert.equal(matCleared.pendingQty, 50);
  assert.equal(matCleared.statusMigo, 'SEM RECEBIMENTO');
  assert.equal(matCleared.statusMiro, 'SEM MIRO');
  assert.equal(matCleared.dataDesembaraco, '2026-03-15');
  assert.equal(
    matCleared.auditReceiptStatus,
    'Action Required: Cleared/Invoiced, Missing MIGO'
  );
});

test('isItemOrOrderReceived and buildOrderStatusMatrix Pending-Only mode prune MIGO-received columns/rows/projects regardless of ETA and keep partial receipt open balances', () => {
  // 1. Received via MIGO with a FUTURE ETA date (e.g. 2027-08-15) must still be treated as Already Received
  const receivedFutureEta = normalizeFupRow(
    {
      PEDIDO: '4500030001',
      ITEM_PEDIDO: '10',
      MATERIAL: '90001001',
      DESCRICAO_MATERIAL: 'CABO RECEBIDO ETA FUTURO',
      'ELEMENTO PEP': 'PRJ-REC-ONLY',
      DESCRICAO_ELEMENTO_PEP: 'PROJETO 100% RECEBIDO',
      STATUS_MIGO: 'RECEBIDO',
      QUANTIDADE_PEDIDA: 500,
      QUANTIDADE_RECEBIDA_LIQUIDA: 500,
      QUANTIDADE_PENDENTE: 0,
      ETA: '2027-08-15',
      DATA_ENTREGA_PREVISTA: '2027-08-20',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-00991/26',
    },
    0
  );
  assert.equal(isItemOrOrderReceived(receivedFutureEta), true);
  assert.equal(getMatrixItemPendingQty(receivedFutureEta), 0);

  // 2. Received above ordered quantity ("RECEBIDO ACIMA DO PEDIDO")
  const overReceived = normalizeFupRow(
    {
      PEDIDO: '4500030002',
      ITEM_PEDIDO: '10',
      MATERIAL: '90001002',
      DESCRICAO_MATERIAL: 'CABO RECEBIDO ACIMA',
      'ELEMENTO PEP': 'PRJ-REC-ONLY',
      DESCRICAO_ELEMENTO_PEP: 'PROJETO 100% RECEBIDO',
      STATUS_MIGO: 'RECEBIDO ACIMA DO PEDIDO',
      QUANTIDADE_PEDIDA: 100,
      QUANTIDADE_RECEBIDA_LIQUIDA: 110,
      QUANTIDADE_PENDENTE: 0,
    },
    1
  );
  assert.equal(isItemOrOrderReceived(overReceived), true);

  // 3. Partial Receipt ("RECEBIMENTO PARCIAL") -> kept visible in Pending-Only mode, displaying only remaining open balance (2000 - 800 = 1200)
  const partialReceiptOrder = normalizeFupRow(
    {
      PEDIDO: '6000030003',
      ITEM_PEDIDO: '10',
      MATERIAL: '90001003',
      DESCRICAO_MATERIAL: 'MANGUEIRA PARCIAL',
      'ELEMENTO PEP': 'PRJ-ACTIVE-01',
      DESCRICAO_ELEMENTO_PEP: 'PROJETO ATIVO COM SALDO',
      STATUS_MIGO: 'RECEBIMENTO PARCIAL',
      QUANTIDADE_PEDIDA: 2000,
      QUANTIDADE_RECEBIDA_LIQUIDA: 800,
      QUANTIDADE_PENDENTE: 1200,
      ETA: '2026-12-18',
    },
    2
  );
  assert.equal(isItemOrOrderReceived(partialReceiptOrder), false);
  assert.equal(getMatrixItemPendingQty(partialReceiptOrder), 1200);

  // 4. Deleted item (LOEKZ = "L" or STATUS_ITEM_SAP = "ITEM EXCLUIDO") -> always excluded in both modes
  const deletedItem = normalizeFupRow(
    {
      PEDIDO: '4500030004',
      ITEM_PEDIDO: '10',
      MATERIAL: '90001004',
      DESCRICAO_MATERIAL: 'ITEM DELETADO SAP',
      'ELEMENTO PEP': 'PRJ-DELETED',
      LOEKZ: 'L',
      STATUS_ITEM_SAP: 'ITEM EXCLUIDO',
      QUANTIDADE_PEDIDA: 300,
      QUANTIDADE_PENDENTE: 300,
    },
    3
  );
  assert.equal(isDeletedMatrixItem(deletedItem), true);

  const sampleItems = [
    receivedFutureEta,
    overReceived,
    partialReceiptOrder,
    deletedItem,
  ];

  // State 1: Pending-Only Mode ON (pendingOnly = true)
  const pendingMatrix = buildOrderStatusMatrix(sampleItems, {}, false, true);
  // Only PO 6000030003 remains; MFX-00991/26 and PO 4500030002 (received) and PO 4500030004 (deleted) are pruned!
  assert.equal(pendingMatrix.columns.length, 1);
  assert.equal(pendingMatrix.columns[0].number, '6000030003');
  assert.equal(pendingMatrix.hiddenReceivedColumnCount, 2);
  // Project PRJ-REC-ONLY is completely pruned because it has 0 pending material rows left
  assert.equal(pendingMatrix.sections.length, 1);
  assert.equal(pendingMatrix.sections[0].pepCode, 'PRJ-ACTIVE-01');
  assert.equal(pendingMatrix.sections[0].materials.length, 1);
  // Cell value displays only the remaining open balance (1200), not full ordered (2000)
  assert.equal(
    pendingMatrix.sections[0].materials[0].quantities['PO:6000030003'],
    1200
  );

  // State 2: Full View Mode OFF (pendingOnly = false)
  const fullMatrix = buildOrderStatusMatrix(sampleItems, {}, false, false);
  // All 3 non-deleted columns are present (deletedItem is still excluded)
  assert.equal(fullMatrix.columns.length, 3);
  const mfx991Col = fullMatrix.columns.find((c) => c.number === 'MFX-00991/26');
  assert.ok(mfx991Col);
  assert.equal(mfx991Col.isMigoReceived, true);
  // In Full View, partialReceiptOrder displays full ordered quantity (2000)
  const activeSec = fullMatrix.sections.find((s) => s.pepCode === 'PRJ-ACTIVE-01');
  assert.ok(activeSec);
  assert.equal(
    activeSec.materials[0].quantities['PO:6000030003'],
    2000
  );
});

test('buildFinancialCashFlowReport & buildFinancialDepartmentWorkbookSheets separate Bucket 1 (FI/MIRO), Bucket 2 (Shipped MFX), and Bucket 3 (Open POs), support nested ITENS_FINANCEIROS, FX simulator, inline payment term overrides, and 3-tab Financial Department export', () => {
  // 1. Helpers verification
  assert.equal(cleanClearingDoc('0000000000'), '');
  assert.equal(cleanClearingDoc('-'), '');
  assert.equal(cleanClearingDoc('1500009912'), '1500009912');
  assert.equal(parseZtermDays('Z030', 30), 30);
  assert.equal(parseZtermDays('Z060', 30), 60);
  assert.equal(parseZtermDays('ZUTL', 30), 0);
  assert.equal(parseZtermDays('0001', 30), 0);
  assert.equal(addDaysToIsoDate('2026-12-20', 30), '2027-01-19');
  assert.equal(formatPaymentMonthLabel('2026-12', 'pt-BR'), 'Dez/2026');
  assert.equal(formatPaymentMonthLabel('2027-01', 'pt-BR'), 'Jan/2027');

  // 2. Test on INITIAL_MFX_SEED_DATA with fixed referenceTodayIso = '2026-12-01'
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});
  const report = buildFinancialCashFlowReport(active, processes, {
    referenceTodayIso: '2026-12-01',
    defaultOpenPoTermDays: 30,
  });

  // Every line in ledger must have supplierName (NOME_FORNECEDOR) and elementoPep
  assert.ok(report.ledger.length >= 6);
  for (const line of report.ledger) {
    assert.ok(line.supplierName && line.supplierName !== '-', `Missing supplierName on ${line.id}`);
    assert.ok(line.elementoPep && line.elementoPep.length > 0, `Missing elementoPep on ${line.id}`);
  }

  // Bucket 1: Posted unpaid FI/MIRO invoices (PO 4500001105 BEAVER, PO 4500001129 SIEMENS, PO 4500001134 WALTHER, PO 6000000019 PARKER)
  // Note: PO 4500001082 (TRATOS CAVI) has AUGBL='2000011200' / STATUS='PAGO' so it must NOT be in Bucket 1
  assert.equal(report.bucket1Lines.length, 4);
  assert.ok(!report.bucket1Lines.some((l) => l.poNumber === '4500001082'));

  // SIEMENS (NETDT 2026-04-07) and BEAVER (NETDT 2026-11-28) are before 2026-12-01 -> VENCIDO
  const siemensB1 = report.bucket1Lines.find((l) => l.poNumber === '4500001129');
  assert.ok(siemensB1);
  assert.equal(siemensB1.supplierName, 'SIEMENS ENERGY LIMITED');
  assert.equal(siemensB1.status, 'VENCIDO');
  assert.equal(siemensB1.isOverdue, true);
  assert.equal(siemensB1.pivotColKey, 'OVERDUE');

  // WALTHER (NETDT 2026-12-05) and PARKER (NETDT 2026-12-07) are in Dec/2026 -> A VENCER
  const waltherB1 = report.bucket1Lines.find((l) => l.poNumber === '4500001134');
  assert.ok(waltherB1);
  assert.equal(waltherB1.supplierName, 'WALTHER PRAZISION');
  assert.equal(waltherB1.status, 'A VENCER');
  assert.equal(waltherB1.paymentMonthKey, '2026-12');
  assert.equal(waltherB1.paymentMonthLabel, 'Dez/2026');

  // Bucket 3: Open POs not yet shipped (PO 4500001146 MAYER & CIE + PO 6000000015 TUBIFLEX SPA)
  assert.equal(report.bucket3Lines.length, 2);
  const mayerPo = report.bucket3Lines.find((l) => l.poNumber === '4500001146');
  assert.ok(mayerPo);
  assert.equal(mayerPo.supplierName, 'MAYER & CIE');
  assert.equal(mayerPo.elementoPep, 'PRJ-156');
  assert.equal(mayerPo.originalAmount, 37000);
  // EINDT 2026-12-20 + 30d default ZTERM -> 2027-01-19 -> Jan/2027
  assert.equal(mayerPo.dueDateIso, '2027-01-19');
  assert.equal(mayerPo.paymentMonthKey, '2027-01');
  assert.equal(mayerPo.paymentMonthLabel, 'Jan/2027');

  const tubiflexPo = report.bucket3Lines.find((l) => l.poNumber === '6000000015');
  assert.ok(tubiflexPo);
  assert.equal(tubiflexPo.supplierName, 'TUBIFLEX SPA');
  assert.equal(tubiflexPo.pendingQty, 1200);
  assert.equal(tubiflexPo.originalAmount, 26400); // 1200 open * 22 USD

  // 3. Test nested ITENS_FINANCEIROS parsing + ZTERM + FX simulator + inline payment date override
  const nestedFinRow = normalizeFupRow(
    {
      PEDIDO: '4500099100',
      ITEM_PEDIDO: '10',
      FORNECEDOR: '0000100999',
      NOME_FORNECEDOR: 'ROLLS-ROYCE SUBSEA UK',
      'ELEMENTO PEP': 'PVP-2026-990',
      DESCRICAO_ELEMENTO_PEP: 'SUBSEA UMBILICAL UK',
      MATERIAL: '77001100',
      DESCRICAO_MATERIAL: 'VALVULA SUBSEA GBP',
      QUANTIDADE_PEDIDA: 2,
      QUANTIDADE_PENDENTE: 2,
      PRECO_UNITARIO: 15000,
      VALOR_LIQUIDO: 30000,
      MOEDA: 'GBP',
      ZTERM: 'Z045',
      FINANCEIRO_JSON: JSON.stringify([
        {
          MIRO_BELNR: '5105699100',
          ITENS_FINANCEIROS: [
            {
              FI_BELNR: '1900099100',
              WRBTR: 10000,
              FI_WAERS: 'GBP',
              ZFBDT: '2026-12-01',
              ZBD1T: 30,
              NETDT: '',
              AUGBL: '0000000000',
            },
          ],
        },
      ]),
    },
    0
  );

  const customReport = buildFinancialCashFlowReport([nestedFinRow], [], {
    referenceTodayIso: '2026-12-01',
    fxRates: { USD: 5.8, EUR: 6.3, GBP: 7.5 },
    useCustomFx: true,
  });

  // Bucket 1 has the 10,000 GBP nested FI invoice (ZFBDT 2026-12-01 + 30d = 2026-12-31 -> Dez/2026)
  assert.equal(customReport.bucket1Lines.length, 1);
  assert.equal(customReport.bucket1Lines[0].supplierName, 'ROLLS-ROYCE SUBSEA UK');
  assert.equal(customReport.bucket1Lines[0].originalAmount, 10000);
  assert.equal(customReport.bucket1Lines[0].estimatedBrl, 75000); // 10,000 * 7.50 GBP
  assert.equal(customReport.bucket1Lines[0].dueDateIso, '2026-12-31');

  // Bucket 3 has the remaining unbilled open PO balance (30,000 - 10,000 = 20,000 GBP) so total is never double-counted
  assert.equal(customReport.bucket3Lines.length, 1);
  assert.equal(customReport.bucket3Lines[0].originalAmount, 20000);
  assert.equal(customReport.bucket3Lines[0].estimatedBrl, 150000); // 20,000 * 7.50 GBP
  assert.equal(customReport.bucket3Lines[0].termDays, 45); // Parsed from Z045
  assert.equal(customReport.kpis.totalPendingAllBrl, 225000);

  // Test inline payment due date override moves the Bucket 3 line to Mar/2027
  const b3LineId = customReport.bucket3Lines[0].id;
  const overriddenReport = buildFinancialCashFlowReport([nestedFinRow], [], {
    referenceTodayIso: '2026-12-01',
    fxRates: { USD: 5.8, EUR: 6.3, GBP: 7.5 },
    useCustomFx: true,
    paymentOverrides: {
      [b3LineId]: { dueDate: '2027-03-15' },
    },
  });
  assert.equal(overriddenReport.bucket3Lines[0].dueDateIso, '2027-03-15');
  assert.equal(overriddenReport.bucket3Lines[0].paymentMonthKey, '2027-03');
  assert.equal(overriddenReport.bucket3Lines[0].paymentMonthLabel, 'Mar/2027');

  // 4. Verify 3-Tab Financial Department Workbook generator
  const sheets = buildFinancialDepartmentWorkbookSheets(report, processes);
  assert.ok(sheets.resumoMensalRows.length >= 6); // 5 suppliers + 1 TOTAL row
  assert.equal(
    sheets.resumoMensalRows[sheets.resumoMensalRows.length - 1]['Fornecedor (NOME_FORNECEDOR)'],
    'TOTAL MENSAL (BRL)'
  );
  assert.equal(sheets.posAbertosEmbarcadosRows.length, report.ledger.length);
  assert.equal(sheets.custosEmbarquesRows.length, processes.length);
});

test('Module 6 Weekly Delivery Schedule resolves priority delivery dates, groups cards by MFX/PO, filters MIGO OK, and supports rescheduling', () => {
  // 1. Monday anchor & week range label
  assert.equal(getMondayOfWeekIso('2026-12-02'), '2026-11-30');
  assert.equal(getMondayOfWeekIso('2026-12-06'), '2026-11-30');
  assert.equal(formatWeekRangeLabel('2026-11-30', 'pt-BR'), '30/Nov — 06/Dez/2026');

  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});

  // 2. Test on week 2026-12-14 -> 2026-12-20 where PO 6000000015 (2026-12-18) and PO 4500001146 (2026-12-20) are scheduled
  const decWeek = buildWeeklyDeliverySchedule(active, processes, {
    selectedWeekStartIso: '2026-12-14',
    referenceTodayIso: '2026-12-02',
    hideReceivedMigo: true,
  });

  assert.equal(decWeek.weekStartIso, '2026-12-14');
  assert.equal(decWeek.weekEndIso, '2026-12-20');
  assert.equal(decWeek.days.length, 7);
  assert.equal(decWeek.kpis.totalDeliveriesThisWeek, 2);

  // Friday 2026-12-18 has TUBIFLEX SPA PO 6000000015 (1.200 M open balance)
  const fridayCol = decWeek.days.find((d) => d.dateIso === '2026-12-18');
  assert.ok(fridayCol);
  assert.equal(fridayCol.cards.length, 1);
  assert.equal(fridayCol.cards[0].supplierName, 'TUBIFLEX SPA');
  assert.equal(fridayCol.cards[0].primaryPo, '6000000015');
  assert.equal(fridayCol.cards[0].totalIncomingQtyPrimary, 1200);
  assert.equal(fridayCol.cards[0].dateSource, 'DATA_ENTREGA_PREVISTA');

  // Received MIGO item (MFX-00002/25, PO 4500001082, STATUS_MIGO = RECEBIDO) is excluded when hideReceivedMigo = true
  assert.equal(
    decWeek.allVisibleCards.some((c) => c.processRef === 'MFX-00002/25'),
    false
  );

  // When hideReceivedMigo = false, MFX-00002/25 appears with DATA_ENTREGA_MFX = 2025-11-28 and progressStep = 4
  const withMigo = buildWeeklyDeliverySchedule(active, processes, {
    selectedWeekStartIso: '2025-11-24',
    referenceTodayIso: '2026-12-02',
    hideReceivedMigo: false,
  });
  const mfx02Card = withMigo.weekCards.find((c) => c.processRef === 'MFX-00002/25');
  assert.ok(mfx02Card);
  assert.equal(mfx02Card.deliveryDate, '2025-11-28');
  assert.equal(mfx02Card.dateSource, 'DATA_ENTREGA_MFX');
  assert.equal(mfx02Card.progressStep, 4);
  assert.equal(mfx02Card.tone, 'emerald');

  // 3. Overdue Backlog & Reschedule Override ("Move to This Week")
  const currWeek = buildWeeklyDeliverySchedule(active, processes, {
    selectedWeekStartIso: '2026-11-30',
    referenceTodayIso: '2026-12-02',
    hideReceivedMigo: true,
  });
  assert.ok(currWeek.overdueBacklogCards.length >= 3);
  const delayedBeaver = currWeek.overdueBacklogCards.find(
    (c) => c.processRef === 'MFX-00003/25'
  );
  assert.ok(delayedBeaver);
  assert.equal(delayedBeaver.supplierName, 'BEAVER MANUFACTURING COMPANY');

  // Reschedule MFX-00003/25 into Today (2026-12-02, Wednesday)
  const rescheduledWeek = buildWeeklyDeliverySchedule(active, processes, {
    selectedWeekStartIso: '2026-11-30',
    referenceTodayIso: '2026-12-02',
    hideReceivedMigo: true,
    overrides: {
      [delayedBeaver.cardId]: {
        customDate: '2026-12-02',
      },
    },
  });
  assert.equal(rescheduledWeek.kpis.totalDeliveriesThisWeek, 1);
  const wedCol = rescheduledWeek.days.find((d) => d.dateIso === '2026-12-02');
  assert.ok(wedCol);
  assert.equal(wedCol.isToday, true);
  assert.equal(wedCol.cards.length, 1);
  assert.equal(wedCol.cards[0].processRef, 'MFX-00003/25');
  assert.equal(wedCol.cards[0].hasManualOverride, true);
  assert.equal(wedCol.cards[0].dateSource, 'OVERRIDE_MANUAL');

  // 4. Verify Month Calendar Grid & Excel Workbook Sheets
  const monthGrid = buildMonthCalendarGrid(
    '2026-12',
    rescheduledWeek.allVisibleCards,
    '2026-12-02'
  );
  assert.equal(monthGrid.yearMonth, '2026-12');
  assert.equal(monthGrid.totalMonthCards, 3); // 1 rescheduled on Dec 02 + 2 scheduled on Dec 18 & Dec 20

  const exportSheets = buildWeeklyDeliveryScheduleSheets(rescheduledWeek);
  assert.equal(exportSheets.weekCardsRows.length, 1);
  assert.equal(exportSheets.warehouseItemsRows.length, 1);
});

test('Module 7 (buildEstimatedImportTaxesReport & computeCascadingImportTaxes) calculates cascading Brazilian taxes, Drawback ROI savings, NCM overrides, and Excel export tabs', () => {
  // 1. Verify Cascading Brazilian Tax Formula (Recolhimento Integral vs Drawback)
  const integralMath = computeCascadingImportTaxes({
    valorAduaneiroBrl: 100000,
    freteMaritimoBrl: 5000,
    isMaritime: true,
    siscomexFeeBrl: 154.23,
    rates: {
      iiPct: 12.6,
      ipiPct: 5,
      pisPct: 2.1,
      cofinsPct: 9.65,
      icmsPct: 18,
    },
    taxRegime: 'INTEGRAL',
    chargeIcmsOnDrawback: false,
  });

  // II = 100,000 * 12.6% = 12,600
  assert.equal(integralMath.iiBrl, 12600);
  // IPI = (100,000 + 12,600) * 5% = 5,630
  assert.equal(integralMath.ipiBrl, 5630);
  // PIS = 100,000 * 2.1% = 2,100
  assert.equal(integralMath.pisBrl, 2100);
  // COFINS = 100,000 * 9.65% = 9,650
  assert.equal(integralMath.cofinsBrl, 9650);
  // AFRMM = 5,000 * 8% = 400
  assert.equal(integralMath.afrmmBrl, 400);
  // Siscomex = 154.23
  assert.equal(integralMath.siscomexBrl, 154.23);
  // ICMS Gross-up = ((100000 + 12600 + 5630 + 2100 + 9650 + 154.23 + 400) / (1 - 0.18)) * 0.18 = (130534.23 / 0.82) * 0.18 = 28,653.86
  assert.equal(integralMath.icmsBrl, 28653.86);
  assert.equal(integralMath.totalTaxesBrl, 59188.09);
  assert.equal(integralMath.drawbackSavingsBrl, 0);

  // Drawback Suspensão: Federal taxes (II, IPI, PIS, COFINS) + AFRMM + ICMS suspended, only Siscomex disbursed
  const drawbackMath = computeCascadingImportTaxes({
    valorAduaneiroBrl: 100000,
    freteMaritimoBrl: 5000,
    isMaritime: true,
    siscomexFeeBrl: 154.23,
    rates: {
      iiPct: 12.6,
      ipiPct: 5,
      pisPct: 2.1,
      cofinsPct: 9.65,
      icmsPct: 18,
    },
    taxRegime: 'DRAWBACK',
    chargeIcmsOnDrawback: false,
  });

  assert.equal(drawbackMath.iiBrl, 0);
  assert.equal(drawbackMath.ipiBrl, 0);
  assert.equal(drawbackMath.pisBrl, 0);
  assert.equal(drawbackMath.cofinsBrl, 0);
  assert.equal(drawbackMath.afrmmBrl, 0);
  assert.equal(drawbackMath.icmsBrl, 0);
  assert.equal(drawbackMath.siscomexBrl, 154.23);
  assert.equal(drawbackMath.totalTaxesBrl, 154.23);
  // Drawback savings = 59,188.09 - 154.23 = 59,033.86
  assert.equal(drawbackMath.drawbackSavingsBrl, 59033.86);

  // 2. Verify Full Report Engine on MFX Dataset (Pending-only default vs Full history)
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});

  const pendingReport = buildEstimatedImportTaxesReport(active, processes, {
    allItems: INITIAL_MFX_SEED_DATA,
    referenceTodayIso: '2026-12-02',
    assumptions: {
      usdPtax: 5.8,
      eurPtax: 6.2,
      defaultFreightInsPct: 6,
      hideReceivedMigo: true,
    },
  });

  assert.ok(pendingReport.lines.length >= 6);
  assert.ok(pendingReport.hiddenReceivedMigoCount >= 1);
  assert.ok(pendingReport.kpis.totalEstimatedTaxesBrl > 0);
  assert.ok(pendingReport.kpis.drawbackSavingsBrl > 0);
  assert.ok(pendingReport.monthlySchedule.length >= 2);
  assert.ok(pendingReport.ncmSummaries.length >= 3);
  assert.ok(pendingReport.pepSummaries.length >= 3);

  // Verify NCM Rate Override immediately recalculates taxes on ESTIMADO rows
  const targetNcm = pendingReport.lines.find(
    (l) => l.taxStatus === 'ESTIMADO' && l.taxRegime === 'INTEGRAL'
  )?.ncm;
  assert.ok(targetNcm);
  const overriddenReport = buildEstimatedImportTaxesReport(active, processes, {
    allItems: INITIAL_MFX_SEED_DATA,
    referenceTodayIso: '2026-12-02',
    assumptions: {
      usdPtax: 5.8,
      eurPtax: 6.2,
      defaultFreightInsPct: 6,
      hideReceivedMigo: true,
    },
    ncmRateOverrides: {
      [targetNcm]: {
        iiPct: 28,
        ipiPct: 12,
      },
    },
  });
  assert.ok(
    overriddenReport.kpis.totalEstimatedTaxesBrl >
      pendingReport.kpis.totalEstimatedTaxesBrl
  );

  // 3. Verify 2-tab Excel Workbook Export structure
  const sheets = buildImportTaxesWorkbookSheets(pendingReport);
  assert.equal(sheets.cronogramaMensalRows.length, pendingReport.monthlySchedule.length);
  assert.equal(sheets.detalhamentoRows.length, pendingReport.lines.length);
});

test('28. DI Declared Quantity (FUP_QUANTIDADE_DI) Priority over PO Ordered Quantity (MENGE) & UEBTO Over-Tolerance Handling', () => {
  // 1. Verify resolveEffectiveQuantities rules:
  //    a) DI quantity > 0 overrides PO quantity and flags qtySource = "DI"
  const overTol = resolveEffectiveQuantities({
    poOrderedQty: 500,
    diDeclaredQty: 600,
    receivedNetQty: 0,
    statusMigo: 'SEM RECEBIMENTO',
    rawPendingQty: -100, // SAP legacy negative pending discrepancy
  });
  assert.equal(overTol.effectiveShipmentQty, 600);
  assert.equal(overTol.qtySource, 'DI');
  assert.equal(overTol.effectivePendingQty, 600); // Never negative (-100 prevented)
  assert.equal(overTol.overToleranceDelta, 100);

  //    b) Partial receipt against DI quantity > PO quantity
  const partialOverTol = resolveEffectiveQuantities({
    poOrderedQty: 500,
    diDeclaredQty: 600,
    receivedNetQty: 500,
    statusMigo: 'RECEBIMENTO PARCIAL',
  });
  assert.equal(partialOverTol.effectiveShipmentQty, 600);
  assert.equal(partialOverTol.effectivePendingQty, 100);
  assert.equal(partialOverTol.overToleranceDelta, 100);

  //    c) Confirmed received via STATUS_MIGO === "RECEBIDO ACIMA DO PEDIDO" -> effectivePendingQty === 0
  const migoOverReceived = resolveEffectiveQuantities({
    poOrderedQty: 500,
    diDeclaredQty: 600,
    receivedNetQty: 600,
    statusMigo: 'RECEBIDO ACIMA DO PEDIDO',
  });
  assert.equal(migoOverReceived.effectiveShipmentQty, 600);
  assert.equal(migoOverReceived.effectivePendingQty, 0);

  //    d) Fallback to PO Ordered Quantity when FUP_QUANTIDADE_DI is 0/empty
  const poFallback = resolveEffectiveQuantities({
    poOrderedQty: 250,
    diDeclaredQty: 0,
    receivedNetQty: 50,
    statusMigo: 'RECEBIMENTO PARCIAL',
  });
  assert.equal(poFallback.effectiveShipmentQty, 250);
  assert.equal(poFallback.qtySource, 'PO');
  assert.equal(poFallback.effectivePendingQty, 200);
  assert.equal(poFallback.overToleranceDelta, 0);

  // 2. Verify normalizeFupRow extracts FUP_QUANTIDADE_DI (or DETALHES_FISCAIS_JSON[].QUANTIDADE_DI)
  const rowFromFiscalJson = normalizeFupRow(
    {
      PEDIDO: '4500999888',
      ITEM_PEDIDO: '10',
      MATERIAL: '7001999',
      DESCRICAO_MATERIAL: 'TUBO FLEXIVEL UEBTO',
      QUANTIDADE_PEDIDA: 500,
      QUANTIDADE_RECEBIDA_LIQUIDA: 0,
      QUANTIDADE_PENDENTE: -100,
      STATUS_MIGO: 'SEM RECEBIMENTO',
      ULTIMO_PROCESSO_IMPORTACAO: 'MFX-0099/26',
      DETALHES_FISCAIS_JSON: JSON.stringify([{ NUM_DI: '26/9999999-1', QUANTIDADE_DI: 600 }]),
    },
    99
  );
  assert.equal(rowFromFiscalJson.diDeclaredQty, 600);
  assert.equal(rowFromFiscalJson.FUP_QUANTIDADE_DI, 600);
  assert.equal(rowFromFiscalJson.effectiveShipmentQty, 600);
  assert.equal(rowFromFiscalJson.effectivePendingQty, 600);
  assert.equal(rowFromFiscalJson.qtySource, 'DI');
  assert.equal(rowFromFiscalJson.overToleranceDelta, 100);

  // 3. Verify MFX-00042/26 in INITIAL_MFX_SEED_DATA (PO 4500001134: QUANTIDADE_PEDIDA=40, FUP_QUANTIDADE_DI=42)
  const mfx42Item = INITIAL_MFX_SEED_DATA.find(
    (i) => i.ULTIMO_PROCESSO_IMPORTACAO === 'MFX-00042/26'
  );
  assert.ok(mfx42Item);
  const mfx42Qty = getItemQtyProfile(mfx42Item);
  assert.equal(mfx42Qty.poOrderedQty, 40);
  assert.equal(mfx42Qty.diDeclaredQty, 42);
  assert.equal(mfx42Qty.effectiveShipmentQty, 42);
  assert.equal(mfx42Qty.effectivePendingQty, 42);
  assert.equal(mfx42Qty.qtySource, 'DI');
  assert.equal(mfx42Qty.overToleranceDelta, 2);

  // 4. Verify ShipmentProcessRow (Module 2) aggregates totalEffectiveShipmentQty = 42 and totalOverToleranceDelta = +2
  const active = filterFupItems(INITIAL_MFX_SEED_DATA, BASE_FILTERS);
  const processes = buildShipmentProcesses(active, {});
  const proc42 = processes.find((p) => p.ref === 'MFX-00042/26');
  assert.ok(proc42);
  assert.equal(proc42.totalPoOrderedQty, 40);
  assert.equal(proc42.totalDiDeclaredQty, 42);
  assert.equal(proc42.totalEffectiveShipmentQty, 42);
  assert.equal(proc42.totalOverToleranceDelta, 2);
  assert.equal(proc42.hasDiQtySource, true);

  // 5. Verify Order Status Matrix (Module 3) and Excel Export AOA populate BL:MFX-00042/26 with 42 (not 40)
  const matrixPending = buildOrderStatusMatrix(active, {}, false, true);
  let foundMat42 = false;
  for (const sec of matrixPending.sections) {
    for (const mat of sec.materials) {
      if (mat.quantities['BL:MFX-00042/26'] !== undefined) {
        foundMat42 = true;
        assert.equal(mat.quantities['BL:MFX-00042/26'], 42);
        assert.equal(mat.qtySources?.['BL:MFX-00042/26'], 'DI');
        assert.equal(mat.poOrderedByCol?.['BL:MFX-00042/26'], 40);
        assert.equal(mat.diDeclaredByCol?.['BL:MFX-00042/26'], 42);
        assert.equal(mat.overToleranceByCol?.['BL:MFX-00042/26'], 2);
      }
    }
  }
  assert.ok(foundMat42, 'Matrix must contain BL:MFX-00042/26 with DI quantity 42');

  const aoa = buildOrderStatusMatrixAoa(matrixPending, {});
  const headerRow = aoa[9];
  const colIdx = headerRow.findIndex((cell) => String(cell).includes('MFX-00042/26'));
  assert.ok(colIdx >= 8, 'Export AOA header must include BL MFX-00042/26');
  const matAoaRow = aoa.find((r) => r[0] === mfx42Item.MATERIAL);
  assert.ok(matAoaRow);
  assert.equal(matAoaRow[colIdx], 42);

  // 6. Verify Weekly Delivery Schedule (Module 6) task card for MFX-00042/26 displays 42 UND and hasDiDeclaredQty = true
  const weekly = buildWeeklyDeliverySchedule(active, processes, {
    selectedWeekStartIso: '2026-11-30',
    referenceTodayIso: '2026-12-02',
    hideReceivedMigo: true,
  });
  const card42 = [...weekly.weekCards, ...weekly.overdueBacklogCards].find(
    (c) => c.processRef === 'MFX-00042/26'
  );
  assert.ok(card42);
  assert.equal(card42.totalIncomingQtyPrimary, 42);
  assert.equal(card42.hasDiDeclaredQty, true);
  assert.equal(card42.totalOverToleranceDelta, 2);
});







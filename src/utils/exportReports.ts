import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CashFlowEntry,
  DrawbackAnalyticsResult,
  EstimatedImportTaxesReportResult,
  FinancialCashFlowReportResult,
  FupItemRow,
  MaterialProcurementItem,
  NumerarioAnalysisResult,
  OrderStatusMatrixData,
  PartnerScorecard,
  ShipmentProcessRow,
  ShipmentWorthinessAnalysisResult,
  SimilarMaterialGroup,
  SwotData,
  WeeklyDeliveryScheduleResult,
} from '../types/comex';
import { formatCurrency, formatDateBr } from './sapParser';
import { RAW_SEED_RECORDS_FOR_TEMPLATE } from '../data/mfxSeedData';

export function exportPendingOrdersExcel(items: FupItemRow[]): void {
  const rows = items.map((item) => ({
    'PO (PEDIDO)': item.PEDIDO,
    'ITEM': item.ITEM_PEDIDO,
    'ELEMENTO PEP': item.ELEMENTO_PEP || item.projectCode || 'SEM ELEMENTO PEP',
    'DESCRIÇÃO PROJETO (PEP)': item.DESCRICAO_ELEMENTO_PEP || item.projectDescription || '-',
    'NCM': item.FUP_NCMS || 'SEM NCM',
    'MATERIAL': item.MATERIAL || '-',
    'DESCRIÇÃO MATERIAL (PT)': item.DESCRICAO_MATERIAL || '-',
    'DESCRIÇÃO MATERIAL (EN)': item.DESCRICAO_MATERIAL_INGLES || '-',
    'FORNECEDOR': item.NOME_FORNECEDOR || '-',
    'ATO CONCESSÓRIO (AC)': item.FUP_ATO_CONCESSORIO || 'SEM AC (INTEGRAL)',
    'PROCESSO MFX': item.ULTIMO_PROCESSO_IMPORTACAO || 'AGUARDANDO EMBARQUE',
    'QTD EFETIVA (DI / PO)': item.effectiveShipmentQty ?? (item.FUP_QUANTIDADE_DI > 0 ? item.FUP_QUANTIDADE_DI : item.QUANTIDADE_PEDIDA),
    'ORIGEM QTD': item.qtySource ?? (item.FUP_QUANTIDADE_DI > 0 ? 'DI' : 'PO'),
    'QTD DI (FUP_QUANTIDADE_DI)': item.diDeclaredQty ?? item.FUP_QUANTIDADE_DI,
    'QTD PEDIDA (PO)': item.QUANTIDADE_PEDIDA,
    'VARIAÇÃO TOLERÂNCIA (DI - PO)': item.overToleranceDelta ?? (item.FUP_QUANTIDADE_DI > 0 ? item.FUP_QUANTIDADE_DI - item.QUANTIDADE_PEDIDA : 0),
    'QTD RECEBIDA (MIGO)': item.QUANTIDADE_RECEBIDA_LIQUIDA,
    'QTD PENDENTE EFETIVA': item.effectivePendingQty ?? item.QUANTIDADE_PENDENTE,
    'UNIDADE': item.UNIDADE || 'UND',
    'AUDIT RECEIPT STATUS': item.auditReceiptStatus,
    'STATUS MIGO': item.STATUS_MIGO,
    'STATUS MIRO': item.STATUS_MIRO,
    'ELIKZ': item.ELIKZ || '-',
    'ÚLT. RECEBIMENTO (MIGO)': formatDateBr(item.ULTIMA_DATA_RECEBIMENTO),
    'DATA DESEMBARAÇO (DI)': formatDateBr(item.DATA_DESEMBARACO),
    'DOCS MIRO': item.FUP_DOCUMENTOS_MIRO || '-',
    'MOEDA': item.MOEDA || 'USD',
    'VALOR LÍQUIDO': item.VALOR_LIQUIDO,
    'ENTREGA PREVISTA (EINDT)': formatDateBr(item.DATA_ENTREGA_PREVISTA),
    'ETA': formatDateBr(item.ETA),
    'STATUS PRAZO': item.STATUS_PRAZO_ENTREGA,
    'DIAS ATRASO': item.DIAS_ATRASO_ENTREGA,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pending POs Comex');
  XLSX.writeFile(wb, 'MFX_Pending_POs_Open_Quantities.xlsx');
}

export function exportShipmentsWorkbook(processes: ShipmentProcessRow[]): void {
  const superHeaders = [
    'IDENTIFICATION', '', '', '', '', '', '',
    'PROCESSO (Agente de Carga)', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
    'PRE ALERT + ORIGINAIS (Despachante)', '', '', '', '', '', '', '', '', '', '', '', '', '',
    'EMBARQUE (Agente de Carga)', '', '', '', '', '', '', '',
    'REGISTRO | DESEMBARAÇO (Despachante)', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
    'ESTADIA (Transp+Arm) & TIME', '', '', '', '', '', '',
    'CUSTOS | PAGAMENTOS & STATUS', '', '', '', '', '', '', '', '', '', '', '', '',
  ];

  const colHeaders = [
    // IDENTIFICATION (7)
    'RESP', 'Ref #', 'Exporter', 'Linha', 'PI', 'PO', 'AC',
    // PROCESSO (16)
    'Agente Carga', 'Ptax', 'Freight Cost', 'BRL Frete', 'BL/AWB', 'Master', 'Modal', 'Incoterm',
    'CNTR', 'SEAL', "20'", "40'", 'Inv/Pck', 'Orig. BL', 'Reg Trib', 'AC Sub',
    // PRE ALERT + ORIGINAIS (14)
    'IE', 'Broker', 'Valor', 'Pre-Alert', 'DI draft', 'Ptax PA', 'Invoice Value', 'Moeda',
    'MIRO', 'BRL Invoice', 'Paid', 'Tracking #', 'Doc Broker', 'BL Broker',
    // EMBARQUE (8)
    'From', 'ETD', 'Transshipment', 'Port', 'Trans. ETA', 'Trans. ETD', 'ETA', 'ETA Factory',
    // REGISTRO | DESEMBARAÇO (20)
    'Berthing', 'Terminal', 'Presença', 'Numerario', 'Valor ADT', 'Registro', 'DI #', 'Ptax DI',
    'Impostos', 'AFRMM', 'ECOTAX', 'Canal', 'DES | CI', 'Espelho', 'Minuta', 'NF', 'NF#',
    'Transportadora', 'Frete Nac', 'Recebimento',
    // ESTADIA & TIME (7)
    'Days', 'Periodos', 'Armazenagem', 'Dev. CTNR', 'Demurrage', 'T.T', 'Lead',
    // CUSTOS | PAGAMENTOS & STATUS (13)
    'Warehouse', 'Trucking', 'Broker', 'Freight', 'LI', 'Demurrage Cost', 'Cost (BRL)',
    'R$ CIF', 'R$ FOB', 'USD FOB', '% (Cost/CIF)', '% (Cost/FOB)', 'STATUS',
  ];

  const dataRows = processes.map((p) => [
    p.resp, p.ref, p.exporter, p.linha, p.pi, p.poList, p.ac,
    p.agenteCarga, p.ptax, p.freightCost, p.brlFrete, p.blAwb, p.master, p.modal, p.incoterm,
    p.cntr, p.seal, p.c20, p.c40, p.invPck, p.origBl, p.regTrib, p.acSub,
    p.ie, p.broker, p.valorPreAlert, p.preAlert, p.diDraft, p.ptaxPreAlert, p.invoiceValue, p.currency,
    p.miro, p.brlInvoice, p.paid, p.trackingNum, p.docBroker, p.blBroker,
    p.fromPort, p.etd, p.transshipment, p.transPort, p.transEta, p.transEtd, p.eta, p.etaFactory,
    p.berthing, p.terminal, p.presenca, p.numerario, p.valorAdt, p.registro, p.diNum, p.ptaxDi,
    p.impostos, p.afrmm, p.ecotax, p.canal, p.desCi, p.espelho, p.minuta, p.nfStatus, p.nfNum,
    p.transportadora, p.freteNac, p.recebimento,
    p.days, p.periodos, p.armazenagem, p.devCtnr, p.demurrage, p.transitTime, p.leadTime,
    p.warehouse, p.trucking, p.brokerFee, p.freightTotal, p.liFee, p.demurrageTotal, p.totalCostBrl,
    p.brlCif, p.brlFob, p.usdFob, p.pctCostCif, p.pctCostFob, p.status,
  ]);

  const ws = XLSX.utils.aoa_to_sheet([superHeaders, colHeaders, ...dataRows]);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
    { s: { r: 0, c: 7 }, e: { r: 0, c: 22 } },
    { s: { r: 0, c: 23 }, e: { r: 0, c: 36 } },
    { s: { r: 0, c: 37 }, e: { r: 0, c: 44 } },
    { s: { r: 0, c: 45 }, e: { r: 0, c: 64 } },
    { s: { r: 0, c: 65 }, e: { r: 0, c: 71 } },
    { s: { r: 0, c: 72 }, e: { r: 0, c: 84 } },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Processos');
  XLSX.writeFile(wb, 'SHIPMENTS_COMEX_MFX.xlsx');
}

export function buildOrderStatusMatrixAoa(
  matrix: OrderStatusMatrixData,
  qtdAcOverrides: Record<string, number>
): (string | number)[][] {
  const aoa: (string | number)[][] = [];

  // Top 9 metadata header rows (Cols A-G blank, Col H labels, Cols I+ dynamic PO/BL, final col blank/QTD AC)
  const makeMetaRow = (label: string, getter: (c: typeof matrix.columns[0]) => string | number, lastCol = '') => [
    '', '', '', '', '', '', '', label,
    ...matrix.columns.map(getter),
    lastCol,
  ];

  aoa.push(makeMetaRow('N#', (c) => `${c.kind}: ${c.number}`));
  aoa.push(makeMetaRow('PO #', (c) => c.poNumbers));
  aoa.push(makeMetaRow('BL / AWB', (c) => c.blAwb));
  aoa.push(makeMetaRow('NF (DOCNUM)', (c) => c.nfDocnum));
  aoa.push(makeMetaRow('Supplier', (c) => c.supplier));
  aoa.push(makeMetaRow('Payment', (c) => c.payment));
  aoa.push(makeMetaRow('Adv Value', (c) => `${c.currency} ${c.advValue.toFixed(2)}`));
  aoa.push(makeMetaRow('ETD', (c) => c.etd));
  aoa.push(makeMetaRow('ETA', (c) => c.eta));

  // Table header row (Row 9)
  aoa.push([
    'COD. MATERIAL',
    'DESCRIÇÃO MATERIAL - PT',
    'DESCRIÇÃO MATERIAL - ENG',
    'NCM',
    'UM',
    'Estoque',
    'PEP',
    'TIPO',
    ...matrix.columns.map((c) => `${c.kind} ${c.number}`),
    'QTD AC',
  ]);

  for (const section of matrix.sections) {
    let sectionQtdAcSum = 0;
    const sectionColSums = matrix.columns.map(() => 0);

    for (const mat of section.materials) {
      const qtdAc = qtdAcOverrides[mat.rowKey] ?? mat.qtdAcDefault;
      sectionQtdAcSum += qtdAc;
      const rowColQtys = matrix.columns.map((c, idx) => {
        const q = mat.quantities[c.key] || 0;
        sectionColSums[idx] += q;
        return q;
      });
      aoa.push([
        mat.materialCode,
        mat.descPt,
        mat.descEn,
        mat.ncm,
        mat.um,
        mat.estoque,
        mat.elementoPep && mat.elementoPep !== '-' ? mat.elementoPep : section.label,
        mat.acNumber ? `AC ${mat.acNumber}` : '-',
        ...rowColQtys,
        qtdAc,
      ]);
    }

    if (section.materials.length > 0) {
      aoa.push([
        `SUBTOTAL ${section.pepCode}`,
        section.label,
        '',
        '',
        '',
        '',
        section.pepCode,
        'TOTAL PEP',
        ...sectionColSums,
        sectionQtdAcSum,
      ]);
    }
  }

  return aoa;
}

export function exportOrderStatusMatrix(
  matrix: OrderStatusMatrixData,
  qtdAcOverrides: Record<string, number>
): void {
  const aoa = buildOrderStatusMatrixAoa(matrix, qtdAcOverrides);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  const isPendingOnly = Boolean(matrix.pendingOnly);
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    isPendingOnly ? 'Status Pendentes (Sem MIGO)' : 'Status dos Pedidos'
  );
  XLSX.writeFile(
    wb,
    isPendingOnly
      ? '01_Relatorio_de_Status_dos_Pedidos_PENDENTES_MFX.xlsx'
      : '01_Relatorio_de_Status_dos_Pedidos_MFX.xlsx'
  );
}

export function exportCashFlowExcel(entries: CashFlowEntry[]): void {
  const rows = entries.map((e) => ({
    Origem: e.source,
    Referencia: e.reference,
    'Processo MFX': e.processRef,
    'ELEMENTO PEP': e.elementoPep || 'SEM ELEMENTO PEP',
    'Projeto (PEP)': e.pepDisplayLabel || e.elementoPep || 'SEM ELEMENTO PEP',
    Parceiro: e.partner,
    Documento: e.documentNumber,
    Categoria: e.category,
    'Data Emissão': formatDateBr(e.issueDate),
    Vencimento: formatDateBr(e.dueDate),
    'Data Liquidação': formatDateBr(e.clearingDate),
    'Doc Compensação': e.clearingDoc || '-',
    Moeda: e.currency,
    'Valor Original': e.amount,
    'Valor (BRL)': Math.round(e.amountBrl * 100) / 100,
    Status: e.status,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Cash Flow Comex');
  XLSX.writeFile(wb, 'MFX_Comex_Cash_Flow_Report.xlsx');
}

export function exportCashFlowPdf(entries: CashFlowEntry[]): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text('MFX Intelligent Comex — Financial Cash Flow Report', 40, 40);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Generated on ${new Date().toLocaleDateString('pt-BR')} · Total Records: ${entries.length}`, 40, 56);

  const totalPaid = entries.filter((e) => e.status === 'PAGO').reduce((s, e) => s + e.amountBrl, 0);
  const totalUpcoming = entries.filter((e) => e.status !== 'PAGO').reduce((s, e) => s + e.amountBrl, 0);
  doc.text(
    `Settled (Pago): ${formatCurrency(totalPaid, 'BRL')}   |   Upcoming / Open / Projected: ${formatCurrency(totalUpcoming, 'BRL')}`,
    40,
    72
  );

  autoTable(doc, {
    startY: 88,
    head: [['Ref / MFX', 'ELEMENTO PEP', 'Partner', 'Category', 'Document', 'Due Date', 'Original', 'Amount (BRL)', 'Status']],
    body: entries.map((e) => [
      `${e.reference}${e.processRef !== '-' ? ` (${e.processRef})` : ''}`,
      e.pepDisplayLabel || e.elementoPep || 'SEM ELEMENTO PEP',
      e.partner,
      e.category,
      e.documentNumber,
      formatDateBr(e.dueDate),
      formatCurrency(e.amount, e.currency),
      formatCurrency(e.amountBrl, 'BRL'),
      e.status,
    ]),
    styles: { fontSize: 7.5, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  doc.save('MFX_Comex_Cash_Flow_Report.pdf');
}

export function exportSwotPdf(partner: PartnerScorecard, swot: SwotData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.text(`MFX Comex — 360° Partner SWOT Dossier`, 40, 42);
  doc.setFontSize(11);
  doc.text(`${partner.name} (${partner.category})`, 40, 62);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(
    `Processes/POs: ${partner.poOrProcessCount}  |  On-Time: ${partner.onTimeRate}%  |  Avg Delay: ${partner.avgDelayDays}d  |  Volume (BRL): ${formatCurrency(partner.totalValueBrl, 'BRL')}`,
    40,
    78
  );

  const quadrants: Array<[string, string[]]> = [
    ['STRENGTHS (Forças)', swot.strengths],
    ['WEAKNESSES (Fraquezas)', swot.weaknesses],
    ['OPPORTUNITIES (Oportunidades)', swot.opportunities],
    ['THREATS (Ameaças)', swot.threats],
  ];

  autoTable(doc, {
    startY: 96,
    head: [['Quadrant', 'Strategic & Data-Driven Insights']],
    body: quadrants.map(([title, list]) => [title, list.map((b) => `• ${b}`).join('\n')]),
    styles: { fontSize: 9, cellPadding: 8 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: { 0: { cellWidth: 160, fontStyle: 'bold' } },
  });

  doc.save(`MFX_SWOT_${partner.name.replace(/[^a-z0-9]/gi, '_')}.pdf`);
}

export function downloadSampleFupTemplate(): void {
  const ws = XLSX.utils.json_to_sheet(RAW_SEED_RECORDS_FOR_TEMPLATE);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'comex FUP');
  XLSX.writeFile(wb, 'FUP COMEX.xlsx');
}

export function exportPqrWorkbook(materials: MaterialProcurementItem[]): void {
  const rows = materials.map((m) => ({
    'Material Code': m.materialCode,
    'Description (PT)': m.descPt,
    'Description (EN)': m.descEn,
    NCM: m.ncm,
    UM: m.unit,
    'PQR Class': m.pqrClass,
    'ABC Spend Class': m.abcClass,
    'PO Count': m.poCount,
    'Ordered Qty': m.totalOrderedQty,
    'Received Qty (MIGO)': m.totalReceivedQty,
    'Plant 0003 Stock': m.totalStockPlant0003,
    'Pending Qty': m.totalPendingQty,
    'Avg Unit Cost (BRL)': Math.round(m.avgUnitPriceBrl * 100) / 100,
    'Total Spend (BRL)': Math.round(m.totalSpendBrl * 100) / 100,
    'Spend Share (%)': m.spendSharePct,
    Suppliers: m.suppliers.join(', '),
    'PO Numbers': m.poNumbers.join(', '),
    'MFX Processes': m.processRefs.join(', ') || '-',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PQR Control');
  XLSX.writeFile(wb, 'MFX_PQR_Control_Report.xlsx');
}

export function exportKraljicWorkbook(materials: MaterialProcurementItem[]): void {
  const rows = materials.map((m) => ({
    'Material Code': m.materialCode,
    'Description (PT)': m.descPt,
    NCM: m.ncm,
    'Kraljic Quadrant': m.kraljicQuadrant,
    'Computed Quadrant': m.computedQuadrant,
    'Profit Impact Score (0-100)': m.profitImpactScore,
    'Supply Risk Score (0-100)': m.supplyRiskScore,
    'Risk Drivers': m.riskDrivers.join(' | ') || 'Low operational friction',
    'Total Spend (BRL)': Math.round(m.totalSpendBrl * 100) / 100,
    'Spend Share (%)': m.spendSharePct,
    'Avg Unit Cost (BRL)': Math.round(m.avgUnitPriceBrl * 100) / 100,
    'Ordered Qty': m.totalOrderedQty,
    'Used / Stock Qty': m.effectiveUsageQty,
    'Suppliers Count': m.suppliers.length,
    Suppliers: m.suppliers.join(', '),
    'Recommended Strategy': m.recommendedStrategy,
    'Procurement Notes': m.overrideNote || '-',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kraljic Matrix');
  XLSX.writeFile(wb, 'MFX_Kraljic_Matrix_Report.xlsx');
}

export function exportSimilarItemsWorkbook(groups: SimilarMaterialGroup[]): void {
  const rows = groups.flatMap((g, groupIdx) =>
    g.materials.map((m) => ({
      'Cluster #': groupIdx + 1,
      'Cluster ID': g.groupId,
      'Similarity (%)': g.maxSimilarity,
      'Match Tier': g.tier,
      'Audit Status': g.auditStatus,
      'Primary Code': g.primaryMaterialCode,
      'Material Code': m.materialCode,
      'Description (PT)': m.descPt,
      'Description (EN)': m.descEn,
      NCM: m.ncm,
      Unit: m.unit,
      'PO Count': m.poCount,
      'Bought Qty': m.totalOrderedQty,
      'Used / Stock Qty': m.effectiveUsageQty,
      'Plant 0003 Stock': m.totalStockPlant0003,
      'Avg Unit Cost (BRL)': Math.round(m.avgUnitPriceBrl * 100) / 100,
      'Cluster Price Spread (%)': g.unitPriceSpreadPct,
      'Total Spend (BRL)': Math.round(m.totalSpendBrl * 100) / 100,
      Suppliers: m.suppliers.join(', '),
      'PO Numbers': m.poNumbers.join(', '),
      'Match Reasons': g.matchReasons.join(' | '),
      'Spec Differences': g.specDifferences.join(' | ') || '-',
      'Audit Note': g.auditNote || '-',
    }))
  );
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Similar Items Audit');
  XLSX.writeFile(wb, 'MFX_Similar_Items_Audit.xlsx');
}

export function exportNumerarioWorkbook(analysis: NumerarioAnalysisResult): void {
  const rows = analysis.rows.map((r) => ({
    'Process / Ref': r.id,
    Type: r.kind === 'SHIPMENT' ? 'MFX Shipment' : 'Open PO Forecast',
    'PO Numbers': r.poList,
    'DI #': r.diNum,
    'Data DI': r.dataDi,
    Supplier: r.supplier,
    'Project / PEP': r.pepProject,
    NCMs: r.ncms,
    'Ato Concessório': r.acNumber,
    'Tax Regime': r.taxRegime,
    'Calculation Basis': r.sourceType,
    Modal: r.modal,
    Incoterm: r.incoterm,
    'FOB Orig': r.fobOrig,
    Currency: r.currency,
    PTAX: r.ptax,
    'Valor Aduaneiro (BRL)': r.valorAduaneiroBrl,
    'II (BRL)': r.iiBrl,
    'IPI (BRL)': r.ipiBrl,
    'PIS (BRL)': r.pisBrl,
    'COFINS (BRL)': r.cofinsBrl,
    'ICMS (BRL)': r.icmsBrl,
    'Siscomex (BRL)': r.siscomexBrl,
    'AFRMM (BRL)': r.afrmmBrl,
    'Total Taxes (BRL)': r.totalTaxesBrl,
    'Armazenagem (BRL)': r.armazenagemBrl,
    'Capatazia (BRL)': r.capataziaBrl,
    'Broker Fee (BRL)': r.brokerFeeBrl,
    'LI Fee (BRL)': r.liFeeBrl,
    'Frete Nacional (BRL)': r.freteNacionalBrl,
    'Demurrage (BRL)': r.demurrageBrl,
    'Total Port & Clearance (BRL)': r.totalClearanceExpensesBrl,
    'Total Numerário (BRL)': r.totalNumerarioBrl,
    'Valor Adiantado (BRL)': r.valorAdiantadoBrl,
    'Saldo Financeiro (BRL)': r.saldoFinanceiroBrl,
    'Drawback Savings / Exposure (BRL)': r.potentialDrawbackSavingsBrl,
    'Data Sol. Numerário': r.numerarioRequestDate,
    'Finance Status': r.financeStatus,
    'Finance Note': r.financeNote || '-',
  }));

  rows.push({
    'Process / Ref': 'TOTAL',
    Type: 'SUMMARY',
    'PO Numbers': `${analysis.counts.totalRows} items`,
    'DI #': '-',
    'Data DI': '-',
    Supplier: '-',
    'Project / PEP': '-',
    NCMs: '-',
    'Ato Concessório': '-',
    'Tax Regime': 'DRAWBACK_SUSP',
    'Calculation Basis': 'SAP_DI',
    Modal: '-',
    Incoterm: '-',
    'FOB Orig': 0,
    Currency: 'BRL',
    PTAX: 0,
    'Valor Aduaneiro (BRL)': analysis.totals.valorAduaneiroBrl,
    'II (BRL)': analysis.totals.iiBrl,
    'IPI (BRL)': analysis.totals.ipiBrl,
    'PIS (BRL)': analysis.totals.pisBrl,
    'COFINS (BRL)': analysis.totals.cofinsBrl,
    'ICMS (BRL)': analysis.totals.icmsBrl,
    'Siscomex (BRL)': analysis.totals.siscomexBrl,
    'AFRMM (BRL)': analysis.totals.afrmmBrl,
    'Total Taxes (BRL)': analysis.totals.totalTaxesBrl,
    'Armazenagem (BRL)': 0,
    'Capatazia (BRL)': 0,
    'Broker Fee (BRL)': 0,
    'LI Fee (BRL)': 0,
    'Frete Nacional (BRL)': 0,
    'Demurrage (BRL)': 0,
    'Total Port & Clearance (BRL)': analysis.totals.totalClearanceExpensesBrl,
    'Total Numerário (BRL)': analysis.totals.totalNumerarioBrl,
    'Valor Adiantado (BRL)': analysis.totals.valorAdiantadoBrl,
    'Saldo Financeiro (BRL)': analysis.totals.saldoFinanceiroBrl,
    'Drawback Savings / Exposure (BRL)':
      analysis.totals.drawbackSavedBrl + analysis.totals.potentialSavingsIfAcLinkedBrl,
    'Data Sol. Numerário': '-',
    'Finance Status': 'APPROVED',
    'Finance Note': '-',
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Numerario Costs');
  XLSX.writeFile(wb, 'MFX_Numerario_Costs_Finance.xlsx');
}

export function exportNumerarioPdf(analysis: NumerarioAnalysisResult): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text('MFX Intelligent Comex — Numerário & Customs Declaration Cost Forecast', 40, 38);
  doc.setFontSize(9);
  doc.setTextColor(95);
  doc.text(
    `Generated on ${new Date().toLocaleDateString('pt-BR')}  ·  Items: ${analysis.counts.totalRows}  |  Total Expected Numerário: ${formatCurrency(analysis.totals.totalNumerarioBrl, 'BRL')}  |  Saldo a Complementar: ${formatCurrency(analysis.totals.saldoFinanceiroBrl, 'BRL')}`,
    40,
    54
  );

  autoTable(doc, {
    startY: 70,
    head: [
      [
        'Process / PO',
        'Regime / Basis',
        'VA (BRL)',
        'II',
        'IPI',
        'PIS',
        'COFINS',
        'ICMS',
        'Siscomex/AFRMM',
        'Port/Broker',
        'Total Numerário',
        'Adiantado',
        'Saldo',
      ],
    ],
    body: [
      ...analysis.rows.map((r) => [
        `${r.id}\nPO ${r.poList}`,
        `${r.taxRegime === 'DRAWBACK_SUSP' ? 'DBK Susp.' : r.taxRegime === 'AGUARDANDO_AC' ? 'Aguard. AC' : 'Rec. Int.'}\n(${r.sourceType === 'SAP_DI' ? 'SAP DI' : r.sourceType === 'DRAWBACK_SUSPENDED' ? 'AC SAP' : r.sourceType === 'SIMULATED' ? 'Sim.' : 'Pre-DI'})`,
        formatCurrency(r.valorAduaneiroBrl, 'BRL'),
        formatCurrency(r.iiBrl, 'BRL'),
        formatCurrency(r.ipiBrl, 'BRL'),
        formatCurrency(r.pisBrl, 'BRL'),
        formatCurrency(r.cofinsBrl, 'BRL'),
        formatCurrency(r.icmsBrl, 'BRL'),
        formatCurrency(r.siscomexBrl + r.afrmmBrl, 'BRL'),
        formatCurrency(r.totalClearanceExpensesBrl, 'BRL'),
        formatCurrency(r.totalNumerarioBrl, 'BRL'),
        formatCurrency(r.valorAdiantadoBrl, 'BRL'),
        formatCurrency(r.saldoFinanceiroBrl, 'BRL'),
      ]),
      [
        'TOTAL',
        `${analysis.counts.totalRows} lines`,
        formatCurrency(analysis.totals.valorAduaneiroBrl, 'BRL'),
        formatCurrency(analysis.totals.iiBrl, 'BRL'),
        formatCurrency(analysis.totals.ipiBrl, 'BRL'),
        formatCurrency(analysis.totals.pisBrl, 'BRL'),
        formatCurrency(analysis.totals.cofinsBrl, 'BRL'),
        formatCurrency(analysis.totals.icmsBrl, 'BRL'),
        formatCurrency(analysis.totals.siscomexBrl + analysis.totals.afrmmBrl, 'BRL'),
        formatCurrency(analysis.totals.totalClearanceExpensesBrl, 'BRL'),
        formatCurrency(analysis.totals.totalNumerarioBrl, 'BRL'),
        formatCurrency(analysis.totals.valorAdiantadoBrl, 'BRL'),
        formatCurrency(analysis.totals.saldoFinanceiroBrl, 'BRL'),
      ],
    ],
    styles: { fontSize: 7, cellPadding: 3.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  doc.save('MFX_Numerario_Costs_Finance.pdf');
}

export function exportWorthinessWorkbook(analysis: ShipmentWorthinessAnalysisResult): void {
  const shipmentRows = analysis.rows.map((r) => ({
    'Process / Ref': r.ref,
    'PO Numbers': r.poList,
    Exporter: r.exporter,
    'Project / PEP': r.pepProject,
    Modal: r.modal,
    Incoterm: r.incoterm,
    Status: r.status,
    Channel: r.canal,
    'Worthiness Verdict':
      r.worthinessVerdict === 'NOT_WORTH_IT'
        ? 'Cost Overrun (Review/Avoid)'
        : r.worthinessVerdict === 'REVIEW'
          ? 'Borderline / Review'
          : 'Worth It / Efficient',
    'Air Modal Verdict': r.airEvaluation.isAir ? r.airEvaluation.headline : r.modal,
    'Order FOB (BRL)': r.fobBrl,
    'Intl Freight (BRL)': r.intlFreightBrl,
    'Freight % of FOB': r.freightPctOverFob,
    'Storage & Capatazia (BRL)': Math.round((r.storageBrl + r.capataziaBrl) * 100) / 100,
    'Storage Days': r.daysInPort,
    'Storage Periods': r.periodos,
    'Demurrage (BRL)': r.demurrageBrl,
    'Customs Taxes SAP (BRL)': r.customsTaxesBrl,
    'Total Logistics & Port (BRL)': r.totalLogisticsCostBrl,
    'Logistics % of FOB': r.logisticsPctOverFob,
    'Total Extra Cost (BRL)': r.totalExtraCostBrl,
    'Extra Cost % of FOB': r.totalExtraPctOverFob,
    'Total Landed Cost (BRL)': r.totalLandedBrl,
    'Landed Multiplier (x)': r.landedMultiplier,
    'Observed Excess Storage/Demurrage (BRL)': r.observedAvoidableWasteBrl,
    'Key Verdict Reasons': r.worthinessReasons.join(' | '),
    'SKU Trouble Signals': r.itemTroubleSummary.troubleSignals.join(' | ') || '-',
    'Director Cost-Avoidance Actions':
      r.recommendations.map((a) => `${a.title} (${a.detail})`).join(' || ') || '-',
  }));

  const troubleRows = analysis.materialTroubles.map((m) => ({
    'Material Code': m.materialCode,
    'Description (PT)': m.descPt,
    'Description (EN)': m.descEn,
    NCM: m.ncm,
    'Primary Supplier': m.primarySupplier,
    'Severity': m.severity,
    'Total POs': m.orderCount,
    'Late POs': m.lateOrderCount,
    'Late Rate (%)': m.delayedRatePct,
    'Max Delay (Days)': m.maxDelayDays,
    'Air Shipments': m.airShipmentCount,
    'Sea Shipments': m.seaShipmentCount,
    'Missing AC Lines': m.missingAcCount,
    'Plant 0003 Stock': m.stockPlant0003,
    'Total Spend (BRL)': m.totalSpendBrl,
    'Storage & Demurrage (BRL)': m.totalStorageAndDemurrageBrl,
    'Trouble Signals': m.troubleSignals.join(' | ') || 'On Track',
    'Recommended Fix for Future Orders': m.recommendedFutureFix,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(shipmentRows), 'Shipment ROI Audit');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(troubleRows), 'Recurring SKU Troubles');
  XLSX.writeFile(wb, 'MFX_Shipment_Worthiness_Director_Audit.xlsx');
}

export function exportWorthinessPdf(analysis: ShipmentWorthinessAnalysisResult): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text('MFX Intelligent Comex — Director Shipment ROI & Cost-Benefit Audit', 40, 38);
  doc.setFontSize(9);
  doc.setTextColor(95);
  doc.text(
    `Generated ${new Date().toLocaleDateString('pt-BR')}  ·  Shipments: ${analysis.summary.totalShipments}  |  Order FOB: ${formatCurrency(analysis.summary.totalFobBrl, 'BRL')}  |  Total Extra Cost: ${formatCurrency(analysis.summary.totalExtraCostBrl, 'BRL')} (${analysis.summary.weightedExtraPctOverFob}%)  |  Overruns: ${analysis.summary.notWorthItCount}`,
    40,
    54
  );

  autoTable(doc, {
    startY: 70,
    head: [
      [
        'Ref / PO',
        'Modal / Air Audit',
        'Order FOB',
        'Logistics',
        'Taxes (SAP)',
        'Extra / FOB %',
        'Verdict',
        'Key Reasons & Prevention',
      ],
    ],
    body: analysis.rows.map((r) => [
      `${r.ref}\n${r.exporter}`,
      `${r.modal}\n${r.airEvaluation.isAir ? r.airEvaluation.headline : `${r.daysInPort}d (${r.periodos}p)`}`,
      formatCurrency(r.fobBrl, 'BRL'),
      formatCurrency(r.totalLogisticsCostBrl, 'BRL'),
      formatCurrency(r.customsTaxesBrl, 'BRL'),
      `+${r.totalExtraPctOverFob}%\n(Log ${r.logisticsPctOverFob}%)`,
      r.worthinessVerdict === 'NOT_WORTH_IT'
        ? 'NOT WORTH IT'
        : r.worthinessVerdict === 'REVIEW'
          ? 'REVIEW'
          : 'WORTH IT',
      `${r.worthinessReasons.join('; ')}${r.recommendations[0] ? `\nFix: ${r.recommendations[0].title}` : ''}`,
    ]),
    styles: { fontSize: 7, cellPadding: 3.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  doc.save('MFX_Shipment_Worthiness_Director_Audit.pdf');
}

export function exportDrawbackBrokerPackage(
  analytics: DrawbackAnalyticsResult
): void {
  const readyItems = analytics.allItems.filter(
    (i) =>
      i.engineeringStatus === 'FROZEN_BOM' ||
      i.engineeringStatus === 'REPORT_READY' ||
      i.engineeringStatus === 'APPROVED_IN_AC'
  );

  const itemsRows = readyItems.map((item) => ({
    'Ato Concessório':
      item.acNumber === '__MISSING__' ? 'SEM AC (VINCULAR)' : item.acNumber,
    'Cód. Material SAP': item.materialCode,
    'Descrição SAP (PT)': item.descPt,
    'Descrição Padronizada Siscomex (Laudo)': item.standardizedSiscomexDesc,
    NCM: item.ncm,
    UM: item.um,
    'Status Gate Engenharia': item.engineeringStatus,
    '% Perda Técnica Laudo': item.technicalLossPct,
    '% Margem Segurança AC': item.safetyBufferPct,
    'Qtd. Autorizada AC': item.qtdAuthorized,
    'Qtd. Nacionalizada (DI/Duimp)': item.qtdNationalized,
    'Qtd. Em Trânsito': item.qtdInTransit,
    'Qtd. PO Aberta': item.qtdOpenPo,
    'Saldo Real Disponível': item.realAvailableBalance,
    'Status Cobertura': item.coverageStatus,
    'Valor Estimado (USD)': item.valueUsd,
    'Valor Estimado (BRL)': item.valueBrl,
    'Projetos PEP': item.pepList.join(' / '),
    'Pedidos (POs)': item.poList.join(', '),
    'Processos MFX': item.processRefs.join(', '),
  }));

  const acRows = analytics.acSummaries.map((ac) => ({
    'Ato Concessório': ac.acNumber,
    Modalidade: ac.modality,
    Vencimento: formatDateBr(ac.expirationDate),
    'Dias p/ Vencimento': ac.daysToExpiration,
    'Importação Prevista (USD)': ac.importPlannedUsd,
    'Importação Consumida (USD)': ac.importConsumedUsd,
    '% Consumo Importação': ac.importConsumptionPct,
    'Compromisso Exportação (USD)': ac.exportCommitmentUsd,
    'Exportação Comprovada DUE (USD)': ac.exportRealizedUsd,
    '% Comprovação DUE': ac.dueCompletionPct,
    'Próxima Janela Aditivo': formatDateBr(ac.nextAmendmentWindowDate),
    'Projetos PEP Vinculados': ac.linkedPeps.join(' / '),
    Observações: ac.notes,
  }));

  const wb = XLSX.utils.book_new();
  const wsItems = XLSX.utils.json_to_sheet(
    itemsRows.length > 0
      ? itemsRows
      : [{ Aviso: 'Nenhum item com BOM Congelada / Laudo Pronto.' }]
  );
  const wsAcs = XLSX.utils.json_to_sheet(acRows);
  XLSX.utils.book_append_sheet(wb, wsItems, 'Pacote Despachante (Laudos)');
  XLSX.utils.book_append_sheet(wb, wsAcs, 'Resumo Atos Concessorios');
  XLSX.writeFile(wb, 'MFX_Pacote_Drawback_Despachante.xlsx');
}

export function buildFinancialDepartmentWorkbookSheets(
  report: FinancialCashFlowReportResult,
  processes: ShipmentProcessRow[]
): {
  resumoMensalRows: Array<Record<string, string | number>>;
  posAbertosEmbarcadosRows: Array<Record<string, string | number>>;
  custosEmbarquesRows: Array<Record<string, string | number>>;
} {
  // Tab 1: Resumo_Mensal_Fornecedor (Supplier × Month Pivot Matrix with totals per month and per supplier)
  const resumoMensalRows: Array<Record<string, string | number>> = report.pivotRows.map((row) => {
    const rec: Record<string, string | number> = {
      'Fornecedor (NOME_FORNECEDOR)': row.supplierName,
      'Cód. SAP (LIFNR)': row.supplierCode || '-',
    };
    for (const col of report.pivotColumns) {
      rec[`${col.label} (BRL)`] = Math.round((row.monthCellsBrl[col.key] || 0) * 100) / 100;
    }
    rec['Total Pendente (BRL)'] = Math.round(row.totalPendingBrl * 100) / 100;
    rec['Moedas Originais'] = Object.entries(row.totalByCurrency)
      .map(([curr, val]) => `${curr} ${val.toFixed(2)}`)
      .join(' | ');
    return rec;
  });

  // Append Grand Total row to Tab 1
  const totalRow: Record<string, string | number> = {
    'Fornecedor (NOME_FORNECEDOR)': 'TOTAL MENSAL (BRL)',
    'Cód. SAP (LIFNR)': `${report.pivotRows.length} fornecedores`,
  };
  for (const col of report.pivotColumns) {
    totalRow[`${col.label} (BRL)`] =
      Math.round((report.pivotTotalsBrl[col.key] || 0) * 100) / 100;
  }
  totalRow['Total Pendente (BRL)'] = Math.round(report.grandTotalPendingBrl * 100) / 100;
  totalRow['Moedas Originais'] = Object.entries(report.grandTotalByCurrency)
    .map(([curr, val]) => `${curr} ${val.toFixed(2)}`)
    .join(' | ');
  resumoMensalRows.push(totalRow);

  // Tab 2: POs_Abertos_e_Embarcados (Detailed line-by-line schedule)
  const posAbertosEmbarcadosRows: Array<Record<string, string | number>> = report.ledger.map(
    (line) => ({
      'Tipo':
        line.bucket === 'FI_OPEN_MIRO'
          ? 'Fatura FI'
          : line.bucket === 'SHIPPED_IN_PROCESS'
            ? 'Embarcado MFX'
            : 'PO Aberto',
      'Fornecedor (NOME_FORNECEDOR)': line.supplierName,
      'Cód. Fornecedor (LIFNR)': line.supplierCode || '-',
      'PO': line.poNumber,
      'Item': line.itemNumber,
      'Ref MFX': line.processRef,
      'Doc. MIRO / FI':
        line.miroDoc !== '-' || line.fiDoc !== '-'
          ? `MIRO ${line.miroDoc} / FI ${line.fiDoc}`
          : '-',
      'Elemento PEP': line.elementoPep || 'SEM ELEMENTO PEP',
      'Projeto (PEP)': line.pepDisplayLabel || line.elementoPep || 'SEM ELEMENTO PEP',
      'Material': `${line.materialCode} — ${line.materialDesc}`,
      'Qtd. Pendente': line.pendingQty,
      'UM': line.unit,
      'Moeda': line.currency,
      'Valor Original': Math.round(line.originalAmount * 100) / 100,
      'Impostos & Logística (BRL)': Math.round(line.customsLogisticsBrl * 100) / 100,
      'Valor BRL Estimado': Math.round(line.estimatedBrl * 100) / 100,
      'Taxa Ptax Aplicada': line.fxRateUsed,
      'Cond. Pagto (ZTERM)': line.zterm || '-',
      'Data Prevista / Vencimento': formatDateBr(line.dueDateIso),
      'Mês de Pagamento (YYYY-MM)': line.paymentMonthKey,
      'Mês Alocação Caixa': line.paymentMonthLabel,
      'Status': line.status,
    })
  );

  // Tab 3: Custos_Embarques (Landed cost breakdown per MFX shipment)
  const custosEmbarquesRows: Array<Record<string, string | number>> = processes.map((p) => {
    const services = p.brokerFee + p.trucking + p.liFee + p.demurrageTotal + p.afrmm;
    const landed = p.brlFob + p.totalCostBrl + p.impostos;
    return {
      'Ref MFX': p.ref,
      'Fornecedor (NOME_FORNECEDOR)': p.exporter,
      'POs Vinculados': p.poList,
      'Elemento PEP': p.linha,
      'Ato Concessório (AC)': p.ac,
      'Modal': p.modal,
      'Incoterm': p.incoterm,
      'Moeda': p.currency,
      'FOB Original': Math.round(p.invoiceValue * 100) / 100,
      'Ptax': p.ptax,
      'FOB (BRL)': Math.round(p.brlFob * 100) / 100,
      'CIF (BRL)': Math.round(p.brlCif * 100) / 100,
      'Frete Internacional (BRL)': Math.round(p.freightTotal * 100) / 100,
      'Armazenagem (BRL)': Math.round(p.warehouse * 100) / 100,
      'AFRMM (BRL)': Math.round(p.afrmm * 100) / 100,
      'Despachante (BRL)': Math.round(p.brokerFee * 100) / 100,
      'Frete Rodoviário (BRL)': Math.round(p.trucking * 100) / 100,
      'Demurrage (BRL)': Math.round(p.demurrageTotal * 100) / 100,
      'Serviços & Taxas Portuárias (BRL)': Math.round(services * 100) / 100,
      'Impostos SAP DI (BRL)': Math.round(p.impostos * 100) / 100,
      'Custo Logístico Total (BRL)': Math.round(p.totalCostBrl * 100) / 100,
      'Custo Total Nacionalizado / Landed (BRL)': Math.round(landed * 100) / 100,
      '% Custo / CIF': p.pctCostCif,
      '% Custo / FOB': p.pctCostFob,
      'Status Operacional': p.status,
    };
  });

  return {
    resumoMensalRows,
    posAbertosEmbarcadosRows,
    custosEmbarquesRows,
  };
}

export function exportFinancialDepartmentWorkbook(
  report: FinancialCashFlowReportResult,
  processes: ShipmentProcessRow[]
): void {
  const {
    resumoMensalRows,
    posAbertosEmbarcadosRows,
    custosEmbarquesRows,
  } = buildFinancialDepartmentWorkbookSheets(report, processes);

  const wb = XLSX.utils.book_new();
  const wsTab1 = XLSX.utils.json_to_sheet(
    resumoMensalRows.length > 0
      ? resumoMensalRows
      : [{ Aviso: 'Nenhum compromisso financeiro pendente.' }]
  );
  const wsTab2 = XLSX.utils.json_to_sheet(
    posAbertosEmbarcadosRows.length > 0
      ? posAbertosEmbarcadosRows
      : [{ Aviso: 'Nenhum PO aberto ou embarque pendente.' }]
  );
  const wsTab3 = XLSX.utils.json_to_sheet(
    custosEmbarquesRows.length > 0
      ? custosEmbarquesRows
      : [{ Aviso: 'Nenhum embarque MFX registrado.' }]
  );

  XLSX.utils.book_append_sheet(wb, wsTab1, 'Resumo_Mensal_Fornecedor');
  XLSX.utils.book_append_sheet(wb, wsTab2, 'POs_Abertos_e_Embarcados');
  XLSX.utils.book_append_sheet(wb, wsTab3, 'Custos_Embarques');

  XLSX.writeFile(wb, 'MFX_Relatorio_Financeiro_Fluxo_Caixa_Comex.xlsx');
}

export function buildWeeklyDeliveryScheduleSheets(
  schedule: WeeklyDeliveryScheduleResult
): {
  weekCardsRows: Array<Record<string, unknown>>;
  warehouseItemsRows: Array<Record<string, unknown>>;
  overdueBacklogRows: Array<Record<string, unknown>>;
} {
  const dayByIso = new Map(schedule.days.map((d) => [d.dateIso, d]));

  const weekCardsRows = schedule.weekCards.map((c) => {
    const dayCol = dayByIso.get(c.deliveryDate);
    return {
      'Semana': schedule.weekRangeLabel,
      'Dia da Semana': dayCol ? `${dayCol.dayShortLabel} (${dayCol.dayMonthBr})` : '-',
      'Data Programada': formatDateBr(c.deliveryDate),
      'Base / Fonte da Data': c.dateSourceLabel,
      'Tipo': c.groupType === 'MFX' ? 'Embarque MFX' : 'PO Aberto',
      'Referência Principal': c.primaryRef,
      'Processo MFX': c.processRef || '-',
      'Pedidos (POs)': c.poList.join(', '),
      'Fornecedor (NOME_FORNECEDOR)': c.supplierName,
      'Elemento PEP': c.elementoPep,
      'Projeto (PEP)': c.pepDisplayLabel,
      'NCM Principal': c.primaryNcm,
      'Qtd Programada': c.formattedQtySummary,
      'Material Principal': c.primaryMaterialDesc,
      'Qtd Itens': c.totalItemsCount,
      'Etapa (1 a 4)': c.progressStageLabel,
      'Classificação': c.toneLabel,
      'Ato Concessório (AC)': c.atoConcessorio || 'SEM AC',
      'BL / AWB': c.blAwb,
      'DI': c.diNumber,
      'Canal': c.canal || '-',
      'Terminal': c.terminal,
      'Despachante': c.broker,
      'Transportadora': c.transportadora,
    };
  });

  const warehouseItemsRows: Array<Record<string, unknown>> = [];
  for (const c of schedule.weekCards) {
    const dayCol = dayByIso.get(c.deliveryDate);
    for (const li of c.lineItems) {
      warehouseItemsRows.push({
        'Planta Destino': 'Planta 0003 (Recebimento MFX)',
        'Dia / Data': dayCol
          ? `${dayCol.dayShortLabel} ${formatDateBr(c.deliveryDate)}`
          : formatDateBr(c.deliveryDate),
        'Ref MFX / PO': c.primaryRef,
        'PO (PEDIDO)': li.poNumber,
        'Item PO': li.itemNumber,
        'Fornecedor': c.supplierName,
        'Elemento PEP': li.elementoPep,
        'Projeto (PEP)': li.pepDisplayLabel,
        'Código Material': li.materialCode,
        'Descrição Material': li.materialDesc,
        'NCM': li.ncm,
        'Qtd Efetiva (DI / PO)': li.effectiveShipmentQty ?? li.openOrIncomingQty,
        'Origem Qtd': li.qtySource ?? (li.diDeclaredQty && li.diDeclaredQty > 0 ? 'DI' : 'PO'),
        'Qtd DI Declarada': li.diDeclaredQty ?? 0,
        'Qtd Pedida (PO)': li.orderedQty,
        'Qtd Já Recebida': li.receivedQty,
        'Qtd A Receber': li.openOrIncomingQty,
        'Unidade': li.unit,
        'Status MIGO': li.statusMigo,
        'Ato Concessório': li.atoConcessorio || c.atoConcessorio || 'SEM AC',
        'Terminal': c.terminal,
        'Despachante': c.broker,
        'Etapa': c.progressStageLabel,
      });
    }
  }

  const overdueBacklogRows = schedule.overdueBacklogCards.map((c) => ({
    'Data Prevista Original': formatDateBr(c.deliveryDate),
    'Fonte da Data': c.dateSourceLabel,
    'Ref MFX / PO': c.primaryRef,
    'Processo MFX': c.processRef || '-',
    'Pedidos (POs)': c.poList.join(', '),
    'Fornecedor (NOME_FORNECEDOR)': c.supplierName,
    'Elemento PEP': c.elementoPep,
    'Projeto (PEP)': c.pepDisplayLabel,
    'NCM': c.primaryNcm,
    'Qtd Pendente': c.formattedQtySummary,
    'Material Principal': c.primaryMaterialDesc,
    'Dias Atraso SAP': c.maxDelayDays,
    'Etapa Atual': c.progressStageLabel,
    'Terminal': c.terminal,
    'Despachante': c.broker,
  }));

  return {
    weekCardsRows,
    warehouseItemsRows,
    overdueBacklogRows,
  };
}

export function exportWeeklyDeliveryScheduleWorkbook(
  schedule: WeeklyDeliveryScheduleResult
): void {
  const { weekCardsRows, warehouseItemsRows, overdueBacklogRows } =
    buildWeeklyDeliveryScheduleSheets(schedule);

  const wb = XLSX.utils.book_new();
  const wsWeek = XLSX.utils.json_to_sheet(
    weekCardsRows.length > 0
      ? weekCardsRows
      : [{ Aviso: `Nenhuma entrega programada para a semana ${schedule.weekRangeLabel}.` }]
  );
  const wsItems = XLSX.utils.json_to_sheet(
    warehouseItemsRows.length > 0
      ? warehouseItemsRows
      : [{ Aviso: `Nenhum item de recebimento Planta 0003 na semana ${schedule.weekRangeLabel}.` }]
  );
  const wsBacklog = XLSX.utils.json_to_sheet(
    overdueBacklogRows.length > 0
      ? overdueBacklogRows
      : [{ Aviso: 'Nenhum pedido atrasado aguardando reagendamento.' }]
  );

  XLSX.utils.book_append_sheet(wb, wsWeek, 'Cronograma_Semanal');
  XLSX.utils.book_append_sheet(wb, wsItems, 'Recebimento_Planta_0003');
  XLSX.utils.book_append_sheet(wb, wsBacklog, 'Backlog_Reagendamento');

  XLSX.writeFile(
    wb,
    `MFX_Programacao_Semanal_Entregas_${schedule.weekStartIso}.xlsx`
  );
}

export function exportWeeklyDeliverySchedulePdf(
  schedule: WeeklyDeliveryScheduleResult
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const dayByIso = new Map(schedule.days.map((d) => [d.dateIso, d]));

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `MFX DO BRASIL - PROGRAMAÇÃO SEMANAL DE ENTREGAS (PLANTA 0003)`,
    40,
    36
  );

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Semana: ${schedule.weekRangeLabel}  |  Entregas na Semana: ${schedule.kpis.totalDeliveriesThisWeek}  |  Qtd Total: ${schedule.kpis.totalIncomingQtyThisWeekFormatted}  |  Embarques MFX: ${schedule.kpis.inTransitMfxThisWeek}  |  Backlog Atrasados: ${schedule.kpis.overdueBacklogCount}`,
    40,
    54
  );

  const tableBody =
    schedule.weekCards.length > 0
      ? schedule.weekCards.map((c) => {
          const dayCol = dayByIso.get(c.deliveryDate);
          return [
            dayCol ? `${dayCol.dayShortLabel} ${dayCol.dayMonthBr}` : formatDateBr(c.deliveryDate),
            c.primaryRef,
            c.supplierName,
            c.poList.join(', '),
            c.pepDisplayLabel,
            c.primaryNcm,
            c.formattedQtySummary,
            c.primaryMaterialDesc.slice(0, 42),
            c.terminal,
            c.progressStageLabel,
          ];
        })
      : [
          [
            '-',
            '-',
            `Sem entregas agendadas na semana ${schedule.weekRangeLabel}`,
            '-',
            '-',
            '-',
            '-',
            '-',
            '-',
            '-',
          ],
        ];

  autoTable(doc, {
    startY: 68,
    head: [
      [
        'Dia/Data',
        'Ref MFX / PO',
        'Fornecedor',
        'PO(s)',
        'Projeto (ELEMENTO PEP)',
        'NCM',
        'Quantidade',
        'Material Principal',
        'Terminal',
        'Etapa / Status (1-4)',
      ],
    ],
    body: tableBody,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [8, 145, 178], textColor: 255, fontStyle: 'bold' },
  });

  doc.save(`MFX_Programacao_Semanal_Planta0003_${schedule.weekStartIso}.pdf`);
}

export function buildImportTaxesWorkbookSheets(
  report: EstimatedImportTaxesReportResult
): {
  cronogramaMensalRows: Array<Record<string, unknown>>;
  detalhamentoRows: Array<Record<string, unknown>>;
} {
  const cronogramaMensalRows = report.monthlySchedule.map((m) => ({
    'Mês Desembolso (MMM/YYYY)': m.monthLabel,
    'Competência (YYYY-MM)': m.monthKey,
    'Qtd Processos / POs': m.processOrPoCount,
    'Qtd Itens': m.itemCount,
    'Valor Aduaneiro Base (BRL)': m.valorAduaneiroBrl,
    'II (BRL)': m.iiBrl,
    'IPI (BRL)': m.ipiBrl,
    'PIS (BRL)': m.pisBrl,
    'COFINS (BRL)': m.cofinsBrl,
    'ICMS (BRL)': m.icmsBrl,
    'AFRMM (BRL)': m.afrmmBrl,
    'Taxa Siscomex (BRL)': m.siscomexBrl,
    'Total Numerário Impostos (BRL)': m.totalTaxesBrl,
    'Realizado DI (BRL)': m.realizadoBrl,
    'Estimado / Previsão (BRL)': m.estimadoBrl,
    'Economia Drawback Suspenso (BRL)': m.drawbackSavingsBrl,
  }));

  const detalhamentoRows = report.lines.map((l) => ({
    'Status Imposto': l.taxStatusLabel,
    'Mês de Vencimento / Desembolso': l.disbursementMonthLabel,
    'Data Prevista Desembolso': formatDateBr(l.disbursementDateIso),
    'Base da Data': l.disbursementDateSource,
    'Ref MFX': l.processRef,
    'PO (PEDIDO)': l.poNumber,
    'Item PO': l.itemNumber,
    'DI': l.diNumber,
    'Fornecedor (NOME_FORNECEDOR)': l.supplierName,
    'Cód. Fornecedor': l.supplierCode || '-',
    'ELEMENTO PEP': l.elementoPep,
    'Projeto (PEP)': l.pepDisplayLabel,
    'NCM (FUP_NCMS)': l.ncm,
    'Material': l.materialCode,
    'Descrição Material': l.materialDesc,
    'Modal': l.modalLabel,
    'Regime Tributário': l.taxRegimeLabel,
    'Ato Concessório (AC)': l.atoConcessorio,
    'Qtd Efetiva (DI / PO)': l.effectiveShipmentQty ?? l.pendingQty,
    'Origem Qtd': l.qtySource ?? (l.diDeclaredQty && l.diDeclaredQty > 0 ? 'DI' : 'PO'),
    'Qtd DI Declarada': l.diDeclaredQty ?? 0,
    'Qtd Pedida (PO)': l.orderedQty,
    'Qtd Base': l.pendingQty,
    'Unidade': l.unit,
    'Moeda': l.currency,
    'Valor FOB (Moeda Orig.)': l.fobOriginal,
    'Taxa Ptax Aplicada': l.ptaxUsed,
    'Valor FOB (BRL)': l.fobBrl,
    'Frete + Seguro Estimado (BRL)': l.freightAndInsuranceBrl,
    'Valor Aduaneiro Base (BRL)': l.valorAduaneiroBrl,
    'Alíq. II (%)': l.iiRatePct,
    'Alíq. IPI (%)': l.ipiRatePct,
    'Alíq. PIS (%)': l.pisRatePct,
    'Alíq. COFINS (%)': l.cofinsRatePct,
    'Alíq. ICMS (%)': l.icmsRatePct,
    'Fonte Alíquota NCM': l.rateSource,
    'II (BRL)': l.iiBrl,
    'IPI (BRL)': l.ipiBrl,
    'PIS (BRL)': l.pisBrl,
    'COFINS (BRL)': l.cofinsBrl,
    'ICMS (BRL)': l.icmsBrl,
    'AFRMM (BRL)': l.afrmmBrl,
    'Taxa Siscomex (BRL)': l.siscomexBrl,
    'Total Impostos a Recolher (BRL)': l.totalTaxesBrl,
    'Economia Drawback (BRL)': l.drawbackSavingsBrl,
  }));

  return {
    cronogramaMensalRows,
    detalhamentoRows,
  };
}

export function exportImportTaxesWorkbook(
  report: EstimatedImportTaxesReportResult
): void {
  const { cronogramaMensalRows, detalhamentoRows } =
    buildImportTaxesWorkbookSheets(report);

  const wb = XLSX.utils.book_new();
  const wsMonthly = XLSX.utils.json_to_sheet(
    cronogramaMensalRows.length > 0
      ? cronogramaMensalRows
      : [{ Aviso: 'Nenhuma previsão mensal de impostos disponível para os filtros atuais.' }]
  );
  const wsDetailed = XLSX.utils.json_to_sheet(
    detalhamentoRows.length > 0
      ? detalhamentoRows
      : [{ Aviso: 'Nenhum item de imposto encontrado para os filtros atuais.' }]
  );

  XLSX.utils.book_append_sheet(wb, wsMonthly, 'Cronograma_Mensal_Impostos');
  XLSX.utils.book_append_sheet(wb, wsDetailed, 'Detalhamento_PO_Embarque_NCM');

  XLSX.writeFile(wb, 'MFX_Previsao_Impostos_Importacao_Comex.xlsx');
}




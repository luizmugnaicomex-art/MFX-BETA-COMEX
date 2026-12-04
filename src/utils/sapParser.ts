import * as XLSX from 'xlsx';
import type {
  AuditReceiptStatus,
  DeliveryStatus,
  EffectiveQtySource,
  FaturaJson,
  FinanceiroJson,
  FiscalDetailJson,
  FupItemRow,
  ModalType,
  ParametrizationChannel,
  ProcessDetailJson,
} from '../types/comex';

export function stripLeadingZeros(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  if (!str) return '';
  const stripped = str.replace(/^0+/, '');
  return stripped || '0';
}

export function formatAtoConcessorio(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value === 0) return '';
    return Math.trunc(value).toString();
  }
  const raw = String(value).trim();
  if (!raw) return '';

  const tokens = raw
    .split(/[,;/]+/)
    .map((part) => {
      let str = part.trim();
      if (!str || str === '-') return '';
      // Handle scientific notation like "2.024002415E10" or trailing ".0"
      if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(str)) {
        const num = Number(str);
        str = Number.isFinite(num) ? Math.trunc(num).toString() : str;
      } else {
        str = str.replace(/\.0+$/, '');
      }
      if (/^0+$/.test(str)) return '';
      if (/^\d+$/.test(str)) {
        return str.replace(/^0+/, '');
      }
      return str;
    })
    .filter(Boolean);

  return Array.from(new Set(tokens)).join(', ');
}

export function normalizeNcmList(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  if (!raw) return '';

  const tokens = raw
    .split(/[,;/]+/)
    .map((part) => part.trim())
    .filter((part) => {
      if (!part || part === '-' || part.toUpperCase() === 'SEM NCM') return false;
      if (/^0+([.\s]0+)*$/.test(part)) return false;
      return true;
    });

  return Array.from(new Set(tokens)).join(', ');
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw !== 'string') {
    if (Array.isArray(raw) || typeof raw === 'object') {
      return raw as T;
    }
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]' || trimmed === '{}' || trimmed === 'null') {
    return fallback;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return fallback;
  }
}

export function parseNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let str = String(value).trim();
  if (!str) return 0;
  // Remove currency symbols or spaces
  str = str.replace(/[R$€USD\s]/gi, '');
  // Handle pt-BR format like 1.234,56 vs en-US 1,234.56
  if (/^\-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (/^\-?\d+,\d+$/.test(str)) {
    str = str.replace(',', '.');
  } else {
    str = str.replace(/,/g, '');
  }
  const n = Number(str);
  return Number.isFinite(n) ? n : 0;
}

function isValidYmd(yStr: string, mStr: string, dStr: string): boolean {
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  return Number.isFinite(y) && y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

export function parseExcelDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const iso = value.toISOString().slice(0, 10);
    return iso.startsWith('0000') || iso.startsWith('1899') || iso.startsWith('1900') ? '' : iso;
  }
  if (typeof value === 'number') {
    if (value > 20000 && value < 70000) {
      // Excel serial date (days since 1899-12-30)
      const utcDays = Math.floor(value - 25569);
      const utcMs = utcDays * 86400 * 1000;
      const d = new Date(utcMs);
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
    if (value >= 19900101 && value <= 21001231) {
      const s = Math.trunc(value).toString();
      const y = s.slice(0, 4);
      const m = s.slice(4, 6);
      const d = s.slice(6, 8);
      if (isValidYmd(y, m, d)) return `${y}-${m}-${d}`;
    }
    return '';
  }
  const str = String(value).trim();
  if (
    !str ||
    str === '-' ||
    /^0+$/.test(str.replace(/[-/.]/g, '')) ||
    str === '0000-00-00' ||
    str === '00/00/0000' ||
    str === '00.00.0000' ||
    str === '00000000'
  ) {
    return '';
  }

  // ISO YYYY-MM-DD or YYYY-MM-DDTHH:mm...
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    if (!isValidYmd(isoMatch[1], isoMatch[2], isoMatch[3])) return '';
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD/MM/YYYY or DD.MM.YYYY
  const brMatch = str.match(/^(\d{2})[\/.](\d{2})[\/.](\d{4})$/);
  if (brMatch) {
    if (!isValidYmd(brMatch[3], brMatch[2], brMatch[1])) return '';
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }

  // YYYYMMDD
  const sapMatch = str.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (sapMatch) {
    if (!isValidYmd(sapMatch[1], sapMatch[2], sapMatch[3])) return '';
    return `${sapMatch[1]}-${sapMatch[2]}-${sapMatch[3]}`;
  }

  return '';
}

export function cleanValidIsoDate(value: unknown): string {
  return parseExcelDate(value);
}

export function formatDateBr(isoDate: string | undefined | null): string {
  if (!isoDate) return '-';
  const clean = cleanValidIsoDate(isoDate);
  if (!clean) return '-';
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return '-';
}

export function daysBetween(startIso: string, endIso: string): number {
  const cleanStart = cleanValidIsoDate(startIso);
  const cleanEnd = cleanValidIsoDate(endIso);
  if (!cleanStart || !cleanEnd) return 0;
  const s = new Date(`${cleanStart}T00:00:00Z`).getTime();
  const e = new Date(`${cleanEnd}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  return Math.round((e - s) / 86400000);
}

export function formatCurrency(value: number, currency = 'BRL'): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const curr = (currency || 'BRL').toUpperCase();
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency:
        curr === 'USD' || curr === 'EUR' || curr === 'GBP' || curr === 'BRL' ? curr : 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeVal);
  } catch {
    return `${curr} ${safeVal.toFixed(2)}`;
  }
}

export function formatNumber(value: number, decimals = 2): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safeVal);
}

function pickDefined(row: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (key in row && row[key] !== undefined && row[key] !== null && row[key] !== '') {
      return row[key];
    }
    const lower = key.trim().toLowerCase();
    for (const rKey of Object.keys(row)) {
      if (
        rKey.trim().toLowerCase() === lower &&
        row[rKey] !== undefined &&
        row[rKey] !== null &&
        row[rKey] !== ''
      ) {
        return row[rKey];
      }
    }
  }
  return undefined;
}

function pick(row: Record<string, unknown>, ...keys: string[]): unknown {
  const val = pickDefined(row, ...keys);
  return val === undefined ? '' : val;
}

function normalizeChannel(val: unknown): ParametrizationChannel {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'VD' || s.startsWith('VERD')) return 'VD';
  if (s === 'AM' || s.startsWith('AMAR')) return 'AM';
  if (s === 'VM' || s.startsWith('VERM')) return 'VM';
  if (s === 'CZ' || s.startsWith('CINZ')) return 'CZ';
  return '';
}

function normalizeModal(val: unknown): ModalType {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'M' || s.startsWith('MAR')) return 'M';
  if (s === 'A' || s.startsWith('AER') || s.startsWith('AÉR')) return 'A';
  if (s === 'R' || s.startsWith('ROD')) return 'R';
  return '';
}

function normalizeDeliveryStatus(
  statusRaw: unknown,
  loekz: string,
  statusItemSap: string,
  delayDays: number,
  pendingQty: number
): DeliveryStatus {
  const s = String(statusRaw || '').trim().toUpperCase();
  if (loekz === 'L' || s.includes('EXCLUIDO') || statusItemSap.toUpperCase().includes('EXCLUIDO')) {
    return 'ITEM EXCLUIDO';
  }
  if (s.includes('CONCLUIDA') || (pendingQty <= 0 && !s.includes('ATRAS'))) {
    return 'ENTREGA CONCLUIDA SAP';
  }
  if (s.includes('ATRAS') || delayDays > 0) {
    return 'ATRASADO';
  }
  return 'NO PRAZO';
}

export function normalizeElikz(value: unknown): string {
  const s = String(value || '').trim().toUpperCase();
  return s === 'X' ? 'X' : '';
}

export function normalizeStatusMigo(
  rawMigo: unknown,
  qtdRecebida: number,
  qtdPedida: number
): string {
  const s = String(rawMigo || '').trim().toUpperCase();
  if (s === 'RECEBIDO ACIMA DO PEDIDO' || s.includes('ACIMA DO PEDIDO')) {
    return 'RECEBIDO ACIMA DO PEDIDO';
  }
  if (s === 'RECEBIDO' || s === 'CONCLUIDO' || s === 'CONCLUÍDO') {
    if (qtdPedida > 0 && qtdRecebida > qtdPedida) {
      return 'RECEBIDO ACIMA DO PEDIDO';
    }
    return 'RECEBIDO';
  }
  if (s === 'RECEBIMENTO PARCIAL' || s === 'PARCIAL') {
    return 'RECEBIMENTO PARCIAL';
  }
  if (s === 'SEM RECEBIMENTO' || s === 'PENDENTE' || s === 'CANCELADO') {
    return 'SEM RECEBIMENTO';
  }
  if (qtdPedida > 0 && qtdRecebida > qtdPedida) {
    return 'RECEBIDO ACIMA DO PEDIDO';
  }
  if (qtdRecebida > 0 && (qtdPedida <= 0 || qtdRecebida >= qtdPedida)) {
    return 'RECEBIDO';
  }
  if (qtdRecebida > 0 && qtdRecebida < qtdPedida) {
    return 'RECEBIMENTO PARCIAL';
  }
  return 'SEM RECEBIMENTO';
}

export function normalizeStatusMiro(rawMiro: unknown, hasMiroDocs = false): string {
  const s = String(rawMiro || '').trim().toUpperCase();
  if (s === 'COM MIRO' || s === 'LANCADA' || s === 'LANÇADA' || s === 'FATURADO') {
    return 'COM MIRO';
  }
  if (s === 'SEM MIRO' || s === 'PENDENTE' || s === 'CANCELADO') {
    return 'SEM MIRO';
  }
  return hasMiroDocs ? 'COM MIRO' : 'SEM MIRO';
}

export function computeAuditReceiptStatus(input: {
  statusMigo: string;
  statusMiro: string;
  dataDesembaraco: string;
  elikz: string;
}): AuditReceiptStatus {
  const migo = String(input.statusMigo || '').trim().toUpperCase();
  const miro = String(input.statusMiro || '').trim().toUpperCase();
  const hasDesembaraco = Boolean(cleanValidIsoDate(input.dataDesembaraco));
  const isClosedElikz = normalizeElikz(input.elikz) === 'X';

  if (migo === 'RECEBIDO' || migo === 'RECEBIDO ACIMA DO PEDIDO') {
    return 'Confirmed Received (MIGO)';
  }
  if (migo === 'RECEBIMENTO PARCIAL') {
    return 'Partial Receipt (Open Balance)';
  }
  // STATUS_MIGO === "SEM RECEBIMENTO"
  if (isClosedElikz) {
    return 'Audit: Closed Without MIGO (ELIKZ = X)';
  }
  if (hasDesembaraco || miro === 'COM MIRO') {
    return 'Action Required: Cleared/Invoiced, Missing MIGO';
  }
  return 'True Open / Pending Shipment';
}

const LEGACY_SEED_PEP_MAP: Record<string, string> = {
  'PEP-0156-01': 'PRJ-156',
  'PEP-0159-02': 'PRJ-159',
  'PEP-WFT-10K': 'PVP-2024-0003',
  'PEP-PBR-RO300': 'RO300-P3',
  'PEP-FD-2834': '8Q00402',
};

export function resolveProjectPepFields(input: {
  rawElementoPep?: unknown;
  elementoPepInterno?: unknown;
  descricaoElementoPep?: unknown;
}): {
  ELEMENTO_PEP: string;
  ELEMENTO_PEP_INTERNO: string;
  DESCRICAO_ELEMENTO_PEP: string;
  projectCode: string;
  projectDescription: string;
  projectDisplayLabel: string;
} {
  const cleanToken = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const s = String(val).trim();
    if (!s || s === '-' || /^0+$/.test(s) || s.toUpperCase() === 'SEM ELEMENTO PEP') return '';
    return s;
  };

  const rawPep = cleanToken(input.rawElementoPep);
  const interno = cleanToken(input.elementoPepInterno);
  const desc = cleanToken(input.descricaoElementoPep);

  const mappedSeedPep =
    !rawPep && interno && LEGACY_SEED_PEP_MAP[interno] ? LEGACY_SEED_PEP_MAP[interno] : '';
  const projectCode = rawPep || mappedSeedPep || interno || desc || 'SEM ELEMENTO PEP';
  const projectDescription = desc;
  const projectDisplayLabel =
    projectCode !== 'SEM ELEMENTO PEP' &&
    projectDescription &&
    projectDescription.toUpperCase() !== projectCode.toUpperCase()
      ? `${projectCode} — ${projectDescription}`
      : projectCode !== 'SEM ELEMENTO PEP'
        ? projectCode
        : projectDescription || 'SEM ELEMENTO PEP';

  return {
    ELEMENTO_PEP: projectCode,
    ELEMENTO_PEP_INTERNO: interno,
    DESCRICAO_ELEMENTO_PEP: projectDescription,
    projectCode,
    projectDescription,
    projectDisplayLabel,
  };
}

export interface EffectiveQuantityResolution {
  poOrderedQty: number;
  diDeclaredQty: number;
  receivedNetQty: number;
  effectiveShipmentQty: number;
  effectivePendingQty: number;
  qtySource: EffectiveQtySource;
  overToleranceDelta: number;
}

export function resolveEffectiveQuantities(input: {
  poOrderedQty: unknown;
  diDeclaredQty: unknown;
  receivedNetQty: unknown;
  statusMigo?: unknown;
  elikz?: unknown;
  loekz?: unknown;
  rawPendingQty?: unknown;
}): EffectiveQuantityResolution {
  const poOrderedQty = Math.max(0, parseNumber(input.poOrderedQty));
  const diDeclaredQty = Math.max(0, parseNumber(input.diDeclaredQty));
  const receivedNetQty = Math.max(0, parseNumber(input.receivedNetQty));

  // Rule 1: effectiveShipmentQty prioritizes FUP_QUANTIDADE_DI (> 0) over MENGE / QUANTIDADE_PEDIDA
  const hasDiQty = diDeclaredQty > 0;
  const effectiveShipmentQty = hasDiQty ? diDeclaredQty : poOrderedQty;
  const qtySource: EffectiveQtySource = hasDiQty ? 'DI' : 'PO';

  // Rule 3: overToleranceDelta = diDeclaredQty > 0 ? diDeclaredQty - poOrderedQty : 0
  const overToleranceDelta = hasDiQty
    ? Math.round((diDeclaredQty - poOrderedQty) * 10000) / 10000
    : 0;

  // Rule 2: effectivePendingQty (Accounting for Over-Tolerance UEBTO)
  const migo = String(input.statusMigo || '').trim().toUpperCase();
  const isMigoReceived =
    migo === 'RECEBIDO' || migo === 'RECEBIDO ACIMA DO PEDIDO';
  const isClosedElikz = normalizeElikz(input.elikz) === 'X';
  const isDeletedLoekz = String(input.loekz || '').trim().toUpperCase() === 'L';

  let effectivePendingQty = 0;
  if (isMigoReceived || isClosedElikz || isDeletedLoekz) {
    effectivePendingQty = 0;
  } else if (
    !hasDiQty &&
    input.rawPendingQty !== undefined &&
    input.rawPendingQty !== null &&
    input.rawPendingQty !== '' &&
    parseNumber(input.rawPendingQty) <= 0 &&
    receivedNetQty === 0
  ) {
    effectivePendingQty = 0;
  } else {
    effectivePendingQty = Math.max(
      0,
      Math.round((effectiveShipmentQty - receivedNetQty) * 10000) / 10000
    );
  }

  return {
    poOrderedQty,
    diDeclaredQty,
    receivedNetQty,
    effectiveShipmentQty,
    effectivePendingQty,
    qtySource,
    overToleranceDelta,
  };
}

export function getItemQtyProfile(
  item: Partial<FupItemRow>
): EffectiveQuantityResolution {
  const poOrderedQty =
    item.poOrderedQty !== undefined && item.poOrderedQty > 0
      ? item.poOrderedQty
      : parseNumber(item.QUANTIDADE_PEDIDA);

  const fiscalJsonDi = Array.isArray(item.detalhesFiscais)
    ? item.detalhesFiscais.reduce(
        (sum, entry) =>
          sum + parseNumber(entry?.QUANTIDADE_DI ?? entry?.FUP_QUANTIDADE_DI),
        0
      )
    : 0;
  const rawDi =
    item.diDeclaredQty !== undefined && item.diDeclaredQty > 0
      ? item.diDeclaredQty
      : parseNumber(item.FUP_QUANTIDADE_DI) || fiscalJsonDi;

  const receivedNetQty =
    item.receivedNetQty !== undefined
      ? item.receivedNetQty
      : parseNumber(item.QUANTIDADE_RECEBIDA_LIQUIDA);

  return resolveEffectiveQuantities({
    poOrderedQty,
    diDeclaredQty: rawDi,
    receivedNetQty,
    statusMigo: item.STATUS_MIGO,
    elikz: item.ELIKZ,
    loekz: item.LOEKZ,
    rawPendingQty: item.QUANTIDADE_PENDENTE,
  });
}

export function normalizeFupRow(raw: Record<string, unknown>, index: number): FupItemRow {
  const rawProcStr = String(pick(raw, 'PROCESSOS_JSON') || '[]');
  const rawFiscalStr = String(pick(raw, 'DETALHES_FISCAIS_JSON') || '[]');
  const rawFaturasStr = String(pick(raw, 'FATURAS_JSON') || '[]');
  const rawFinStr = String(pick(raw, 'FINANCEIRO_JSON') || '[]');
  const rawCompStr = String(pick(raw, 'COMPLEMENTO_JSON', 'HISTORICO_JSON', 'ESTOQUE_JSON') || '{}');

  const processos = safeJsonParse<ProcessDetailJson[]>(rawProcStr, []);
  const detalhesFiscais = safeJsonParse<FiscalDetailJson[]>(rawFiscalStr, []);
  const faturas = safeJsonParse<FaturaJson[]>(rawFaturasStr, []);
  const financeiro = safeJsonParse<FinanceiroJson[]>(rawFinStr, []);

  const firstProc: ProcessDetailJson = Array.isArray(processos) && processos[0] ? processos[0] : {};
  const lastProc: ProcessDetailJson =
    Array.isArray(processos) && processos.length > 0
      ? processos[processos.length - 1] || firstProc
      : firstProc;
  const firstFiscal: FiscalDetailJson = Array.isArray(detalhesFiscais) && detalhesFiscais[0] ? detalhesFiscais[0] : {};

  const pedido = String(pick(raw, 'PEDIDO', 'EBELN') || '').trim();
  const itemPedido = stripLeadingZeros(pick(raw, 'ITEM_PEDIDO', 'EBELP') || '10').padStart(5, '0');
  const loekz = String(pick(raw, 'LOEKZ') || '').trim().toUpperCase();
  const elikz = normalizeElikz(pick(raw, 'ELIKZ'));
  const statusItemSap = String(pick(raw, 'STATUS_ITEM_SAP') || (loekz === 'L' ? 'ITEM EXCLUIDO' : 'ATIVO')).trim();

  const sumFiscalJson = (getter: (f: FiscalDetailJson) => unknown): number => {
    if (!Array.isArray(detalhesFiscais) || detalhesFiscais.length === 0) return 0;
    return detalhesFiscais.reduce((sum, entry) => sum + parseNumber(getter(entry)), 0);
  };

  const qtdPedida = parseNumber(
    pickDefined(raw, 'QUANTIDADE_PEDIDA', 'MENGE', 'QTD_PEDIDA', '__COL_N__', '__COL_M__')
  );
  const qtdRecebida = parseNumber(
    pickDefined(raw, 'QUANTIDADE_RECEBIDA_LIQUIDA', 'WEMNG', 'QTD_RECEBIDA')
  );
  const flatQtdDi = parseNumber(
    pickDefined(raw, 'FUP_QUANTIDADE_DI', 'QUANTIDADE_DI', 'QTD_DI', '__COL_CW__', '__COL_CR__')
  );
  const fiscalJsonQtdDi = sumFiscalJson(
    (f) => f.QUANTIDADE_DI ?? f.FUP_QUANTIDADE_DI
  );
  const qtdDi = flatQtdDi > 0 ? flatQtdDi : fiscalJsonQtdDi;

  const statusMigo = normalizeStatusMigo(pick(raw, 'STATUS_MIGO'), qtdRecebida, qtdPedida);
  const qtdPendenteRaw = pickDefined(raw, 'QUANTIDADE_PENDENTE', 'QUANTIDADE_PENDENTE_EKET');

  const qtyRes = resolveEffectiveQuantities({
    poOrderedQty: qtdPedida,
    diDeclaredQty: qtdDi,
    receivedNetQty: qtdRecebida,
    statusMigo,
    elikz,
    loekz,
    rawPendingQty: qtdPendenteRaw,
  });

  const qtdPendente = qtyRes.effectivePendingQty;
  const pctRecRaw = pick(raw, 'PERCENTUAL_RECEBIMENTO');
  const pctRec =
    pctRecRaw !== ''
      ? parseNumber(pctRecRaw)
      : qtyRes.effectiveShipmentQty > 0
        ? Math.min(100, Math.round((qtdRecebida / qtyRes.effectiveShipmentQty) * 1000) / 10)
        : 0;

  const diasAtraso = parseNumber(pick(raw, 'DIAS_ATRASO_ENTREGA'));
  const statusPrazo = normalizeDeliveryStatus(
    pick(raw, 'STATUS_PRAZO_ENTREGA'),
    loekz,
    statusItemSap,
    diasAtraso,
    qtdPendente
  );

  const estoqueLivre = parseNumber(pick(raw, 'ESTOQUE_LIVRE_PLANTA_0003'));
  const estoqueQual = parseNumber(pick(raw, 'ESTOQUE_QUALIDADE_PLANTA_0003'));
  const estoqueBloq = parseNumber(pick(raw, 'ESTOQUE_BLOQUEADO_PLANTA_0003'));
  const estoqueSomaRaw = pick(raw, 'ESTOQUE_SOMA_TRES_CATEGORIAS_PLANTA_0003');
  const estoqueSoma =
    estoqueSomaRaw !== '' ? parseNumber(estoqueSomaRaw) : estoqueLivre + estoqueQual + estoqueBloq;

  const ultimoProc = String(
    pick(raw, 'ULTIMO_PROCESSO_IMPORTACAO', 'FUP_ULTIMO_PROCESSO', 'FUP_NUMEROS_PROCESSOS') ||
      lastProc.NUM_PROCESSO ||
      firstProc.NUM_PROCESSO ||
      ''
  ).trim();

  const matchedProc: ProcessDetailJson =
    (Array.isArray(processos) &&
      ultimoProc &&
      processos.find((p) => String(p?.NUM_PROCESSO || '').trim() === ultimoProc)) ||
    lastProc ||
    firstProc;

  const acRaw =
    pick(raw, 'FUP_ATO_CONCESSORIO') ||
    matchedProc.NUM_ATO_CONCESS ||
    firstProc.NUM_ATO_CONCESS ||
    '';

  const rawVa = pickDefined(raw, 'FUP_VALOR_ADUANEIRO');
  const rawIi = pickDefined(raw, 'FUP_TOTAL_II_ITEM');
  const rawIpi = pickDefined(raw, 'FUP_TOTAL_IPI_ITEM');
  const rawPis = pickDefined(raw, 'FUP_TOTAL_PIS_ITEM');
  const rawCofins = pickDefined(raw, 'FUP_TOTAL_COFINS_ITEM');
  const rawIcms = pickDefined(raw, 'FUP_TOTAL_ICMS_ITEM');
  const rawSiscomex = pickDefined(raw, 'FUP_TOTAL_SISCOMEX_ITEM');
  const rawFreteFiscal = pickDefined(raw, 'FUP_TOTAL_FRETE_FISCAL_ITEM');
  const rawSeguroFiscal = pickDefined(raw, 'FUP_TOTAL_SEGURO_FISCAL_ITEM');

  const hasExplicitSapTaxes =
    rawIi !== undefined ||
    rawIpi !== undefined ||
    rawPis !== undefined ||
    rawCofins !== undefined ||
    rawIcms !== undefined ||
    (Array.isArray(detalhesFiscais) && detalhesFiscais.length > 0);

  const pepFields = resolveProjectPepFields({
    rawElementoPep: pick(raw, 'ELEMENTO PEP', 'ELEMENTO_PEP'),
    elementoPepInterno: pick(raw, 'ELEMENTO_PEP_INTERNO', 'PS_PSP_PNR'),
    descricaoElementoPep: pick(raw, 'DESCRICAO_ELEMENTO_PEP'),
  });

  const documentosMiro = String(
    pick(raw, 'FUP_DOCUMENTOS_MIRO') || faturas.map((f) => f.MIRO_BELNR).filter(Boolean).join(', ')
  ).trim();
  const statusMiro = normalizeStatusMiro(
    pick(raw, 'STATUS_MIRO'),
    Boolean(documentosMiro) || faturas.length > 0
  );
  const dataDesembaraco =
    parseExcelDate(pick(raw, 'DATA_DESEMBARACO')) ||
    parseExcelDate(matchedProc.DT_DESEMBARACO);
  const auditReceiptStatus = computeAuditReceiptStatus({
    statusMigo,
    statusMiro,
    dataDesembaraco,
    elikz,
  });

  return {
    id: `${pedido || 'ROW'}-${itemPedido}-${index}`,
    PEDIDO: pedido,
    ITEM_PEDIDO: itemPedido,
    BSART: String(pick(raw, 'BSART') || 'ZIMP').trim(),
    DATA_PEDIDO: parseExcelDate(pick(raw, 'DATA_PEDIDO', 'BEDAT')),
    FORNECEDOR: stripLeadingZeros(pick(raw, 'FORNECEDOR', 'LIFNR')),
    NOME_FORNECEDOR: String(
      pick(raw, 'NOME_FORNECEDOR', 'NAME1') ||
        matchedProc.NOME_FORNECEDOR ||
        firstProc.NOME_FORNECEDOR ||
        ''
    ).trim(),
    NOME_COMPRADOR: String(pick(raw, 'NOME_COMPRADOR', 'EKNAM') || '').trim(),
    MATERIAL: stripLeadingZeros(pick(raw, 'MATERIAL', 'MATNR')),
    DESCRICAO_MATERIAL: String(pick(raw, 'DESCRICAO_MATERIAL', 'TXZ01') || '').trim(),
    DESCRICAO_MATERIAL_INGLES: String(pick(raw, 'DESCRICAO_MATERIAL_INGLES') || '').trim(),
    FUP_NCMS: normalizeNcmList(pick(raw, 'FUP_NCMS', 'NCM') || firstFiscal.NCM || ''),
    UNIDADE: String(pick(raw, 'UNIDADE', 'MEINS') || 'UND').trim(),
    MOEDA: String(pick(raw, 'MOEDA', 'WAERS') || 'USD').trim().toUpperCase(),
    PRECO_UNITARIO: parseNumber(pick(raw, 'PRECO_UNITARIO', 'NETPR')),
    VALOR_LIQUIDO: parseNumber(pick(raw, 'VALOR_LIQUIDO', 'NETWR')),
    ZTERM: String(
      pick(raw, 'ZTERM', 'COND_PAGTO', 'CONDICAO_PAGAMENTO') ||
        matchedProc.ZTERM ||
        firstProc.ZTERM ||
        ''
    ).trim(),

    QUANTIDADE_PEDIDA: qtyRes.poOrderedQty,
    QUANTIDADE_RECEBIDA_LIQUIDA: qtyRes.receivedNetQty,
    QUANTIDADE_PENDENTE: qtyRes.effectivePendingQty,
    poOrderedQty: qtyRes.poOrderedQty,
    diDeclaredQty: qtyRes.diDeclaredQty,
    receivedNetQty: qtyRes.receivedNetQty,
    effectiveShipmentQty: qtyRes.effectiveShipmentQty,
    effectivePendingQty: qtyRes.effectivePendingQty,
    qtySource: qtyRes.qtySource,
    overToleranceDelta: qtyRes.overToleranceDelta,
    PERCENTUAL_RECEBIMENTO: pctRec,
    DATA_PROGRAMACAO_FORNECIMENTO: parseExcelDate(pick(raw, 'DATA_PROGRAMACAO_FORNECIMENTO')),
    DATA_ENTREGA_PREVISTA: parseExcelDate(pick(raw, 'DATA_ENTREGA_PREVISTA', 'EINDT')),
    ULTIMA_DATA_RECEBIMENTO: parseExcelDate(pick(raw, 'ULTIMA_DATA_RECEBIMENTO')),
    DIAS_ATRASO_ENTREGA: diasAtraso,
    STATUS_PRAZO_ENTREGA: statusPrazo,
    STATUS_ITEM_SAP: statusItemSap,
    LOEKZ: loekz || (statusPrazo === 'ITEM EXCLUIDO' ? 'L' : ''),
    ELIKZ: elikz,
    STATUS_MIGO: statusMigo,
    STATUS_MIRO: statusMiro,
    auditReceiptStatus,
    auditReceiptLabel: auditReceiptStatus,
    ESTOQUE_LIVRE_PLANTA_0003: estoqueLivre,
    ESTOQUE_QUALIDADE_PLANTA_0003: estoqueQual,
    ESTOQUE_BLOQUEADO_PLANTA_0003: estoqueBloq,
    ESTOQUE_SOMA_TRES_CATEGORIAS_PLANTA_0003: estoqueSoma,

    ELEMENTO_PEP: pepFields.ELEMENTO_PEP,
    ELEMENTO_PEP_INTERNO: pepFields.ELEMENTO_PEP_INTERNO,
    DESCRICAO_ELEMENTO_PEP: pepFields.DESCRICAO_ELEMENTO_PEP,
    projectCode: pepFields.projectCode,
    projectDescription: pepFields.projectDescription,
    projectDisplayLabel: pepFields.projectDisplayLabel,
    FUP_ATO_CONCESSORIO: formatAtoConcessorio(acRaw),

    ULTIMO_PROCESSO_IMPORTACAO: ultimoProc,
    FUP_NUMEROS_PROCESSOS: String(pick(raw, 'FUP_NUMEROS_PROCESSOS') || ultimoProc).trim(),
    NUM_DI: String(
      pick(raw, 'NUM_DI', 'FUP_DI_ULTIMO_PROCESSO') || matchedProc.NUM_DI || ''
    ).trim(),
    DATA_DI:
      parseExcelDate(pick(raw, 'DATA_DI', 'FUP_DATA_DI_ULTIMO_PROCESSO')) ||
      parseExcelDate(matchedProc.DT_DI),
    FUP_CANAL_PARAMETRIZACAO: normalizeChannel(
      pick(raw, 'FUP_CANAL_PARAMETRIZACAO') || matchedProc.CANAL_PARAMETRIZ
    ),
    FUP_QUANTIDADE_DI: qtyRes.diDeclaredQty,
    CONHECIMENTO_EMBARQUE: String(
      pick(
        raw,
        'CONHECIMENTO_EMBARQUE',
        'FUP_CONHECIMENTO_EMBARQUE',
        'FUP_CONHECIMENTO_ULTIMO_PROCESSO',
        'NUM_CONHECIMENTO',
        'BL_AWB'
      ) ||
        matchedProc.CONHECIMENTO_EMBARQUE ||
        matchedProc.NUM_CONHECIMENTO ||
        matchedProc.NUM_BL ||
        matchedProc.BL_AWB ||
        matchedProc.NUM_MASTER ||
        firstProc.CONHECIMENTO_EMBARQUE ||
        firstProc.NUM_CONHECIMENTO ||
        firstProc.NUM_BL ||
        firstProc.BL_AWB ||
        firstProc.NUM_MASTER ||
        ''
    ).trim(),
    FUP_INCOTERM: String(
      pick(raw, 'FUP_INCOTERM', 'INCO1') || matchedProc.INCO1 || ''
    )
      .trim()
      .toUpperCase(),
    FUP_TIPO_EMBARQUE: normalizeModal(
      pick(raw, 'FUP_TIPO_EMBARQUE') || matchedProc.TIPO_EMBARQUE
    ),
    ETD:
      parseExcelDate(pick(raw, 'ETD', 'FUP_ETD_ULTIMO_PROCESSO')) ||
      parseExcelDate(matchedProc.DT_CONFIRM_EMBARQUE) ||
      parseExcelDate(matchedProc.DT_PREV_EMBARQUE),
    ETA:
      parseExcelDate(pick(raw, 'ETA', 'FUP_ETA_ULTIMO_PROCESSO')) ||
      parseExcelDate(matchedProc.DT_EFET_CHEG) ||
      parseExcelDate(matchedProc.DT_PREV_CHEG_NAV),
    FUP_DATA_PRESENCA_CARGA:
      parseExcelDate(pick(raw, 'FUP_DATA_PRESENCA_CARGA')) ||
      parseExcelDate(matchedProc.DATA_PRES_CARGA),
    DATA_DESEMBARACO: dataDesembaraco,
    DATA_ENTREGA_MFX:
      parseExcelDate(pick(raw, 'DATA_ENTREGA_MFX')) ||
      parseExcelDate(matchedProc.DATA_ENTREGA_MFX) ||
      parseExcelDate(matchedProc.DT_CARGA_NAC) ||
      parseExcelDate(matchedProc.DATA_LIB_RECEB),

    FUP_VALOR_ADUANEIRO:
      rawVa !== undefined ? parseNumber(rawVa) : sumFiscalJson((f) => f.VALOR_ADUANEIRO),
    FUP_VALOR_MERCADORIA: parseNumber(pick(raw, 'FUP_VALOR_MERCADORIA')),
    FUP_VALOR_FOB_REAIS_PROCESSO:
      parseNumber(pick(raw, 'FUP_VALOR_FOB_REAIS_PROCESSO')) ||
      parseNumber(matchedProc.VALOR_FOB_REAIS),
    FUP_TAXA_DOLAR_PROCESSO:
      parseNumber(pick(raw, 'FUP_TAXA_DOLAR_PROCESSO')) ||
      parseNumber(matchedProc.TAXA_DOLAR),
    FUP_TAXA_EURO_PROCESSO:
      parseNumber(pick(raw, 'FUP_TAXA_EURO_PROCESSO')) ||
      parseNumber(matchedProc.TAXA_EURO),
    FUP_TOTAL_II_ITEM: rawIi !== undefined ? parseNumber(rawIi) : sumFiscalJson((f) => f.II),
    FUP_TOTAL_IPI_ITEM: rawIpi !== undefined ? parseNumber(rawIpi) : sumFiscalJson((f) => f.IPI),
    FUP_TOTAL_PIS_ITEM: rawPis !== undefined ? parseNumber(rawPis) : sumFiscalJson((f) => f.PIS),
    FUP_TOTAL_COFINS_ITEM:
      rawCofins !== undefined ? parseNumber(rawCofins) : sumFiscalJson((f) => f.COFINS),
    FUP_TOTAL_ICMS_ITEM: rawIcms !== undefined ? parseNumber(rawIcms) : sumFiscalJson((f) => f.ICMS),
    FUP_TOTAL_SISCOMEX_ITEM:
      rawSiscomex !== undefined ? parseNumber(rawSiscomex) : sumFiscalJson((f) => f.SISCOMEX),
    FUP_TOTAL_FRETE_FISCAL_ITEM:
      rawFreteFiscal !== undefined
        ? parseNumber(rawFreteFiscal)
        : sumFiscalJson((f) => f.FRETE_FISCAL),
    FUP_TOTAL_SEGURO_FISCAL_ITEM:
      rawSeguroFiscal !== undefined
        ? parseNumber(rawSeguroFiscal)
        : sumFiscalJson((f) => f.SEGURO_FISCAL),
    FUP_ARMAZENAGEM_PROCESSO:
      parseNumber(pick(raw, 'FUP_ARMAZENAGEM_PROCESSO')) ||
      parseNumber(matchedProc.ARMAZENAGEM),
    FUP_AFRMM_PROCESSO:
      parseNumber(pick(raw, 'FUP_AFRMM_PROCESSO')) ||
      parseNumber(matchedProc.AFRMM),
    FUP_CAPATAZIA_PROCESSO:
      parseNumber(pick(raw, 'FUP_CAPATAZIA_PROCESSO')) ||
      parseNumber(matchedProc.CAPATAZIA),
    hasExplicitSapTaxes,
    FUP_DOCUMENTOS_MIRO: documentosMiro,
    DATA_ULTIMA_MIRO: parseExcelDate(pick(raw, 'DATA_ULTIMA_MIRO') || faturas[0]?.BUDAT || faturas[0]?.BLDAT),
    FUP_DOCUMENTOS_FI: String(
      pick(raw, 'FUP_DOCUMENTOS_FI') || financeiro.map((f) => f.FI_BELNR).filter(Boolean).join(', ')
    ).trim(),
    FUP_DOCUMENTOS_COMPENSACAO: String(
      pick(raw, 'FUP_DOCUMENTOS_COMPENSACAO') || financeiro.map((f) => f.AUGBL).filter(Boolean).join(', ')
    ).trim(),
    FUP_STATUS_FINANCEIRO_ATIVAS: String(pick(raw, 'FUP_STATUS_FINANCEIRO_ATIVAS') || '').trim(),
    FUP_QTD_MIRO_VENCIDAS: parseNumber(pick(raw, 'FUP_QTD_MIRO_VENCIDAS')),
    FUP_QTD_MIRO_A_VENCER: parseNumber(pick(raw, 'FUP_QTD_MIRO_A_VENCER')),

    processos: Array.isArray(processos) ? processos : [],
    detalhesFiscais: Array.isArray(detalhesFiscais) ? detalhesFiscais : [],
    faturas: Array.isArray(faturas) ? faturas : [],
    financeiro: Array.isArray(financeiro) ? financeiro : [],
    rawJsonStrings: {
      PROCESSOS_JSON: rawProcStr,
      DETALHES_FISCAIS_JSON: rawFiscalStr,
      FATURAS_JSON: rawFaturasStr,
      FINANCEIRO_JSON: rawFinStr,
      COMPLEMENTO_JSON: rawCompStr,
    },
  };
}

export function parseFupWorkbook(buffer: ArrayBuffer): {
  items: FupItemRow[];
  sheetName: string;
} {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const targetSheetName =
    wb.SheetNames.find((name) => name.toLowerCase().trim() === 'comex fup') ||
    wb.SheetNames.find((name) => name.toLowerCase().includes('fup')) ||
    wb.SheetNames[0];

  if (!targetSheetName) {
    throw new Error('No worksheets found in the uploaded Excel file.');
  }

  const sheet = wb.Sheets[targetSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  const headerRow = Array.isArray(aoa[0]) ? aoa[0] : [];
  const colFmHeader = String(headerRow[168] ?? '').trim();
  const colCwHeader = String(headerRow[100] ?? '').trim();
  const colCrHeader = String(headerRow[95] ?? '').trim();
  const colNHeader = String(headerRow[13] ?? '').trim();
  const colMHeader = String(headerRow[12] ?? '').trim();

  const items = rawRows
    .map((row, idx) => {
      const aoaRow = Array.isArray(aoa[idx + 1]) ? aoa[idx + 1] : [];
      let nextRow: Record<string, unknown> = row;

      // Support positional Column FM (0-based index 168 / 169th column) when ELEMENTO PEP header is at FM
      const hasPepHeader =
        pickDefined(nextRow, 'ELEMENTO PEP', 'ELEMENTO_PEP') !== undefined;
      if (!hasPepHeader && aoaRow.length > 168) {
        const fmVal = aoaRow[168];
        if (
          fmVal !== undefined &&
          fmVal !== null &&
          fmVal !== '' &&
          (!colFmHeader || colFmHeader.toUpperCase().includes('PEP'))
        ) {
          nextRow = { ...nextRow, 'ELEMENTO PEP': fmVal };
        }
      }

      // Support positional Column CW (index 100) / Column CR (index 95) for FUP_QUANTIDADE_DI
      const hasDiQtyHeader =
        pickDefined(nextRow, 'FUP_QUANTIDADE_DI', 'QUANTIDADE_DI', 'QTD_DI') !== undefined;
      if (!hasDiQtyHeader) {
        const cwVal = aoaRow.length > 100 ? aoaRow[100] : undefined;
        const crVal = aoaRow.length > 95 ? aoaRow[95] : undefined;
        if (
          cwVal !== undefined &&
          cwVal !== null &&
          cwVal !== '' &&
          (!colCwHeader ||
            colCwHeader.toUpperCase().includes('QUANTIDADE_DI') ||
            colCwHeader.toUpperCase().includes('QTD_DI'))
        ) {
          nextRow = { ...nextRow, __COL_CW__: cwVal };
        } else if (
          crVal !== undefined &&
          crVal !== null &&
          crVal !== '' &&
          (!colCrHeader ||
            colCrHeader.toUpperCase().includes('QUANTIDADE_DI') ||
            colCrHeader.toUpperCase().includes('QTD_DI'))
        ) {
          nextRow = { ...nextRow, __COL_CR__: crVal };
        }
      }

      // Support positional Column N (index 13) / Column M (index 12) for MENGE / QUANTIDADE_PEDIDA
      const hasPoQtyHeader =
        pickDefined(nextRow, 'QUANTIDADE_PEDIDA', 'MENGE', 'QTD_PEDIDA') !== undefined;
      if (!hasPoQtyHeader) {
        const nVal = aoaRow.length > 13 ? aoaRow[13] : undefined;
        const mVal = aoaRow.length > 12 ? aoaRow[12] : undefined;
        if (
          nVal !== undefined &&
          nVal !== null &&
          nVal !== '' &&
          (!colNHeader ||
            colNHeader.toUpperCase().includes('MENGE') ||
            colNHeader.toUpperCase().includes('QUANTIDADE') ||
            colNHeader.toUpperCase().includes('QTD'))
        ) {
          nextRow = { ...nextRow, __COL_N__: nVal };
        } else if (
          mVal !== undefined &&
          mVal !== null &&
          mVal !== '' &&
          (!colMHeader ||
            colMHeader.toUpperCase().includes('MENGE') ||
            colMHeader.toUpperCase().includes('QUANTIDADE') ||
            colMHeader.toUpperCase().includes('QTD'))
        ) {
          nextRow = { ...nextRow, __COL_M__: mVal };
        }
      }

      return nextRow;
    })
    .filter((row) => Object.values(row).some((v) => v !== '' && v !== null && v !== undefined))
    .map((row, idx) => normalizeFupRow(row, idx));

  return { items, sheetName: targetSheetName };
}

export function sanitizeHydratedFupRows(rows: FupItemRow[]): FupItemRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((item) => {
    const processos = Array.isArray(item.processos)
      ? item.processos
      : safeJsonParse<ProcessDetailJson[]>(item.rawJsonStrings?.PROCESSOS_JSON, []);
    const detalhesFiscais = Array.isArray(item.detalhesFiscais)
      ? item.detalhesFiscais
      : safeJsonParse<FiscalDetailJson[]>(item.rawJsonStrings?.DETALHES_FISCAIS_JSON, []);
    const firstProc: ProcessDetailJson = processos[0] || {};
    const lastProc: ProcessDetailJson =
      processos.length > 0 ? processos[processos.length - 1] || firstProc : firstProc;
    const ultimoProc = (
      item.ULTIMO_PROCESSO_IMPORTACAO ||
      lastProc.NUM_PROCESSO ||
      firstProc.NUM_PROCESSO ||
      ''
    ).trim();
    const matchedProc: ProcessDetailJson =
      (ultimoProc &&
        processos.find((p) => String(p?.NUM_PROCESSO || '').trim() === ultimoProc)) ||
      lastProc ||
      firstProc;

    const rawRecord = item as unknown as Record<string, unknown>;
    const pepFields = resolveProjectPepFields({
      rawElementoPep:
        item.ELEMENTO_PEP ||
        item.projectCode ||
        rawRecord['ELEMENTO PEP'] ||
        rawRecord['ELEMENTO_PEP'],
      elementoPepInterno: item.ELEMENTO_PEP_INTERNO,
      descricaoElementoPep: item.DESCRICAO_ELEMENTO_PEP || item.projectDescription,
    });

    const elikz = normalizeElikz(item.ELIKZ ?? rawRecord['ELIKZ']);
    const statusMigo = normalizeStatusMigo(
      item.STATUS_MIGO,
      item.QUANTIDADE_RECEBIDA_LIQUIDA,
      item.QUANTIDADE_PEDIDA
    );
    const statusMiro = normalizeStatusMiro(
      item.STATUS_MIRO,
      Boolean(item.FUP_DOCUMENTOS_MIRO) || (Array.isArray(item.faturas) && item.faturas.length > 0)
    );
    const dataDesembaraco =
      cleanValidIsoDate(item.DATA_DESEMBARACO) ||
      cleanValidIsoDate(matchedProc.DT_DESEMBARACO);
    const auditReceiptStatus = computeAuditReceiptStatus({
      statusMigo,
      statusMiro,
      dataDesembaraco,
      elikz,
    });

    const fiscalJsonDi = detalhesFiscais.reduce(
      (sum, entry) =>
        sum + parseNumber(entry?.QUANTIDADE_DI ?? entry?.FUP_QUANTIDADE_DI),
      0
    );
    const rawDi = parseNumber(item.FUP_QUANTIDADE_DI ?? item.diDeclaredQty) || fiscalJsonDi;
    const qtyRes = resolveEffectiveQuantities({
      poOrderedQty: item.QUANTIDADE_PEDIDA ?? item.poOrderedQty,
      diDeclaredQty: rawDi,
      receivedNetQty: item.QUANTIDADE_RECEBIDA_LIQUIDA ?? item.receivedNetQty,
      statusMigo,
      elikz,
      loekz: item.LOEKZ,
      rawPendingQty: item.QUANTIDADE_PENDENTE,
    });

    return {
      ...item,
      QUANTIDADE_PEDIDA: qtyRes.poOrderedQty,
      QUANTIDADE_RECEBIDA_LIQUIDA: qtyRes.receivedNetQty,
      QUANTIDADE_PENDENTE: qtyRes.effectivePendingQty,
      FUP_QUANTIDADE_DI: qtyRes.diDeclaredQty,
      poOrderedQty: qtyRes.poOrderedQty,
      diDeclaredQty: qtyRes.diDeclaredQty,
      receivedNetQty: qtyRes.receivedNetQty,
      effectiveShipmentQty: qtyRes.effectiveShipmentQty,
      effectivePendingQty: qtyRes.effectivePendingQty,
      qtySource: qtyRes.qtySource,
      overToleranceDelta: qtyRes.overToleranceDelta,
      ELIKZ: elikz,
      STATUS_MIGO: statusMigo,
      STATUS_MIRO: statusMiro,
      auditReceiptStatus,
      auditReceiptLabel: auditReceiptStatus,
      ELEMENTO_PEP: pepFields.ELEMENTO_PEP,
      ELEMENTO_PEP_INTERNO: pepFields.ELEMENTO_PEP_INTERNO,
      DESCRICAO_ELEMENTO_PEP: pepFields.DESCRICAO_ELEMENTO_PEP,
      projectCode: pepFields.projectCode,
      projectDescription: pepFields.projectDescription,
      projectDisplayLabel: pepFields.projectDisplayLabel,
      ULTIMO_PROCESSO_IMPORTACAO: ultimoProc,
      DATA_PEDIDO: cleanValidIsoDate(item.DATA_PEDIDO),
      DATA_PROGRAMACAO_FORNECIMENTO: cleanValidIsoDate(item.DATA_PROGRAMACAO_FORNECIMENTO),
      DATA_ENTREGA_PREVISTA: cleanValidIsoDate(item.DATA_ENTREGA_PREVISTA),
      ULTIMA_DATA_RECEBIMENTO: cleanValidIsoDate(item.ULTIMA_DATA_RECEBIMENTO),
      DATA_ULTIMA_MIRO: cleanValidIsoDate(item.DATA_ULTIMA_MIRO),
      FUP_ATO_CONCESSORIO:
        formatAtoConcessorio(item.FUP_ATO_CONCESSORIO) ||
        formatAtoConcessorio(matchedProc.NUM_ATO_CONCESS),
      NUM_DI: (item.NUM_DI || matchedProc.NUM_DI || '').trim(),
      DATA_DI: cleanValidIsoDate(item.DATA_DI) || cleanValidIsoDate(matchedProc.DT_DI),
      FUP_CANAL_PARAMETRIZACAO:
        normalizeChannel(item.FUP_CANAL_PARAMETRIZACAO) ||
        normalizeChannel(matchedProc.CANAL_PARAMETRIZ),
      CONHECIMENTO_EMBARQUE: (
        item.CONHECIMENTO_EMBARQUE ||
        matchedProc.CONHECIMENTO_EMBARQUE ||
        matchedProc.NUM_CONHECIMENTO ||
        matchedProc.NUM_BL ||
        matchedProc.BL_AWB ||
        matchedProc.NUM_MASTER ||
        ''
      ).trim(),
      FUP_INCOTERM: (item.FUP_INCOTERM || matchedProc.INCO1 || '').trim().toUpperCase(),
      FUP_TIPO_EMBARQUE:
        normalizeModal(item.FUP_TIPO_EMBARQUE) || normalizeModal(matchedProc.TIPO_EMBARQUE),
      ETD:
        cleanValidIsoDate(item.ETD) ||
        cleanValidIsoDate(matchedProc.DT_CONFIRM_EMBARQUE) ||
        cleanValidIsoDate(matchedProc.DT_PREV_EMBARQUE),
      ETA:
        cleanValidIsoDate(item.ETA) ||
        cleanValidIsoDate(matchedProc.DT_EFET_CHEG) ||
        cleanValidIsoDate(matchedProc.DT_PREV_CHEG_NAV),
      FUP_DATA_PRESENCA_CARGA:
        cleanValidIsoDate(item.FUP_DATA_PRESENCA_CARGA) ||
        cleanValidIsoDate(matchedProc.DATA_PRES_CARGA),
      DATA_DESEMBARACO: dataDesembaraco,
      DATA_ENTREGA_MFX:
        cleanValidIsoDate(item.DATA_ENTREGA_MFX) ||
        cleanValidIsoDate(matchedProc.DATA_ENTREGA_MFX) ||
        cleanValidIsoDate(matchedProc.DT_CARGA_NAC) ||
        cleanValidIsoDate(matchedProc.DATA_LIB_RECEB),
      FUP_VALOR_FOB_REAIS_PROCESSO:
        parseNumber(item.FUP_VALOR_FOB_REAIS_PROCESSO) ||
        parseNumber(matchedProc.VALOR_FOB_REAIS),
      FUP_TAXA_DOLAR_PROCESSO:
        parseNumber(item.FUP_TAXA_DOLAR_PROCESSO) || parseNumber(matchedProc.TAXA_DOLAR),
      FUP_TAXA_EURO_PROCESSO:
        parseNumber(item.FUP_TAXA_EURO_PROCESSO) || parseNumber(matchedProc.TAXA_EURO),
      FUP_ARMAZENAGEM_PROCESSO:
        parseNumber(item.FUP_ARMAZENAGEM_PROCESSO) || parseNumber(matchedProc.ARMAZENAGEM),
      FUP_AFRMM_PROCESSO:
        parseNumber(item.FUP_AFRMM_PROCESSO) || parseNumber(matchedProc.AFRMM),
      FUP_CAPATAZIA_PROCESSO:
        parseNumber(item.FUP_CAPATAZIA_PROCESSO) || parseNumber(matchedProc.CAPATAZIA),
      processos,
      detalhesFiscais,
    };
  });
}


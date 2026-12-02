import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  CloudOff,
  CopyCheck,
  Database,
  DollarSign,
  FileCheck2,
  Grid3x3,
  Landmark,
  Layers,
  LogOut,
  Moon,
  Receipt,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Ship,
  Sun,
  Target,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AtoConcessorioMeta,
  ComexFilters,
  DateFilterBasis,
  DrawbackItemGovernance,
  FupItemRow,
  KraljicOverride,
  NumerarioOverride,
  ShipmentOperationalStatus,
  ShipmentOverrides,
  SimilarGroupDecision,
  SwotData,
} from './types/comex';
import { INITIAL_MFX_SEED_DATA } from './data/mfxSeedData';
import { parseFupWorkbook, sanitizeHydratedFupRows } from './utils/sapParser';
import {
  buildDrawbackAnalytics,
  buildMaterialAnalytics,
  buildNumerarioAnalysis,
  buildShipmentProcesses,
  buildShipmentWorthinessAnalysis,
  buildWeeklyDeliverySchedule,
  detectSimilarMaterials,
  extractAvailableYears,
  filterFupItems,
} from './utils/comexEngine';
import { ExecutivePanel } from './components/ExecutivePanel';
import { ShipmentsWorkbench } from './components/ShipmentsWorkbench';
import { OrderStatusMatrix } from './components/OrderStatusMatrix';
import { WeeklyDeliverySchedule } from './components/WeeklyDeliverySchedule';
import { DrawbackControlPanel } from './components/DrawbackControlPanel';
import { PaymentsCashFlow } from './components/PaymentsCashFlow';
import { ImportTaxesPanel } from './components/ImportTaxesPanel';
import { PartnerSwotCenter } from './components/PartnerSwotCenter';
import { SapFupExplorer } from './components/SapFupExplorer';
import { PqrControlPanel } from './components/PqrControlPanel';
import { KraljicMatrixPanel } from './components/KraljicMatrixPanel';
import { SimilarItemsPanel } from './components/SimilarItemsPanel';
import { NumerarioCostsPanel } from './components/NumerarioCostsPanel';
import { ShipmentWorthinessPanel } from './components/ShipmentWorthinessPanel';
import { ComexChartsPanel } from './components/ComexChartsPanel';
import { AUTHORIZED_MFX_USER, LoginScreen } from './components/LoginScreen';
import {
  loadUploadedFupRowsFromCloud,
  loadWorkspaceStateFromCloud,
  saveUploadedFupRowsToCloud,
  saveWorkspaceStateToCloud,
  testConnection,
} from './services/firebase';
import { useI18n } from './i18n/I18nContext';
import { LANGUAGE_OPTIONS } from './i18n/translations';
import { translateDeliveryStatus, translateShipmentStatus } from './i18n/helpers';

const SHIPMENT_STATUS_FILTER_OPTIONS: ShipmentOperationalStatus[] = [
  'AG. PRONTIDAO DA CARGA',
  'EM TRÂNSITO',
  'AG. DESEMBARAÇO',
  'PARADO AG. DRAWBACK',
  'ENTREGUE',
];

type TabId =
  | 'monitoring'
  | 'comexCharts'
  | 'shipments'
  | 'matrix'
  | 'weeklyDelivery'
  | 'drawback'
  | 'pqr'
  | 'kraljic'
  | 'similar'
  | 'numerario'
  | 'worth'
  | 'payments'
  | 'importTaxes'
  | 'partners'
  | 'explorer';

interface AuthSession {
  username: string;
  email?: string;
}

const LS_AUTH_SESSION_KEY = 'mfx_comex_auth_session_v1';
const LS_OVERRIDES_KEY = 'mfx_comex_shipment_overrides_v1';
const LS_QTD_AC_KEY = 'mfx_comex_qtd_ac_overrides_v1';
const LS_AC_META_KEY = 'mfx_comex_ac_meta_v1';
const LS_DRAWBACK_GOV_KEY = 'mfx_comex_drawback_gov_v1';
const LS_SWOT_KEY = 'mfx_comex_custom_swots_v1';
const LS_KRALJIC_KEY = 'mfx_comex_kraljic_overrides_v1';
const LS_SIMILAR_KEY = 'mfx_comex_similar_decisions_v1';
const LS_NUMERARIO_KEY = 'mfx_comex_numerario_overrides_v1';
const LS_FUP_ROWS_KEY = 'mfx_comex_uploaded_fup_rows_v1';
const LS_FUP_LABEL_KEY = 'mfx_comex_uploaded_fup_label_v1';
const LS_THEME_KEY = 'mfx_comex_theme_v2';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const MONTH_KEYS = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
] as const;

const DEFAULT_FILTERS: ComexFilters = {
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

export default function App() {
  const { lang, setLang, tr, fmt } = useI18n();
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    readStorage<AuthSession | null>(LS_AUTH_SESSION_KEY, null)
  );
  const [firebaseReady, setFirebaseReady] = useState<boolean>(true);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'syncing' | 'offline'>('synced');
  const [lastSyncedAtIso, setLastSyncedAtIso] = useState<string | null>(null);
  const cloudHydratedRef = useRef<boolean>(false);

  const [activeTab, setActiveTab] = useState<TabId>('monitoring');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(LS_THEME_KEY);
    return saved ? saved === 'dark' : false;
  });

  const [rawItems, setRawItems] = useState<FupItemRow[]>(() => {
    const cached = readStorage<FupItemRow[] | null>(LS_FUP_ROWS_KEY, null);
    if (Array.isArray(cached) && cached.length > 0) {
      return sanitizeHydratedFupRows(cached);
    }
    return INITIAL_MFX_SEED_DATA;
  });
  const [uploadedSourceLabel, setUploadedSourceLabel] = useState<string | null>(() =>
    readStorage<string | null>(LS_FUP_LABEL_KEY, null)
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadBanner, setUploadBanner] = useState<string | null>(null);
  const dataSourceLabel = uploadedSourceLabel ?? tr.app.baselineDataset;

  const [filters, setFilters] = useState<ComexFilters>(DEFAULT_FILTERS);
  const [selectedProcessRef, setSelectedProcessRef] = useState<string | null>(null);

  const [shipmentOverrides, setShipmentOverrides] = useState<Record<string, ShipmentOverrides>>(() =>
    readStorage(LS_OVERRIDES_KEY, {})
  );
  const [qtdAcOverrides, setQtdAcOverrides] = useState<Record<string, number>>(() =>
    readStorage(LS_QTD_AC_KEY, {})
  );
  const [acMetaMap, setAcMetaMap] = useState<Record<string, AtoConcessorioMeta>>(() =>
    readStorage(LS_AC_META_KEY, {})
  );
  const [drawbackGovMap, setDrawbackGovMap] = useState<Record<string, DrawbackItemGovernance>>(() =>
    readStorage(LS_DRAWBACK_GOV_KEY, {})
  );
  const [customSwots, setCustomSwots] = useState<Record<string, SwotData>>(() =>
    readStorage(LS_SWOT_KEY, {})
  );
  const [kraljicOverrides, setKraljicOverrides] = useState<Record<string, KraljicOverride>>(() =>
    readStorage(LS_KRALJIC_KEY, {})
  );
  const [similarDecisions, setSimilarDecisions] = useState<Record<string, SimilarGroupDecision>>(
    () => readStorage(LS_SIMILAR_KEY, {})
  );
  const [numerarioOverrides, setNumerarioOverrides] = useState<Record<string, NumerarioOverride>>(
    () => readStorage(LS_NUMERARIO_KEY, {})
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(LS_THEME_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    if (authSession) {
      localStorage.setItem(LS_AUTH_SESSION_KEY, JSON.stringify(authSession));
    } else {
      localStorage.removeItem(LS_AUTH_SESSION_KEY);
    }
  }, [authSession]);

  useEffect(() => {
    testConnection().then((ok) => {
      setFirebaseReady(ok);
      if (!ok) setCloudSyncStatus('offline');
    });
  }, []);

  const pushStateToFirebase = useCallback(async () => {
    if (!authSession) return;
    setCloudSyncStatus('syncing');
    try {
      const updatedIso = await saveWorkspaceStateToCloud({
        ownerUsername: authSession.username || AUTHORIZED_MFX_USER,
        ownerEmail: authSession.email,
        uploadedSourceLabel: uploadedSourceLabel || undefined,
        shipmentOverrides,
        qtdAcOverrides,
        acMetaMap,
        drawbackGovMap,
        customSwots,
        kraljicOverrides,
        similarDecisions,
        numerarioOverrides,
      });
      setLastSyncedAtIso(updatedIso);
      setCloudSyncStatus('synced');
      setFirebaseReady(true);
    } catch {
      setCloudSyncStatus('offline');
    }
  }, [
    authSession,
    uploadedSourceLabel,
    shipmentOverrides,
    qtdAcOverrides,
    acMetaMap,
    drawbackGovMap,
    customSwots,
    kraljicOverrides,
    similarDecisions,
    numerarioOverrides,
  ]);

  // Initial Cloud Hydration when authenticated
  useEffect(() => {
    if (!authSession) {
      cloudHydratedRef.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      setCloudSyncStatus('syncing');
      try {
        const cloudState = await loadWorkspaceStateFromCloud();
        if (cancelled) return;

        if (cloudState) {
          if (cloudState.shipmentOverrides) setShipmentOverrides(cloudState.shipmentOverrides);
          if (cloudState.qtdAcOverrides) setQtdAcOverrides(cloudState.qtdAcOverrides);
          if (cloudState.acMetaMap) setAcMetaMap(cloudState.acMetaMap);
          if (cloudState.drawbackGovMap) setDrawbackGovMap(cloudState.drawbackGovMap);
          if (cloudState.customSwots) setCustomSwots(cloudState.customSwots);
          if (cloudState.kraljicOverrides) setKraljicOverrides(cloudState.kraljicOverrides);
          if (cloudState.similarDecisions) setSimilarDecisions(cloudState.similarDecisions);
          if (cloudState.numerarioOverrides) setNumerarioOverrides(cloudState.numerarioOverrides);
          if (cloudState.uploadedSourceLabel) setUploadedSourceLabel(cloudState.uploadedSourceLabel);
          setLastSyncedAtIso(cloudState.updatedAtIso || null);
        }

        // Only query multi-batch FUP rows from Firestore when localStorage cache is empty or differs from cloud label
        const localCachedRows = readStorage<FupItemRow[] | null>(LS_FUP_ROWS_KEY, null);
        const localCachedLabel = readStorage<string | null>(LS_FUP_LABEL_KEY, null);
        const hasValidLocalCache =
          Array.isArray(localCachedRows) &&
          localCachedRows.length > 0 &&
          (!cloudState?.uploadedSourceLabel || localCachedLabel === cloudState.uploadedSourceLabel);

        if (!hasValidLocalCache && cloudState?.uploadedSourceLabel) {
          const cloudFup = await loadUploadedFupRowsFromCloud();
          if (cancelled) return;
          if (cloudFup && cloudFup.rows.length > 0) {
            const sanitizedRows = sanitizeHydratedFupRows(cloudFup.rows);
            setRawItems(sanitizedRows);
            setUploadedSourceLabel(cloudFup.sourceLabel);
            try {
              localStorage.setItem(LS_FUP_ROWS_KEY, JSON.stringify(sanitizedRows));
              localStorage.setItem(LS_FUP_LABEL_KEY, JSON.stringify(cloudFup.sourceLabel));
            } catch {
              // Ignore browser storage quota limits
            }
          }
        }

        cloudHydratedRef.current = true;

        if (!cloudState) {
          const updatedIso = await saveWorkspaceStateToCloud({
            ownerUsername: authSession.username || AUTHORIZED_MFX_USER,
            ownerEmail: authSession.email,
            uploadedSourceLabel: uploadedSourceLabel || undefined,
            shipmentOverrides,
            qtdAcOverrides,
            acMetaMap,
            drawbackGovMap,
            customSwots,
            kraljicOverrides,
            similarDecisions,
            numerarioOverrides,
          });
          if (!cancelled) setLastSyncedAtIso(updatedIso);
        }

        if (!cancelled) {
          setCloudSyncStatus('synced');
          setFirebaseReady(true);
        }
      } catch {
        cloudHydratedRef.current = true;
        if (!cancelled) setCloudSyncStatus('offline');
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authSession]);

  // Automatic debounced sync to Firebase on any workspace state change
  useEffect(() => {
    if (!authSession || !cloudHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void pushStateToFirebase();
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    authSession,
    shipmentOverrides,
    qtdAcOverrides,
    acMetaMap,
    drawbackGovMap,
    customSwots,
    kraljicOverrides,
    similarDecisions,
    numerarioOverrides,
    uploadedSourceLabel,
    pushStateToFirebase,
  ]);

  useEffect(() => {
    localStorage.setItem(LS_OVERRIDES_KEY, JSON.stringify(shipmentOverrides));
  }, [shipmentOverrides]);

  useEffect(() => {
    localStorage.setItem(LS_QTD_AC_KEY, JSON.stringify(qtdAcOverrides));
  }, [qtdAcOverrides]);

  useEffect(() => {
    localStorage.setItem(LS_AC_META_KEY, JSON.stringify(acMetaMap));
  }, [acMetaMap]);

  useEffect(() => {
    localStorage.setItem(LS_DRAWBACK_GOV_KEY, JSON.stringify(drawbackGovMap));
  }, [drawbackGovMap]);

  useEffect(() => {
    localStorage.setItem(LS_SWOT_KEY, JSON.stringify(customSwots));
  }, [customSwots]);

  useEffect(() => {
    localStorage.setItem(LS_KRALJIC_KEY, JSON.stringify(kraljicOverrides));
  }, [kraljicOverrides]);

  useEffect(() => {
    localStorage.setItem(LS_SIMILAR_KEY, JSON.stringify(similarDecisions));
  }, [similarDecisions]);

  useEffect(() => {
    localStorage.setItem(LS_NUMERARIO_KEY, JSON.stringify(numerarioOverrides));
  }, [numerarioOverrides]);

  const filterOptions = useMemo(() => {
    const pepMap = new Map<string, string>();
    const acs = new Set<string>();
    const suppliers = new Set<string>();
    const ncms = new Set<string>();
    const buyers = new Set<string>();
    const statuses = new Set<string>();
    let hasMissingNcm = false;

    for (const item of rawItems) {
      const pepCode = (
        item.ELEMENTO_PEP ||
        item.projectCode ||
        item.ELEMENTO_PEP_INTERNO ||
        item.DESCRICAO_ELEMENTO_PEP ||
        ''
      ).trim();
      if (pepCode) {
        const displayLabel =
          item.projectDisplayLabel ||
          (pepCode !== 'SEM ELEMENTO PEP' &&
          item.DESCRICAO_ELEMENTO_PEP &&
          item.DESCRICAO_ELEMENTO_PEP !== pepCode
            ? `${pepCode} — ${item.DESCRICAO_ELEMENTO_PEP}`
            : pepCode);
        const existing = pepMap.get(pepCode);
        if (!existing || (existing === pepCode && displayLabel !== pepCode)) {
          pepMap.set(pepCode, displayLabel);
        }
      }
      if (item.FUP_ATO_CONCESSORIO) {
        for (const ac of item.FUP_ATO_CONCESSORIO.split(',')) {
          const clean = ac.trim();
          if (clean) acs.add(clean);
        }
      }
      if (item.NOME_FORNECEDOR) suppliers.add(item.NOME_FORNECEDOR);
      if (item.FUP_NCMS) {
        for (const ncm of item.FUP_NCMS.split(',')) {
          const clean = ncm.trim();
          if (clean) ncms.add(clean);
        }
      } else {
        hasMissingNcm = true;
      }
      if (item.NOME_COMPRADOR) buyers.add(item.NOME_COMPRADOR);
      if (item.STATUS_PRAZO_ENTREGA) statuses.add(item.STATUS_PRAZO_ENTREGA);
    }
    return {
      peps: Array.from(pepMap.entries())
        .map(([code, label]) => ({ code, label }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      acs: Array.from(acs).sort(),
      suppliers: Array.from(suppliers).sort(),
      ncms: Array.from(ncms).sort(),
      buyers: Array.from(buyers).sort(),
      statuses: Array.from(statuses).sort(),
      hasMissingNcm,
    };
  }, [rawItems]);

  const availableYears = useMemo(
    () => extractAvailableYears(rawItems, filters.dateField),
    [rawItems, filters.dateField]
  );

  const filteredItems = useMemo(
    () => filterFupItems(rawItems, filters, shipmentOverrides),
    [rawItems, filters, shipmentOverrides]
  );

  const processes = useMemo(
    () => buildShipmentProcesses(filteredItems, shipmentOverrides),
    [filteredItems, shipmentOverrides]
  );

  const deletedCount = useMemo(
    () =>
      rawItems.filter(
        (i) => i.LOEKZ === 'L' || i.STATUS_PRAZO_ENTREGA === 'ITEM EXCLUIDO'
      ).length,
    [rawItems]
  );

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        filters.search ||
          filters.pep ||
          filters.atoConcessorio ||
          filters.supplier ||
          filters.ncm ||
          filters.buyer ||
          filters.status ||
          filters.year ||
          filters.month ||
          !filters.hideDeleted
      ),
    [filters]
  );

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    setUploadBanner(null);
    try {
      const buffer = await file.arrayBuffer();
      const { items, sheetName } = parseFupWorkbook(buffer);
      if (items.length === 0) {
        setUploadError(fmt(tr.app.uploadNoRows, { sheetName, fileName: file.name }));
        return;
      }
      const nextLabel = `${file.name} (${sheetName})`;
      setRawItems(items);
      setFilters(DEFAULT_FILTERS);
      setSelectedProcessRef(null);
      setUploadedSourceLabel(nextLabel);
      try {
        localStorage.setItem(LS_FUP_ROWS_KEY, JSON.stringify(items));
        localStorage.setItem(LS_FUP_LABEL_KEY, JSON.stringify(nextLabel));
      } catch {
        // Ignore browser storage quota limits
      }
      setUploadBanner(
        fmt(tr.app.uploadSuccess, { count: items.length, fileName: file.name, sheetName })
      );
      setCloudSyncStatus('syncing');
      try {
        await saveUploadedFupRowsToCloud(items, nextLabel);
        setCloudSyncStatus('synced');
      } catch {
        setCloudSyncStatus('offline');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : tr.app.uploadErrorFallback);
    }
  };

  const handleSaveOverride = (ref: string, next: ShipmentOverrides) => {
    setShipmentOverrides((prev) => ({
      ...prev,
      [ref]: { ...(prev[ref] || {}), ...next },
    }));
  };

  const handleUpdateQtdAc = (key: string, value: number) => {
    setQtdAcOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveAcMeta = (acNumber: string, meta: AtoConcessorioMeta) => {
    setAcMetaMap((prev) => ({ ...prev, [acNumber]: meta }));
  };

  const handleSaveDrawbackGov = (itemKey: string, gov: DrawbackItemGovernance) => {
    setDrawbackGovMap((prev) => ({ ...prev, [itemKey]: gov }));
  };

  const handleUpdateSwot = (partnerId: string, next: SwotData) => {
    setCustomSwots((prev) => ({ ...prev, [partnerId]: next }));
  };

  const handleSaveKraljicOverride = (
    materialKey: string,
    override: KraljicOverride | null
  ) => {
    setKraljicOverrides((prev) => {
      const next = { ...prev };
      if (!override) {
        delete next[materialKey];
      } else {
        next[materialKey] = override;
      }
      return next;
    });
  };

  const handleSaveSimilarDecision = (
    groupId: string,
    decision: SimilarGroupDecision | null
  ) => {
    setSimilarDecisions((prev) => {
      const next = { ...prev };
      if (!decision) {
        delete next[groupId];
      } else {
        next[groupId] = decision;
      }
      return next;
    });
  };

  const handleSaveNumerarioOverride = (
    id: string,
    override: NumerarioOverride | null
  ) => {
    setNumerarioOverrides((prev) => {
      const next = { ...prev };
      if (!override) {
        delete next[id];
      } else {
        next[id] = override;
      }
      return next;
    });
  };

  const distinctMaterialCount = useMemo(
    () =>
      new Set(
        filteredItems.map((i) => i.MATERIAL || i.DESCRICAO_MATERIAL || i.id)
      ).size,
    [filteredItems]
  );

  const drawbackAlertCount = useMemo(() => {
    const res = buildDrawbackAnalytics(
      filteredItems,
      acMetaMap,
      qtdAcOverrides,
      drawbackGovMap
    );
    return res.kpis.criticalAlertCount;
  }, [filteredItems, acMetaMap, qtdAcOverrides, drawbackGovMap]);

  const similarGroupCount = useMemo(() => {
    const matAnalytics = buildMaterialAnalytics(filteredItems, kraljicOverrides);
    return detectSimilarMaterials(matAnalytics.materials, similarDecisions, 55).totalGroups;
  }, [filteredItems, kraljicOverrides, similarDecisions]);

  const numerarioPendingCount = useMemo(() => {
    const res = buildNumerarioAnalysis(filteredItems, processes, numerarioOverrides, true);
    return res.counts.pendingCashCallCount;
  }, [filteredItems, processes, numerarioOverrides]);

  const worthFlaggedCount = useMemo(() => {
    const res = buildShipmentWorthinessAnalysis(processes, filteredItems, rawItems);
    return res.summary.notWorthItCount + res.summary.reviewCount;
  }, [processes, filteredItems, rawItems]);

  const weeklyDeliveryPendingCardsCount = useMemo(() => {
    const res = buildWeeklyDeliverySchedule(filteredItems, processes, {
      hideReceivedMigo: true,
    });
    return res.allVisibleCards.length;
  }, [filteredItems, processes]);

  const navItems: Array<{
    id: TabId;
    section: 'overview' | 'operations' | 'intelligence';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | string;
  }> = [
    {
      id: 'monitoring',
      section: 'overview',
      label: tr.nav.monitoring,
      icon: Activity,
      badge: filteredItems.filter((i) => i.QUANTIDADE_PENDENTE > 0).length,
    },
    {
      id: 'comexCharts',
      section: 'overview',
      label: tr.nav.comexCharts,
      icon: BarChart3,
      badge: 12,
    },
    {
      id: 'shipments',
      section: 'operations',
      label: tr.nav.shipments,
      icon: Ship,
      badge: processes.length,
    },
    {
      id: 'matrix',
      section: 'operations',
      label: tr.nav.matrix,
      icon: Grid3x3,
    },
    {
      id: 'weeklyDelivery',
      section: 'operations',
      label: tr.nav.weeklyDelivery,
      icon: CalendarDays,
      badge: weeklyDeliveryPendingCardsCount,
    },
    {
      id: 'drawback',
      section: 'operations',
      label: tr.nav.drawback,
      icon: FileCheck2,
      badge: drawbackAlertCount,
    },
    {
      id: 'numerario',
      section: 'operations',
      label: tr.nav.numerario,
      icon: Receipt,
      badge: numerarioPendingCount,
    },
    {
      id: 'worth',
      section: 'operations',
      label: tr.nav.worth,
      icon: Scale,
      badge: worthFlaggedCount,
    },
    {
      id: 'pqr',
      section: 'intelligence',
      label: tr.nav.pqr,
      icon: Layers,
      badge: distinctMaterialCount,
    },
    {
      id: 'kraljic',
      section: 'intelligence',
      label: tr.nav.kraljic,
      icon: Target,
    },
    {
      id: 'similar',
      section: 'intelligence',
      label: tr.nav.similar,
      icon: CopyCheck,
      badge: similarGroupCount,
    },
    {
      id: 'payments',
      section: 'intelligence',
      label: tr.nav.payments,
      icon: DollarSign,
    },
    {
      id: 'importTaxes',
      section: 'intelligence',
      label: tr.nav.importTaxes,
      icon: Landmark,
    },
    {
      id: 'partners',
      section: 'intelligence',
      label: tr.nav.partners,
      icon: Users,
    },
    {
      id: 'explorer',
      section: 'intelligence',
      label: tr.nav.explorer,
      icon: Database,
      badge: rawItems.length,
    },
  ];

  const navSections: Array<{
    key: 'overview' | 'operations' | 'intelligence';
    title: string;
  }> = [
    { key: 'overview', title: tr.nav.sectionOverview },
    { key: 'operations', title: tr.nav.sectionOperations },
    { key: 'intelligence', title: tr.nav.sectionIntelligence },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  if (!authSession) {
    return (
      <LoginScreen
        onLoginSuccess={(username, email) => {
          setAuthSession({ username, email });
        }}
        isDark={isDark}
        onSetTheme={setIsDark}
        firebaseReady={firebaseReady}
      />
    );
  }

  return (
    <div className="min-h-screen flex mfx-ambient-canvas text-slate-900 dark:text-slate-100">
      {/* Collapsible Left Sidebar */}
      <aside
        className={`shrink-0 border-r border-slate-200/85 dark:border-slate-800/85 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl flex flex-col transition-all duration-200 shadow-sm ${
          sidebarCollapsed ? 'w-18' : 'w-68'
        }`}
      >
        <div className="h-16 px-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20 shrink-0">
              <Ship className="w-4 h-4" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate block">
                  {tr.app.brand}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
                  MFX do Brasil · Comex Suite
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? tr.app.expandSidebar : tr.app.collapseSidebar}
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto" aria-label={tr.app.navAriaLabel}>
          {navSections.map((section) => {
            const sectionItems = navItems.filter((i) => i.section === section.key);
            return (
              <div key={section.key} className="space-y-1">
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 tracking-tight">
                    {section.title}
                  </div>
                )}
                {sectionItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-md shadow-cyan-600/20'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/90 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && item.badge !== undefined && (
                        <span
                          className={`font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-lg ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="p-3.5 m-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
            <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
              {dataSourceLabel}
            </div>
            <div className="font-mono tabular-nums text-[10px]">
              {fmt(tr.app.datasetFooter, {
                visible: filteredItems.length,
                deleted: deletedCount,
              })}
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80 px-5 py-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white whitespace-nowrap truncate">
                {activeNav.label}
              </h1>
              <span className="hidden sm:inline text-xs text-slate-300 dark:text-slate-700">/</span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
                {tr.app.systemSubtitle}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Explicit Light / Dark Theme Segmented Control */}
              <div
                role="group"
                aria-label={tr.app.themeGroupLabel}
                className="inline-flex items-center rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-100/90 dark:bg-slate-950 p-0.5 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setIsDark(false)}
                  aria-pressed={!isDark}
                  title={tr.app.switchToLight}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    !isDark
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span>{tr.app.lightModeLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDark(true)}
                  aria-pressed={isDark}
                  title={tr.app.switchToDark}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{tr.app.darkModeLabel}</span>
                </button>
              </div>

              {/* Language Switcher */}
              <div
                role="group"
                aria-label={tr.app.languageGroupLabel}
                className="inline-flex items-center rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-100/90 dark:bg-slate-950 p-0.5 shrink-0"
              >
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = lang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLang(opt.code)}
                      aria-pressed={active}
                      title={opt.name}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Firebase Cloud Sync Badge & Manual Sync Button */}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap ${
                  cloudSyncStatus === 'synced'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : cloudSyncStatus === 'syncing'
                      ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
                title={
                  lastSyncedAtIso
                    ? `${tr.auth.cloudSyncedBadge} (${lastSyncedAtIso})`
                    : tr.auth.cloudSyncedBadge
                }
              >
                {cloudSyncStatus === 'synced' ? (
                  <CloudCheck className="w-3.5 h-3.5 shrink-0" />
                ) : cloudSyncStatus === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : (
                  <CloudOff className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden xl:inline">
                  {cloudSyncStatus === 'synced'
                    ? tr.auth.cloudSyncedBadge
                    : cloudSyncStatus === 'syncing'
                      ? tr.auth.cloudSyncingBadge
                      : tr.auth.cloudOfflineBadge}
                </span>
                <button
                  type="button"
                  onClick={() => void pushStateToFirebase()}
                  title={tr.auth.saveCloudBtn}
                  className="px-1.5 py-0.5 rounded-md bg-white/70 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800 text-[10px] font-bold transition-colors cursor-pointer"
                >
                  {tr.auth.saveCloudBtn}
                </button>
              </div>

              {/* Operator Badge */}
              <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/80 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                <UserCheck className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <span>{fmt(tr.auth.loggedAs, { user: authSession.username })}</span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                aria-label={tr.app.uploadAriaLabel}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white shadow-sm shadow-cyan-600/20 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {tr.app.uploadBtn}
              </button>

              <button
                type="button"
                onClick={() => setAuthSession(null)}
                aria-label={tr.auth.logoutBtn}
                title={tr.auth.logoutBtn}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tr.auth.logoutBtn}</span>
              </button>
            </div>
          </div>

          {/* Global Multi-Filters & Deleted SAP Toggle */}
          <div className="mt-3 p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-100/70 dark:bg-slate-950/60 flex flex-wrap items-center gap-1.5">
            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label={tr.app.searchAriaLabel}
                placeholder={tr.app.searchPlaceholder}
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 shadow-2xs"
              />
            </div>

            <select
              aria-label={tr.app.filterPep}
              value={filters.pep}
              onChange={(e) => setFilters((f) => ({ ...f, pep: e.target.value }))}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[195px] shadow-2xs"
            >
              <option value="">{tr.app.allProjects}</option>
              {filterOptions.peps.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              aria-label={tr.app.filterAc}
              value={filters.atoConcessorio}
              onChange={(e) => setFilters((f) => ({ ...f, atoConcessorio: e.target.value }))}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[120px] shadow-2xs"
            >
              <option value="">{tr.app.allAcs}</option>
              <option value="__MISSING__">{tr.app.missingAc}</option>
              {filterOptions.acs.map((ac) => (
                <option key={ac} value={ac}>
                  AC {ac}
                </option>
              ))}
            </select>

            <select
              aria-label={tr.app.filterSupplier}
              value={filters.supplier}
              onChange={(e) => setFilters((f) => ({ ...f, supplier: e.target.value }))}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[140px] shadow-2xs"
            >
              <option value="">{tr.app.allSuppliers}</option>
              {filterOptions.suppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label={tr.app.filterNcm}
              value={filters.ncm}
              onChange={(e) => setFilters((f) => ({ ...f, ncm: e.target.value }))}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[120px] shadow-2xs"
            >
              <option value="">{tr.app.allNcms}</option>
              {filterOptions.hasMissingNcm && <option value="__MISSING__">{tr.app.noNcm}</option>}
              {filterOptions.ncms.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>

            <select
              aria-label={tr.app.filterBuyer}
              value={filters.buyer}
              onChange={(e) => setFilters((f) => ({ ...f, buyer: e.target.value }))}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[130px] shadow-2xs"
            >
              <option value="">{tr.app.allBuyers}</option>
              {filterOptions.buyers.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              aria-label={tr.app.filterStatus}
              value={filters.status}
              onChange={(e) => {
                const nextStatus = e.target.value;
                setFilters((f) => ({
                  ...f,
                  status: nextStatus,
                  hideDeleted: nextStatus === 'ITEM EXCLUIDO' ? false : f.hideDeleted,
                }));
              }}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[160px] shadow-2xs"
            >
              <option value="">{tr.app.allStatus}</option>
              {filterOptions.statuses.map((st) => (
                <option key={st} value={st}>
                  {translateDeliveryStatus(st, lang)}
                </option>
              ))}
              {SHIPMENT_STATUS_FILTER_OPTIONS.map((st) => (
                <option key={`SHIPMENT::${st}`} value={`SHIPMENT::${st}`}>
                  {translateShipmentStatus(st, lang)}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs shrink-0">
              <Calendar className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <select
                aria-label={tr.app.dateBasisAriaLabel}
                title={tr.app.dateBasisTitle}
                value={filters.dateField}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, dateField: e.target.value as DateFilterBasis }))
                }
                className="py-1 pr-1 text-xs bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="OPS" className="bg-white dark:bg-slate-900">{tr.app.dateBasisOps}</option>
                <option value="PO" className="bg-white dark:bg-slate-900">{tr.app.dateBasisPo}</option>
                <option value="ETD" className="bg-white dark:bg-slate-900">{tr.app.dateBasisEtd}</option>
                <option value="ETA" className="bg-white dark:bg-slate-900">{tr.app.dateBasisEta}</option>
                <option value="DI" className="bg-white dark:bg-slate-900">{tr.app.dateBasisDi}</option>
                <option value="DELIVERY" className="bg-white dark:bg-slate-900">{tr.app.dateBasisDelivery}</option>
              </select>
              <span className="h-3.5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
              <select
                aria-label={tr.app.filterYear}
                value={filters.year}
                onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value }))}
                className="py-1 px-1 text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-white dark:bg-slate-900">{tr.app.allYears}</option>
                {filters.year && !availableYears.includes(filters.year) && (
                  <option value={filters.year} className="bg-white dark:bg-slate-900">
                    {filters.year}
                  </option>
                )}
                {availableYears.map((y) => (
                  <option key={y} value={y} className="bg-white dark:bg-slate-900">
                    {y}
                  </option>
                ))}
              </select>
              <span className="h-3.5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
              <select
                aria-label={tr.app.filterMonth}
                value={filters.month}
                onChange={(e) => setFilters((f) => ({ ...f, month: e.target.value }))}
                className="py-1 pl-1 text-xs bg-transparent text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-white dark:bg-slate-900">{tr.app.allMonths}</option>
                {MONTH_KEYS.map((m) => (
                  <option key={m} value={m} className="bg-white dark:bg-slate-900">
                    {tr.months[m]}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0 shadow-2xs">
              <input
                type="checkbox"
                checked={filters.hideDeleted}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setFilters((f) => ({
                    ...f,
                    hideDeleted: checked,
                    status: checked && f.status === 'ITEM EXCLUIDO' ? '' : f.status,
                  }));
                }}
                className="accent-cyan-600 rounded"
              />
              <span>{tr.app.hideDeleted}</span>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_FILTERS)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {tr.app.reset}
              </button>
            )}
          </div>
        </header>

        {/* Notifications for File Upload */}
        {(uploadError || uploadBanner) && (
          <div className="px-5 pt-4">
            {uploadError && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs">
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  aria-label={tr.app.dismissError}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {uploadBanner && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
                <span>{uploadBanner}</span>
                <button
                  type="button"
                  onClick={() => setUploadBanner(null)}
                  aria-label={tr.app.dismissMessage}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-5">
          {activeTab === 'monitoring' && (
            <ExecutivePanel
              items={filteredItems}
              processes={processes}
              activeNcmFilter={filters.ncm}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={() => setFilters(DEFAULT_FILTERS)}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
              onFilterByNcm={(ncm) => {
                const nextVal = ncm === 'SEM NCM' ? '__MISSING__' : ncm;
                setFilters((f) => ({ ...f, ncm: f.ncm === nextVal ? '' : nextVal }));
              }}
            />
          )}

          {activeTab === 'comexCharts' && (
            <ComexChartsPanel
              items={filteredItems}
              processes={processes}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'shipments' && (
            <ShipmentsWorkbench
              processes={processes}
              overrides={shipmentOverrides}
              onSaveOverride={handleSaveOverride}
              selectedProcessRef={selectedProcessRef}
              onSelectProcessRef={setSelectedProcessRef}
            />
          )}

          {activeTab === 'matrix' && (
            <OrderStatusMatrix
              items={filteredItems}
              overrides={shipmentOverrides}
              qtdAcOverrides={qtdAcOverrides}
              onUpdateQtdAc={handleUpdateQtdAc}
            />
          )}

          {activeTab === 'weeklyDelivery' && (
            <WeeklyDeliverySchedule
              items={filteredItems}
              processes={processes}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'drawback' && (
            <DrawbackControlPanel
              items={filteredItems}
              acMetaMap={acMetaMap}
              qtdAcOverrides={qtdAcOverrides}
              governanceMap={drawbackGovMap}
              onSaveAcMeta={handleSaveAcMeta}
              onUpdateQtdAc={handleUpdateQtdAc}
              onSaveGovernance={handleSaveDrawbackGov}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'pqr' && (
            <PqrControlPanel
              items={filteredItems}
              kraljicOverrides={kraljicOverrides}
              onSaveKraljicOverride={handleSaveKraljicOverride}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'kraljic' && (
            <KraljicMatrixPanel
              items={filteredItems}
              kraljicOverrides={kraljicOverrides}
              onSaveKraljicOverride={handleSaveKraljicOverride}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'similar' && (
            <SimilarItemsPanel
              items={filteredItems}
              kraljicOverrides={kraljicOverrides}
              similarDecisions={similarDecisions}
              onSaveSimilarDecision={handleSaveSimilarDecision}
              onSaveKraljicOverride={handleSaveKraljicOverride}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'numerario' && (
            <NumerarioCostsPanel
              items={filteredItems}
              processes={processes}
              numerarioOverrides={numerarioOverrides}
              onSaveNumerarioOverride={handleSaveNumerarioOverride}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'worth' && (
            <ShipmentWorthinessPanel
              processes={processes}
              items={filteredItems}
              allItems={rawItems}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'payments' && (
            <PaymentsCashFlow items={filteredItems} processes={processes} />
          )}

          {activeTab === 'importTaxes' && (
            <ImportTaxesPanel
              items={filteredItems}
              allItems={rawItems}
              processes={processes}
              onSelectProcess={(ref) => {
                setSelectedProcessRef(ref);
                setActiveTab('shipments');
              }}
            />
          )}

          {activeTab === 'partners' && (
            <PartnerSwotCenter
              items={filteredItems}
              processes={processes}
              customSwots={customSwots}
              onUpdateSwot={handleUpdateSwot}
            />
          )}

          {activeTab === 'explorer' && (
            <SapFupExplorer
              items={filteredItems}
              dataSourceLabel={dataSourceLabel}
              onUploadFile={handleFileUpload}
              onResetToSeed={() => {
                setRawItems(INITIAL_MFX_SEED_DATA);
                setFilters(DEFAULT_FILTERS);
                setSelectedProcessRef(null);
                setUploadedSourceLabel(null);
                localStorage.removeItem(LS_FUP_ROWS_KEY);
                localStorage.removeItem(LS_FUP_LABEL_KEY);
                setUploadBanner(tr.app.restoredSeedBanner);
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}

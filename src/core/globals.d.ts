// Ambient cross-module declarations for concatenated browser bundle (P.9)

interface Document {
  ariaNotify?: (message: string, options?: any) => void;
}

type SyncHttpError = Error & {
  code?: string;
  isNetworkError?: boolean;
  httpStatus?: number;
  isServerError?: boolean;
};

declare const SCHEMA_PL40: any;
declare const DEFAULT_MACHINE_CATALOG: string[];
declare const BIOMECHANICAL_AXES: Array<{ key: string; label: string; fullName: string; angleDeg: number }>;
declare const CATALOG_AXIS_OPTIONS: Array<{ key: string; label: string; fullName: string }>;
declare const EXPLICIT_MACHINE_AXIS_MAP: Record<string, string>;
declare let MACHINE_CATALOG: string[];
declare const DEFAULT_BASE_SETS: any[];
declare let LAST_WORKOUT_DATE_SHORT: string;
declare let LAST_WORKOUT_DATE_FULL: string;
declare let LAST_WORKOUT_SETS: any[];
declare const APP_VERSION: string;
declare const DEFAULT_WEBHOOK_URL: string;
declare const SHEETS_WEBHOOK_STORAGE_KEY: string;
declare const SHEETS_LAST_CI_WEBHOOK_KEY: string;
declare const SHEETS_TOKEN_STORAGE_KEY: string;
declare const USER_PROFILE_STORAGE_KEY: string;
declare const SNAPSHOT_STORAGE_KEY: string;
declare const CLOUD_HISTORY_CACHE_KEY: string;
declare const PENDING_QUEUE_KEY: string;
declare const DEAD_LETTER_QUEUE_KEY: string;
declare const APPS_SCRIPT_REPO_URL: string;
declare const IDB_NAME: string;
declare const IDB_VERSION: number;
declare const IDB_STORE: string;
declare const IDB_HR_SESSIONS_STORE: string;
declare const HR_SESSIONS_RETENTION_DAYS: number;
declare const FORM_FIELD_IDS: string[];
declare const BIO_EDIT_FIELDS: string[];
declare const HIIT_EDIT_FIELDS: string[];
declare const DEEP_SYNC_DEBOUNCE_MS: number;
declare const DUPLICATE_WINDOW_MS: number;
declare const LUCIDE_ICONS: Record<string, string>;

// UI & Chart cross-module entrypoints (loaded in dist/index.html after src/core/)
declare function renderBisets(): void;
declare function updateSummaryMetrics(): void;
declare function updatePresetHeaderCards(): void;
declare function updatePresetButtonsUI(preset: string): void;
declare function loadSessionPreset(preset: string): void;
declare function applySessionPresetData(preset: string, shouldSync?: boolean): void;
declare function applySmartDeloadSession(): void;
declare function hasOngoingWorkoutProgress(): boolean;
declare function toggleAllBisets(collapse?: boolean): void;
declare function addCustomBiset(): void;
declare function removeBiset(bisetId: number): void;
declare function toggleBisetCollapse(bisetId: number): void;
declare function toggleBisetCompleted(bisetId: number): void;
declare function addExerciseToSet(bisetId: number): void;
declare function removeExerciseFromSet(serieIdx: number): void;
declare function adjustWeight(serieIdx: number, delta: number): void;
declare function adjustReps(serieIdx: number, delta: number): void;
declare function setExactWeight(serieIdx: number, value: any): void;
declare function setExactReps(serieIdx: number, value: any): void;
declare function updateSetMachine(serieIdx: number, machine: string): void;
declare function toggleSetRir(serieIdx: number, rir: number): void;
declare function openResetConfirmModal(): void;
declare function openSessionProtectModal(...args: any[]): void;
declare function closeSessionProtectModal(): void;

declare function switchCardioMode(mode: string, shouldSync?: boolean): void;
declare function stepHiitField(fieldId: string, delta: number): void;
declare function updateHiitAnalysis(): void;
declare function updateZ2Analysis(): void;
declare function setZone2Surface(surface: string, shouldSync?: boolean): void;

declare function connectBleHeartRate(): void;
declare function disconnectBleHeartRate(): void;
declare function markNextHiitInterval(): void;
declare function startAutoHrr60Capture(): void;
declare function finishLiveBleSessionAndAutoFill(): void;
declare function renderLiveHrPanel(): void;
declare function openMorningReadinessModal(): void;
declare function closeMorningReadinessModal(): void;
declare function startMorningRmssdCapture(): void;
declare function updateMorningReadinessPreview(): void;
declare function saveMorningReadinessEntry(): void;
declare function collectMorningReadinessDraft(): any;

declare function stepBioField(fieldId: string, delta: number, decimals?: number): void;
declare function autoCalcBMI(force?: boolean): void;
declare function updateBioAnalysis(): void;
declare function updateMotorReadinessUI(): any;
declare function openReadinessBottomSheet(): void;
declare function closeReadinessBottomSheet(): void;
declare function populateProfileModalInputs(): void;
declare function applyTanakaMaxHrInModal(): void;
declare function previewProfileZonesInModal(): void;

declare function renderCatalogList(): void;
declare function saveCatalog(): void;
declare function addCatalogExercise(): void;
declare function removeCatalogExercise(idx: number): void;
declare function changeCatalogMachineAxis(idx: number, axis: string): void;
declare function openCatalogMachineChart(idx: number): void;
declare function resetCatalogDefault(): void;

declare function renderDashboard(): void;
declare function setDashboardPeriod(period: string, shouldSync?: boolean): void;
declare function setDashboardCardioLens(lens: string): void;
declare function setDashboardZ2SurfaceFilter(surface: string): void;
declare function setDashboardBioLens(lens: string): void;
declare function inspectHeatmapCell(cellEl: HTMLElement): void;
declare function hideChartTooltip(chartId: string, immediate?: boolean): void;

declare function openCloudHistoryModal(tableKey?: string): void;
declare function closeCloudHistoryModal(): void;
declare function setHistoryModalTable(tableKey: string): void;
declare function setHistoryModalQuery(query: string): void;
declare function exportActiveHistoryTableCsv(mode?: string): void;
declare function startEditHistoryRecord(tableKey: string, id: string): void;
declare function saveEditHistoryRecord(tableKey: string, id: string): void;
declare function cancelEditHistoryRecord(): void;
declare function requestDeleteHistoryRecord(tableKey: string, id: string): void;
declare function undoPendingHistoryDelete(): void;

// Ambient bridge used ONLY by tsconfig.strict.json when typechecking pure data/science/BLE/CRUD modules
// in isolation from UI/persistence/sync modules. tsconfig.json continues checking all 24 src/ files directly.

declare var appState: Record<string, any>;
declare var dashboardData: {
  bioHistory: Array<Record<string, any>>;
  hiitSessions: Array<Record<string, any>>;
  z2Sessions: Array<Record<string, any>>;
  hypertrophySessions: Array<Record<string, any>>;
  sessions: Array<Record<string, any>>;
  readinessHistory: Array<Record<string, any>>;
  lastSyncedAt: string | null;
};

declare function showToast(msg: string, isError?: boolean, opts?: Record<string, any>): void;
declare function saveCloudHistoryCache(): void;
declare function updateMotorReadinessUI(): void;
declare function renderDashboard(): void;
declare function updateSummaryMetrics(): void;
declare function enqueuePendingSync(payload: Record<string, any>): Record<string, any>;
declare function postToSheetsWebhook(payload: Record<string, any>): Promise<Record<string, any>>;
declare function classifySyncError(err: any): string;

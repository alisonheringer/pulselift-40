// Ambient browser & domain declarations for concatenated browser bundle (P.9 / Onda 12 -> Onda 15)

interface Document {
  ariaNotify?: (message: string, options?: any) => void;
}

interface Navigator {
  bluetooth?: {
    requestDevice: (options: any) => Promise<any>;
  };
}

type SyncHttpError = Error & {
  code?: string;
  isNetworkError?: boolean;
  httpStatus?: number;
  isServerError?: boolean;
};

interface UserProfile {
  heightCm: number;
  birthYear: number;
  restingHr: number;
  maxHr: number;
  restingHrConfigured: boolean;
  sex: 'M' | 'F';
  weeklyForcaTarget: number;
  weeklyHiitTarget: number;
  weeklyZ2MinTarget: number;
}

interface WorkoutSet {
  id?: string;
  sessionId?: string;
  serie?: number;
  biset?: number;
  order?: string;
  axis?: string;
  machine: string;
  weight: number;
  reps: number;
  rir?: number | null;
  badge?: string;
  completed?: boolean;
  tonnage?: number;
  e1rm?: number;
  dateISO?: string;
  lastW?: number | null;
  lastR?: number | null;
}

interface HypertrophySession {
  id?: string;
  sessionId?: string;
  dateISO: string;
  date?: string;
  tonnage: number;
  reps: number;
  setsCount: number;
  peak1RM: number;
  avg1RM: number;
  sets: WorkoutSet[];
}

interface SessionLogEntry {
  id?: string;
  dateISO: string;
  date?: string;
  type: string;
  durationMin: number | null;
  srpe: number | null;
  load: number | null;
  notes?: string;
}

interface HiitSession {
  id?: string;
  sessionId?: string;
  dateISO: string;
  date?: string;
  createdAt?: string;
  rowIndex?: number;
  speedTiro: number;
  speedDesc: number | null;
  fcMedia: number | null;
  fcPico: number | null;
  fcFinal: number | null;
  hrr60: number | null;
  fonte?: string;
  protocolo?: string;
  intervalPeaks?: string;
  timeAbove85s?: number | null;
  hrSource?: string;
  dropBpm?: number | null;
  notes?: string;
}

interface Z2Session {
  id?: string;
  sessionId?: string;
  dateISO: string;
  date?: string;
  createdAt?: string;
  rowIndex?: number;
  dist: number;
  timeMin: number | null;
  pace?: string;
  speed: number;
  fc: number | null;
  fcFirstHalf?: number | null;
  fcSecondHalf?: number | null;
  driftPct?: number | null;
  fcMax?: number | null;
  timeInZoneSec?: number | null;
  hrSource?: string;
  notes?: string;
}

interface BioEntry {
  id?: string;
  date: string;
  dateISO?: string;
  weight: number;
  bmi: number | null;
  fat: number | null;
  muscle: number | null;
  rm: number | null;
  age: number | null;
  visceral: number | null;
}

interface ReadinessEntry {
  id?: string;
  dateISO: string;
  date?: string;
  restingHr: number | null;
  rmssd: number | null;
  sleepHours: number | null;
  sleepQuality: number | null;
  soreness: number | null;
  energy: number | null;
}

interface BleHiitTelemetry {
  hrSource?: string;
  hrr60Fonte?: string;
  hrr60Protocolo?: string;
  fcPico?: number | null;
  intervalPeaks?: string;
  timeAbove85s?: number | null;
}

interface BleZ2Telemetry {
  hrSource?: string;
  timeInZoneSec?: number | null;
}

interface BleLiveTelemetry {
  hiit: BleHiitTelemetry | null;
  z2: BleZ2Telemetry | null;
}

interface Hrr60Result {
  available: boolean;
  peakEndBpm?: number | null;
  hrAt60Bpm?: number | null;
  dropBpm?: number | null;
  fonte?: string;
  protocolo?: string;
  protocol?: string;
  alert?: boolean;
  reason?: string;
}

interface LiveHrState {
  status: string;
  deviceName: string;
  currentBpm: number | null;
  startedAt: number | null;
  samples: Array<{ ts: number; bpm: number }>;
  rrIntervalsMs: number[];
  intervalMarks: number[];
  effortEndTs: number | null;
  hrr60State: string;
  hrr60Result: Hrr60Result | null;
  hrr60Timer: ReturnType<typeof setTimeout> | null;
  morningCaptureActive: boolean;
  morningSamples: Array<{ ts: number; bpm: number }>;
  morningRrMs: number[];
  morningTimer: ReturnType<typeof setTimeout> | null;
}

interface AppState {
  activeTab: string;
  activePreset: string;
  cardioMode: string;
  z2Surface: string;
  dashboardPeriod: string;
  dashboardHipLens: string;
  dashboardCardioLens: string;
  dashboardZ2SurfaceFilter: string;
  dashboardBioLens: string;
  dashboardSelectedMachine: string;
  collapsedBisets: Record<string, boolean>;
  customBaseSets: WorkoutSet[];
  sets: WorkoutSet[];
  sheetsWebhookUrl: string;
  sheetsApiToken: string;
  remoteSchemaVersion: string;
  lastCloudSyncISO: string;
  userProfile: UserProfile;
  machineAxisOverrides: Record<string, string>;
  machineTypeOverrides: Record<string, string>;
  liveBleTelemetry: BleLiveTelemetry;
  bioDirty: boolean;
  hiitDirty: boolean;
  updatedAt: number;
}

interface DashboardData {
  hypertrophySessions: HypertrophySession[];
  sessions: SessionLogEntry[];
  hiitSessions: HiitSession[];
  z2Sessions: Z2Session[];
  bioHistory: BioEntry[];
  readinessHistory: ReadinessEntry[];
}

interface GarminParsedFit {
  ok: boolean;
  chainCount: number;
  messageCount: number;
  messages: Array<Record<string, any>>;
}

interface GarminClassifiedActivity {
  kind: 'hiit4x4' | 'zona2' | 'forca' | 'monitor' | 'sleep' | 'unknown';
  dateISO: string;
  startTimeHHMM: string | null;
  lateNightAlert?: boolean;
  durationMin?: number;
  durationExactMin?: number;
  distKm?: number;
  speedKmh?: number;
  hasGps?: boolean;
  treadmillSpeedNeedsManual?: boolean;
  speedTiroWatch?: number;
  speedDescWatch?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  fcFinal?: number | null;
  hrr60?: number | null;
  dropBpm?: number | null;
  protocolo?: 'ativo' | 'passivo';
  intervalPeaks?: string;
  timeAbove85Sec?: number;
  fcFirstHalf?: number | null;
  fcSecondHalf?: number | null;
  driftPct?: number | null;
  timeInZoneSec?: number;
  avgCadenceSpm?: number | null;
  calories?: number | null;
  garminVo2Max?: number | null;
  garminLoad?: number | null;
  isThresholdRun?: boolean;
  restingHrDaily?: number | null;
  restingHr7d?: number | null;
  sleepWindowHours?: number | null;
  noteTag?: string;
}

interface BioConversionAnchor {
  refWeightKg?: number;
  femaleFatPctRef?: number;
  femaleMusclePctRef?: number;
  maleFatPctAnchor?: number;
  maleMusclePctAnchor?: number;
  maleRmAnchor?: number;
  maleBodyAgeAnchor?: number;
  maleVisceralAnchor?: number;
}

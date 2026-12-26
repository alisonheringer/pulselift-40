const SCHEMA_PL40 = {
  version: '2.1.0',
  tables: {
    hipertrofia: {
      sheet: 'Treinos',
      startCol: 2,
      minDataRow: 10,
      columns: ['Data', 'Ordem da Serie', 'Exercicio / Maquina', 'Carga (kg)', 'Repeticoes', 'Tonelagem (kg)', '1RM Estimado (kg)']
    },
    hiit4x4: {
      sheet: 'Treinos',
      startCol: 10,
      minDataRow: 10,
      columns: ['Data', 'Pace dos Tiros (km/h)', 'Pace do Descanso (km/h)', 'FC Media (bpm)', 'FC Final 2min (bpm)', 'HRR60 (bpm)', 'Observacoes']
    },
    zona2: {
      sheet: 'Treinos',
      startCol: 18,
      minDataRow: 10,
      columns: ['Data', 'Distancia (km)', 'Tempo (min)', 'Pace Medio', 'FC Media (bpm)', 'FC Maxima (bpm)', 'Observacoes']
    },
    impedancia: {
      sheet: 'Página1',
      startCol: 1,
      minDataRow: 2,
      columns: ['Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat']
    }
  }
};

const DEFAULT_MACHINE_CATALOG = [
  'Arm curl',
  'Leg extension',
  'Shoulder press',
  'Leg press',
  'Lat machine',
  'Leg curl',
  'Pectoral',
  'Low row',
  'Chest press',
  'Hack squat / Agachamento',
  'Romanian deadlift (RDL)',
  'Abdominal crunch'
];

let MACHINE_CATALOG = [...DEFAULT_MACHINE_CATALOG];

const DEFAULT_BASE_SETS = [
  { serie: 1,  biset: 1, axis: 'Superior', machine: 'Arm curl',       weight: 30, reps: 10, badge: '' },
  { serie: 2,  biset: 1, axis: 'Inferior', machine: 'Leg extension',  weight: 40, reps: 10, badge: '' },
  { serie: 3,  biset: 2, axis: 'Superior', machine: 'Shoulder press', weight: 30, reps: 10, badge: '' },
  { serie: 4,  biset: 2, axis: 'Inferior', machine: 'Leg press',      weight: 75, reps: 10, badge: '' },
  { serie: 5,  biset: 3, axis: 'Superior', machine: 'Lat machine',    weight: 55, reps: 10, badge: '' },
  { serie: 6,  biset: 3, axis: 'Inferior', machine: 'Leg curl',       weight: 35, reps: 10, badge: '' },
  { serie: 7,  biset: 4, axis: 'Superior', machine: 'Pectoral',       weight: 20, reps: 10, badge: '' },
  { serie: 8,  biset: 4, axis: 'Inferior', machine: 'Leg extension',  weight: 40, reps: 10, badge: '' },
  { serie: 9,  biset: 5, axis: 'Superior', machine: 'Low row',        weight: 70, reps: 10, badge: '' },
  { serie: 10, biset: 5, axis: 'Inferior', machine: 'Leg press',      weight: 75, reps: 10, badge: '' },
  { serie: 11, biset: 6, axis: 'Superior', machine: 'Chest press',    weight: 55, reps: 10, badge: '' },
  { serie: 12, biset: 6, axis: 'Inferior', machine: 'Leg curl',       weight: 35, reps: 10, badge: '' },
  { serie: 13, biset: 7, axis: 'Superior', machine: 'Arm curl',       weight: 30, reps: 10, badge: '' },
  { serie: 14, biset: 7, axis: 'Inferior', machine: 'Leg extension',  weight: 40, reps: 10, badge: '' }
];

let LAST_WORKOUT_DATE_SHORT = '';
let LAST_WORKOUT_DATE_FULL = '';
let LAST_WORKOUT_SETS = JSON.parse(JSON.stringify(DEFAULT_BASE_SETS));

// Configuracao de nuvem fica exclusivamente no armazenamento local do usuario (seguro para GitHub Pages publico)
const APP_VERSION = '2.1.0';
const DEFAULT_WEBHOOK_URL = '';
const SHEETS_WEBHOOK_STORAGE_KEY = 'pulselift40_sheets_webhook';
const SHEETS_LAST_CI_WEBHOOK_KEY = 'pulselift40_last_ci_webhook';
const SHEETS_TOKEN_STORAGE_KEY = 'pulselift40_sheets_token';
const USER_PROFILE_STORAGE_KEY = 'pulselift40_user_profile_v1';
const SNAPSHOT_STORAGE_KEY = 'pulselift40_snapshot_v5';
const CLOUD_HISTORY_CACHE_KEY = 'pulselift40_cloud_history_v3';
const PENDING_QUEUE_KEY = 'pulselift40_pending_queue_v1';
const DEAD_LETTER_QUEUE_KEY = 'pulselift40_dead_letter_v1';
const APPS_SCRIPT_REPO_URL = 'https://github.com/alisonheringer/pulselift-40/blob/main/apps-script/Code.gs';
const IDB_NAME = 'PulseLift40DB';
const IDB_STORE = 'snapshots';

const FORM_FIELD_IDS = [
  'workoutDate',
  'hiitDate', 'hiitSpeedTiro', 'hiitSpeedDesc', 'hiitFcMedia', 'hiitFcFinal', 'hiitHrr60', 'hiitNotes',
  'z2Date', 'z2Dist', 'z2Speed', 'z2Fc', 'z2FcMax', 'z2Notes',
  'bioDate', 'bioWeight', 'bioBmi', 'bioFat', 'bioMuscle', 'bioRm', 'bioAge', 'bioVisceral'
];
const BIO_EDIT_FIELDS = ['bioWeight', 'bioBmi', 'bioFat', 'bioMuscle', 'bioRm', 'bioAge', 'bioVisceral'];
const HIIT_EDIT_FIELDS = ['hiitSpeedTiro', 'hiitSpeedDesc', 'hiitFcMedia', 'hiitFcFinal', 'hiitHrr60', 'hiitNotes'];
const DEEP_SYNC_DEBOUNCE_MS = 350;
const DUPLICATE_WINDOW_MS = 10000;

// Historicos iniciam vazios e sao preenchidos exclusivamente pela planilha real / cache local
const INITIAL_BIO_HISTORY = [];
const INITIAL_HYPERTROPHY_SESSIONS = [];
const INITIAL_HIIT_SESSIONS = [];
const INITIAL_Z2_SESSIONS = [];

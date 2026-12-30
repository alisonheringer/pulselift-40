// @ts-check
// <SCHEMA_PL40:BEGIN>
const SCHEMA_PL40 = {
  version: '3.0.0',
  tables: {
    hipertrofia: {
      sheet: 'Hipertrofia',
      startCol: 1,
      minDataRow: 2,
      idCol: 1,
      dateCol: 2,
      columns: ['id', 'Data', 'Sessao ID', 'Ordem', 'Exercicio', 'Carga (kg)', 'Reps', 'RIR', 'Tonelagem (kg)', 'e1RM (kg)']
    },
    sessoes: {
      sheet: 'Sessoes',
      startCol: 1,
      minDataRow: 2,
      idCol: 1,
      dateCol: 2,
      columns: ['id', 'Data', 'Tipo', 'Duracao (min)', 'sRPE (0-10)', 'Carga sRPE', 'Observacoes']
    },
    hiit4x4: {
      sheet: 'HIIT',
      startCol: 1,
      minDataRow: 2,
      idCol: 1,
      dateCol: 2,
      columns: ['id', 'Data', 'Sessao ID', 'Vel. tiro', 'Vel. descanso', 'FC media', 'FC pico', 'FC final', 'HRR60', 'HRR60 fonte', 'HRR60 protocolo', 'Picos por tiro', 'Tempo >= 85% FCmax (s)', 'Fonte FC', 'Observacoes']
    },
    zona2: {
      sheet: 'Zona2',
      startCol: 1,
      minDataRow: 2,
      idCol: 1,
      dateCol: 2,
      columns: ['id', 'Data', 'Sessao ID', 'Distancia', 'Tempo', 'Vel. media', 'FC media', 'FC 1a metade', 'FC 2a metade', 'Drift (%)', 'FC max', 'Tempo em zona (s)', 'Fonte FC', 'Observacoes']
    },
    impedancia: {
      sheet: 'Impedancia',
      startCol: 1,
      minDataRow: 2,
      idCol: 1,
      dateCol: 2,
      columns: ['id', 'Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat']
    },
    prontidao: {
      sheet: 'Prontidao',
      startCol: 1,
      minDataRow: 2,
      idCol: 1,
      dateCol: 2,
      columns: ['id', 'Data', 'FC repouso', 'RMSSD (ms)', 'Sono (h)', 'Qualidade do sono 1-5', 'Dor 1-5', 'Energia 1-5']
    }
  },
  legacyV2: {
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
  }
};
// <SCHEMA_PL40:END>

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
  'Triceps pulley',
  'Calf raise',
  'Abdominal crunch'
];

const BIOMECHANICAL_AXES = [
  { key: 'push_h', label: 'Emp. Horiz.', fullName: 'Empurrar Horizontal', angleDeg: -90 },
  { key: 'push_v', label: 'Emp. Vert.', fullName: 'Empurrar Vertical', angleDeg: -45 },
  { key: 'pull_v', label: 'Pux. Vert.', fullName: 'Puxar Vertical', angleDeg: 0 },
  { key: 'pull_h', label: 'Pux. Horiz.', fullName: 'Puxar Horizontal', angleDeg: 45 },
  { key: 'arms', label: 'Braços', fullName: 'Braços (Bíceps / Tríceps)', angleDeg: 90 },
  { key: 'quad', label: 'Joelho/Quad.', fullName: 'Dominância de Joelho / Quadríceps', angleDeg: 135 },
  { key: 'hip', label: 'Quadril/Post.', fullName: 'Dominância de Quadril / Posterior', angleDeg: 180 },
  { key: 'calves', label: 'Panturrilha', fullName: 'Panturrilha / Tornozelo', angleDeg: 225 }
];

const CATALOG_AXIS_OPTIONS = [
  ...BIOMECHANICAL_AXES.map(a => ({ key: a.key, label: a.label, fullName: a.fullName })),
  { key: 'core', label: 'Core', fullName: 'Core / Estabilização' }
];

const CATALOG_EQUIPMENT_OPTIONS = [
  { key: 'machine', label: 'Máquina', shortLabel: 'Máq.' },
  { key: 'free', label: 'Peso Livre', shortLabel: 'Livre' },
  { key: 'bodyweight', label: 'Peso Corporal', shortLabel: 'BW' }
];

const EXPLICIT_MACHINE_EQUIPMENT_MAP = (() => {
  /** @type {Record<string, string[]>} */
  const groups = {
    bodyweight: [
      'barra fixa', 'pull-up', 'pull up', 'chin-up', 'chin up',
      'paralela', 'paralelas', 'mergulho', 'dip', 'dips',
      'flexao', 'push-up', 'push up', 'prancha', 'plank'
    ],
    free: [
      'agachamento', 'agachamento livre', 'squat',
      'supino', 'supino reto', 'supino inclinado', 'bench press',
      'levantamento terra', 'terra', 'deadlift',
      'romanian deadlift (rdl)', 'romanian deadlift', 'rdl', 'stiff',
      'desenvolvimento militar', 'overhead press',
      'remada curvada', 'remada cavalinho', 'serrote',
      'rosca direta', 'rosca alternada', 'rosca martelo',
      'afundo', 'bulgaro', 'agachamento bulgaro', 'passada', 'hip thrust'
    ]
  };
  /** @type {Record<string, string>} */
  const map = {};
  Object.keys(groups).forEach(typeKey => {
    groups[typeKey].forEach(name => { map[name] = typeKey; });
  });
  return map;
})();

const EXPLICIT_MACHINE_AXIS_MAP = (() => {
  /** @type {Record<string, string[]>} */
  const groups = {
    push_h: ['pectoral', 'chest press', 'supino', 'supino reto', 'supino inclinado', 'supino maquina', 'crucifixo', 'peck deck', 'flexao', 'paralela', 'mergulho'],
    push_v: ['shoulder press', 'desenvolvimento', 'desenvolvimento ombro', 'desenvolvimento militar', 'overhead press', 'elevacao lateral', 'elevacao frontal'],
    pull_v: ['lat machine', 'puxada', 'puxada alta', 'puxada frente', 'pulldown', 'lat pulldown', 'barra fixa', 'pull-up', 'pull up', 'chin-up', 'graviton'],
    pull_h: ['low row', 'remada', 'remada baixa', 'remada articulada', 'remada curvada', 'remada cavalinho', 'serrote', 'face pull'],
    arms: ['arm curl', 'triceps', 'triceps pulley', 'triceps corda', 'triceps testa', 'triceps frances', 'triceps maquina', 'triceps cabo', 'triceps no cabo', 'rosca', 'rosca direta', 'rosca alternada', 'rosca martelo', 'rosca scott', 'rosca cabo', 'rosca no cabo', 'biceps', 'biceps maquina', 'biceps cabo', 'cabo'],
    quad: ['leg extension', 'leg press', 'hack squat / agachamento', 'extensora', 'cadeira extensora', 'agachamento', 'hack squat', 'leg press 45', 'afundo', 'bulgaro', 'agachamento bulgaro', 'passada'],
    hip: ['leg curl', 'romanian deadlift (rdl)', 'flexora', 'mesa flexora', 'cadeira flexora', 'rdl', 'romanian deadlift', 'stiff', 'levantamento terra', 'deadlift', 'hip thrust', 'elevacao pelvica', 'gluteo'],
    calves: ['panturrilha', 'panturrilha em pe', 'panturrilha sentado', 'panturrilha no leg press', 'gemeos', 'calf', 'calf raise', 'standing calf raise', 'seated calf raise'],
    core: ['abdominal crunch', 'abdominal', 'crunch', 'prancha', 'plank', 'core', 'lombar']
  };
  /** @type {Record<string, string>} */
  const map = {};
  Object.keys(groups).forEach(axis => {
    groups[axis].forEach(name => { map[name] = axis; });
  });
  return map;
})();

let MACHINE_CATALOG = [...DEFAULT_MACHINE_CATALOG];

const DEFAULT_BASE_SETS = [
  { serie: 1,  biset: 1, axis: 'Superior', machine: 'Lat machine',             weight: 55, reps: 10, badge: '' },
  { serie: 2,  biset: 1, axis: 'Inferior', machine: 'Leg press',               weight: 90, reps: 10, badge: '' },
  { serie: 3,  biset: 2, axis: 'Superior', machine: 'Chest press',             weight: 55, reps: 10, badge: '' },
  { serie: 4,  biset: 2, axis: 'Inferior', machine: 'Romanian deadlift (RDL)', weight: 40, reps: 10, badge: '' },
  { serie: 5,  biset: 3, axis: 'Superior', machine: 'Low row',                 weight: 65, reps: 10, badge: '' },
  { serie: 6,  biset: 3, axis: 'Inferior', machine: 'Leg extension',           weight: 45, reps: 10, badge: '' },
  { serie: 7,  biset: 4, axis: 'Superior', machine: 'Shoulder press',          weight: 30, reps: 10, badge: '' },
  { serie: 8,  biset: 4, axis: 'Inferior', machine: 'Leg curl',                weight: 40, reps: 10, badge: '' },
  { serie: 9,  biset: 5, axis: 'Superior', machine: 'Low row',                 weight: 65, reps: 10, badge: '' },
  { serie: 10, biset: 5, axis: 'Inferior', machine: 'Leg press',               weight: 90, reps: 10, badge: '' },
  { serie: 11, biset: 6, axis: 'Superior', machine: 'Arm curl',                weight: 25, reps: 10, badge: '' },
  { serie: 12, biset: 6, axis: 'Inferior', machine: 'Calf raise',              weight: 50, reps: 12, badge: '' },
  { serie: 13, biset: 7, axis: 'Superior', machine: 'Triceps pulley',          weight: 25, reps: 10, badge: '' },
  { serie: 14, biset: 7, axis: 'Inferior', machine: 'Calf raise',              weight: 50, reps: 12, badge: '' }
];

let LAST_WORKOUT_DATE_SHORT = '';
let LAST_WORKOUT_DATE_FULL = '';
let LAST_WORKOUT_SETS = JSON.parse(JSON.stringify(DEFAULT_BASE_SETS));

// Configuracao de nuvem fica exclusivamente no armazenamento local do usuario (seguro para GitHub Pages publico)
const APP_VERSION = '3.7.0';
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
const IDB_VERSION = 2;
const IDB_STORE = 'snapshots';
const IDB_HR_SESSIONS_STORE = 'hr_sessions';
const HR_SESSIONS_RETENTION_DAYS = 90;

const FORM_FIELD_IDS = [
  'workoutDate',
  'hiitDate', 'hiitSpeedTiro', 'hiitSpeedDesc', 'hiitFcMedia', 'hiitFcFinal', 'hiitHrr60', 'hiitNotes',
  'z2Date', 'z2Dist', 'z2Speed', 'z2Fc', 'z2FcMax', 'z2FcFirstHalf', 'z2FcSecondHalf', 'z2Notes',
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

#!/usr/bin/env node
/**
 * Gerador automatico de docs/MAPA.md (P.8)
 * Uso:
 *   node scripts/generate-mapa.mjs          -> atualiza docs/MAPA.md
 *   node scripts/generate-mapa.mjs --check  -> falha (exit 1) se docs/MAPA.md estiver desatualizado
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readLines(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').split('\n');
}

function findLine(lines, pattern) {
  if (!lines) return null;
  for (let i = 0; i < lines.length; i++) {
    if (pattern instanceof RegExp ? pattern.test(lines[i]) : lines[i].includes(pattern)) {
      return i + 1;
    }
  }
  return null;
}

function anchor(lines, label, pattern) {
  const ln = findLine(lines, pattern);
  return ln ? `${label} (\`L${ln}\`)` : label;
}

function listFiles(relDir, ext) {
  const full = path.join(ROOT, relDir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full)
    .filter(f => f.endsWith(ext))
    .sort()
    .map(f => `${relDir}/${f}`);
}

export function generateMapaMarkdown() {
  const srcSpecs = [
    {
      file: 'src/data/schema.js',
      desc: (l) => `Contrato \`SCHEMA_PL40\` (espelhado em \`Code.gs\`), constantes e catalogo padrao (${anchor(l, 'DEFAULT_MACHINE_CATALOG', 'const DEFAULT_MACHINE_CATALOG')})`
    },
    {
      file: 'src/data/icons.js',
      desc: () => 'Mapa de SVGs Lucide inline usados no build Zero-CDN'
    },
    {
      file: 'src/styles/theme.css',
      desc: () => 'Tema OLED `#000`, mobile-native (`pointer: coarse`), `:hover` gated, `content-visibility`'
    },
    {
      file: 'src/ui/shell.html',
      desc: (l) => [
        anchor(l, 'Hipertrofia', 'id="view-hipertrofia"'),
        anchor(l, 'Cardio', 'id="view-cardio"'),
        anchor(l, 'Bio', 'id="view-impedancia"'),
        anchor(l, 'Dashboard', 'id="view-dashboard"'),
        anchor(l, 'Catalogo', 'id="view-exercicios"')
      ].join(' · ')
    },
    {
      file: 'src/ui/modals.html',
      desc: (l) => [
        anchor(l, 'SheetsModal', 'id="sheetsConfigModal"'),
        anchor(l, 'ProtectModal', 'id="sessionProtectModal"'),
        anchor(l, 'FinishModal', 'id="sessionFinishModal"'),
        anchor(l, 'ReadinessSheet', 'id="readinessBottomSheet"'),
        anchor(l, 'MorningModal', 'id="morningReadinessModal"'),
        anchor(l, 'HistoryModal', 'id="cloudHistoryModal"')
      ].join(' · ')
    },
    {
      file: 'src/core/physiology.js',
      desc: (l) => [
        anchor(l, '`estimate1RM`', 'function estimate1RM('),
        anchor(l, '`computeProgressionStep`', 'function computeProgressionStep('),
        anchor(l, '`computeTimeAwareEWMA`', 'function computeTimeAwareEWMA('),
        anchor(l, '`normalizeHrr60`', 'function normalizeHrr60('),
        anchor(l, '`evaluateHiitSession`', 'function evaluateHiitSession('),
        anchor(l, '`computeZone2Efficiency`', 'function computeZone2Efficiency(')
      ].join(', ')
    },
    {
      file: 'src/core/longevity.js',
      desc: (l) => [
        anchor(l, '`classifyFFMI`', 'function classifyFFMI('),
        anchor(l, '`evaluateNaturalRecomposition`', 'function evaluateNaturalRecomposition('),
        anchor(l, '`summarizeZone2Compliance`', 'function summarizeZone2Compliance('),
        anchor(l, '`computeLongevityBenchmarks`', 'function computeLongevityBenchmarks(')
      ].join(', ')
    },
    {
      file: 'src/core/physiology-load.js',
      desc: (l) => [
        anchor(l, '`detectMachineStagnation`', 'function detectMachineStagnation('),
        anchor(l, '`computeRelativeStrengthIndex`', 'function computeRelativeStrengthIndex('),
        anchor(l, '`computeMotorReadinessScore`', 'function computeMotorReadinessScore('),
        anchor(l, '`computeWeeklyMuscleVolume`', 'function computeWeeklyMuscleVolume('),
        anchor(l, '`computeSessionRpeLoad`', 'function computeSessionRpeLoad(')
      ].join(', ')
    },
    {
      file: 'src/core/hr-analytics.js',
      desc: (l) => [
        anchor(l, '`computeHrZoneSummary`', 'function computeHrZoneSummary('),
        anchor(l, '`computeAutoHrr60`', 'function computeAutoHrr60('),
        anchor(l, '`computeRmssdFromRR`', 'function computeRmssdFromRR('),
        anchor(l, '`lookupFriend2022Vo2Percentile`', 'function lookupFriend2022Vo2Percentile('),
        anchor(l, '`computeWeeklyRingsSummary`', 'function computeWeeklyRingsSummary('),
        anchor(l, '`computeMorningReadinessStatus`', 'function computeMorningReadinessStatus(')
      ].join(', ')
    },
    {
      file: 'src/core/fit-parser.js',
      desc: (l) => [
        anchor(l, '`parseGarminFitBuffer`', 'function parseGarminFitBuffer('),
        anchor(l, '`formatGarminStrengthNoteTag`', 'function formatGarminStrengthNoteTag('),
        anchor(l, '`parseGarminStrengthNoteTag`', 'function parseGarminStrengthNoteTag('),
        anchor(l, '`classifyGarminActivity`', 'function classifyGarminActivity(')
      ].join(', ')
    },
    {
      file: 'src/core/ble-hr.js',
      desc: (l) => [
        anchor(l, '`isWebBluetoothSupported`', 'function isWebBluetoothSupported('),
        anchor(l, '`parseHeartRateMeasurement`', 'function parseHeartRateMeasurement('),
        anchor(l, '`createBleHrController`', 'function createBleHrController(')
      ].join(', ')
    },
    {
      file: 'src/core/utils.js',
      desc: (l) => [
        anchor(l, '`escapeHtml`', 'function escapeHtml('),
        anchor(l, '`generateUUIDv4`', 'function generateUUIDv4('),
        anchor(l, '`normalizeToISODate`', 'function normalizeToISODate('),
        anchor(l, '`mergeByKey`', 'function mergeByKey('),
        anchor(l, '`safeCreateIcons`', 'function safeCreateIcons(')
      ].join(', ')
    },
    {
      file: 'src/core/persistence.js',
      desc: (l) => [
        anchor(l, '`saveCloudHistoryCache`', 'function saveCloudHistoryCache('),
        anchor(l, '`syncState`', 'function syncState('),
        anchor(l, '`enqueuePendingSync`', 'function enqueuePendingSync('),
        anchor(l, '`flushPendingSyncQueue`', 'function flushPendingSyncQueue('),
        anchor(l, '`buildConfigBackupPayload`', 'function buildConfigBackupPayload(')
      ].join(', ')
    },
    {
      file: 'src/core/sync-config.js',
      desc: (l) => [
        anchor(l, '`syncPreferencesToCloud`', 'function syncPreferencesToCloud('),
        anchor(l, '`runRemoteSheetFormulaFix`', 'function runRemoteSheetFormulaFix('),
        anchor(l, '`saveSheetsWebhookUrl`', 'function saveSheetsWebhookUrl('),
        anchor(l, '`renderDeadLetterQueueBox`', 'function renderDeadLetterQueueBox(')
      ].join(', ')
    },
    {
      file: 'src/core/sync-payload.js',
      desc: (l) => [
        anchor(l, '`sanitizeSessionMeta`', 'function sanitizeSessionMeta('),
        anchor(l, '`openSessionFinishModal`', 'function openSessionFinishModal('),
        anchor(l, '`buildPayloadForTarget`', 'function buildPayloadForTarget(')
      ].join(', ')
    },
    {
      file: 'src/core/sync.js',
      desc: (l) => [
        anchor(l, '`applyNewLastWorkoutData`', 'function applyNewLastWorkoutData('),
        anchor(l, '`applyHiitAutoSuggestion`', 'function applyHiitAutoSuggestion('),
        anchor(l, '`computeIncrementalSinceISO`', 'function computeIncrementalSinceISO('),
        anchor(l, '`syncFromGoogleSheets`', 'function syncFromGoogleSheets('),
        anchor(l, '`submitToSheets`', 'function submitToSheets(')
      ].join(', ')
    },
    {
      file: 'src/core/history-crud.js',
      desc: (l) => [
        anchor(l, '`escapeCsvCell`', 'function escapeCsvCell('),
        anchor(l, '`buildCsvForTableV3`', 'function buildCsvForTableV3('),
        anchor(l, '`applyLocalHistoryUpdate`', 'function applyLocalHistoryUpdate('),
        anchor(l, '`applyLocalHistoryDelete`', 'function applyLocalHistoryDelete('),
        anchor(l, '`sendCloudRowUpdate`', 'function sendCloudRowUpdate('),
        anchor(l, '`sendCloudRowDelete`', 'function sendCloudRowDelete(')
      ].join(', ')
    },
    {
      file: 'src/core/events.js',
      desc: (l) => [
        anchor(l, '`dispatchDeclarativeClick`', 'function dispatchDeclarativeClick('),
        anchor(l, '`dispatchDeclarativeChange`', 'function dispatchDeclarativeChange('),
        anchor(l, '`initEventDelegation`', 'function initEventDelegation(')
      ].join(', ')
    },
    {
      file: 'src/core/bootstrap.js',
      desc: (l) => [
        anchor(l, '`switchTab`', 'function switchTab('),
        anchor(l, '`registerServiceWorker`', 'function registerServiceWorker('),
        anchor(l, '`showToast`', 'function showToast('),
        anchor(l, '`initApp`', 'function initApp(')
      ].join(', ')
    },
    {
      file: 'src/ui/hypertrophy.js',
      desc: (l) => [
        anchor(l, '`getMachineHistoricalPeak1RM`', 'function getMachineHistoricalPeak1RM('),
        anchor(l, '`loadSessionPreset`', 'function loadSessionPreset('),
        anchor(l, '`renderBisets`', 'function renderBisets('),
        anchor(l, '`updateSummaryMetrics`', 'function updateSummaryMetrics(')
      ].join(', ')
    },
    {
      file: 'src/ui/cardio.js',
      desc: (l) => [
        anchor(l, '`switchCardioMode`', 'function switchCardioMode('),
        anchor(l, '`stepHiitField`', 'function stepHiitField('),
        anchor(l, '`updateHiitAnalysis`', 'function updateHiitAnalysis('),
        anchor(l, '`updateZ2Analysis`', 'function updateZ2Analysis(')
      ].join(', ')
    },
    {
      file: 'src/ui/live-hr.js',
      desc: (l) => [
        anchor(l, '`connectBleHeartRate`', 'function connectBleHeartRate('),
        anchor(l, '`startAutoHrr60Capture`', 'function startAutoHrr60Capture('),
        anchor(l, '`finishLiveBleSessionAndAutoFill`', 'function finishLiveBleSessionAndAutoFill('),
        anchor(l, '`renderLiveHrPanel`', 'function renderLiveHrPanel('),
        anchor(l, '`openMorningReadinessModal`', 'function openMorningReadinessModal(')
      ].join(', ')
    },
    {
      file: 'src/ui/bio.js',
      desc: (l) => [
        anchor(l, '`collectCurrentPhysioInputs`', 'function collectCurrentPhysioInputs('),
        anchor(l, '`renderReadinessBottomSheetContent`', 'function renderReadinessBottomSheetContent('),
        anchor(l, '`updateMotorReadinessUI`', 'function updateMotorReadinessUI('),
        anchor(l, '`updateBioAnalysis`', 'function updateBioAnalysis(')
      ].join(', ')
    },
    {
      file: 'src/ui/catalog.js',
      desc: (l) => [
        anchor(l, '`getMachineBestPR`', 'function getMachineBestPR('),
        anchor(l, '`setMachineAxisTag`', 'function setMachineAxisTag('),
        anchor(l, '`renderCatalogList`', 'function renderCatalogList(')
      ].join(', ')
    },
    {
      file: 'src/ui/history.js',
      desc: (l) => [
        anchor(l, '`openCloudHistoryModal`', 'function openCloudHistoryModal('),
        anchor(l, '`renderCloudHistoryModalList`', 'function renderCloudHistoryModalList('),
        anchor(l, '`saveEditHistoryRecord`', 'function saveEditHistoryRecord('),
        anchor(l, '`requestDeleteHistoryRecord`', 'function requestDeleteHistoryRecord(')
      ].join(', ')
    },
    {
      file: 'src/charts/bento.js',
      desc: (l) => [
        anchor(l, '`buildReadinessRingWidgetHTML`', 'function buildReadinessRingWidgetHTML('),
        anchor(l, '`computeConsistencyHeatmapData`', 'function computeConsistencyHeatmapData('),
        anchor(l, '`computeBiomechanicalRadarData`', 'function computeBiomechanicalRadarData('),
        anchor(l, '`buildBiomechanicalRadarSVG`', 'function buildBiomechanicalRadarSVG(')
      ].join(', ')
    },
    {
      file: 'src/charts/svg-engine.js',
      desc: (l) => [
        anchor(l, '`buildMonotonicSplinePath`', 'function buildMonotonicSplinePath('),
        anchor(l, '`buildDualComboChartSVG`', 'function buildDualComboChartSVG('),
        anchor(l, '`buildZone2LensChartSVG`', 'function buildZone2LensChartSVG('),
        anchor(l, '`buildBioKgEwmaChartSVG`', 'function buildBioKgEwmaChartSVG('),
        anchor(l, '`buildMachineDrilldownSeries`', 'function buildMachineDrilldownSeries(')
      ].join(', ')
    },
    {
      file: 'src/charts/evolution-engine.js',
      desc: (l) => [
        anchor(l, '`resolveSmartPeriodBuckets`', 'function resolveSmartPeriodBuckets('),
        anchor(l, '`detectEvolutionContextEvents`', 'function detectEvolutionContextEvents('),
        anchor(l, '`buildStrengthEvolutionSeries`', 'function buildStrengthEvolutionSeries('),
        anchor(l, '`buildCardioVo2EvolutionSeries`', 'function buildCardioVo2EvolutionSeries('),
        anchor(l, '`buildBodyRecompEvolutionSeries`', 'function buildBodyRecompEvolutionSeries('),
        anchor(l, '`buildHumanLongevitySummary`', 'function buildHumanLongevitySummary(')
      ].join(', ')
    },
    {
      file: 'src/charts/evolution-svg.js',
      desc: (l) => [
        anchor(l, '`buildSingleLineEvolutionSVG`', 'function buildSingleLineEvolutionSVG('),
        anchor(l, '`buildDualTrendLinesSVG`', 'function buildDualTrendLinesSVG('),
        anchor(l, '`renderDashboardExecutiveStrip`', 'function renderDashboardExecutiveStrip('),
        anchor(l, '`renderDashboardLoadHumanCard`', 'function renderDashboardLoadHumanCard('),
        anchor(l, '`renderDashboardLongevityHumanCard`', 'function renderDashboardLongevityHumanCard(')
      ].join(', ')
    },
    {
      file: 'src/charts/dashboard.js',
      desc: (l) => [
        anchor(l, '`renderDashboardBentoCockpit`', 'function renderDashboardBentoCockpit('),
        anchor(l, '`renderDashboardHypertrophyCard`', 'function renderDashboardHypertrophyCard('),
        anchor(l, '`renderDashboard`', 'function renderDashboard(')
      ].join(', ')
    },
    {
      file: 'src/charts/dashboard-cards.js',
      desc: (l) => [
        anchor(l, '`renderDashboardCardioCard`', 'function renderDashboardCardioCard('),
        anchor(l, '`renderDashboardBioCard`', 'function renderDashboardBioCard(')
      ].join(', ')
    }
  ];

  const infraSpecs = [
    {
      file: 'apps-script/Code.gs',
      desc: (l) => [
        anchor(l, '`SCHEMA_PL40`', 'var SCHEMA_PL40'),
        anchor(l, '`isAuthorized_`', 'function isAuthorized_('),
        anchor(l, '`coerceRowForTable_`', 'function coerceRowForTable_('),
        anchor(l, '`doGet`', 'function doGet('),
        anchor(l, '`handleSyncRead_`', 'function handleSyncRead_('),
        anchor(l, '`doPost`', 'function doPost(')
      ].join(', ')
    },
    {
      file: 'gas-src/01-schema-config.gs',
      desc: () => 'Fonte modular GAS: `SCHEMA_PL40`, auth fail-closed, prefs e helpers de data/formula'
    },
    {
      file: 'gas-src/02-storage-v3.gs',
      desc: () => 'Fonte modular GAS: storage v3 (`upsert`, `update`, `delete`, `batchDeleteRows` atomico)'
    },
    {
      file: 'gas-src/03-sync-and-migration.gs',
      desc: () => 'Fonte modular GAS: `handleSyncReadV3_`, leitura v2 legada e `migrateToV3_`'
    },
    {
      file: 'gas-src/04-handlers.gs',
      desc: () => 'Fonte modular GAS: roteadores HTTP `doGet` e `doPost` com `LockService` e dedupe 6h'
    },
    {
      file: 'gas-src/05-dashboard-and-backup.gs',
      desc: () => 'Fonte modular GAS: dashboard nativo Sheets v3, `fixSheetFormulasOnce`, backup semanal e digest'
    },
    {
      file: 'gas-src/06-garmin-sync.gs',
      desc: () => 'Fonte modular GAS: decoder binario Garmin FIT e sync automatico Google Drive (6/6h)'
    },
    {
      file: 'wrangler.jsonc',
      desc: () => 'Configuracao Cloudflare Workers + Static Assets (`dist/`, `preview_urls: false`, observability)'
    },
    {
      file: 'worker/index.js',
      desc: (l) => `${anchor(l, '`isBlockedProbePath`', 'export function isBlockedProbePath(')}, ${anchor(l, '`applySecurityHeaders`', 'export function applySecurityHeaders(')}, ${anchor(l, '`handleRequest`', 'export async function handleRequest(')}`
    },
    {
      file: 'scripts/build.mjs',
      desc: (l) => `${anchor(l, '`JS_MODULES`', 'const JS_MODULES')}, ${anchor(l, '`CSP_POLICY`', 'const CSP_POLICY')}, ${anchor(l, '`build`', 'function build(')}`
    },
    {
      file: 'scripts/build-gas.mjs',
      desc: (l) => `${anchor(l, '`GAS_MODULES`', 'export const GAS_MODULES')}, ${anchor(l, '`buildGas`', 'export function buildGas(')}`
    },
    {
      file: 'scripts/minify-js.mjs',
      desc: (l) => `${anchor(l, '`compactJavaScript`', 'export function compactJavaScript(')}, ${anchor(l, '`compactHtmlMarkup`', 'export function compactHtmlMarkup(')}`
    },
    {
      file: 'scripts/css-compiler.mjs',
      desc: (l) => `${anchor(l, '`compileUtilityDeclaration`', 'function compileUtilityDeclaration(')}, ${anchor(l, '`compileUtilitiesCSS`', 'export function compileUtilitiesCSS(')}`
    },
    {
      file: 'scripts/test.mjs',
      desc: () => 'Runner modular de suites em `tests/unit/*.mjs` (ASCII puro)'
    },
    {
      file: 'scripts/verify_quiet.mjs',
      desc: () => 'Gate silencioso (`npm run verify:quiet` e `--e2e`)'
    },
    {
      file: 'scripts/find_symbol.mjs',
      desc: () => 'Localizador instantaneo (`npm run index:find -- <termo>`)'
    },
    {
      file: 'scripts/generate-mapa.mjs',
      desc: () => 'Gerador e validador automatico deste arquivo (`npm run mapa` / `--check`)'
    },
    {
      file: 'tests/e2e-browser.mjs',
      desc: () => 'E2E offline em Chrome Headless (`390x844` e `1280x800`), CSP, Zero-CDN, CWV/A11y'
    }
  ];

  const unitFiles = listFiles('tests/unit', '.mjs');
  for (const uf of unitFiles) {
    infraSpecs.push({
      file: uf,
      desc: (l) => {
        const count = (l || []).filter(line => /^\s*test\(/.test(line)).length;
        return count > 0 ? `Suite unitaria ASCII puro (${count} teste(s))` : 'Helpers compartilhados das suites unitarias (ASCII puro)';
      }
    });
  }

  const docFiles = [
    { file: 'docs/SPEC.md', desc: () => 'Especificacao viva, 7 Proibicoes Estritas e contrato `SCHEMA_PL40`' },
    { file: 'docs/GOVERNANCE.md', desc: () => 'Travas tecnicas e modelo de execucao' },
    { file: 'docs/PLAN_V2.md', desc: () => 'Historico consolidado das Ondas 0-4 do Motor Evolutivo 2.0' }
  ];

  const pwaSwLines = readLines('src/pwa/sw.js');
  const pwaManifestLines = readLines('src/pwa/manifest.webmanifest');

  const linesOut = [
    '# Mapa de Navegacao Cirurgica — PulseLift 40',
    '',
    '<!-- AUTO-GENERATED by scripts/generate-mapa.mjs — nao edite manualmente; rode `npm run mapa` -->',
    '',
    'Leia este arquivo primeiro (<5 KB). Depois use `npm run index:find -- <termo>` e abra apenas `StartLine..EndLine` com `read_file`. Nunca leia `dist/` nem `docs/archive/`.',
    '',
    '## 1. Fluxo de Validacao',
    '- `npm run verify:quiet` — build + suites unitarias em 1 linha verde (ou somente falhas).',
    '- `npm run verify:quiet -- --e2e` — inclui E2E offline (`390x844` e `1280x800`) + gate CWV/A11y.',
    '- `npm run index:find -- <termo>` — localiza `arquivo:linha` de funcoes, `#ids` HTML e blocos de teste.',
    '- `npm run mapa` — regenera este mapa automaticamente (verificado no teste de governanca).',
    '',
    '## 2. Modulos de Front-End (`src/` — teto 1.300 linhas/arquivo)',
    '',
    '| Arquivo | Linhas | Responsabilidade e Ancoras Principais |',
    '| :--- | :---: | :--- |'
  ];

  for (const spec of srcSpecs) {
    const l = readLines(spec.file);
    const count = l ? l.length : 0;
    linesOut.push(`| \`${spec.file}\` | ${count} | ${spec.desc(l)} |`);
  }
  linesOut.push(`| \`src/pwa/\` | — | \`manifest.webmanifest\` (${pwaManifestLines ? pwaManifestLines.length : 0}L), \`sw.js\` (${pwaSwLines ? pwaSwLines.length : 0}L), \`icon.svg\` + PNGs (\`180/192/512\`) |`);

  linesOut.push(
    '',
    '## 3. Backend, Build, Testes e Documentacao',
    '',
    '| Arquivo | Linhas | Ancoras Principais |',
    '| :--- | :---: | :--- |'
  );

  for (const spec of [...infraSpecs, ...docFiles]) {
    const l = readLines(spec.file);
    const count = l ? l.length : 0;
    linesOut.push(`| \`${spec.file}\` | ${count} | ${spec.desc(l)} |`);
  }

  return `${linesOut.join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const checkOnly = process.argv.includes('--check');
  const mapaPath = path.join(ROOT, 'docs', 'MAPA.md');
  const generated = generateMapaMarkdown();
  if (checkOnly) {
    const current = fs.existsSync(mapaPath)
      ? fs.readFileSync(mapaPath, 'utf8').replace(/\r\n/g, '\n')
      : '';
    if (current !== generated) {
      console.error('FAIL: docs/MAPA.md esta desatualizado. Execute: npm run mapa');
      process.exit(1);
    }
    console.log('OK: docs/MAPA.md atualizado.');
  } else {
    fs.writeFileSync(mapaPath, generated, 'utf8');
    console.log(`Updated docs/MAPA.md (${generated.length} bytes).`);
  }
}

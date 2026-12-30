import crypto from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { applyUtilityAliases, compileUtilitiesCSS } from './css-compiler.mjs';
import { compactHtmlMarkup, compactJavaScript, mangleBundleInternalFunctions } from './minify-js.mjs';
import { syncSchema } from './sync-schema.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SHELL_PATH = path.join(ROOT, 'src', 'ui', 'shell.html');
const CSS_PATH = path.join(ROOT, 'src', 'styles', 'theme.css');
const DIST_DIR = path.join(ROOT, 'dist');
const DIST_HTML = path.join(DIST_DIR, 'index.html');

const JS_MODULES = [
  'src/data/schema.js',
  'src/data/icons.js',
  'src/core/physiology.js',
  'src/core/longevity.js',
  'src/core/physiology-load.js',
  'src/core/hr-analytics.js',
  'src/core/fit-parser.js',
  'src/core/ble-hr.js',
  'src/core/utils.js',
  'src/core/persistence.js',
  'src/core/sync-config.js',
  'src/core/sync-payload.js',
  'src/core/sync.js',
  'src/core/history-crud.js',
  'src/ui/hypertrophy.js',
  'src/ui/cardio.js',
  'src/ui/live-hr.js',
  'src/ui/bio.js',
  'src/ui/catalog.js',
  'src/ui/history.js',
  'src/charts/bento.js',
  'src/charts/svg-engine.js',
  'src/charts/evolution-engine.js',
  'src/charts/evolution-svg.js',
  'src/charts/dashboard.js',
  'src/charts/dashboard-cards.js',
  'src/core/events.js',
  'src/core/bootstrap.js'
];

const MAX_LINES_PER_SRC_FILE = 1300;

function readChecked(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing source file: ${relPath}`);
  }
  const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
  const lineCount = content.split('\n').length;
  if (lineCount > MAX_LINES_PER_SRC_FILE) {
    throw new Error(`Governance violation: ${relPath} has ${lineCount} lines (limit ${MAX_LINES_PER_SRC_FILE})`);
  }
  return { relPath, content, lineCount };
}

function resolveBuildWebhookUrl() {
  const explicitUrl = String(process.env.PL40_WEBHOOK_URL || '').trim();
  if (explicitUrl.startsWith('https://')) {
    return explicitUrl;
  }
  const deployId = String(process.env.CLASP_DEPLOYMENT_ID || '').trim();
  if (deployId && /^[A-Za-z0-9_-]{20,}$/.test(deployId)) {
    return `https://script.google.com/macros/s/${deployId}/exec`;
  }
  return '';
}

function compactCss(cssText) {
  return cssText
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .join('')
    .replace(/\s*\{\s*/g, '{')
    .replace(/\s*\}\s*/g, '}')
    .replace(/;\s*/g, ';')
    .replace(/;\}/g, '}')
    .trim();
}

function compactHtmlShell(shellText) {
  return compactHtmlMarkup(shellText);
}

function compactJsModule(jsText) {
  return compactJavaScript(jsText);
}

function buildStrictCspPolicy(scriptSha256Base64) {
  return [
    "default-src 'self'",
    `script-src 'sha256-${scriptSha256Base64}'`,
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
    "img-src 'self' data: blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'"
  ].join('; ');
}

const CSP_POLICY = buildStrictCspPolicy('__SCRIPT_SHA256__');

function build() {
  syncSchema();
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const appVersion = String(pkg.version || '3.0.0').trim();
  const shell = readChecked('src/ui/shell.html');
  const modals = readChecked('src/ui/modals.html');
  const css = readChecked('src/styles/theme.css');
  const jsParts = JS_MODULES.map(readChecked);
  const buildWebhookUrl = resolveBuildWebhookUrl();

  if (!shell.content.includes('/* __INJECT_CSS__ */')) {
    throw new Error('src/ui/shell.html is missing /* __INJECT_CSS__ */ placeholder');
  }
  if (!shell.content.includes('/* __INJECT_JS__ */')) {
    throw new Error('src/ui/shell.html is missing /* __INJECT_JS__ */ placeholder');
  }
  if (!shell.content.includes('<!-- __INJECT_MODALS__ -->')) {
    throw new Error('src/ui/shell.html is missing <!-- __INJECT_MODALS__ --> placeholder');
  }

  const compiledUtils = compileUtilitiesCSS(path.join(ROOT, 'src'), { enableAliases: true });
  if (compiledUtils.unknown.length > 0) {
    throw new Error(`CSS compiler found unsupported utility classes: ${compiledUtils.unknown.join(', ')}`);
  }

  const combinedCss = `${compiledUtils.css}\n${css.content.trimEnd()}`;
  const bundledCss = compactCss(combinedCss);

const BUNDLE_PUBLIC_SYMBOLS = [
  'appState',
  'dashboardData',
  'MACHINE_CATALOG',
  'DEFAULT_MACHINE_CATALOG',
  'SNAPSHOT_STORAGE_KEY',
  'DEFAULT_WEBHOOK_URL',
  'SCHEMA_PL40',
  'APP_VERSION',
  'isRestoringState',
  'addCatalogExercise',
  'adjustWeight',
  'applyCloudSyncPayload',
  'applyConfigBackupObject',
  'applySmartDeloadSession',
  'buildConfigBackupPayload',
  'buildCsvForTableV3',
  'buildPayloadForTarget',
  'classifyMachineAxis',
  'closeCloudHistoryModal',
  'closeMorningReadinessModal',
  'closeReadinessBottomSheet',
  'closeSessionFinishModal',
  'closeSheetsConfigModal',
  'finalizeAutoHrr60Capture',
  'finishLiveBleSessionAndAutoFill',
  'initApp',
  'loadFromIndexedDB',
  'openCatalogMachineChart',
  'openCloudHistoryModal',
  'openMorningReadinessModal',
  'openReadinessBottomSheet',
  'openSessionFinishModal',
  'openSheetsConfigModal',
  'parseAndValidateConfigBackup',
  'removeCatalogExercise',
  'removeExerciseFromSet',
  'renderBisets',
  'renderDashboard',
  'renderLiveHrPanel',
  'requestDeleteHistorySession',
  'saveSheetsWebhookUrl',
  'setDashboardBioLens',
  'setDashboardCardioLens',
  'setDashboardHipLens',
  'setDashboardMachineFilter',
  'setDashboardPeriod',
  'setDashboardZ2SurfaceFilter',
  'setMachineAxisTag',
  'setZone2Surface',
  'switchCardioMode',
  'switchTab',
  'syncState',
  'toggleBisetCompleted',
  'updateBioAnalysis',
  'updateFinishModalLoadPreview',
  'updateHiitAnalysis',
  'updateMotorReadinessUI',
  'updateZ2Analysis',
  'doGet',
  'doPost'
];

  const rawBundledJs = jsParts
    .map(part => {
      let resolvedContent = part.content;
      if (part.relPath === 'src/data/schema.js' && buildWebhookUrl) {
        resolvedContent = resolvedContent.replace(
          "const DEFAULT_WEBHOOK_URL = '';",
          () => `const DEFAULT_WEBHOOK_URL = ${JSON.stringify(buildWebhookUrl)};`
        );
      }
      return applyUtilityAliases(compactJsModule(resolvedContent), compiledUtils.aliasMap);
    })
    .join('\n');
  const mangledBundle = mangleBundleInternalFunctions(rawBundledJs, BUNDLE_PUBLIC_SYMBOLS);
  const bundledJs = mangledBundle.code;

  const banner = '<!-- GENERATED FILE: dist/index.html - DO NOT EDIT MANUALLY. Run: npm run build -->\n';
  let output = applyUtilityAliases(compactHtmlShell(shell.content), compiledUtils.aliasMap)
    .replace('<!-- __INJECT_MODALS__ -->', () => applyUtilityAliases(compactHtmlShell(modals.content), compiledUtils.aliasMap))
    .replace('/* __INJECT_CSS__ */', () => bundledCss)
    .replace('/* __INJECT_JS__ */', () => bundledJs);

  const scriptMatch = output.match(/<script>([\s\S]*?)<\/script>/);
  if (!scriptMatch) {
    throw new Error('Built output is missing main <script> block for CSP hashing');
  }
  const scriptSha256 = crypto.createHash('sha256').update(scriptMatch[1], 'utf8').digest('base64');
  const resolvedCsp = buildStrictCspPolicy(scriptSha256);
  const cspMetaTag = `<meta http-equiv="Content-Security-Policy" content="${resolvedCsp}" />`;
  output = output.replace('<!-- __INJECT_CSP__ -->', () => cspMetaTag);

  output = output.replace('<!DOCTYPE html>\n', `<!DOCTYPE html>\n${banner}`);

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(DIST_HTML, output, 'utf8');

  const buildHash = crypto.createHash('sha256').update(output).digest('hex').slice(0, 8);
  const swCacheSuffix = `${appVersion}-${buildHash}`;

  const pwaDir = path.join(ROOT, 'src', 'pwa');
  const pwaAssets = ['manifest.webmanifest', 'sw.js', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
  for (const asset of pwaAssets) {
    const srcAsset = path.join(pwaDir, asset);
    if (!fs.existsSync(srcAsset)) continue;
    if (asset === 'sw.js') {
      const swContent = fs.readFileSync(srcAsset, 'utf8')
        .replace(/\r\n/g, '\n')
        .replace('__BUILD_HASH__', swCacheSuffix);
      fs.writeFileSync(path.join(DIST_DIR, asset), swContent, 'utf8');
    } else {
      fs.copyFileSync(srcAsset, path.join(DIST_DIR, asset));
    }
  }

  const totalBytes = Buffer.byteLength(output, 'utf8');
  const totalLines = output.split('\n').length;
  console.log(`Built dist/index.html (${totalLines} lines, ${totalBytes} bytes, sw=${swCacheSuffix}) + ${pwaAssets.length} PWA assets from ${JS_MODULES.length + 3} src files.`);
}

build();

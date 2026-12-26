import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { compileUtilitiesCSS } from './css-compiler.mjs';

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
  'src/core/utils.js',
  'src/core/physiology.js',
  'src/core/persistence.js',
  'src/core/sync-config.js',
  'src/core/sync.js',
  'src/ui/hypertrophy.js',
  'src/ui/cardio.js',
  'src/ui/bio.js',
  'src/ui/catalog.js',
  'src/charts/bento.js',
  'src/charts/svg-engine.js',
  'src/charts/dashboard.js',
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
    .join('\n')
    .replace(/\s*\{\s*/g, '{')
    .replace(/\s*\}\s*/g, '}\n')
    .replace(/;\s*/g, ';')
    .trim();
}

function compactHtmlShell(shellText) {
  return shellText
    .split('\n')
    .map(line => {
      if (line === '  </script>' || line.includes('/* __INJECT_CSS__ */') || line.includes('/* __INJECT_JS__ */')) {
        return line;
      }
      return line.trim();
    })
    .filter(line => line.length > 0)
    .join('\n');
}

function compactJsModule(jsText) {
  return jsText
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

function build() {
  const shell = readChecked('src/ui/shell.html');
  const css = readChecked('src/styles/theme.css');
  const jsParts = JS_MODULES.map(readChecked);
  const appsScriptSource = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8').replace(/\r\n/g, '\n');
  const buildWebhookUrl = resolveBuildWebhookUrl();

  if (!shell.content.includes('/* __INJECT_CSS__ */')) {
    throw new Error('src/ui/shell.html is missing /* __INJECT_CSS__ */ placeholder');
  }
  if (!shell.content.includes('/* __INJECT_JS__ */')) {
    throw new Error('src/ui/shell.html is missing /* __INJECT_JS__ */ placeholder');
  }

  const compiledUtils = compileUtilitiesCSS(path.join(ROOT, 'src'));
  if (compiledUtils.unknown.length > 0) {
    throw new Error(`CSS compiler found unsupported utility classes: ${compiledUtils.unknown.join(', ')}`);
  }

  const combinedCss = `${compiledUtils.css}\n${css.content.trimEnd()}`;
  const bundledCss = compactCss(combinedCss);

  const bundledJs = jsParts
    .map(part => {
      let resolvedContent = part.content.replace(
        '__INJECT_APPS_SCRIPT_JSON__',
        () => JSON.stringify(appsScriptSource)
      );
      if (part.relPath === 'src/data/schema.js' && buildWebhookUrl) {
        resolvedContent = resolvedContent.replace(
          "const DEFAULT_WEBHOOK_URL = '';",
          () => `const DEFAULT_WEBHOOK_URL = ${JSON.stringify(buildWebhookUrl)};`
        );
      }
      return `// === MODULE: ${part.relPath} ===\n${compactJsModule(resolvedContent)}`;
    })
    .join('\n');

  const banner = '<!-- GENERATED FILE: dist/index.html - DO NOT EDIT MANUALLY. Run: npm run build -->\n';
  let output = compactHtmlShell(shell.content)
    .replace('/* __INJECT_CSS__ */', () => bundledCss)
    .replace('/* __INJECT_JS__ */', () => bundledJs);

  output = output.replace('<!DOCTYPE html>\n', `<!DOCTYPE html>\n${banner}`);

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(DIST_HTML, output, 'utf8');

  const pwaDir = path.join(ROOT, 'src', 'pwa');
  const pwaAssets = ['manifest.webmanifest', 'sw.js', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
  for (const asset of pwaAssets) {
    const srcAsset = path.join(pwaDir, asset);
    if (fs.existsSync(srcAsset)) {
      fs.copyFileSync(srcAsset, path.join(DIST_DIR, asset));
    }
  }

  const totalBytes = Buffer.byteLength(output, 'utf8');
  const totalLines = output.split('\n').length;
  console.log(`Built dist/index.html (${totalLines} lines, ${totalBytes} bytes) + ${pwaAssets.length} PWA assets from ${JS_MODULES.length + 2} src files.`);
}

build();

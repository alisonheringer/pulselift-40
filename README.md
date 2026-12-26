# PulseLift 40 • Motor Evolutivo

Web App mobile/PWA (estética Apple Fitness+ OLED, build 100% autônomo Zero-CDN) integrado ao Google Sheets (`Impedancia`) via Google Apps Script.

## Comandos Locais

```bash
npm run build                  # Compila src/ -> dist/index.html + artefatos PWA (PNG/SVG/SW)
npm test                       # Executa suite de governanca, contratos e testes unitarios (ASCII puro)
npm run verify                 # Executa build + test em sequencia
npm run verify:quiet           # Build + test silencioso (1 linha verde ou apenas erros)
npm run verify:quiet -- --e2e  # Build + test + E2E offline silencioso
npm run index:find -- <termo>  # Localiza arquivo:linha de funcoes, #ids e testes
npm run test:e2e               # Executa verificacao E2E + gate CWV/A11y offline (390x844 e 1280x800)
```

## Arquitetura do Repositório

```text
src/
  data/schema.js          # Contrato SCHEMA_PL40 + constantes e catalogos padrao
  data/icons.js           # Icones Lucide SVG inline (zero CDN, zero ociosos)
  styles/theme.css        # Tema OLED, glassmorphism, mobile-native, PR Glow e content-visibility
  ui/shell.html           # Markup das 5 abas, modais, Readiness Bottom Sheet e banner SW
  ui/hypertrophy.js       # Presets, Deload 5kg, Sets flexiveis (1..3), steppers, PR Glow e aneis SVG
  ui/cardio.js            # Protocolo 4x4 Noruegues e Corrida Zona 2 (Esteira 1% / Rua)
  ui/bio.js               # Bioimpedancia tetrapolar, EWMA, FFMI e Readiness Bottom Sheet
  ui/catalog.js           # CRUD de maquinas, tags biomecanicas editaveis, PRs e salto 1-toque
  charts/bento.js         # Bento Cockpit OLED (Score Radial, Heatmap 12 sem, Radar 6 eixos)
  charts/svg-engine.js    # Motor SVG 2.0 (splines Fritsch-Carlson, Touch Scrubbing 1:1)
  charts/dashboard.js     # Lentes duplas (4x4/Z2, %/kg+EWMA), filtro superficie e drill-down
  core/utils.js           # Sanitizacao, datas, progressao e helpers puros
  core/physiology.js      # Synapse Physiology Engine (EWMA, Karvonen, VO2 ACSM, Z2 EF, Deload)
  core/persistence.js     # Persistencia em 4 camadas, Wake Lock, Backup JSON e fila offline
  core/sync-config.js     # Modal Sheets, gviz fallback, sync de preferencias cloud e manutencao remota
  core/sync.js            # Integracao Google Sheets / Apps Script (doGet/doPost)
  core/bootstrap.js       # Inicializacao, navegacao de abas, ciclo de vida e update prompt PWA
  pwa/                    # Manifesto Web App, Service Worker, icon.svg e PNGs (180/192/512)
apps-script/
  Code.gs                 # Endpoint doGet / doPost (SCHEMA_PL40 + prefs + fixFormulas + backup)
  appsscript.json         # Manifesto V8 (America/Sao_Paulo)
scripts/
  build.mjs               # Compila e compacta src/ -> dist/index.html + PWA assets
  css-compiler.mjs        # Compilador utilitario CSS zero-dependencia
  find_symbol.mjs         # Localizador cirurgico de simbolos (npm run index:find)
  legacy-functions.json   # Baseline de paridade das 96 funcoes globais
  test.mjs                # 18 suites automatizadas e travas de governanca (ASCII puro)
  verify_quiet.mjs        # Gate silencioso (npm run verify:quiet / --e2e)
tests/
  e2e-browser.mjs         # Testes E2E + gate CWV/A11y offline em mobile e desktop (tambem no CI)
docs/
  MAPA.md                 # Indice cirurgico de modulos e faixas de linhas (<4 KB)
  SPEC.md                 # Especificacao viva do produto (v2.1)
  PLAN_V2.md              # Roadmap concluido do Motor Evolutivo 2.0 (Ondas 0-4)
  GOVERNANCE.md           # Travas tecnicas e modelo de execucao
  archive/                # Arquivo historico (v0/v1 e runbooks) — nao ler no fluxo normal
```

Consulte [docs/SPEC.md](docs/SPEC.md), [docs/PLAN_V2.md](docs/PLAN_V2.md) e [docs/GOVERNANCE.md](docs/GOVERNANCE.md) antes de alterar código. Não leia `docs/archive/` salvo em auditorias históricas.

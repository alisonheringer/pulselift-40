# Mapa de Navegacao Cirurgica — PulseLift 40

Leia este arquivo primeiro (<4 KB). Depois use `npm run index:find -- <termo>` e abra apenas `StartLine..EndLine` com `read_file`. Nunca leia `dist/` nem `docs/archive/`.

## 1. Fluxo de Validacao
- `npm run verify:quiet` — build + 18 suites em 1 linha verde (ou somente falhas).
- `npm run verify:quiet -- --e2e` — inclui E2E offline (`390x844` e `1280x800`) + gate CWV/A11y.
- `npm run index:find -- <termo>` — localiza `arquivo:linha` de funcoes, `#ids` HTML e blocos de teste.

## 2. Modulos de Front-End (`src/` — teto 1.300 linhas/arquivo)

| Arquivo | Linhas | Responsabilidade e Ancoras Principais |
| :--- | :---: | :--- |
| `src/data/schema.js` | 98 | Contrato `SCHEMA_PL40` (espelhado em `Code.gs`), constantes e catalogo padrao |
| `src/data/icons.js` | 47 | Mapa de SVGs Lucide inline usados no build Zero-CDN |
| `src/styles/theme.css` | 232 | Tema OLED `#000`, mobile-native (`pointer: coarse`), `:hover` gated, `content-visibility` |
| `src/ui/shell.html` | 1061 | **Header/SW** `L20–86` · **Aba 1 Hipertrofia** `L90–239` · **Aba 2 Cardio (4x4 `L269`, Z2 `L369`)** `L242–455` · **Aba 3 Bio** `L458–611` · **Aba 4 Dashboard** `L614–804` · **Aba 5 Catalogo** `L807–842` · **Modais** (`#sheetsConfigModal` `L845`, `#sessionProtectModal` `L962`, `#readinessBottomSheet` `L979`) · **Tab Bar** `L1029–1061` |
| `src/ui/hypertrophy.js` | 765 | PR/1RM (`L1–74`), Presets/Protect (`L75–208`), Smart Deload 5kg (`L209–250`), CRUD Sets (`L251–374`), `renderBisets` (`L375–546`), Steppers/Collapse (`L547–680`), `updateSummaryMetrics` (`L681–765`) |
| `src/ui/cardio.js` | 208 | `switchCardioMode` (`L1`), `stepHiitField` (`L31`), `updateHiitAnalysis` (`L50`), `setZone2Surface` (`L101`), `updateZ2Analysis` (`L129`) |
| `src/ui/bio.js` | 286 | `stepBioField` (`L1`), `collectCurrentPhysioInputs` (`L31`), Readiness Sheet (`L68–210`), Perfil Modal (`L211–245`), `updateBioAnalysis` (`L246`) |
| `src/ui/catalog.js` | 196 | `saveCatalog` (`L1`), `getMachineBestPR` (`L10`), tags biomecanicas (`L41–78`), `renderCatalogList` (`L79`), add/remove/reset (`L151–196`) |
| `src/charts/bento.js` | 418 | Classificacao biomecanica (`L17–61`), Readiness Ring (`L62–127`), Heatmap 12s (`L128–281`), Radar 6 eixos (`L282–418`) |
| `src/charts/svg-engine.js` | 903 | Splines Fritsch-Carlson (`L8–88`), Layout/Tooltip/Scrub 1:1 (`L92–357`), `buildDualComboChartSVG` (`L361`), `buildZone2LensChartSVG` (`L478`), `buildBioColumnsAndWeightLineSVG` (`L599`), `buildBioKgEwmaChartSVG` (`L724`), `buildMachineDrilldownSeries` (`L849`) |
| `src/charts/dashboard.js` | 974 | Filtros/Lentes (`L3–57`), Janelas/Buckets (`L58–135`), Alertas/Maquinas (`L136–168`), Bento (`L169`), Hipertrofia (`L199`), Cardio (`L450`), Bio (`L706`), `renderDashboard` (`L943`) |
| `src/core/utils.js` | 392 | Sanitizacao/Storage/ISO (`L3–60`), Progressao (`L72–104`), Datas/Merge (`L105–173`), Estagnacao/Sets (`L204–392`) |
| `src/core/physiology.js` | 611 | Perfil/Tanaka/Karvonen (`L10–81`), Dupla Progressao/EWMA/FFMI/M:F (`L82–214`), VO2/Z2 EF/Forca Relativa (`L215–375`), `computeMotorReadinessScore` (`L376–554`), Deload 5kg & Superficie Z2 (`L555–611`) |
| `src/core/persistence.js` | 579 | Cache Cloud (`L57–96`), 4 camadas `syncState`/Hash/IDB (`L97–326`), Wake Lock & Fila Offline (`L327–381`), Backup/Restore JSON (`L382–579`) |
| `src/core/sync-config.js` | 357 | `gviz` fallback (`L4–46`), Prefs Cloud (`L47–149`), `runRemoteSheetFormulaFix` (`L150`), Import colado (`L195`), Modal Sheets (`L248–357`) |
| `src/core/sync.js` | 844 | Historico/AutoFill (`L1–211`), `postToSheetsWebhook` (`L212`), `syncFromGoogleSheets` (`L262–512`), `submitToSheets` (`L513–698`), `buildPayloadForTarget` (`L699–844`) |
| `src/core/bootstrap.js` | 329 | `switchTab` (`L1`), Clipboard (`L42–72`), Banner/Registro SW (`L73–123`), Toast & Boot (`L124–329`) |
| `src/pwa/` | — | `manifest.webmanifest` (33L), `sw.js` (74L), `icon.svg` + PNGs (`180/192/512`) |

## 3. Backend, Build, Testes e Documentacao

| Arquivo | Linhas | Ancoras Principais |
| :--- | :---: | :--- |
| `apps-script/Code.gs` | 677 | `SCHEMA_PL40` (`L1–34`), Prefs/Auth (`L35–128`), Coercao/Linhas (`L129–245`), `doGet` (`L246–402`), `doPost` (`L403–546`), `fixSheetFormulasOnce` (`L547–630`), Backup semanal (`L631–677`) |
| `scripts/build.mjs` | 155 | Lista `JS_MODULES` (`L15–31`), compactacao CSS/HTML/JS (`L60–91`), `build()` (`L92–155`) |
| `scripts/css-compiler.mjs` | 736 | Compilador utilitario zero-dependencia (`compileUtilityDeclaration` `L191`, `extractUsedClasses` `L518`, `compileUtilitiesCSS` `L633`) |
| `scripts/test.mjs` | 1305 | **ASCII puro.** Suites 1–6 Governanca/Paridade (`L76–195`), 7–8 Unit/GAS (`L196–515`), 9–14 PWA/SVG/Backup/CI/Sync (`L516–860`), 15–18 Motor 2.0/2.1 (`L861–1305`) |
| `scripts/verify_quiet.mjs` | — | Runner silencioso (`npm run verify:quiet` e `--e2e`) |
| `scripts/find_symbol.mjs` | — | Localizador instantaneo (`npm run index:find -- <termo>`) |
| `tests/e2e-browser.mjs` | 607 | Setup (`L28–150`), Mobile 390 (`L212`), Steppers (`L279`), 5 Abas+CWV/A11y (`L311`), Desktop 1280 (`L557`), Zero-CDN (`L590`) |
| `docs/SPEC.md` | 52 | Especificacao viva, 7 Proibicoes Estritas e contrato `SCHEMA_PL40` |
| `docs/GOVERNANCE.md` | 23 | Travas tecnicas e modelo de execucao |
| `docs/PLAN_V2.md` | 83 | Historico consolidado das Ondas 0–4 do Motor Evolutivo 2.0 |

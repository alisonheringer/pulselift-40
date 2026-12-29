# Changelog — PulseLift 40

## [3.7.0] — 2026-12-28 (Onda 17 — TypeScript 7.1.2 Nativo, `"strict": true` em 100% de `src/`, GAS Modular via `gas-src/` e Compactação Léxica do Bundle)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária).

### TypeScript 7.1.2 (PR #1) + `"strict": true` Completo em 100% de `src/`
- **Upgrade de `typescript` `5.8.3` → `7.1.2` (compilador nativo):** aplicado PR #1 do Dependabot e corrigidas todas as anotações de nulidade estritas (`let/var = null`) em `scripts/`, `tests/` e `Code.gs`, reduzindo o tempo do gate completo (`verify:quiet -- --e2e`) de ~`12,0s` para ~`5,6s` (**>2× mais rápido**).
- **`"strict": true` (`noImplicitAny: true`) em todos os 24 módulos de `src/`:** eliminados todos os `641` diagnósticos de `any` implícito em `src/core/`, `src/ui/` e `src/charts/`, mantendo **6/6 projetos** verdes em `npm run typecheck` com **0 erros** e **zero `@ts-ignore`**.

### Modularização do Apps Script (`gas-src/*.gs` → `apps-script/Code.gs`)
- **Fonte modular sem relaxar `.claspignore`:** `apps-script/Code.gs` (`2.144` linhas) foi dividido em 5 módulos coesos em `gas-src/*.gs` (`207`–`634` linhas cada, teto de `800` linhas/módulo) montados deterministicamente por `scripts/build-gas.mjs` e sincronizados com `SCHEMA_PL40` via `scripts/sync-schema.mjs`. `apps-script/` e `.claspignore` continuam estritamente limitados a `Code.gs` e `appsscript.json`.

### Compactação Léxica Zero-Dependências do Bundle (`scripts/minify-js.mjs`)
- **Redução real de `dist/index.html` (`655,2 KB` → `550,0 KB`, `-105,2 KB` / `-16,1%`):** compactador léxico próprio sem dependências remove comentários/JSDoc, indentação redundante, espaços em blocos HTML/SVG de template literals e comentários HTML não-placeholder preservando strings, regexes, templates aninhados e quebras ASI.
- **Correção no `smoke-check.mjs`:** checagem de atributos inline `on*=` agora analisa apenas o markup fora de `<script>`, evitando falso positivo em atribuições JS compactadas (`btn.onclick=...`).

## [3.6.0] — 2026-12-28 (Onda 16 — Typecheck Estrito no Apps Script `Code.gs` e `"strict": true` no Núcleo Científico)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária).

### Typecheck Estrito para `apps-script/Code.gs` (`types/gas.d.ts` + `scripts/typecheck-gas.mjs`)
- **Zero dependências externas e `.claspignore` intacto:** declarações ambientais mínimas para os serviços Google Apps Script usados em produção (`SpreadsheetApp`, `LockService`, `CacheService`, `PropertiesService`, `ContentService`, `Utilities`, `DriveApp`, `ScriptApp`) em `types/gas.d.ts`, executadas via `scripts/typecheck-gas.mjs` em diretório temporário (`os.tmpdir()`, limpo em `finally`) sob as 5 flags estritas (`strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `noImplicitThis`, `noFallthroughCasesInSwitch`) sem deixar arquivos auxiliares em `apps-script/`.
- **Endurecimento real em `apps-script/Code.gs`:** corrigidos 8 alertas de nulidade e estreitamento de tipos em callbacks (`batchDeleteTableRowsV3_`, `upsertTableRowsV3_`, `doPost` legado e `fixSheetFormulasOnce`), com **0 erros** e **zero `@ts-ignore`**.

### `"strict": true` Completo (incluindo `noImplicitAny: true`) no Núcleo Científico e Telemetria (`tsconfig.science.json`)
- **Rigidez máxima na matemática fisiológica e BLE:** `tsconfig.science.json` habilita `"strict": true` completo (`noImplicitAny: true` + demais flags estritas) sobre `src/data/schema.js`, `src/core/physiology.js`, `src/core/physiology-load.js`, `src/core/hr-analytics.js` e `src/core/ble-hr.js` (isolado com `types/science-ambient.d.ts`).
- **Gate expandido para 6/6 projetos:** `npm run typecheck`, `npm run verify:quiet` (`typecheck=OK(6/6)`) e CI passam a validar 100% do repositório executável (front-end, núcleo científico `strict: true`, SW, scripts, testes e Apps Script `Code.gs`) com **0 erros** e **zero `@ts-ignore`**.

## [3.5.0] — 2026-12-28 (Onda 15 — Tipos de Domínio Explícitos, 5 Flags Estritas e Typecheck em 100% dos Testes)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária).

### Tipos de Domínio Explícitos (`src/core/globals.d.ts`, `src/core/persistence.js`, `src/ui/live-hr.js`)
- **Fim do `Record<string, any>` nos estados centrais:** `appState`, `dashboardData` e `liveHrState` agora são tipados por interfaces explícitas de domínio (`AppState`, `DashboardData`, `WorkoutSet`, `HypertrophySession`, `SessionLogEntry`, `HiitSession`, `Z2Session`, `BioEntry`, `ReadinessEntry`, `UserProfile`, `BleLiveTelemetry`, `Hrr60Result`, `LiveHrState`) em `src/core/globals.d.ts`, permitindo ao `tsc` detectar typos de campos e inconsistências estruturais nos 24 módulos de `src/`.
- **Bug de consistência capturado e corrigido:** em `src/core/history-crud.js` (`applyLocalHistoryUpdate`), mover uma série de hipertrofia para uma nova data passava a criar a nova `HypertrophySession` sem `reps`, `setsCount`, `peak1RM` e `avg1RM`; agora todos os agregados são calculados corretamente. Também corrigidos tipos de retorno/nulidade em `sanitizeMachineAxisOverrides`, `reindexBisetsAndSeries`, `sync-payload.js`, `sync.js` e `hypertrophy.js`.

### 5 Flags Estritas de Compilação + 4º Projeto Estrito (`tsconfig.tests.json`)
- **Endurecimento transversal:** `tsconfig.json`, `tsconfig.sw.json`, `tsconfig.scripts.json` e o novo `tsconfig.tests.json` habilitam conjuntamente `strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `noImplicitThis` e `noFallthroughCasesInSwitch` com **0 erros** e **zero `@ts-ignore`**, sem adicionar nenhuma dependência npm.
- **100% da suíte de testes sob typecheck (`tsconfig.tests.json`):** cobre todos os módulos em `tests/unit/*.mjs` e `tests/e2e-browser.mjs` (com declarações ambientais Node em `types/node-scripts.d.ts`), integrado ao `npm run typecheck`, `npm run verify:quiet` (`typecheck=OK(4/4)`) e CI.

## [3.4.0] — 2026-12-28 (Onda 14 — `strictNullChecks: true` Unificado em 100% de `src/`, Smoke-Check `batchDeleteRows` e Benchmark E2E INP Mediana-de-3)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária).

### `strictNullChecks: true` Unificado em 100% do Código (3/3 Projetos Estritos, Zero Bridge, Zero `@ts-ignore`)
- **Unificação em `tsconfig.json`:** `strictNullChecks: true` ativado diretamente sobre todos os **24 módulos JS de `src/`**, eliminando os arquivos transitórios `tsconfig.strict.json` e `types/strict-bridge.d.ts` e consolidando `npm run typecheck` e `scripts/verify_quiet.mjs` em **3/3 projetos estritos** (`tsconfig.json`, `tsconfig.sw.json`, `tsconfig.scripts.json`) sem nenhuma nova dependência npm.
- **Tipagem JSDoc e guards de nulidade reais:** tipagem de `appState`, `dashboardData`, `HISTORY_MODAL_STATE`, `liveHrState`, `showToast`, `submitToSheets` e `getMachineBestPR`; adição de guards explícitos de nulidade em `src/core/persistence.js` (`res.data`), `src/core/sync.js` (`fcMax !== null && Number.isFinite(fcMax)`), `src/ui/cardio.js` (elementos de aba + sexo opcional), `src/ui/history.js` (`localRes.row` e `seriesIds`) e `src/ui/live-hr.js` (`bpm` e `hrrReadyResult`).

### Smoke-Check Pós-Deploy Expandido para `batchDeleteRows`
- **`scripts/smoke-check.mjs`:** `checkAppsScriptEndpoint` (agora exportada e testável unitariamente) passa a sondar em produção, além do `GET` ping (`schema:3.0.0`) e `POST sync` sem token (`UNAUTHORIZED`), um `POST` sem token para `action: 'batchDeleteRows'` validando resposta fail-closed `{ status: 'error', code: 'UNAUTHORIZED' }` sem tocar em dados reais da planilha.

### Estabilidade do Benchmark E2E INP sob CPU 4× (`tests/e2e-browser.mjs`)
- **Mediana de 3 interações reais:** o gate `P.4` sob throttling `4x CPU` mede 3 cliques distintos entre abas (`cardio` → `impedancia` → `hipertrofia`) via Event Timing API, exigindo `mediana < 200 ms` (CWV INP bom) e `máximo < 600 ms` (sem travamento catastrófico), eliminando falsos negativos por jitter pontual de agendador do SO.

## [3.3.0] — 2026-12-28 (Onda 13 — `batchDeleteRows` Atômico no Apps Script, `strictNullChecks` no Core Científico e Typecheck de SW + Scripts)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária; ação `deleteRows` preservada para exclusões unitárias e itens offline legados).

### Exclusão Multi-Tabela Atômica (`batchDeleteRows`)
- **Apps Script (`apps-script/Code.gs`):** nova ação `action: 'batchDeleteRows'` (`operations: [{ target, ids }, ...]`, 1–10 operações, até 50 ids/op e 100 ids/lote) executada sob **um único `LockService.getScriptLock()`**, **uma única chave de idempotência `CacheService` (21.600 s)** e **pré-validação de todas as abas antes de qualquer mutação** (`batchDeleteTableRowsV3_`), seguida de `SpreadsheetApp.flush()` único.
- **Front-end (`src/core/history-crud.js`, `src/core/persistence.js`):** `sendCloudHypertrophySessionDelete` passa a usar `sendCloudBatchRowDelete` (1 round-trip HTTP e 1 item atômico na fila offline quando há registro vinculado em `Sessoes`), com classificação `INVALID_OPERATIONS` em `classifySyncError` (dead-letter para erros de validação).

### Endurecimento Estático Multi-Projeto (`npm run typecheck` — 4/4 Projetos, Zero `@ts-ignore`, Zero Novas Dependências)
- **`strictNullChecks: true` no núcleo de dados, ciência, BLE e CRUD (`tsconfig.strict.json`, `types/strict-bridge.d.ts`):** cobre 10 módulos (`src/data/*.js`, `utils.js`, `physiology.js`, `physiology-load.js`, `hr-analytics.js`, `ble-hr.js`, `history-crud.js`), corrigindo guards de nulidade em `estimate1RM`, `classifyMachineAxis`, `computeMorningReadinessStatus`, `computeWeeklyMuscleVolume`, `buildSmartDeloadSession`, `refreshLucideIcons` e `applyLocalHistoryUpdate`.
- **Service Worker tipado (`tsconfig.sw.json`, `src/pwa/sw.js`):** `// @ts-check` com `lib: ["ES2022", "WebWorker"]` e `strictNullChecks: true`, adicionando fallback explícito `Response(503)` caso `caches.match('./index.html')` retorne `undefined` offline com cache vazio.
- **Tooling de build/CI/smoke tipado (`tsconfig.scripts.json`, `types/node-scripts.d.ts`):** cobre todos os 8 `scripts/*.mjs` sob `strictNullChecks: true` sem instalar `@types/node`; `npm run typecheck`, `npm run verify:quiet` e CI agora executam os 4 projetos automaticamente.

## [3.2.0] — 2026-12-28 (Onda 12 — Typecheck Full-Src, Exclusão Agrupada por Sessão e Smoke-Check Pós-Deploy no CI)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária).

### Tipagem Estática em 100% dos Módulos do App (`tsc --noEmit`)
- **Cobertura total (`tsconfig.json`, `src/data/*.js`, `src/core/*.js`, `src/ui/*.js`, `src/charts/*.js`):** `// @ts-check` estendido aos 24 módulos JS do bundle com **0 erros** e zero `@ts-ignore`; `src/core/globals.d.ts` enxugado de 127 para 18 linhas (apenas declarações ambientais do navegador, validando assinaturas reais entre módulos).
- **3 bugs reais capturados pelo `tsc` e corrigidos:**
  1. `src/charts/dashboard-cards.js`: `z2Buckets` descartava `fcFirstHalf`/`fcSecondHalf` antes do card de alerta de Zona 2 (agora preservados para detecção de drift cardíaco no Dashboard).
  2. `src/ui/hypertrophy.js` + `src/ui/bio.js`: `executeSmartDeload()` lia `lastMotorReadiness` indefinido; agora `lastMotorReadiness` e `getLatestMotorReadiness()` são mantidos em `src/ui/bio.js`.
  3. `src/charts/dashboard.js`: `renderDashboardBentoCockpit()` agora reutiliza `getLatestMotorReadiness()` com consistência em todo o app.

### Exclusão Agrupada de Sessão de Hipertrofia no Histórico (`#cloudHistoryModal`)
- **Agrupamento por `sessionId` (`src/core/history-crud.js`, `src/ui/history.js`, `src/core/events.js`):** a aba Hipertrofia do modal de Histórico agrupa as séries por sessão (`sid:<UUID>` ou fallback `date:<YYYY-MM-DD>` para registros legados), exibindo data, contagem de séries, tonelagem total e botão acessível (`>= 44×44 px`) **"Excluir sessão"**.
- **Exclusão sincronizada com Undo de 6 s:** remove em 1 toque todas as séries da sessão em `Hipertrofia` e o registro vinculado em `Sessoes` (via `deleteRows` em lote com fallback offline), com barra **"Desfazer"** de 6 s (auto-promovida para toast ao fechar o modal) e rollback integral em caso de falha não transitória.

### Smoke-Check Pós-Deploy Automatizado no CI
- **Script reutilizável (`scripts/smoke-check.mjs`, `npm run smoke`):** valida produção ao vivo com retry contra latência de CDN — Pages HTTP 200, versão `v3.2.0`, CSP SHA-256 estrita (zero `'unsafe-inline'` em `script-src`, zero `on*=`), Zero-CDN, ausência de `Code.gs`, `/sw.js` versionado, `/manifest.webmanifest` válido, ping `GET` no Apps Script e `POST` sem token fail-closed (`UNAUTHORIZED`).
- **Pipeline `.github/workflows/ci-deploy.yml`:** novo job `smoke-check` (actions pinadas por SHA) executado automaticamente após `deploy-pages` e `deploy-apps-script` usando `needs.deploy-pages.outputs.page_url`.

## [3.1.0] — 2026-12-28 (Ondas 10, 11A, 11B e 11C — CSP Estrita, SVG Acessível, CRUD v3, Deload Bell 2023 e Gate `tsc`)

> Contrato do Google Sheets permanece em `SCHEMA_PL40` **v3.0.0** (compatibilidade total, sem migração necessária).

### Release Formal e Tipagem Estática no CI (Onda 11C)
- **Gate estático `tsc --noEmit` (`tsconfig.json`, `src/core/globals.d.ts`):** `typescript@5.8.3` pinado em `devDependencies` (zero dependências em runtime/bundle `dist/`), script `npm run typecheck` integrado a `npm run verify`, `npm run verify:quiet` e `.github/workflows/ci-deploy.yml` (`npm ci` + `npm run verify`), com rastreamento semanal de `npm` no `.github/dependabot.yml`.
- **Correções detectadas pelo `tsc --noEmit`:** chamada de `saveCloudHistoryCache()` em `src/core/history-crud.js` ajustada para 0 argumentos, normalização estrita de `UserProfile` em `src/core/physiology.js` e helpers DOM tipados (`getInputEl`, `getInputVal`, `getDialogEl`, `getButtonEl`) em `src/core/utils.js`.
- **Versionamento desacoplado:** App promovido para **`v3.1.0`** (`package.json`, `APP_VERSION`, UI e cache SW `pulselift40-shell-3.1.0-<hash>`) mantendo `SCHEMA_PL40.version = '3.0.0'` sincronizado com `apps-script/Code.gs`.

### CRUD de Histórico v3, Deload Bell 2023 e CSV Seguro (Onda 11B)
- **CRUD remoto por UUID (`apps-script/Code.gs`, `src/core/history-crud.js`, `src/ui/history.js`):** novas rotas autenticadas `updateRow` e `deleteRows` sob `LockService` + idempotência `CacheService` (21.600 s) + `escapeFormulaCell_`; novo modal `<dialog id="cloudHistoryModal">` com busca, edição inline, exclusão com `"Desfazer"` de 6 s (auto-promovido para toast ao fechar) e fallback para Fila Offline.
- **Deload Inteligente por volume (Bell et al., 2023):** `computeDeloadSetTarget` e `computeDeloadSessionPlan` preservam as cargas exatas em placas de 5 kg, reduzem 33–50% dos Sets mantendo cobertura máxima de máquinas e ajustam repetições para RIR 3–4, com `"Desfazer"` de 6 s restaurando o snapshot anterior.
- **Exportação CSV v3 RFC-4180:** exportação Zero-Dependency por aba v3 (cabeçalhos exatos de `SCHEMA_PL40`) ou consolidada, proteção OWASP contra injeção de fórmulas (`=`, `+`, `-`, `@`, `\t`, `\r`) e BOM UTF-8, sem nunca exportar `API_TOKEN`.
- **Toasts acessíveis (`src/core/bootstrap.js`):** pausa automática do *dismiss* quando o foco está no botão de ação e suporte progressivo a `document.ariaNotify()`.

### Gráficos SVG, WCAG 1.4.1 e Modularização (Onda 11A)
- **Escalas Y e tooltips seguros (`src/charts/svg-engine.js`):** ticks limpos no eixo Y e tooltips protegidos contra corte lateral em todos os gráficos SVG.
- **Pistas independentes de cor (WCAG 1.4.1):** hachuras, losangos de PR/alerta e glifos no heatmap, radar biomecânico e indicadores de sincronização.
- **Desacoplamento e render seletivo:** split de `physiology-load.js` e `dashboard-cards.js` com atualização direcionada por cartão no Dashboard.

### CSP Estrita SHA-256, Dashboard Sheets v3 e Sync Incremental (Onda 10)
- **Strict SHA-256 CSP (`scripts/build.mjs`, `src/core/events.js`):** zero atributos `on*=` inline em todo o app; política `script-src 'sha256-...'` calculada automaticamente no build.
- **Dashboard Sheets v3 e Sync Incremental:** fórmulas v3 em lote no `Dashboard` da planilha (`fixSheetFormulasOnce()`), leitura incremental por `since`, checagem UTF-8 de preferências, `src/ui/modals.html`, `src/core/sync-payload.js`, `safeCreateIcons(root)` escopado e Backup JSON v3 completo.

## [3.0.0] — 2026-12-26 (Ondas 6, 7, 8 e 9 — Ciência, Ergonomia, Schema v3 e Telemetria BLE)

### Telemetria Android / Web Bluetooth e Anéis Semanais (Onda 9)
- **Web Bluetooth Heart Rate (`src/core/ble-hr.js`):** *feature-detect* de `navigator.bluetooth`, conexão via gesto do usuário ao serviço `0x180D` / característica `0x2A37` (uint8/uint16, Energy Expended e RR-intervals em `1/1024 s`), e reconexão com backoff exponencial em `gattserverdisconnected` (exclusivamente `setTimeout`, sem `setInterval`).
- **Analítica pura de FC/RR (`src/core/hr-analytics.js`):** tempo em zonas, FC 1ª/2ª metade + drift real, picos por tiro, `HRR60` automático (pico dos últimos 10 s − FC em `t0+60s`), `RMSSD` / `ln(RMSSD)` com filtro de artefato ±20% da mediana.
- **Painel BLE ao Vivo (`src/ui/live-hr.js`):** BPM grande tabular + `%FCmáx` + zona, `"Próximo tiro"` (timestamp puro), `"Fim do esforço"` com captura passiva de `HRR60` exibindo apenas `"Medindo…"` (sem contagem regressiva e sem áudio), *Screen Wake Lock* ativo e preenchimento automático editável com `Fonte FC = ble`.
- **IndexedDB v2 (`src/core/persistence.js`):** nova store `hr_sessions` (índice `by_startedAt`) para amostras brutas locais com expurgo automático após 90 dias (somente agregados vão ao Google Sheets).
- **Anéis Semanais, VO2max FRIEND 2022 e Prontidão Matinal:** anéis de 7 dias com metas ajustáveis no perfil (`2×` força, `1×` 4x4, `150 min` Z2), percentis oficiais de VO2peak da tabela **FRIEND 2022** (*Kaminsky et al., Mayo Clin Proc 2022*) por sexo e idade, e modal opcional de prontidão matinal (`ln(RMSSD)` vs baseline 7d ± 0,5·DP + sono/dor/energia) gravando na aba `Prontidao`.

### Schema v3 e Backend (Onda 8)
- **Fonte única `SCHEMA_PL40`:** `scripts/sync-schema.mjs` gera e sincroniza automaticamente o bloco `SCHEMA_PL40` em `apps-script/Code.gs` a partir de `src/data/schema.js` durante `npm run build`.
- **Estrutura normalizada (6 abas):** `Hipertrofia`, `Sessoes`, `HIIT`, `Zona2`, `Impedancia` e `Prontidao`, com cabeçalho na linha 1 e coluna `id` (UUID) em todas as tabelas.
- **Upsert por `id` e escrita em lote:** `doPost` suporta `{ rows: { tabela: [...] } }` sob `LockService`, atualizando linhas existentes pelo mesmo `id` sem duplicar e enviando força/cardio + `sessoes` em um único `POST`.
- **Migração reversível (`migrateV3`):** ação autenticada com `dryRun: true` por padrão, backup semanal + cópia pré-migração, geração de UUIDs/`Sessao ID` por data e preservação integral das abas antigas como `Treinos_v2_legacy` e `Pagina1_v2_legacy`.
- **Leitura dupla v2/v3:** cliente e Apps Script detectam `schemaVersion` (`2.1.0` vs `3.0.0`) para transição sem perda de dados.
- **RIR, sRPE, Volume Semanal e Foster:** chips opcionais de RIR (`0–4`) por série, modal nativo de finalização com sRPE (`0–10`) e duração (min) em 1 toque, campos `FC 1ª/2ª metade` na Zona 2, volume semanal de séries duras por músculo (`10–20/sem`) e carga sRPE com média de 4 semanas e monotonia descritiva (Foster).

### Ergonomia, Acessibilidade e CWV/INP (Onda 7)
- Alvos de toque mínimos de `44×44 px`, `env(safe-area-inset-top/bottom)`, modais em `<dialog>` nativo (`showModal`/`Esc`/retorno de foco), contraste WCAG AA (`>= 4,5:1`), piso tipográfico `11 px`, toast `"Desfazer"` de 6 s em exclusões, ARIA semântico (`tablist`/`tab`/`aria-current`/`role="img"` em SVGs), memória de rolagem por aba, háptico `navigator.vibrate(15)` e gate E2E com CPU 4× e `INP < 200 ms`.

### Motor Científico v3 (Onda 6)
- `estimate1RM` único, progressão contínua por e1RM em placas de 5 kg, HIIT ligado ao perfil (sem `166` fixo), sem defaults fictícios em cardio/bio, score honesto com recência e confiança, `v@FC-alvo` e drift real na Zona 2, radar de 8 grupos musculares, estagnação (`>= 3` sessões e `>= 14` dias), EWMA temporal ($\tau = 7/28$ d) + Theil–Sen, HRR60 sem heurística ambígua, `MAPA.md` auto-gerado e `// @ts-check` em `src/core/`.

## [2.1.0] — 2026-12-26 (Onda 5 — Endurecimento de Segurança e Sync)

### Segurança
- **XSS corrigido:** pílulas de máquina no Dashboard agora usam `data-machine-pill` com listener delegado em vez de `onclick` interpolado; `emptyMsg` no motor SVG e campos numéricos restaurados em `renderBisets` passaram a ser sanitizados.
- **CSP no build:** `dist/index.html` passa a incluir `<meta http-equiv="Content-Security-Policy">` gerada pelo `scripts/build.mjs`, bloqueando conexões fora de `'self'` e dos endpoints do Google Apps Script.
- **Sync via POST:** `action=sync` migrado de GET com `token=` na query string para POST (`text/plain`) com o token no corpo; `doGet` reduzido a ping `{status:'ok', ping:true}`.
- **Autorização fail-closed:** `isAuthorized_` em `Code.gs` agora nega requisições quando `API_TOKEN` está ausente e compara tokens em tempo constante.
- **Proteção contra injeção de fórmulas:** `coerceRowForTable_` prefixa `'` em células textuais iniciadas com `= + - @ \t \r` após a coerção numérica (preservando números negativos).
- **Higiene de persistência e bundle:** removidos dados de saúde de `location.hash` e `window.name` (mantendo apenas `localStorage` e IndexedDB) e removido o embutimento de `Code.gs` no `dist/index.html` (oferecido via link para o repositório).

### Robustez de Sync e PWA
- **Fila offline resiliente:** `await flushPendingSyncQueue()` executa antes de `syncFromGoogleSheets`, com lock `isFlushing`, classificação de erros (`UNAUTHORIZED` pausa a fila; erros 4xx/validação vão para dead-letter `pulselift40_dead_letter_v1` com UI de reenvio/descarte; rede/5xx aplicam backoff exponencial `2^n * 5 s` até 15 min acionado apenas por eventos, sem `setInterval`).
- **Idempotência estendida:** `requestId` gerado via `crypto.randomUUID()` e TTL de deduplicação no `CacheService` elevado para 21.600 s (6 h).
- **Cardio do mesmo dia:** chave composta `dateISO + createdAt` preserva múltiplas sessões de 4x4 ou Zona 2 na mesma data.
- **Service Worker endurecido:** cacheia apenas respostas `res.ok`, usa hash de build versionado em `CACHE_NAME`, timeout de rede de 3 s na navegação e `reg.update()` em `visibilitychange`.
- **Limpeza de código morto:** removido fallback `gviz` inativo (`SPREADSHEET_ID=''`).

### Processo e CI/CD
- Suíte de testes modularizada em `tests/unit/*.mjs` (ASCII puro, <= 800 linhas por arquivo) com runner assíncrono em `scripts/test.mjs`; aposentada a Suite 6 (`legacy-functions.json`).
- GitHub Actions pinadas por SHA completo + `.github/dependabot.yml` para `github-actions` + workflow manual `.github/workflows/rollback.yml`.
- Versão unificada `2.1.0` (`package.json`, `SCHEMA_PL40`, SW e UI) e `engines.node >= 24.0.0`.

## [2.0.0] — Ondas 0–4 (Motor Evolutivo 2.0)
- Arquitetura modular Zero-CDN (`src/` -> `dist/index.html`), PWA offline-first, Motor Fisiológico 2.0, SVG Engine 2.0, Bento Cockpit OLED, Smart Deload 5 kg e sincronização de preferências na nuvem.

# Changelog — PulseLift 40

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

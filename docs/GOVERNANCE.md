# Governança de Engenharia — PulseLift 40

Este documento define as travas técnicas e o modelo de execução específicos do repositório **PulseLift 40 • Motor Evolutivo (v3.7.0, Schema `3.0.0`)**. Regras gerais de postura e segurança ficam na configuração global do usuário.

## 1. Travas Técnicas do Repositório (Validadas por `npm run verify:quiet`)

1. **Teto de 1.300 linhas por arquivo em `src/`:** nenhum módulo em `src/` pode ultrapassar 1.300 linhas.
2. **Fonte única `SCHEMA_PL40` (Schema v3.0.0) e GAS modular (`gas-src/*.gs`):** `src/data/schema.js` é a fonte única de verdade; o back-end Google Apps Script é mantido em 5 módulos em `gas-src/*.gs` (`<= 800` linhas/arquivo), e `scripts/sync-schema.mjs` + `scripts/build-gas.mjs` sincronizam `SCHEMA_PL40` e montam `apps-script/Code.gs` deterministicamente durante `npm run build` (mantendo `apps-script/` e `.claspignore` restritos a `Code.gs` e `appsscript.json`).
3. **Testes em ASCII puro (`<= 800` linhas/arquivo):** `scripts/test.mjs` e todos os arquivos em `tests/unit/*.mjs` devem conter apenas ASCII (`0x00..0x7F`) e no máximo 800 linhas cada.
4. **Artefato gerado nunca editado à mão:** `dist/index.html` (compactado sem dependências via `scripts/minify-js.mjs`) e `dist/sw.js` são gerados exclusivamente por `npm run build` a partir de `src/`.
5. **Tipagem estática estrita em 6 projetos sob TypeScript 7.1.2 (gate local e CI):** todos os 24 módulos JS do bundle (`src/data/*.js`, `src/core/*.js`, `src/ui/*.js`, `src/charts/*.js`, sob `"strict": true` completo com `noImplicitAny: true` em `tsconfig.json` e interfaces de domínio explícitas em `src/core/globals.d.ts`), o núcleo científico/telemetria isolado (`tsconfig.science.json`), o Service Worker (`src/pwa/sw.js`), os scripts (`scripts/*.mjs`), toda a suíte de testes (`tests/unit/*.mjs`, `tests/e2e-browser.mjs`) e o back-end Google Apps Script (`apps-script/Code.gs` via `scripts/typecheck-gas.mjs` + `types/gas.d.ts`) passam em `npm run typecheck` com **0 erros** e **zero `@ts-ignore`**, executado em `npm run verify`, `npm run verify:quiet` (`typecheck=OK(6/6)`) e `.github/workflows/ci-deploy.yml`.
6. **Mapa sincronizado e smoke-check pós-deploy:** `docs/MAPA.md` é gerado por `npm run mapa` (`scripts/generate-mapa.mjs`) e validado no teste de governança; após cada deploy em produção, o job `smoke-check` (`scripts/smoke-check.mjs`) valida Pages HTTP 200, CSP SHA-256 estrita, SW versionado, manifest e fail-closed (`UNAUTHORIZED`) no Apps Script tanto para `sync` quanto para `batchDeleteRows`.
7. **Escopo `clasp` estrito e CI/CD seguro:** `.claspignore` permite apenas `apps-script/Code.gs` e `apps-script/appsscript.json`; deploy do Apps Script ocorre exclusivamente via `.github/workflows/ci-deploy.yml` (actions pinadas por SHA) após `git push` aprovado na `main`, com rollback via `.github/workflows/rollback.yml`.
8. **Hospedagem pública segura (GitHub Pages):** nunca expor segredos/tokens no front-end; `Code.gs` não é embutido no `dist/index.html`.
9. **Migração de dados reais protegida:** a migração `migrateV3` no Apps Script usa `dryRun: true` por padrão, gera backup + cópia pré-migração, preserva as abas legadas (`_v2_legacy`) e só pode ser executada com `dryRun: false` após aprovação explícita do usuário.

## 2. Modelo de Execução (Agente Único Principal)

- **Desenvolvimento padrão:** **Agente Único Principal** operando sobre `src/`, `apps-script/`, `scripts/` e `tests/`.
- **Revisão independente e pesquisas amplas sob demanda:** subagente somente leitura (`research` com `Model: "flash"`) — nunca escrevendo em paralelo no mesmo workspace.
- **Economia de tokens:** usar [docs/MAPA.md](MAPA.md) + `npm run index:find -- <termo>` para leitura cirúrgica (`StartLine..EndLine`), validar com `npm run verify:quiet` e `npm run verify:quiet -- --e2e`, e respeitar `.antigravityignore` (`dist/` e `docs/archive/` fora da janela).
- **Organização por domínio:**
  - Front-End & UX: `src/styles/`, `src/ui/`, `src/charts/`, `src/pwa/`
  - Dados & Contratos: `src/data/`, `src/core/`, `apps-script/`, `scripts/sync-schema.mjs`
  - Qualidade & E2E: `scripts/test.mjs`, `tests/unit/*.mjs`, `tests/e2e-browser.mjs`

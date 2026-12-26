# Governança de Engenharia — PulseLift 40

Este documento define as travas técnicas e o modelo de execução específicos do repositório **PulseLift 40 • Motor Evolutivo**. Regras gerais de postura e segurança ficam na configuração global do usuário.

## 1. Travas Técnicas do Repositório (Validadas por `npm run verify`)

1. **Teto de 1.300 linhas por arquivo em `src/`:** nenhum módulo em `src/` pode ultrapassar 1.300 linhas.
2. **Contrato `SCHEMA_PL40` sincronizado:** `src/data/schema.js` e `apps-script/Code.gs` devem manter o objeto `SCHEMA_PL40` estritamente idêntico (validado por teste automatizado).
3. **`scripts/test.mjs` em ASCII puro:** zero caracteres fora de `0x00..0x7F` no runner de testes para evitar problemas de encoding no Windows/CI.
4. **Artefato gerado nunca editado à mão:** `dist/index.html` é gerado exclusivamente por `node scripts/build.mjs` a partir de `src/`.
5. **Escopo `clasp` estrito:** `.claspignore` permite apenas `apps-script/Code.gs` e `apps-script/appsscript.json`.
6. **Deploy do Apps Script via CI:** o push para o Apps Script ocorre exclusivamente via GitHub Actions após `git push` aprovado na branch `main`.
7. **Hospedagem pública segura (GitHub Pages):** como o build de `dist/` é publicado no GitHub Pages, o front-end não deve expor segredos nem tokens de gravação no código-fonte.

## 2. Modelo de Execução (Agente Único Principal)

- **Desenvolvimento padrão:** **Agente Único Principal** operando sobre os módulos em `src/`, `apps-script/`, `scripts/` e `tests/`. Evita conflitos em estado compartilhado (`appState`, `dashboardData`, `src/charts/dashboard.js`) e mantém todas as restrições do produto na mesma janela de contexto.
- **Revisão independente e pesquisas amplas sob demanda:** subagente **somente leitura** (`research` com `Model: "flash"`) acionado para buscas multi-arquivo ou QA/auditoria antes de releases maiores — nunca escrevendo em paralelo no mesmo workspace.
- **Economia de tokens:** usar [docs/MAPA.md](MAPA.md) + `npm run index:find -- <termo>` para leitura cirúrgica (`StartLine..EndLine`), validar com `npm run verify:quiet` e respeitar `.antigravityignore` (`dist/` e `docs/archive/` fora da janela).
- **Organização por domínio (mantida para clareza e testes):**
  - Front-End & UX: `src/styles/`, `src/ui/`, `src/charts/`, `src/pwa/`
  - Dados & Contratos: `src/data/`, `src/core/`, `apps-script/`
  - Qualidade & E2E: `scripts/test.mjs`, `tests/`

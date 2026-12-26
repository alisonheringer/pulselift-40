# Instrucoes Operacionais — PulseLift 40

Orienta agentes de codigo neste repositorio. Regras globais de postura e seguranca ficam na configuracao global do usuario.

## Travas Obrigatorias

1. **Modulos em `src/`:** mantenha cada arquivo abaixo de **1.300 linhas**.
2. **Artefato gerado:** nunca edite `dist/index.html` manualmente; edite em `src/` e gere com `npm run build`.
3. **Contrato unico (`SCHEMA_PL40`):** mantenha `src/data/schema.js` e `apps-script/Code.gs` estritamente sincronizados.
4. **Testes em ASCII puro:** mantenha `scripts/test.mjs` e todos os arquivos em `tests/unit/*.mjs` em ASCII puro (`0x00..0x7F`) e abaixo de **800 linhas** por arquivo.
5. **Validacao obrigatoria:** execute `npm run verify:quiet` (`build` + `test` em 1 linha) e, quando alterar UI/fluxos/build, `npm run verify:quiet -- --e2e`, garantindo 100% de aprovacao antes de concluir.
6. **Seguranca e deploy:** nunca exponha segredos/tokens no front-end (publicado no GitHub Pages), mantenha `.claspignore` restrito a `apps-script/Code.gs` e `apps-script/appsscript.json`, e nunca rode `clasp push`/`deploy` manualmente (deploy automatico via `.github/workflows/ci-deploy.yml` na `main` apos aprovacao explicita de `git push`).

## Economia de Tokens e Navegacao Cirurgica

1. **Navegacao em 2 passos:** leia [docs/MAPA.md](docs/MAPA.md) (<4 KB) -> localize linhas exatas via `npm run index:find -- <termo>` -> abra somente `StartLine..EndLine` com `read_file`. Evite reler arquivos inteiros (`shell.html`, `test.mjs`, `dashboard.js`, `svg-engine.js`) ja carregados na sessao.
2. **Delegacao read-only:** delegue buscas amplas ou auditorias multi-arquivo para subagente `research` com **`Model: "flash"`**, mantendo a janela principal enxuta.
3. **Proibicao de leitura (reforcada por `.antigravityignore`):** nunca leia `dist/` nem `docs/archive/` salvo em auditorias historicas explicitas.
4. **Higiene de sessao:** limite comandos de inspecao a saidas compactas e recomende `/compact` ou handoff ao atingir ~120k–150k tokens ou ao concluir uma onda.

Consulte [docs/MAPA.md](docs/MAPA.md), [docs/SPEC.md](docs/SPEC.md), [docs/PLAN_V2.md](docs/PLAN_V2.md) e [docs/GOVERNANCE.md](docs/GOVERNANCE.md) para mapa de linhas, produto, roadmap e arquitetura.

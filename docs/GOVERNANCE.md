# Governança de Engenharia — PulseLift 40

Este documento define o ritual obrigatório e as travas técnicas do repositório **PulseLift 40 • Motor Evolutivo**.

## 1. Ritual Operacional Obrigatório

1. **Verificação de ambiente (`BUILD MODE`):** declarar em toda entrega o que foi executado localmente versus o que exige ação manual (celular, editor Apps Script, criação de secrets/repositório, Drive web).
2. **Alinhamento antes de mudanças amplas:** fazer no máximo 5 perguntas diretas em uma única mensagem, trazendo recomendação técnica e opção gratuita.
3. **Critério de qualidade e iteração:** validar toda entrega relevante contra 3 a 5 critérios objetivos antes de reportar. Corrigir falhas em até 2 ciclos internos. Avaliar limitações da v1 com honestidade e propor 3 evoluções para a v2.
4. **Clareza visual:** todo diagrama de arquitetura ou fluxo deve incluir Mermaid simples (nomes curtos, sem aspas nem colchetes dentro dos nós) + equivalente em setas de texto puro.
5. **Execução em partes:** avançar por etapas curtas e testáveis, solicitando aprovação antes de passar à próxima etapa.
6. **Segurança e transparência absoluta:**
   - Pedir confirmação explícita antes de instalar pacotes, publicar, dar `git push`, apagar/mover dados no Google Drive, alterar a planilha real, enviar mensagens, gastar dinheiro ou criar/alterar automações no Windows ou Apps Script.
   - Nunca pedir ou commitar senhas, chaves de API, tokens ou `.clasprc.json`.
   - Informar erros exatos e a próxima correção. Nunca fingir que um comando rodou.
7. **Estilo de comunicação:** ir direto ao ponto na primeira frase, usar frases curtas e voz ativa, listas objetivas e zero clichês vazios.

## 2. Travas Técnicas do Repositório (Validadas por `npm run verify`)

1. **Teto de 1.300 linhas por arquivo em `src/`:** nenhum módulo em `src/` pode ultrapassar 1.300 linhas.
2. **Contrato `SCHEMA_PL40` sincronizado:** `src/data/schema.js` e `apps-script/Code.gs` devem manter o objeto `SCHEMA_PL40` estritamente idêntico (validado por teste automatizado).
3. **`scripts/test.mjs` em ASCII puro:** zero caracteres fora de `0x00..0x7F` no runner de testes para evitar problemas de encoding no Windows/CI.
4. **Artefato gerado nunca editado à mão:** `dist/index.html` é gerado exclusivamente por `node scripts/build.mjs` a partir de `src/`.
5. **Escopo `clasp` estrito:** `.claspignore` permite apenas `apps-script/Code.gs` e `apps-script/appsscript.json`.
6. **Deploy do Apps Script via CI:** o push para o Apps Script ocorre exclusivamente via GitHub Actions após `git push` aprovado na branch `main`.
7. **Hospedagem pública segura (GitHub Pages):** como o build de `dist/` é publicado no GitHub Pages, o front-end não deve expor segredos nem tokens de gravação no código-fonte.

## 3. Modelo de Execução (Agente Único Principal)

- **Desenvolvimento padrão:** **Agente Único Principal** operando sobre os módulos em `src/`, `apps-script/`, `scripts/` e `tests/`. Evita conflitos em estado compartilhado (`appState`, `dashboardData`, `src/charts/dashboard.js`) e mantém 100% das 7 proibições estritas na mesma janela de contexto.
- **Revisão independente sob demanda:** subagente **somente leitura** (QA/auditoria) acionado apenas antes de releases maiores — nunca escrevendo em paralelo no mesmo workspace.
- **Organização por domínio (mantida para clareza e testes):**
  - Front-End & UX: `src/styles/`, `src/ui/`, `src/charts/`, `src/pwa/`
  - Dados & Contratos: `src/data/`, `src/core/`, `apps-script/`
  - Qualidade & E2E: `scripts/test.mjs`, `tests/`

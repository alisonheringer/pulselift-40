# PulseLift 40 • Motor Evolutivo

Web App mobile/PWA (estética Apple Fitness+ OLED) integrado ao Google Sheets (`Impedancia`) via Google Apps Script.

## Comandos Locais

```bash
npm run build   # Gera dist/index.html a partir de src/
npm test        # Executa suite de governanca, contratos e testes unitarios (ASCII puro)
npm run verify  # Executa build + test em sequencia
```

## Arquitetura do Repositório

```text
src/
  data/schema.js          # Contrato SCHEMA_PL40 + constantes e catalogos padrao
  styles/theme.css        # Tema OLED, glassmorphism e safe-area iOS
  ui/shell.html           # Markup das 5 abas, modais e barra inferior
  ui/hypertrophy.js       # Presets, Sets flexiveis (1..3), steppers cirurgicos, aneis SVG
  ui/cardio.js            # Protocolo 4x4 Noruegues e Corrida Zona 2
  ui/bio.js               # Bioimpedancia tetrapolar e status motor
  ui/catalog.js           # CRUD de maquinas/exercicios
  charts/dashboard.js     # Graficos SVG Apple Health Trends e motor de alertas
  core/utils.js           # Sanitizacao, datas, progressao e helpers puros
  core/persistence.js     # Persistencia em 4 camadas, Wake Lock e fila offline
  core/sync.js            # Integracao Google Sheets / Apps Script
  core/bootstrap.js       # Inicializacao, navegacao de abas e ciclo de vida
apps-script/
  Code.gs                 # Endpoint doGet / doPost (Google Apps Script)
  appsscript.json         # Manifesto V8 (America/Sao_Paulo)
scripts/
  build.mjs               # Compila src/ -> dist/index.html
  test.mjs                # Testes automatizados e travas de governanca (ASCII puro)
docs/
  SPEC.md                 # Especificacao viva do produto
  GOVERNANCE.md           # Ritual de engenharia e fronteiras multiagente
```

Consulte [docs/SPEC.md](docs/SPEC.md) e [docs/GOVERNANCE.md](docs/GOVERNANCE.md) antes de alterar código.

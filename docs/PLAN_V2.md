# Plano Executivo v2.0 — PulseLift 40 • Motor Evolutivo 2.0

Roadmap arquitetural travado (100% Opção 1) para evoluir o **PulseLift 40** para uma plataforma offline-first de telemetria biológica e performance 40+ em estética **Apple Fitness+ OLED**, preservando **100% das 7 Proibições Estritas**, o contrato `SCHEMA_PL40` idêntico entre `src/data/schema.js` e `apps-script/Code.gs`, a paridade das 96 funções legadas e o teto de 1.300 linhas por arquivo em `src/`.

---

## 1. Decisões Arquiteturais Travadas

| ID | Eixo | Decisão Travada |
| :--- | :--- | :--- |
| **A.1** | **Perfil Fisiológico Local** | Configurar localmente no modal: `Altura (cm)`, `Idade / Ano` e `FC Repouso / FC Máx` (defaults `177 cm`, janela Karvonen `134–147 bpm`). Exportado no Backup JSON (nunca incluir `API_TOKEN`). |
| **A.2** | **Dupla Progressão Calibrada** | Placas de **5 em 5 kg estritas**: cargas `< 40 kg` consolidam `14 reps` antes de `+5 kg / 10 reps`; cargas `>= 40 kg` mantêm `12 reps -> +5 kg / 10 reps`. |
| **A.3** | **Dashboard Bento Cockpit OLED** | Score Evolutivo `0–100` + Bottom Sheet dos 4 sistemas, Heatmap 12 semanas, Radar Biomecânico 6 eixos, splines monotônicas Fritsch–Carlson, *Touch Scrubbing* 1:1 com `setPointerCapture`, Lente Dupla (`4x4 / Zona 2` e `% / kg+Visceral`) e Drill-Down por máquina. |
| **A.4** | **Governança & Arquivamento** | Histórico v0/v1 preservado em `docs/archive/` (fora da leitura padrão) e `AGENTS.md` + `docs/GOVERNANCE.md` consolidados na Onda 0. |
| **B.1** | **Build Zero-CDN & Mobile-Native** | `dist/index.html` 100% autônomo (CSS compilado + SVGs Lucide usados inline, zero `cdn.tailwindcss.com` e `unpkg.com`) + `font-size: 16px` em `pointer: coarse`, `inputmode`, `:hover` gated em `(hover: hover) and (pointer: fine)` e `prefers-reduced-motion`. |
| **B.2** | **Auditoria de Fonte Primária** | Auditar a planilha real `Impedancia` (`1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg`) via `gsheets readonly` antes da Onda 2 para calibrar pesos sobre séries reais (se bloqueada por permissão, calibrar auto-adaptativamente e reportar). |
| **B.3** | **Modularidade & Web Specs** | Módulos dedicados `src/core/physiology.js` e motor SVG 2.0 em `src/charts/`, precedidos de consulta ao `modern-web-guidance` antes da Onda 1. |
| **B.4** | **Tripla Prova de Qualidade** | (1) `scripts/test.mjs` (ASCII puro, `<= 1.300` linhas/arquivo, `SCHEMA_PL40`, 7 proibições, 96 funções, matemática fisiológica); (2) `tests/e2e-browser.mjs` 100% offline (`390x844` e `1280x800`); (3) Lighthouse Performance/A11y via Chrome DevTools MCP. |
| **B.5** | **Automação Cloud (`Code.gs`)** | Enriquecer `fixSheetFormulasOnce()` em `apps-script/Code.gs` na Onda 4 com os novos KPIs (`Massa Magra kg`, `EF Zona 2`, `PRs`) sem alterar nenhuma coluna de `SCHEMA_PL40`. Deploy somente via CI após `git push` aprovado. |

---

## 2. Especificação Matemática do Motor Fisiológico (`src/core/physiology.js`)

1. **Suavização EWMA na Bioimpedância ($\alpha = 0.25$):**
   $$\text{EWMA}_t = \alpha \cdot x_t + (1 - \alpha) \cdot \text{EWMA}_{t-1}$$
   Aplicada a `Peso (kg)` e `Massa Muscular Esquelética (kg)` para separar tendência tecidual real de flutuações hídricas/glicogênio. Calcula ainda `FFMI` (com estatura do perfil local) e `Razão Músculo/Gordura (M/F)`.

2. **Score do Motor Evolutivo (`0–100`) — 4 Sub-Scores (`0–25 pts` cada):**
   - **Reserva Estrutural (Bio EWMA):** tendência de massa muscular absoluta ($\text{kg}$), razão $M/F$ e gordura visceral.
   - **Tônus Vagal (`4x4 HRR60`):** reativação parassimpática em 60 s ($\Delta \text{FC}_{60\text{s}} \ge 25\text{ bpm}$ excelente; $< 18\text{ bpm}$ alerta de fadiga simpática).
   - **Economia Mitocondrial (`Zona 2 EF`):** evolução do *Efficiency Factor* dentro da janela Karvonen:
     $$\text{EF}_{Z2} = \frac{v_{\text{km/h}} \times 16.667}{\text{FC}_{\text{média}}} \quad (\text{m/batimento})$$
     Combinado com deriva cardíaca ($\text{Drift} = \text{FC}_{\max} - \text{FC}_{\text{média}}$) no Cartão de Decisão da Zona 2.
   - **Tração Neuromuscular (Hipertrofia):** taxa de progressão de `1RM`/tonelagem frente a máquinas estagnadas.
   - Toque no selo do cabeçalho abre o **Bottom Sheet Glassmórfico** com a decomposição dos 4 sistemas e recomendação acionável.

3. **Dupla Progressão por Salto Relativo (Placas de 5 em 5 kg):**
   - $\Delta\% = 5 / w$:
     - $w < 40\text{ kg}$ ($\Delta\% > 12.5\%$): consolida até **`14 reps`** antes de sugerir `+5 kg / 10 reps`.
     - $w \ge 40\text{ kg}$ ($\Delta\% \le 12.5\%$): mantém **`12 reps`** antes de sugerir `+5 kg / 10 reps`.

4. **3º Anel Inteligente (Força Relativa / Índice de Superação):**
   - Compara o somatório de `1RM` estimado das máquinas escaladas na sessão atual contra o **melhor baseline histórico daquelas exatas máquinas** (fecha em `100%` ao igualar/superar o recorde histórico do circuito escolhido).

5. **$\text{VO}_{2\max}$ Operacional na Esteira a 1% (ACSM):**
   $$\text{VO}_{2\text{tiro}} = 0.2 \cdot (v \cdot 16.667) + 0.9 \cdot (v \cdot 16.667) \cdot 0.01 + 3.5$$
   Calibrado pela reserva cardíaca configurada no Perfil Local.

---

## 3. Roadmap de Execução por Ondas e Critérios de Aceite

### Onda 0 — Arquivamento Documental & Commit Base Local
- [x] Arquivar histórico v0/v1 em `docs/archive/` (`v0-monolith/`, `v1-history/`, `ops/`) e remover `docs/legacy/`.
- [x] Blindar trava #6 em `scripts/test.mjs` apontando para `docs/archive/v0-monolith/` com `assert.ok(fs.existsSync(legacyPath))`.
- [x] Criar `docs/PLAN_V2.md` e atualizar `docs/SPEC.md`, `AGENTS.md` e `README.md`.
- [ ] `npm run verify` 100% verde + commit local dedicado (`docs(v2): ...`, sem `git push`).

### Onda 1 — Fundação Zero-CDN & Ergonomia Mobile-Native
- [ ] Consultar `modern-web-guidance` antes de editar HTML/CSS/JS.
- [ ] Eliminar `<script src="https://cdn.tailwindcss.com">` e `unpkg.com/lucide` em runtime; compilar CSS utilitário e sprite/SVGs Lucide inline em `scripts/build.mjs`.
- [ ] Aplicar pacote Mobile-Native: `font-size: 16px` em `@media (pointer: coarse)`, `inputmode="decimal"`/`"numeric"`, `:hover` gated em `@media (hover: hover) and (pointer: fine)`, `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` e `@media (prefers-reduced-motion: reduce)`.
- [ ] Aceite: `npm run verify` + `npm run test:e2e` 100% offline sem requisições externas, zero overflow em `390x844` e `1280x800`.

### Onda 2 — Synapse Physiology Engine & Perfil Local
- [ ] Pré-voo B.2: testar leitura `gsheets readonly` na planilha `Impedancia` (`1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg`).
- [ ] Criar `src/core/physiology.js` (EWMA, FFMI, Razão M/F, Score 0–100 + Bottom Sheet, Dupla Progressão `<40 kg` vs `>=40 kg`, 3º Anel relativo, VO2 operacional ACSM 1%, EF Zona 2 + Cartão de Decisão).
- [ ] Adicionar Perfil Antropométrico/Cardíaco no modal de configuração e no Backup JSON (sem `API_TOKEN`).
- [ ] Aceite: novos testes unitários matemáticos em `scripts/test.mjs` (ASCII puro) + `npm run verify` 100% verde.

### Onda 3 — Bento Cockpit OLED & Motor SVG 2.0 (`src/charts/`)
- [ ] Bento Grid Superior no Dashboard: Anel Radial do Score `0–100`, Matriz de Consistência 12 semanas (84 dias) e Radar Biomecânico de 6 eixos (`Empurrar Horiz.`, `Empurrar Vert.`, `Puxar Vert.`, `Puxar Horiz.`, `Joelho/Quad.`, `Quadril/Posterior`).
- [ ] Motor SVG 2.0: splines cúbicas monotônicas (Fritsch–Carlson), preenchimento gradiente OLED, *Touch Scrubbing* 1:1 via `setPointerCapture` + *Live Readout Header*.
- [ ] Lente Dupla no Cardio (`4x4` vs `Zona 2`) e na Bioimpedância (`%` vs `kg + Visceral + RM`) + Inspector Drill-Down por Máquina na Hipertrofia.
- [ ] Aceite: testes SVG/DOM em `scripts/test.mjs` + E2E validando scrubbing, lentes duplas, drill-down e teto de 2 alertas/categoria.

### Onda 4 — Catálogo Biomecânico, Micro-Celebração PR, Cloud KPIs & Auditoria Final
- [ ] Tags anatômicas editáveis, badge de PR atual e atalho 1-toque para o gráfico na Aba 5 (`src/ui/catalog.js`).
- [ ] Efeito especular OLED (`PR Glow`) + micro-vibração opcional (`navigator.vibrate(10)`, zero Audio API) na Aba 1 ao superar recorde histórico.
- [ ] Enriquecer `fixSheetFormulasOnce()` em `apps-script/Code.gs` com KPIs espelhados (`Massa Magra kg`, `EF Zona 2`, `PRs`) mantendo `SCHEMA_PL40` 100% intacto.
- [ ] Aceite Final: `npm run verify` + `npm run test:e2e` + Lighthouse Performance/A11y via Chrome DevTools MCP + revisão de teto `< 1.300` linhas/arquivo e paridade das 96 funções.

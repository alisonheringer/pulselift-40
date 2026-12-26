# Especificação Viva (SPEC) — PulseLift 40 • Motor Evolutivo 2.1

Especificação viva do produto e contratos imutáveis. Para o histórico de ondas da v2.0, consulte [docs/PLAN_V2.md](PLAN_V2.md).

## 1. Propósito e Stack
- Web App PWA pessoal (offline-first) de acompanhamento físico integrado ao Google Sheets em 3 pilares conectados pelo **Motor Fisiológico Unificado (`Synapse Engine`)**: **Hipertrofia (Circuito Full Body)**, **Cardio (4x4 Norueguês & Corrida Zona 2)** e **Bioimpedância Tetrapolar em Jejum**.
- Stack: HTML5 + CSS utilitário compilado + ícones SVG Lucide inline (build 100% autônomo Zero-CDN, zero dependências npm) + ícones PWA PNG (`180/192/512`) + Vanilla JS ES6+ + SVG nativo + Google Apps Script (`doGet`/`doPost`) + Google Sheets (`Impedancia`).
- Hospedagem alvo: **GitHub Pages** (PWA, com gate CI de `npm run verify` + `npm run test:e2e` CWV/A11y) + **Google Apps Script** (API JSON).

## 2. Estética, Ergonomia Mobile-Native e Proibições Estritas (Invioláveis)
- **Estética Apple Fitness+ OLED:** `#000000`, cartões `#1C1C1E`, inputs `#2C2C2E`, `tabular-nums`, Move `#FA114F`, Exercise `#A4FF00`, Stand `#00F5EA`, Emerald `#30D158`, Indigo `#BF5AF2`, Amber `#FF9F0A`, Blue `#0A84FF`.
- **Cabeçalho estático:** `<header class="relative w-full">` — nunca `sticky`/`fixed`.
- **Scroll seguro:** `overflow-x: clip` no `html` e `body`; `overscroll-behavior-y: none` apenas no `html`.
- **Ergonomia Mobile-Native:** inputs e `<select>` com `font-size: 16px` em `@media (pointer: coarse)`, `inputmode` numérico/decimal adequado, `:hover` isolado em `@media (hover: hover) and (pointer: fine)`, `content-visibility: auto` apenas nos cartões abaixo da dobra e suporte a `prefers-reduced-motion`.
- **7 Proibições Estritas:**
  1. Sem cronômetros de descanso ou janela de almoço.
  2. Sem áudio / Web Audio API nem botão de som.
  3. Sem incrementos de 2,5 kg na hipertrofia (somente `-5`/`+5 kg` e `-1`/`+1 rep`).
  4. Sem textos tutoriais poluindo o topo das abas.
  5. Sem selo `"Bi-set • 2/3"` no cabeçalho dos Sets (apenas `Set X` à esquerda e `+ Exercício` à direita).
  6. Sem rótulos `"Série 1 - Sup."`, `"Volume Par:"`, `"Vol:"` ou `"1RM:"` visíveis nos cartões de exercícios.
  7. Sem sincronização em loop de 60 segundos.

## 3. As 5 Abas e Motor Fisiológico (Contrato v2.1)
1. **Hipertrofia:** presets `Base`, `Último` e `Sugestão` com Dupla Progressão calibrada por salto relativo em placas de 5 em 5 kg (`< 40 kg` consolida `14 reps` antes de `+5 kg/10r`; `>= 40 kg` mantém `12 reps -> +5 kg/10r`); faixa opcional de **Deload Inteligente (-10% em placas de 5 kg)** quando o Motor estiver em alerta/fadiga vagal (`HRR60 < 18`); 3 Anéis SVG com 3º anel por força relativa ao histórico do circuito; Sets flexíveis de 1 a 3 exercícios; check (`✓`) apenas no último exercício do Set com *auto-collapse*; botão `"Adicionar Novo Set Customizável"` cria Set com 2 exercícios; feedback visual/háptico opcional de PR (sem Audio API); envio parcial com confirmação + trava anti-duplicidade de 10 s.
2. **4x4 & Zona 2 (Esteira 1%):**
   - `4x4`: `HRR60` armazena FC absoluta após 60 s; queda = `FC Final - HRR60`; auto-sugere `+0,3 km/h` se `FC Final <= 166` e `Queda >= 25 bpm`; estima $\text{VO}_{2\max}$ operacional (ACSM 1%); exporta 7 colunas em `km/h`.
   - `Zona 2`: seletor `Esteira 1% / Rua` (registrado via tag `[Rua]` nas `Observações`, preservando `SCHEMA_PL40`), calcula Eficiência Aeróbica ($\text{EF}_{Z2}$ em `m/bpm`) e deriva cardíaca na janela Karvonen do Perfil Local; exibe Cartão de Decisão dinâmico; exporta as **7 colunas reais** da aba `Treinos!R:X` (`Data, Distância, Tempo min, Pace Médio, FC Média, FC Máxima, Observações`).
3. **Impedância (`Página1`):** 7 indicadores + Data (8 colunas); calcula Massa Muscular (kg), Massa Gorda (kg), FFMI, Razão M/F, tendência suavizada **EWMA** ($\alpha = 0.25$) e **Score do Motor Evolutivo (`0–100`)** com *Bottom Sheet* dos 4 sistemas biológicos; auto-preenchimento protegido por `bioDirty`.
4. **Dashboard (Bento Cockpit OLED):** 3 períodos (`30d` por dia, `6m` por semana, `12m` por mês); Bento Grid (Score Radial `0–100`, Heatmap 12 semanas, Radar Biomecânico 6 eixos); gráficos SVG com splines monotônicas Fritsch–Carlson, *Touch Scrubbing* 1:1 via `setPointerCapture`, eixo X adaptativo (`<= 390px`), Lente Dupla (`4x4 / Zona 2` com filtro `Todas / Só Esteira 1%` e `% / kg+Visceral`), Inspector Drill-Down por máquina, detecção de estagnação (3 sessões consecutivas) e teto de 2 alertas por categoria.
5. **Exercícios (Catálogo Biomecânico):** CRUD completo (cadastrar, listar com contagem de uso, remover, restaurar padrão), tags anatômicas editáveis, badge de PR histórico e atalho em 1 toque para a curva da máquina no Dashboard.

## 4. Contrato Real do Google Sheets (`SCHEMA_PL40`)
Planilha alvo: `Impedancia` (`1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg`)

| Chave | Aba | Coluna Inicial | Intervalo | Linha Inicial | Colunas |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `hipertrofia` | `Treinos` | `2` (`B`) | `B:H` | `10` | `Data, Ordem da Série, Exercício / Máquina, Carga (kg), Repetições, Tonelagem (kg), 1RM Estimado (kg)` |
| `hiit4x4` | `Treinos` | `10` (`J`) | `J:P` | `10` | `Data, Pace dos Tiros (km/h), Pace do Descanso (km/h), FC Média (bpm), FC Final 2min (bpm), HRR60 (bpm), Observações` |
| `zona2` | `Treinos` | `18` (`R`) | `R:X` | `10` | `Data, Distância (km), Tempo (min), Pace Médio, FC Média (bpm), FC Máxima (bpm), Observações` |
| `impedancia` | `Página1` | `1` (`A`) | `A:H` | `2` | `Data, Peso (kg), BMI (IMC), Body Fat (%), Muscle (%), RM (kcal), Body Age, Visceral Fat` |

## 5. Google Drive, Perfil Local, Persistência e Sincronização
- **Estrutura no Google Drive (`PulseLift 40`, ID `1V-u5y0fgnR2OueYPFfgoQQH4FeZ28thw`):**
  - `01_Producao/` (`1aFJrYzBSzkjwii7xHVO3qWVjoeLZaZzZ`) → Planilha `Impedancia` (`1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg`).
  - `02_Backups/` (`1MHoPaV5hY2wtdUGPoc_MKgkXvGOfB44c`) → Backups semanais automáticos (`createWeeklyBackup()`, retenção 12 cópias).
  - `03_Arquivo/` (`1ELrTi1LcO2SiX4kiFvP0byd4nlVjVQ-c`) → 5 Google Sites antigos de 11/11/2026 arquivados sem perda.
- **Perfil Fisiológico, Preferências Cloud & Backup JSON:** `Altura (cm)`, `Idade / Ano`, `FC Repouso / FC Máx` (defaults `177 cm` e Karvonen `134–147 bpm`), catálogo customizado, tags biomecânicas e treino Base são persistidos localmente, sincronizados automaticamente via `PropertiesService` (`savePrefs` / `doGet?action=sync`, resolução por `updatedAt`, sem alterar `SCHEMA_PL40`) e exportáveis em JSON 1-clique — **nunca** exportando `API_TOKEN`.
- **Manutenção remota no Apps Script:** o modal de configuração inclui o botão `"Reparar Fórmulas"` (`action: 'fixFormulas'`, protegido por `API_TOKEN`), acionando `fixSheetFormulasOnce()` remotamente (destrava `Dashboard` e `Treinos`, ignora `"Referência"` via `ISNUMBER` e dinamiza metas `H11:I22`). `setupWeeklyBackupTrigger()` permanece configurado para Domingos 03:00 BRT.
- **4 camadas no celular:** rápida (`0 ms`) em `localStorage` + `window.name`; profunda (*debounced* `350 ms`, *flush* em `visibilitychange`/`pagehide`/`beforeunload`) em `URL Hash` + `IndexedDB`; *Screen Wake Lock API*; Fila Offline (`PENDING_QUEUE_KEY`).
- **Gatilhos de sync:** (1) abertura do app, (2) pós-envio de treino/impedância, (3) botão manual `↻` ou `"Sincronizar Agora"`.

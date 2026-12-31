# Especificação Viva (SPEC) — PulseLift 40 • Motor Evolutivo 3.7

Especificação viva do produto e contratos imutáveis. Para o histórico de ondas da v2.0+, consulte [docs/PLAN_V2.md](PLAN_V2.md).

## 1. Propósito e Stack
- Web App PWA pessoal (offline-first) de acompanhamento físico integrado ao Google Sheets em 3 pilares conectados pelo **Motor Fisiológico Unificado (`Synapse Engine`)**: **Hipertrofia (Circuito Full Body)**, **Cardio (4x4 Norueguês & Corrida Zona 2)** e **Bioimpedância Tetrapolar em Jejum**.
- Stack: HTML5 + CSS utilitário compilado com aliasing determinístico + ícones SVG Lucide inline + minificador lexical JS/HTML (build 100% autônomo Zero-CDN, zero dependências em runtime/bundle; `typescript` 7.1.2 pinado apenas como `devDependency` para `tsc --noEmit` strict) + ícones PWA PNG (`180/192/512`) + Vanilla JS ES6+ + SVG nativo + Google Apps Script modular (`gas-src/*.gs` -> `apps-script/Code.gs`) + Google Sheets (`Impedancia`).
- Hospedagem alvo: **GitHub Pages** (PWA, com gate CI de `npm run verify` [typecheck 6/6 + build + unit] + `npm run test:e2e` CWV/A11y/INP) + **Google Apps Script** (API JSON).

## 2. Estética, Ergonomia Mobile-Native e Proibições Estritas (Invioláveis)
- **Estética Apple Fitness+ OLED:** `#000000`, cartões `#1C1C1E`, inputs `#2C2C2E`, `tabular-nums`, Move `#FA114F` (fill AA `#C80A3C`, text AA `#FF5C85`), Exercise `#A4FF00`, Stand `#00F5EA`, Emerald `#30D158`, Indigo `#BF5AF2`, Amber `#FF9F0A`, Blue `#0A84FF`.
- **Cabeçalho estático:** `<header class="relative w-full">` — nunca `sticky`/`fixed`.
- **Scroll seguro:** `overflow-x: clip` no `html` e `body`; `overscroll-behavior-y: none` apenas no `html`.
- **Ergonomia & Acessibilidade (Onda 7):** alvos de toque `>= 44x44 px`, `env(safe-area-inset-top/bottom)`, `<dialog>` nativo (`showModal`/foco preso/`Esc`), contraste WCAG AA (`>= 4,5:1`) e piso tipográfico `11 px`, toast `"Desfazer"` de 6 s em exclusões, `role="tablist"`/`role="tab"`/`aria-current="page"`/`role="img"` em gráficos SVG, posição de rolagem por aba e háptico `navigator.vibrate(15)`.
- **7 Proibições Estritas:**
  1. Sem cronômetros de descanso ou janela de almoço.
  2. Sem áudio / Web Audio API nem botão de som.
  3. Sem incrementos de 2,5 kg na hipertrofia (somente `-5`/`+5 kg` e `-1`/`+1 rep`).
  4. Sem textos tutoriais poluindo o topo das abas.
  5. Sem selo `"Bi-set • 2/3"` no cabeçalho dos Sets (apenas `Set X` à esquerda e `+ Exercício` à direita).
  6. Sem rótulos `"Série 1 - Sup."`, `"Volume Par:"`, `"Vol:"` ou `"1RM:"` visíveis nos cartões de exercícios.
  7. Sem sincronização em loop de 60 segundos.

## 3. As 5 Abas e Motor Fisiológico (App v3.7 / Schema v3.0)
1. **Hipertrofia:** presets `Base`, `Último` e `Sugestão` com `estimate1RM(w, r, rir=0)` único (`w*(1+(r+rir)/30)`) e Progressão Contínua por e1RM em placas de 5 kg; chips opcionais de **RIR (`0–4`, padrão vazio)** por série; captura em 1 toque de **sRPE (`0–10`) + duração (min)** ao finalizar a sessão; faixa opcional de **Deload Inteligente baseado em volume (Bell et al., 2023)** quando o Motor estiver em alerta vagal (`HRR60 <= 12` ativo, Cole 1999) — preserva cargas em placas de 5 kg, reduz 33–50% dos Sets maximizando cobertura de máquinas e ajusta reps para RIR 3–4, com `"Desfazer"` de 6 s; Sets flexíveis de 1 a 3 exercícios com check (`✓`) e *auto-collapse*; exclusão com `"Desfazer"` de 6 s.
2. **4x4 & Zona 2 (Esteira 1% + Telemetria Web Bluetooth 0x180D):**
   - `Cinta FC ao Vivo (BLE Android)`: *feature-detect* de `navigator.bluetooth` (fluxo manual 100% ativo quando ausente), serviço `0x180D` / característica `0x2A37` (uint8/uint16, Energy Expended e RR em `1/1024 s`), reconexão com backoff exponencial em `gattserverdisconnected` (somente `setTimeout`, nunca `setInterval`), *Screen Wake Lock* ativo, marcador `"Próximo tiro"` (somente timestamp), `"Fim do esforço"` com captura passiva de `HRR60` exibindo apenas `"Medindo…"` (**sem contagem regressiva e sem áudio**), e preenchimento automático editável (`Fonte FC = ble`). Amostras brutas de FC/RR ficam exclusivamente no IndexedDB local (`hr_sessions`, retenção 90 dias); somente agregados vão para o Google Sheets.
   - `4x4`: ligado ao perfil local (`FCmáx`, sem `166` fixo); `HRR60` com contrato explícito (`fonte: manual|ble`, `protocolo: ativo|passivo`); progride `+0,3 km/h` se `FCfinal < 0,90 * FCmax` e `HRR60 >= 25`; estima $\text{VO}_{2\max}$ operacional (ACSM 1%) com percentil de referência **FRIEND 2022** (*Kaminsky et al., Mayo Clin Proc 2022;97(2):285–293*) por sexo e faixa etária; campos vazios sem histórico.
   - `Zona 2`: seletor `Esteira 1% / Rua`, eficiência por velocidade na FC-alvo (`v@FC-alvo`, linearidade da FC de reserva) e **Drift real** entre `FC 1ª metade` e `FC 2ª metade` (`< 5%` = base aeróbica sólida; sem metades → `"indisponível"`).
3. **Impedância & Prontidão Matinal (Opcional):** 7 indicadores + Data + `id` UUID; calcula Massa Muscular (kg), Massa Gorda (kg), FFMI, Razão M/F, **EWMA no tempo** ($\alpha = 1 - e^{-\Delta t/\tau}$, $\tau = 7\text{d}/28\text{d}$), inclinação **Theil–Sen (kg/sem)** e **Score do Motor Evolutivo (`0–100`)** honesto (sem dados → `null`, recência $w = 0{,}5^{\text{idade}/14}$ e confiança ponderada). Leitura matinal opcional (`Prontidao`) de 1 min de RMSSD (via BLE com filtro de artefato ±20% da mediana ou manual) comparada à baseline móvel de 7 dias de $\ln(\text{RMSSD}) \pm 0{,}5\cdot\text{DP}$ + sono/dor/energia → semáforo informativo.
4. **Dashboard ("Evolução For Dummies" + Bento Cockpit OLED) & Histórico v3:** 3 períodos (`30d`, `6m`, `12m`) com *bucketizer* anti-colapso (`resolveSmartPeriodBuckets` degrada `12m` para diário/semanal quando há `<= 2` meses ativos); **Resumo Executivo em 1 Olhar** (3 pílulas semáforo clicáveis: Força, Fôlego e Corpo); Bento Cockpit humanizado (Score Radial + frase de ação, Heatmap 12 semanas com pistas não-cor, Radar Biomecânico 8 eixos, Anéis Semanais 7d com frase *"Falta para fechar a semana"*, Volume Semanal por Músculo e Carga & Cansaço com barra visual + sanfona técnica Foster/sRPE); **Benchmarks de Longevidade 40+** humanizados (semáforo geral + 4 pilares em linguagem simples + detalhes técnicos FFMI/FRIEND/×BW); **Lentes Padrão "Evolução"** em Força (Índice Relativo Base 100 / 1RM por máquina + diamantes de PR), Cardio (série homogênea $\text{VO}_{2\max}$ EWMA com faixas FRIEND 2022) e Corpo (duas linhas limpas Músculo kg vs. Gordura kg EWMA + semáforo de recomposição), todas com **Anotações de Eventos de Contexto** (pausas, mudanças de ritmo 4x4, alerta vagal HRR60, picos de carga, oscilações rápidas de hidratação e cruzamento de visceral `>= 10`), alternância preservada para modo Técnico (`Técnico` / `4x4` / `Zona 2` / `kg` / `%`) persistida localmente e sincronizada na nuvem (`PL40_USER_PREFS_V1`), *Touch Scrubbing* 1:1 e modal **Histórico / CSV v3** com edição/exclusão remota por UUID (`updateRow`/`deleteRows`) + exportação RFC-4180 segura contra injeção de fórmulas.
5. **Exercícios (Catálogo Biomecânico):** CRUD completo com `"Desfazer"` de 6 s, mapa explícito por grupo muscular (incluindo `Braços` e `Panturrilha`), tags editáveis, badge de PR histórico e atalho em 1 toque para o Drill-Down no Dashboard.

## 4. Contrato Real do Google Sheets (`SCHEMA_PL40` v3.0.0)
Planilha alvo: `Impedancia` (ID configurado exclusivamente em `ScriptProperties.SPREADSHEET_ID`)
Fonte única: [src/data/schema.js](../src/data/schema.js) sincronizada automaticamente em [apps-script/Code.gs](../apps-script/Code.gs) por `scripts/sync-schema.mjs` durante `npm run build`. Modelo detalhado em [docs/TEMPLATE_SCHEMA_V3.md](TEMPLATE_SCHEMA_V3.md).

Layout **v3.0.0** (1 aba por tabela, cabeçalho na linha 1, dados na linha 2, coluna `A` = `id` UUID com *upsert* por `id` e escrita em lote `{ rows: { tabela: [...] } }` sob `LockService`):

| Chave | Aba | Colunas (Linha 1) |
| :--- | :--- | :--- |
| `hipertrofia` | `Hipertrofia` | `id, Data, Sessao ID, Ordem, Exercicio, Carga (kg), Reps, RIR, Tonelagem (kg), e1RM (kg)` |
| `sessoes` | `Sessoes` | `id, Data, Tipo, Duracao (min), sRPE (0-10), Carga sRPE, Observacoes` |
| `hiit4x4` | `HIIT` | `id, Data, Sessao ID, Vel. tiro, Vel. descanso, FC media, FC pico, FC final, HRR60, HRR60 fonte, HRR60 protocolo, Picos por tiro, Tempo >= 85% FCmax (s), Fonte FC, Observacoes` |
| `zona2` | `Zona2` | `id, Data, Sessao ID, Distancia, Tempo, Vel. media, FC media, FC 1a metade, FC 2a metade, Drift (%), FC max, Tempo em zona (s), Fonte FC, Observacoes` |
| `impedancia` | `Impedancia` | `id, Data, Peso (kg), BMI (IMC), Body Fat (%), Muscle (%), RM (kcal), Body Age, Visceral Fat` |
| `prontidao` | `Prontidao` | `id, Data, FC repouso, RMSSD (ms), Sono (h), Qualidade do sono 1-5, Dor 1-5, Energia 1-5` |

### Transição e Migração Reversível (`v2 -> v3`)
- **Leitura dupla v2/v3:** tanto o Apps Script (`handleSyncRead_`) quanto o cliente (`applyCloudSyncPayload`) detectam `schemaVersion` (`2.1.0` vs `3.0.0`) e operam sem interrupção antes e depois da migração.
- **Migração `action: 'migrateV3'`:** sempre exige `API_TOKEN`; padrão `dryRun: true` (devolve contagens exatas sem gravar). Com `dryRun: false`, executa `createWeeklyBackup()` + cópia `Impedancia_PRE_V3_*`, cria as 6 abas v3, copia todas as linhas com UUID e `Sessao ID` derivado por data, renomeia `Treinos` → `Treinos_v2_legacy` e `Página1` → `Pagina1_v2_legacy` (sem apagar dados) e grava `SCHEMA_VERSION = 3.0.0` em Script Properties.

## 5. Segurança, Google Drive e Persistência
- **Segurança:** autorização *fail-closed* com comparação em tempo constante (`API_TOKEN`), leitura e escrita via `POST` (`text/plain`, sem token em URL), proteção contra injeção de fórmulas em `Code.gs`, CSP `<meta>` no build e zero `Code.gs` embutido no `dist/index.html`.
- **Google Drive (`PulseLift 40`, acesso Restrito):** `01_Producao/` → Planilha `Impedancia`; `02_Backups/` → Backups semanais automáticos (`createWeeklyBackup()`, retenção 12 cópias, Domingos 03:00 BRT); pasta `GARMIN` → decodificador binário `.fit` automático em `gas-src/06-garmin-sync.gs` (gatilho 6/6h + botão sob demanda `syncGarmin`, pareando corridas 4x4/Z2 e telemetria cardíaca de força sem sobrescrever edições manuais).
- **Persistência no celular e preferências na nuvem:** `localStorage` (0 ms) + `IndexedDB` v2 (`snapshots` *debounced* 350 ms + `hr_sessions` para amostras brutas BLE com retenção automática de 90 dias, *flush* em `visibilitychange`/`pagehide`/`beforeunload`) + preferências sincronizadas em `PL40_USER_PREFS_V1` (perfil, catálogo, overrides e lentes do Dashboard) + *Screen Wake Lock API* + Fila Offline com lock `isFlushing`, dead-letter `pulselift40_dead_letter_v1` e backoff exponencial por eventos (nunca `setInterval`).

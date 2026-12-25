# Especificação Viva (SPEC) — PulseLift 40 • Motor Evolutivo

## 1. Propósito e Stack
- Web App PWA pessoal de acompanhamento físico integrado ao Google Sheets em 3 pilares: **Hipertrofia (Circuito Full Body)**, **Cardio (4x4 Norueguês & Corrida Zona 2)** e **Bioimpedância Tetrapolar em Jejum**.
- Stack: HTML5 + Tailwind CSS + Lucide Icons + Vanilla JS ES6+ + SVG nativo + Google Apps Script (`doGet`/`doPost`) + Google Sheets (`Impedancia`).
- Hospedagem alvo: **GitHub Pages** (PWA) + **Google Apps Script** (API JSON).

## 2. Estética e Proibições Estritas (Invioláveis)
- **Estética Apple Fitness+ OLED:** `#000000`, cartões `#1C1C1E`, inputs `#2C2C2E`, `tabular-nums`, Move `#FA114F`, Exercise `#A4FF00`, Stand `#00F5EA`, Emerald `#30D158`, Indigo `#BF5AF2`, Amber `#FF9F0A`, Blue `#0A84FF`.
- **Cabeçalho estático:** `<header class="relative w-full">` — nunca `sticky`/`fixed`.
- **Scroll seguro:** `overflow-x: clip` no `html` e `body`; `overscroll-behavior-y: none` apenas no `html`.
- **7 Proibições Estritas:**
  1. Sem cronômetros de descanso ou janela de almoço.
  2. Sem áudio / Web Audio API nem botão de som.
  3. Sem incrementos de 2,5 kg na hipertrofia (somente `-5`/`+5 kg` e `-1`/`+1 rep`).
  4. Sem textos tutoriais poluindo o topo das abas.
  5. Sem selo `"Bi-set • 2/3"` no cabeçalho dos Sets (apenas `Set X` à esquerda e `+ Exercício` à direita).
  6. Sem rótulos `"Série 1 - Sup."`, `"Volume Par:"`, `"Vol:"` ou `"1RM:"` visíveis nos cartões de exercícios.
  7. Sem sincronização em loop de 60 segundos.

## 3. As 5 Abas
1. **Hipertrofia:** presets `Base`, `Último` e `Sugestão` (`reps >= 12 -> +5kg/10r`, `8..10 -> +2r max 12`, demais `+1r`); 3 Anéis SVG; Sets flexíveis de 1 a 3 exercícios; check (`✓`) apenas no último exercício do Set com *auto-collapse*; botão `"Adicionar Novo Set Customizável"` cria Set com 2 exercícios; envio parcial com confirmação + trava anti-duplicidade de 10 s.
2. **4x4 & Zona 2 (Esteira 1%):**
   - `4x4`: `HRR60` armazena FC absoluta após 60 s; queda = `FC Final - HRR60`; auto-sugere `+0,3 km/h` se `FC Final <= 166` e `Queda >= 25 bpm`; exporta 7 colunas em `km/h`.
   - `Zona 2`: exporta as **7 colunas reais** da aba `Treinos!R:X` (`Data, Distância, Tempo min, Pace Médio, FC Média, FC Máxima, Observações`).
3. **Impedância (`Página1`):** 7 indicadores + Data (8 colunas); calcula Massa Muscular (kg), Massa Gorda (kg) e Status Motor em tempo real; auto-preenchimento protegido por `bioDirty`.
4. **Dashboard (Apple Health Trends):** 3 períodos (`30d` por dia, `6m` por semana, `12m` por mês); 3 gráficos SVG combinados; máximo 2 alertas por categoria comparando período atual vs. anterior.
5. **Exercícios (CRUD):** cadastrar, listar com contagem de uso, remover e restaurar catálogo padrão.

## 4. Contrato Real do Google Sheets (`SCHEMA_PL40`)
Planilha alvo: `Impedancia` (`1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg`)

| Chave | Aba | Coluna Inicial | Intervalo | Linha Inicial | Colunas |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `hipertrofia` | `Treinos` | `2` (`B`) | `B:H` | `10` | `Data, Ordem da Série, Exercício / Máquina, Carga (kg), Repetições, Tonelagem (kg), 1RM Estimado (kg)` |
| `hiit4x4` | `Treinos` | `10` (`J`) | `J:P` | `10` | `Data, Pace dos Tiros (km/h), Pace do Descanso (km/h), FC Média (bpm), FC Final 2min (bpm), HRR60 (bpm), Observações` |
| `zona2` | `Treinos` | `18` (`R`) | `R:X` | `10` | `Data, Distância (km), Tempo (min), Pace Médio, FC Média (bpm), FC Máxima (bpm), Observações` |
| `impedancia` | `Página1` | `1` (`A`) | `A:H` | `2` | `Data, Peso (kg), BMI (IMC), Body Fat (%), Muscle (%), RM (kcal), Body Age, Visceral Fat` |

## 5. Google Drive, Persistência e Sincronização
- **Estrutura no Google Drive (`PulseLift 40`, ID `1V-u5y0fgnR2OueYPFfgoQQH4FeZ28thw`):**
  - `01_Producao/` (`1aFJrYzBSzkjwii7xHVO3qWVjoeLZaZzZ`) → Planilha `Impedancia` (`1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg`).
  - `02_Backups/` (`1MHoPaV5hY2wtdUGPoc_MKgkXvGOfB44c`) → Backups semanais automáticos (`createWeeklyBackup()`, retenção 12 cópias).
  - `03_Arquivo/` (`1ELrTi1LcO2SiX4kiFvP0byd4nlVjVQ-c`) → 5 Google Sites antigos de 11/11/2026 arquivados sem perda.
- **Manutenção única no Apps Script:** após atualizar `Code.gs` na nuvem, executar uma vez `fixSheetFormulasOnce()` (destrava `Dashboard` e `Treinos` para intervalos abertos) e `setupWeeklyBackupTrigger()` (Domingos 03:00 BRT).
- **4 camadas no celular:** rápida (`0 ms`) em `localStorage` + `window.name`; profunda (*debounced* `350 ms`, *flush* em `visibilitychange`/`pagehide`/`beforeunload`) em `URL Hash` + `IndexedDB`; *Screen Wake Lock API*; Fila Offline (`PENDING_QUEUE_KEY`).
- **Gatilhos de sync:** (1) abertura do app, (2) pós-envio de treino/impedância, (3) botão manual `↻` ou `"Sincronizar Agora"`.

## 6. Sprint 2 (Concluída)
- Tooltips interativos ao toque/hover/teclado nos 3 gráficos SVG + eixo X adaptativo (`<= 390px`, rotação `-35°` preservando 100% das datas da Bioimpedância).
- Detecção automática de estagnação por máquina (3 sessões consecutivas sem ganho de carga ou repetições) no cartão de Hipertrofia do Dashboard (respeitando o teto de 2 alertas).
- Backup e restauração JSON (catálogo + treino Base + configurações, nunca exportando `API_TOKEN`) em 1 clique no modal de nuvem.

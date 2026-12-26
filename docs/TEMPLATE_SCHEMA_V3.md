# Template da Planilha — Schema v3.0.0 (PulseLift 40)

Estrutura normalizada (1 aba por tabela, cabeçalho fixo na linha 1, dados a partir da linha 2, coluna `A` = `id` UUID para *upsert* idempotente).

> **Segurança:** ao migrar uma planilha existente da v2 (`Treinos` + `Página1`), execute sempre a ordem obrigatória:
> 1. Backup manual/automático (`createWeeklyBackup`).
> 2. `POST` autenticado com `{ "action": "migrateV3", "dryRun": true, "token": "<API_TOKEN>" }` e conferência das contagens.
> 3. Aprovação explícita antes de rodar `{ "action": "migrateV3", "dryRun": false, "token": "<API_TOKEN>" }`.
> As abas antigas são renomeadas para `Treinos_v2_legacy` e `Pagina1_v2_legacy` (nunca apagadas). Rollback = renomear de volta e ajustar `SCHEMA_VERSION` em Script Properties.

## 1. Aba `Hipertrofia` (10 colunas — `A1:J1`)
| Col | Cabeçalho | Tipo / Formato | Exemplo |
| :---: | :--- | :--- | :--- |
| A | `id` | UUID v4 (chave de upsert) | `550e8400-e29b-41d4-a716-446655440000` |
| B | `Data` | Data (`dd/mm/yyyy`) | `26/12/2026` |
| C | `Sessao ID` | UUID ou `forca-YYYY-MM-DD` | `forca-2026-12-26` |
| D | `Ordem` | Texto | `Série 1 (Set 1)` |
| E | `Exercicio` | Texto | `Leg press` |
| F | `Carga (kg)` | Número (múltiplo de 5) | `85` |
| G | `Reps` | Inteiro | `10` |
| H | `RIR` | Inteiro `0–4` ou vazio | `2` |
| I | `Tonelagem (kg)` | Número (`Carga * Reps`) | `850` |
| J | `e1RM (kg)` | Número (`w*(1+(r+rir)/30)`) | `119.0` |

## 2. Aba `Sessoes` (7 colunas — `A1:G1`)
| Col | Cabeçalho | Tipo / Formato | Exemplo |
| :---: | :--- | :--- | :--- |
| A | `id` | UUID v4 (`Sessao ID`) | `forca-2026-12-26` |
| B | `Data` | Data (`dd/mm/yyyy`) | `26/12/2026` |
| C | `Tipo` | `forca` \| `hiit` \| `z2` | `forca` |
| D | `Duracao (min)` | Inteiro (opcional) | `45` |
| E | `sRPE (0-10)` | Inteiro `0–10` (opcional) | `7` |
| F | `Carga sRPE` | Número (`Duracao * sRPE`) | `315` |
| G | `Observacoes` | Texto (opcional) | `Treino fluido` |

## 3. Aba `HIIT` (15 colunas — `A1:O1`)
`id` | `Data` | `Sessao ID` | `Vel. tiro` | `Vel. descanso` | `FC media` | `FC pico` | `FC final` | `HRR60` | `HRR60 fonte` | `HRR60 protocolo` | `Picos por tiro` | `Tempo >= 85% FCmax (s)` | `Fonte FC` | `Observacoes`

## 4. Aba `Zona2` (14 colunas — `A1:N1`)
`id` | `Data` | `Sessao ID` | `Distancia` | `Tempo` | `Vel. media` | `FC media` | `FC 1a metade` | `FC 2a metade` | `Drift (%)` | `FC max` | `Tempo em zona (s)` | `Fonte FC` | `Observacoes`

## 5. Aba `Impedancia` (9 colunas — `A1:I1`)
`id` | `Data` | `Peso (kg)` | `BMI (IMC)` | `Body Fat (%)` | `Muscle (%)` | `RM (kcal)` | `Body Age` | `Visceral Fat`

## 6. Aba `Prontidao` (8 colunas — `A1:H1`, opcional)
`id` | `Data` | `FC repouso` | `RMSSD (ms)` | `Sono (h)` | `Qualidade do sono 1-5` | `Dor 1-5` | `Energia 1-5`

# Guia de Ativação — Deploy Automático do `Code.gs` via GitHub Actions (`clasp`)

O workflow [.github/workflows/ci-deploy.yml](../.github/workflows/ci-deploy.yml) já está pronto para enviar `apps-script/Code.gs` + `apps-script/appsscript.json` e atualizar sua implantação Web App `/exec` **no mesmo endereço** a cada `git push` aprovado na `main`.

## Passo 1 — Habilitar a Google Apps Script API (1 única vez)
1. Acesse https://script.google.com/home/usersettings com sua conta Google.
2. Ative **API do Google Apps Script**.

## Passo 2 — Coletar os 3 valores (diretamente no seu PC/navegador — nunca no chat)
1. **`CLASP_SCRIPT_ID`**:
   - Abra a planilha `Impedancia` → **Extensões → Apps Script** → **Configurações do projeto** (ícone de engrenagem) → copie o **ID do script**.
2. **`CLASP_DEPLOYMENT_ID`**:
   - No mesmo editor do Apps Script → **Implantar → Gerenciar implantações** → copie o **ID da implantação** ativa (é o trecho `AKfycb...` que aparece entre `/macros/s/` e `/exec` na sua URL).
3. **`CLASPRC_JSON`**:
   - No PowerShell do Windows, rode `clasp login` (se ainda não tiver feito login na conta `alisonheringer@gmail.com`).
   - Copie o conteúdo integral do arquivo `C:\Users\aliso\.clasprc.json`.

## Passo 3 — Cadastrar no GitHub (`Settings → Secrets and variables → Actions`)
Acesse https://github.com/alisonheringer/pulselift-40/settings/secrets/actions:

1. Na aba **Secrets → New repository secret**, crie 3 segredos:
   - `CLASPRC_JSON` → conteúdo do seu `~/.clasprc.json`
   - `CLASP_SCRIPT_ID` → ID do script da planilha `Impedancia`
   - `CLASP_DEPLOYMENT_ID` → ID `AKfycb...` da implantação `/exec`
2. Na aba **Variables → New repository variable**, crie 1 variável:
   - `ENABLE_CLASP_DEPLOY` = `true`

## Passo 4 — Primeiro Disparo e Manutenção Única da Planilha
1. Acesse https://github.com/alisonheringer/pulselift-40/actions → selecione **Verify, Deploy Pages & Apps Script** → clique em **Run workflow** (`main`).
2. Quando o job `deploy-apps-script` ficar verde, abra o editor do Apps Script da `Impedancia` uma única vez para:
   - *(Recomendado)* Definir `API_TOKEN` em **Configurações do projeto → Propriedades do script**.
   - Executar `fixSheetFormulasOnce` (destrava as fórmulas de `Dashboard` e `Treinos`).
   - Executar `setupWeeklyBackupTrigger` (ativa o backup semanal automático na pasta `02_Backups`).

A partir daí, qualquer melhoria futura em `apps-script/Code.gs` é publicada automaticamente no seu `/exec` assim que você aprovar o `git push`.

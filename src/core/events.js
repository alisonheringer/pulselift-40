// @ts-check
// Declarative event delegation (Strict CSP: zero inline on* event handlers)

let _pl40EventsDelegationBound = false;

/**
 * Dispatch click actions declared via data-act="..."
 * @param {HTMLElement} el
 */
function dispatchDeclarativeClick(el) {
  const act = el.getAttribute('data-act');
  if (!act) return;
  const arg = el.getAttribute('data-arg') || '';
  const arg2 = el.getAttribute('data-arg2') || '';
  const arg3 = el.getAttribute('data-arg3') || '';

  switch (act) {
    case 'syncFromGoogleSheets':
      if (typeof syncFromGoogleSheets === 'function') syncFromGoogleSheets(arg === 'true');
      break;
    case 'openResetConfirmModal':
      if (typeof openResetConfirmModal === 'function') openResetConfirmModal();
      break;
    case 'openSheetsConfigModal':
      if (typeof openSheetsConfigModal === 'function') openSheetsConfigModal();
      break;
    case 'openReadinessBottomSheet':
      if (typeof openReadinessBottomSheet === 'function') openReadinessBottomSheet();
      break;
    case 'applyPendingPwaUpdate':
      if (typeof applyPendingPwaUpdate === 'function') applyPendingPwaUpdate();
      break;
    case 'dismissSwUpdateBanner':
      if (typeof dismissSwUpdateBanner === 'function') dismissSwUpdateBanner();
      break;
    case 'loadSessionPreset':
      if (typeof loadSessionPreset === 'function') loadSessionPreset(arg);
      break;
    case 'applySmartDeloadSession':
      if (typeof applySmartDeloadSession === 'function') applySmartDeloadSession();
      break;
    case 'toggleAllBisets':
      if (typeof toggleAllBisets === 'function') toggleAllBisets();
      break;
    case 'addCustomBiset':
      if (typeof addCustomBiset === 'function') addCustomBiset();
      break;
    case 'addCoreCalvesComplement':
      if (typeof addCoreCalvesComplement === 'function') addCoreCalvesComplement();
      break;
    case 'openSessionFinishModal':
      if (typeof openSessionFinishModal === 'function') openSessionFinishModal(arg);
      break;
    case 'switchCardioMode':
      if (typeof switchCardioMode === 'function') switchCardioMode(arg);
      break;
    case 'stepHiitField':
      if (typeof stepHiitField === 'function') stepHiitField(arg, parseFloat(arg2));
      break;
    case 'applyHiitSuggestionValue':
      if (typeof applyHiitSuggestionValue === 'function') applyHiitSuggestionValue();
      break;
    case 'applyBioLastValues':
      if (typeof applyBioLastValues === 'function') applyBioLastValues();
      break;
    case 'scrollToDashboardCard': {
      const targetEl = arg ? document.getElementById(arg) : null;
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      break;
    }
    case 'setZone2Surface':
      if (typeof setZone2Surface === 'function') setZone2Surface(arg);
      break;
    case 'applyZ2PreRunTarget':
      if (typeof applyZ2PreRunTarget === 'function') applyZ2PreRunTarget();
      break;
    case 'setLiveHrrProtocol':
      if (typeof setLiveHrrProtocol === 'function') setLiveHrrProtocol(arg);
      break;
    case 'stepBioField':
      if (typeof stepBioField === 'function') stepBioField(arg, parseFloat(arg2), parseInt(arg3, 10));
      break;
    case 'autoCalcBMI':
      if (typeof autoCalcBMI === 'function') autoCalcBMI(arg === 'true');
      break;
    case 'submitToSheets':
      if (typeof submitToSheets === 'function') submitToSheets(arg);
      break;
    case 'setDashboardPeriod':
      if (typeof setDashboardPeriod === 'function') setDashboardPeriod(arg);
      break;
    case 'setDashboardHipLens':
      if (typeof setDashboardHipLens === 'function') setDashboardHipLens(arg);
      break;
    case 'setDashboardCardioLens':
      if (typeof setDashboardCardioLens === 'function') setDashboardCardioLens(arg);
      break;
    case 'setDashboardZ2SurfaceFilter':
      if (typeof setDashboardZ2SurfaceFilter === 'function') setDashboardZ2SurfaceFilter(arg);
      break;
    case 'setDashboardBioLens':
      if (typeof setDashboardBioLens === 'function') setDashboardBioLens(arg);
      break;
    case 'addCatalogExercise':
      if (typeof addCatalogExercise === 'function') addCatalogExercise();
      break;
    case 'resetCatalogDefault':
      if (typeof resetCatalogDefault === 'function') resetCatalogDefault();
      break;
    case 'closeSheetsConfigModal':
      if (typeof closeSheetsConfigModal === 'function') closeSheetsConfigModal();
      break;
    case 'applyTanakaMaxHrInModal':
      if (typeof applyTanakaMaxHrInModal === 'function') applyTanakaMaxHrInModal();
      break;
    case 'importPastedSheetRows':
      if (typeof importPastedSheetRows === 'function') importPastedSheetRows();
      break;
    case 'runRemoteSheetFormulaFix':
      if (typeof runRemoteSheetFormulaFix === 'function') runRemoteSheetFormulaFix();
      break;
    case 'runRemoteGarminDriveSync':
      if (typeof runRemoteGarminDriveSync === 'function') runRemoteGarminDriveSync();
      break;
    case 'triggerGarminFitImport':
      if (typeof triggerGarminFitImport === 'function') triggerGarminFitImport();
      break;
    case 'applyBalancedBase40Preset':
      if (typeof applyBalancedBase40Preset === 'function') applyBalancedBase40Preset();
      break;
    case 'exportConfigBackupJSON':
      if (typeof exportConfigBackupJSON === 'function') exportConfigBackupJSON();
      break;
    case 'exportHistoryCsvV3':
      if (typeof exportHistoryCsvV3 === 'function') exportHistoryCsvV3(arg || 'all');
      break;
    case 'exportActiveHistoryTableCsv':
      if (typeof exportActiveHistoryTableCsv === 'function') exportActiveHistoryTableCsv();
      break;
    case 'openCloudHistoryModal':
      if (typeof openCloudHistoryModal === 'function') openCloudHistoryModal(arg || 'hipertrofia');
      break;
    case 'openHistoryFromConfig':
      if (typeof closeSheetsConfigModal === 'function') closeSheetsConfigModal();
      if (typeof openCloudHistoryModal === 'function') openCloudHistoryModal('hipertrofia');
      break;
    case 'closeCloudHistoryModal':
      if (typeof closeCloudHistoryModal === 'function') closeCloudHistoryModal();
      break;
    case 'setHistoryModalTable':
      if (typeof setHistoryModalTable === 'function') setHistoryModalTable(arg);
      break;
    case 'startEditHistoryRecord':
      if (typeof startEditHistoryRecord === 'function') startEditHistoryRecord(arg, arg2);
      break;
    case 'cancelEditHistoryRecord':
      if (typeof cancelEditHistoryRecord === 'function') cancelEditHistoryRecord();
      break;
    case 'saveEditHistoryRecord':
      if (typeof saveEditHistoryRecord === 'function') saveEditHistoryRecord(arg, arg2);
      break;
    case 'requestDeleteHistoryRecord':
      if (typeof requestDeleteHistoryRecord === 'function') requestDeleteHistoryRecord(arg, arg2);
      break;
    case 'requestDeleteHistorySession':
      if (typeof requestDeleteHistorySession === 'function') requestDeleteHistorySession(arg);
      break;
    case 'undoPendingHistoryDelete':
      if (typeof undoPendingHistoryDelete === 'function') undoPendingHistoryDelete();
      break;
    case 'triggerConfigBackupImport':
      if (typeof triggerConfigBackupImport === 'function') triggerConfigBackupImport();
      break;
    case 'flushPendingSyncQueue':
      if (typeof flushPendingSyncQueue === 'function') flushPendingSyncQueue();
      break;
    case 'saveSheetsWebhookUrl':
      if (typeof saveSheetsWebhookUrl === 'function') saveSheetsWebhookUrl();
      break;
    case 'closeSessionProtectModal':
      if (typeof closeSessionProtectModal === 'function') closeSessionProtectModal();
      break;
    case 'closeSessionFinishModal':
      if (typeof closeSessionFinishModal === 'function') closeSessionFinishModal();
      break;
    case 'stepFinishDuration':
      if (typeof stepFinishDuration === 'function') stepFinishDuration(parseInt(arg, 10));
      break;
    case 'selectSessionFinishSrpe':
      if (typeof selectSessionFinishSrpe === 'function') selectSessionFinishSrpe(parseInt(arg, 10));
      break;
    case 'confirmSessionFinishSubmit':
      if (typeof confirmSessionFinishSubmit === 'function') confirmSessionFinishSubmit();
      break;
    case 'closeReadinessBottomSheet':
      if (typeof closeReadinessBottomSheet === 'function') closeReadinessBottomSheet();
      break;
    case 'openMorningFromReadiness':
      if (typeof closeReadinessBottomSheet === 'function') closeReadinessBottomSheet();
      if (typeof openMorningReadinessModal === 'function') openMorningReadinessModal();
      break;
    case 'openConfigFromReadiness':
      if (typeof closeReadinessBottomSheet === 'function') closeReadinessBottomSheet();
      if (typeof openSheetsConfigModal === 'function') openSheetsConfigModal();
      break;
    case 'closeMorningReadinessModal':
      if (typeof closeMorningReadinessModal === 'function') closeMorningReadinessModal();
      break;
    case 'switchTab':
      if (typeof switchTab === 'function') switchTab(arg);
      break;
    case 'toggleBisetCollapse':
      if (typeof toggleBisetCollapse === 'function') toggleBisetCollapse(parseInt(arg, 10));
      break;
    case 'toggleBisetCompleted':
      if (typeof toggleBisetCompleted === 'function') toggleBisetCompleted(parseInt(arg, 10));
      break;
    case 'addExerciseToSet':
      if (typeof addExerciseToSet === 'function') addExerciseToSet(parseInt(arg, 10));
      break;
    case 'toggleSetRir':
      if (typeof toggleSetRir === 'function') toggleSetRir(parseInt(arg, 10), parseInt(arg2, 10));
      break;
    case 'removeExerciseFromSet':
      if (typeof removeExerciseFromSet === 'function') removeExerciseFromSet(parseInt(arg, 10));
      break;
    case 'adjustWeight':
      if (typeof adjustWeight === 'function') adjustWeight(parseInt(arg, 10), parseInt(arg2, 10));
      break;
    case 'adjustReps':
      if (typeof adjustReps === 'function') adjustReps(parseInt(arg, 10), parseInt(arg2, 10));
      break;
    case 'removeBiset':
      if (typeof removeBiset === 'function') removeBiset(parseInt(arg, 10));
      break;
    case 'openCatalogMachineChart':
      if (typeof openCatalogMachineChart === 'function') openCatalogMachineChart(parseInt(arg, 10));
      break;
    case 'removeCatalogExercise':
      if (typeof removeCatalogExercise === 'function') removeCatalogExercise(parseInt(arg, 10));
      break;
    case 'disconnectBleHeartRate':
      if (typeof disconnectBleHeartRate === 'function') disconnectBleHeartRate();
      break;
    case 'connectBleHeartRate':
      if (typeof connectBleHeartRate === 'function') connectBleHeartRate();
      break;
    case 'markNextHiitInterval':
      if (typeof markNextHiitInterval === 'function') markNextHiitInterval();
      break;
    case 'startAutoHrr60Capture':
      if (typeof startAutoHrr60Capture === 'function') startAutoHrr60Capture();
      break;
    case 'finishLiveBleSessionAndAutoFill':
      if (typeof finishLiveBleSessionAndAutoFill === 'function') finishLiveBleSessionAndAutoFill();
      break;
    case 'startMorningRmssdCapture':
      if (typeof startMorningRmssdCapture === 'function') startMorningRmssdCapture();
      break;
    case 'saveMorningReadinessEntry':
      if (typeof saveMorningReadinessEntry === 'function') saveMorningReadinessEntry();
      break;
    case 'inspectHeatmapCell':
      if (typeof inspectHeatmapCell === 'function') inspectHeatmapCell(el);
      break;
    default:
      break;
  }
}

/**
 * Dispatch change events declared via data-chg="..."
 * @param {HTMLElement} el
 */
function dispatchDeclarativeChange(el) {
  const chg = el.getAttribute('data-chg');
  if (!chg) return;
  const arg = el.getAttribute('data-arg') || '';
  const val = /** @type {HTMLInputElement | HTMLSelectElement} */ (el).value;

  switch (chg) {
    case 'syncState':
      if (typeof syncState === 'function') syncState();
      break;
    case 'updateHiitAnalysis':
      if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
      break;
    case 'updateZ2Analysis':
      if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
      break;
    case 'updateBioAnalysis':
      if (typeof updateBioAnalysis === 'function') updateBioAnalysis();
      break;
    case 'previewProfileZonesInModal':
      if (typeof previewProfileZonesInModal === 'function') previewProfileZonesInModal();
      break;
    case 'importConfigBackupFile':
      if (typeof importConfigBackupFile === 'function') importConfigBackupFile(/** @type {HTMLInputElement} */ (el));
      break;
    case 'importGarminFitFiles':
      if (typeof importGarminFitFiles === 'function') importGarminFitFiles(/** @type {HTMLInputElement} */ (el));
      break;
    case 'updateSetMachine':
      if (typeof updateSetMachine === 'function') updateSetMachine(parseInt(arg, 10), val);
      break;
    case 'setExactWeight':
      if (typeof setExactWeight === 'function') setExactWeight(parseInt(arg, 10), val);
      break;
    case 'setExactReps':
      if (typeof setExactReps === 'function') setExactReps(parseInt(arg, 10), val);
      break;
    case 'changeCatalogMachineAxis':
      if (typeof changeCatalogMachineAxis === 'function') changeCatalogMachineAxis(parseInt(arg, 10), val);
      break;
    case 'changeCatalogMachineType':
      if (typeof changeCatalogMachineType === 'function') changeCatalogMachineType(parseInt(arg, 10), val);
      break;
    case 'updateMorningReadinessPreview':
      if (typeof updateMorningReadinessPreview === 'function') updateMorningReadinessPreview();
      break;
    case 'setHistoryModalQuery':
      if (typeof setHistoryModalQuery === 'function') setHistoryModalQuery(/** @type {HTMLInputElement} */ (el).value);
      break;
    default:
      break;
  }
}

/**
 * Dispatch input events declared via data-inp="..."
 * @param {HTMLElement} el
 */
function dispatchDeclarativeInput(el) {
  const inp = el.getAttribute('data-inp');
  if (!inp) return;

  switch (inp) {
    case 'updateHiitAnalysis':
      if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
      break;
    case 'updateZ2Analysis':
      if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
      break;
    case 'updateBioAnalysis':
      if (typeof updateBioAnalysis === 'function') updateBioAnalysis();
      break;
    case 'previewProfileZonesInModal':
      if (typeof previewProfileZonesInModal === 'function') previewProfileZonesInModal();
      break;
    case 'updateFinishModalLoadPreview':
      if (typeof updateFinishModalLoadPreview === 'function') updateFinishModalLoadPreview();
      break;
    case 'updateMorningReadinessPreview':
      if (typeof updateMorningReadinessPreview === 'function') updateMorningReadinessPreview();
      break;
    case 'setHistoryModalQuery':
      if (typeof setHistoryModalQuery === 'function') setHistoryModalQuery(/** @type {HTMLInputElement} */ (el).value);
      break;
    default:
      break;
  }
}

function initEventDelegation() {
  if (_pl40EventsDelegationBound || typeof document === 'undefined') return;
  _pl40EventsDelegationBound = true;

  document.addEventListener('click', (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (!target || typeof target.closest !== 'function') return;
    const actEl = /** @type {HTMLElement | null} */ (target.closest('[data-act]'));
    if (actEl) dispatchDeclarativeClick(actEl);
  });

  document.addEventListener('change', (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (!target || typeof target.closest !== 'function') return;
    const chgEl = /** @type {HTMLElement | null} */ (target.closest('[data-chg]'));
    if (chgEl) dispatchDeclarativeChange(chgEl);
  });

  document.addEventListener('input', (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (!target || typeof target.closest !== 'function') return;
    const inpEl = /** @type {HTMLElement | null} */ (target.closest('[data-inp]'));
    if (inpEl) dispatchDeclarativeInput(inpEl);
  });

  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.key !== 'Enter') return;
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (!target || typeof target.closest !== 'function') return;
    const enterEl = /** @type {HTMLElement | null} */ (target.closest('[data-enter]'));
    if (enterEl && enterEl.getAttribute('data-enter') === 'addCatalogExercise') {
      if (typeof addCatalogExercise === 'function') addCatalogExercise();
    }
  });

  document.addEventListener('mouseover', (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (!target || typeof target.closest !== 'function') return;
    const cell = /** @type {HTMLElement | null} */ (target.closest('[data-heatmap-cell="1"]'));
    if (cell && typeof inspectHeatmapCell === 'function') inspectHeatmapCell(cell);
  }, { passive: true });

  document.addEventListener('focusin', (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (!target || typeof target.closest !== 'function') return;
    const cell = /** @type {HTMLElement | null} */ (target.closest('[data-heatmap-cell="1"]'));
    if (cell && typeof inspectHeatmapCell === 'function') inspectHeatmapCell(cell);
  });
}

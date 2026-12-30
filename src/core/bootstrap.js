// @ts-check
/** @type {Record<string, number>} */
const tabScrollPositions = {};

/** @param {string} tabKey @param {boolean} [shouldSync] */
function switchTab(tabKey, shouldSync = true) {
  const prevTab = appState.activeTab;
  if (prevTab && prevTab !== tabKey && typeof window !== 'undefined') {
    tabScrollPositions[prevTab] = window.scrollY || 0;
  }
  appState.activeTab = tabKey;
  /** @type {Record<string, HTMLElement | null>} */
  const views = {
    hipertrofia: document.getElementById('view-hipertrofia'),
    cardio: document.getElementById('view-cardio'),
    impedancia: document.getElementById('view-impedancia'),
    dashboard: document.getElementById('view-dashboard'),
    exercicios: document.getElementById('view-exercicios')
  };
  /** @type {Record<string, HTMLElement | null>} */
  const btns = {
    hipertrofia: document.getElementById('tabBtn-hipertrofia'),
    cardio: document.getElementById('tabBtn-cardio'),
    impedancia: document.getElementById('tabBtn-impedancia'),
    dashboard: document.getElementById('tabBtn-dashboard'),
    exercicios: document.getElementById('tabBtn-exercicios')
  };

  Object.keys(views).forEach(k => {
    if (!views[k] || !btns[k]) return;
    if (k === tabKey) {
      views[k].classList.remove('hidden');
      btns[k].className = 'flex flex-col items-center justify-center py-1 px-0.5 rounded-2xl text-ringMoveText transition-ui active:scale-[0.97]';
      btns[k].setAttribute('aria-current', 'page');
    } else {
      views[k].classList.add('hidden');
      btns[k].className = 'flex flex-col items-center justify-center py-1 px-0.5 rounded-2xl text-zinc-400 hover:text-zinc-200 transition-ui active:scale-[0.97]';
      btns[k].removeAttribute('aria-current');
    }
    const deskBtn = document.getElementById(`deskTabBtn-${k}`);
    if (deskBtn) {
      if (k === tabKey) {
        deskBtn.className = 'px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-iosInput text-ringMoveText border border-ringMove/50 transition-ui active:scale-[0.97]';
        deskBtn.setAttribute('aria-current', 'page');
      } else {
        deskBtn.className = 'px-3 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent transition-ui active:scale-[0.97]';
        deskBtn.removeAttribute('aria-current');
      }
    }
  });

  const dateWrap = document.getElementById('workoutDateWrap');
  if (dateWrap) {
    dateWrap.classList.toggle('hidden', tabKey !== 'hipertrofia');
  }

  if (tabKey === 'dashboard') {
    renderDashboard();
  } else if (tabKey === 'exercicios') {
    renderCatalogList();
  }

  if (shouldSync) {
    syncState();
    const savedY = typeof tabScrollPositions[tabKey] === 'number' ? tabScrollPositions[tabKey] : 0;
    try {
      window.scrollTo({ top: savedY, behavior: 'instant' });
    } catch (e) {
      window.scrollTo(0, savedY);
    }
  }
}


/** @param {string} text */
function fallbackLegacyCopy(text) {
  try {
    const tempTa = document.createElement('textarea');
    tempTa.value = text;
    tempTa.setAttribute('readonly', '');
    tempTa.style.position = 'fixed';
    tempTa.style.top = '0';
    tempTa.style.left = '-9999px';
    tempTa.style.opacity = '0';
    document.body.appendChild(tempTa);
    tempTa.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(tempTa);
  } catch (err) {}
}

/** @param {string} text */
function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).catch(() => fallbackLegacyCopy(text));
      return;
    }
    fallbackLegacyCopy(text);
  } catch (err) {
    fallbackLegacyCopy(text);
  }
}

/** @type {ServiceWorkerRegistration | null} */
let pendingSwRegistration = null;
let swReloadingOnUpdate = false;

/** @param {ServiceWorkerRegistration | null} [registration] */
function showSwUpdateBanner(registration) {
  pendingSwRegistration = registration || pendingSwRegistration;
  const banner = document.getElementById('swUpdateBanner');
  if (banner) banner.classList.remove('hidden');
}

function dismissSwUpdateBanner() {
  const banner = document.getElementById('swUpdateBanner');
  if (banner) banner.classList.add('hidden');
}

function applyPendingPwaUpdate() {
  try {
    const waiting = pendingSwRegistration && pendingSwRegistration.waiting;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  } catch (e) {
    window.location.reload();
  }
}

function registerPwaServiceWorker() {
  try {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      const hadControllerOnBoot = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadControllerOnBoot || swReloadingOnUpdate) return;
        swReloadingOnUpdate = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        pendingSwRegistration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          showSwUpdateBanner(reg);
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              showSwUpdateBanner(reg);
            }
          });
        });
      }).catch(() => {});
    }
  } catch (e) {}
}

/** @type {ReturnType<typeof setTimeout> | null} */
let toastTimeout = null;
/** @type {(() => void) | null} */
let pendingToastExpire = null;

function hideToastNotification() {
  const toast = document.getElementById('toastNotification');
  const actionBtn = document.getElementById('toastActionBtn');
  if (toast) {
    toast.classList.remove('opacity-100', 'translate-y-0', 'pointer-events-auto');
    toast.classList.add('opacity-0', 'translate-y-2', 'pointer-events-none');
  }
  if (actionBtn) {
    actionBtn.classList.add('hidden');
    actionBtn.onclick = null;
  }
}

/** @type {Array<{ onAction: () => void, onExpire: (() => void) | null }>} */
let pendingUndoStack = [];

/**
 * @param {string} msg
 * @param {Record<string, any> | null} [options]
 */
function showToast(msg, options = null) {
  const toast = document.getElementById('toastNotification');
  const msgEl = document.getElementById('toastMessage');
  const actionBtn = document.getElementById('toastActionBtn');
  if (!toast || !msgEl) return;

  const opts = (options && typeof options === 'object') ? options : {};
  const hasAction = Boolean(opts.actionLabel && typeof opts.onAction === 'function');
  const isUndoAction = hasAction && String(opts.actionLabel).toLowerCase() === 'desfazer';

  if (toastTimeout) {
    clearTimeout(toastTimeout);
    toastTimeout = null;
  }

  if (isUndoAction) {
    pendingUndoStack.push({
      onAction: opts.onAction,
      onExpire: typeof opts.onExpire === 'function' ? opts.onExpire : null
    });
  } else {
    if (pendingUndoStack.length > 0) {
      const toExpire = pendingUndoStack.splice(0);
      toExpire.forEach(item => {
        if (typeof item.onExpire === 'function') {
          try { item.onExpire(); } catch (e) {}
        }
      });
    }
    if (typeof pendingToastExpire === 'function') {
      const flushExpire = pendingToastExpire;
      pendingToastExpire = null;
      try { flushExpire(); } catch (e) {}
    }
  }

  const durationMs = Number(opts.durationMs) > 0 ? Number(opts.durationMs) : (hasAction ? 6000 : 2600);
  const undoCount = pendingUndoStack.length;
  const effectiveLabel = isUndoAction && undoCount > 1
    ? `Desfazer (${undoCount})`
    : String(opts.actionLabel || '');

  msgEl.textContent = msg;
  if (typeof document !== 'undefined' && typeof document.ariaNotify === 'function') {
    try {
      document.ariaNotify(hasAction ? `${msg}. Ações disponíveis` : String(msg));
    } catch (e) {}
  }

  if (actionBtn) {
    if (hasAction) {
      actionBtn.textContent = effectiveLabel;
      actionBtn.classList.remove('hidden');
      toast.classList.remove('pointer-events-none');
      toast.classList.add('pointer-events-auto');
      actionBtn.onclick = () => {
        if (toastTimeout) {
          clearTimeout(toastTimeout);
          toastTimeout = null;
        }
        pendingToastExpire = null;
        hideToastNotification();
        if (isUndoAction && pendingUndoStack.length > 0) {
          const stack = pendingUndoStack.splice(0).reverse();
          stack.forEach(item => {
            try { item.onAction(); } catch (e) {}
          });
        } else {
          try { opts.onAction(); } catch (e) {}
        }
      };
    } else {
      actionBtn.classList.add('hidden');
      actionBtn.onclick = null;
      toast.classList.remove('pointer-events-auto');
      toast.classList.add('pointer-events-none');
    }
  }

  toast.classList.remove('opacity-0', 'translate-y-2');
  toast.classList.add('opacity-100', 'translate-y-0');

  if (!isUndoAction && typeof opts.onExpire === 'function') {
    pendingToastExpire = opts.onExpire;
  }

  /** @param {number} delay */
  const scheduleToastDismiss = (delay) => {
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      if (hasAction && typeof document !== 'undefined' && document.activeElement && typeof toast.contains === 'function' && toast.contains(document.activeElement)) {
        scheduleToastDismiss(2000);
        return;
      }
      toastTimeout = null;
      const expireFn = pendingToastExpire;
      pendingToastExpire = null;
      const expiredStack = pendingUndoStack.splice(0);
      hideToastNotification();
      expiredStack.forEach(item => {
        if (typeof item.onExpire === 'function') {
          try { item.onExpire(); } catch (e) {}
        }
      });
      if (typeof expireFn === 'function') {
        try { expireFn(); } catch (e) {}
      }
    }, delay);
  };

  scheduleToastDismiss(durationMs);
}

window.addEventListener('DOMContentLoaded', async () => {
  try {
    if (typeof initEventDelegation === 'function') initEventDelegation();
    isRestoringState = true;
    const todayISO = getLocalISODate();
    ['workoutDate', 'hiitDate', 'z2Date', 'bioDate'].forEach(id => {
      const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
      if (el) el.value = todayISO;
    });

    const savedWebhook = safeGetStorage(SHEETS_WEBHOOK_STORAGE_KEY) || '';
    const lastCiWebhook = safeGetStorage(SHEETS_LAST_CI_WEBHOOK_KEY) || '';
    const resolvedWebhook = resolveInitialWebhookUrl(DEFAULT_WEBHOOK_URL, savedWebhook, lastCiWebhook);
    appState.sheetsWebhookUrl = resolvedWebhook.url;
    if (resolvedWebhook.url) {
      safeSetStorage(SHEETS_WEBHOOK_STORAGE_KEY, resolvedWebhook.url);
    }
    if (resolvedWebhook.shouldPersistCiMarker && DEFAULT_WEBHOOK_URL) {
      safeSetStorage(SHEETS_LAST_CI_WEBHOOK_KEY, DEFAULT_WEBHOOK_URL);
    }
    const webhookInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sheetsWebhookInput'));
    if (webhookInput) webhookInput.value = appState.sheetsWebhookUrl;

    const savedToken = safeGetStorage(SHEETS_TOKEN_STORAGE_KEY) || '';
    appState.sheetsApiToken = savedToken;
    const tokenInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sheetsTokenInput'));
    if (tokenInput) tokenInput.value = savedToken;

    const savedProfile = safeGetStorage(USER_PROFILE_STORAGE_KEY);
    if (savedProfile) {
      try {
        appState.userProfile = sanitizeUserProfile(JSON.parse(savedProfile));
      } catch (e) {
        appState.userProfile = { ...DEFAULT_USER_PROFILE };
      }
    }

    const savedAxes = safeGetStorage(MACHINE_AXIS_STORAGE_KEY);
    if (savedAxes) {
      try {
        appState.machineAxisOverrides = sanitizeMachineAxisOverrides(JSON.parse(savedAxes));
      } catch (e) {
        appState.machineAxisOverrides = {};
      }
    }

    const savedTypes = safeGetStorage(MACHINE_TYPE_STORAGE_KEY);
    if (savedTypes) {
      try {
        appState.machineTypeOverrides = sanitizeMachineTypeOverrides(JSON.parse(savedTypes));
      } catch (e) {
        appState.machineTypeOverrides = {};
      }
    }

    const savedCatalog = safeGetStorage('pulselift40_catalog_v1');
    if (savedCatalog) {
      try {
        const parsedCatalog = JSON.parse(savedCatalog);
        if (Array.isArray(parsedCatalog) && parsedCatalog.length > 0) {
          MACHINE_CATALOG = parsedCatalog;
        }
      } catch (e) {
        MACHINE_CATALOG = [...DEFAULT_MACHINE_CATALOG];
      }
    }

    loadCloudHistoryCache();
    updatePresetHeaderCards();

    /** @param {Record<string, any>} snap */
    const applySavedSnapshot_ = (snap) => {
      appState.activePreset = snap.activePreset || 'suggested';
      appState.activeTab = snap.activeTab || 'hipertrofia';
      appState.cardioMode = snap.cardioMode || '4x4';
      appState.dashboardPeriod = snap.dashboardPeriod || '30d';
      appState.dashboardHipLens = snap.dashboardHipLens === 'tech' ? 'tech' : 'evo';
      appState.dashboardCardioLens = snap.dashboardCardioLens === 'z2' ? 'z2' : (snap.dashboardCardioLens === '4x4' ? '4x4' : 'vo2');
      appState.dashboardBioLens = snap.dashboardBioLens === 'kg' ? 'kg' : (snap.dashboardBioLens === 'pct' ? 'pct' : 'evo');
      appState.collapsedBisets = snap.collapsedBisets || {};
      appState.bioDirty = Boolean(snap.bioDirty);
      appState.hiitDirty = Boolean(snap.hiitDirty);
      if (Array.isArray(snap.customBaseSets) && snap.customBaseSets.length > 0) {
        appState.customBaseSets = snap.customBaseSets;
      }
      if (Array.isArray(snap.catalog) && snap.catalog.length > 0) {
        MACHINE_CATALOG = snap.catalog;
      }
      if (!savedProfile && snap.userProfile) {
        appState.userProfile = sanitizeUserProfile(snap.userProfile);
      }
      if (!savedAxes && snap.machineAxisOverrides) {
        appState.machineAxisOverrides = sanitizeMachineAxisOverrides(snap.machineAxisOverrides);
      }
      if (!savedTypes && snap.machineTypeOverrides) {
        appState.machineTypeOverrides = sanitizeMachineTypeOverrides(snap.machineTypeOverrides);
      }
      appState.sets = snap.sets.map((/** @type {any} */ s, /** @type {number} */ idx) => ({
        ...s,
        serie: Number(s && s.serie) || (idx + 1),
        biset: Math.max(1, Number(s && s.biset) || Math.ceil((idx + 1) / 2)),
        machine: String((s && s.machine) || '').slice(0, 80),
        weight: Math.max(0, Number(s && s.weight) || 0),
        reps: Math.max(0, Number(s && s.reps) || 0),
        lastW: Math.max(0, Number(s && s.lastW) || 0),
        lastR: Math.max(0, Number(s && s.lastR) || 0),
        completed: Boolean(s && s.completed)
      }));
      normalizeSetsOrder();
      applyFormValues(snap.forms);

      const hasDoneSets = appState.sets.some(s => s.completed);
      const hasCloudLast = Boolean(LAST_WORKOUT_DATE_FULL || LAST_WORKOUT_DATE_SHORT);
      if (!hasDoneSets && hasCloudLast && (appState.activePreset === 'suggested' || appState.activePreset === 'last')) {
        const expectedPool = appState.activePreset === 'suggested' ? SUGGESTED_WORKOUT_SETS : LAST_WORKOUT_SETS;
        if (Array.isArray(expectedPool) && expectedPool.length > 0 && appState.sets.length !== expectedPool.length) {
          applySessionPresetData(appState.activePreset, false);
        }
      }

      updatePresetButtonsUI(appState.activePreset);
      updatePresetHeaderCards();
      renderCatalogList();
      renderBisets();
      updateSummaryMetrics();
      setDashboardPeriod(appState.dashboardPeriod, false);
      switchCardioMode(appState.cardioMode, false);
      switchTab(appState.activeTab, false);
      updateAutoSaveBadge(snap.updatedAt);
    };

    // Synchronous 0ms render BEFORE yielding to IndexedDB prevents any first-frame CLS under CPU throttling
    /** @type {Record<string, any> | null} */
    let syncSnap = null;
    try {
      const rawLS = safeGetStorage(SNAPSHOT_STORAGE_KEY);
      const parsedLS = rawLS ? JSON.parse(rawLS) : null;
      if (parsedLS && Array.isArray(parsedLS.sets) && parsedLS.sets.length > 0) {
        syncSnap = parsedLS;
      }
    } catch (e) {}

    if (syncSnap) {
      applySavedSnapshot_(syncSnap);
    } else {
      renderCatalogList();
      applySessionPresetData('suggested', false);
      setDashboardPeriod('30d', false);
    }
    safeCreateIcons();

    const bestSnapshot = await findBestSavedSnapshot();
    if (bestSnapshot && (!syncSnap || Number(bestSnapshot.updatedAt || 0) > Number(syncSnap.updatedAt || 0))) {
      applySavedSnapshot_(bestSnapshot);
    }

    applyBioAutoFill(false);
    applyHiitAutoSuggestion(false);

    isRestoringState = false;
    updateHiitAnalysis();
    updateZ2Analysis();
    if (typeof renderLiveHrPanel === 'function') renderLiveHrPanel();
    updateBioAnalysis();
    updateMotorReadinessUI();
    updateSheetsConnectorIndicator();
    syncState(true);
    requestWakeLock();
    registerPwaServiceWorker();
    renderDashboard();
    safeCreateIcons();

    const morningDlg = document.getElementById('morningReadinessModal');
    if (morningDlg) {
      morningDlg.addEventListener('close', () => {
        if (typeof stopMorningRmssdCapture === 'function') stopMorningRmssdCapture(false);
      });
    }

    // Progressive-enhancement light-dismiss fallback for <dialog closedby="any"> (Safari)
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      /** @param {PointerEvent} evt @param {HTMLDialogElement} dlg */
      const isOutsideDialog = (evt, dlg) => {
        const r = dlg.getBoundingClientRect();
        return evt.clientX < r.left || evt.clientX > r.right || evt.clientY < r.top || evt.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach(el => {
        const dlg = /** @type {HTMLDialogElement} */ (el);
        let pressedOutside = false;
        dlg.addEventListener('pointerdown', (evt) => { pressedOutside = isOutsideDialog(evt, dlg); });
        dlg.addEventListener('pointerup', (evt) => {
          if (pressedOutside && isOutsideDialog(evt, dlg)) dlg.close();
        });
      });
    }

    if (navigator.onLine) {
      await flushPendingSyncQueue(true);
      await syncFromGoogleSheets(false);
    }
  } catch (initErr) {
    isRestoringState = false;
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    syncState(true);
  } else {
    requestWakeLock();
    if (pendingSwRegistration && typeof pendingSwRegistration.update === 'function') {
      try { pendingSwRegistration.update(); } catch (e) {}
    }
    if (navigator.onLine) {
      flushPendingSyncQueue(true);
    }
  }
});

window.addEventListener('pagehide', () => syncState(true));
window.addEventListener('beforeunload', () => syncState(true));
document.addEventListener('input', (e) => {
  const target = /** @type {HTMLElement | null} */ (e.target);
  if (target && target.id && FORM_FIELD_IDS.includes(target.id)) {
    if (BIO_EDIT_FIELDS.includes(target.id)) {
      appState.bioDirty = true;
      const b = document.getElementById('bioAutoFillBadge');
      if (b) b.classList.add('hidden');
    }
    if (HIIT_EDIT_FIELDS.includes(target.id)) {
      appState.hiitDirty = true;
      if (target.id === 'hiitSpeedTiro') {
        const b = document.getElementById('hiitAutoSuggestBadge');
        if (b) b.classList.add('hidden');
      }
    }
    syncState();
  }
});
document.addEventListener('click', (e) => {
  if (!wakeLockSentinel) requestWakeLock();
  const target = /** @type {HTMLElement | null} */ (e.target);
  const dlBtn = target && target.closest ? target.closest('button[data-dl-action]') : null;
  if (dlBtn) {
    const action = dlBtn.getAttribute('data-dl-action');
    const idx = parseInt(dlBtn.getAttribute('data-dl-idx') || '', 10);
    if (action === 'retry' && typeof retryDeadLetterItem === 'function') {
      retryDeadLetterItem(idx);
    } else if (action === 'discard' && typeof discardDeadLetterItem === 'function') {
      discardDeadLetterItem(idx);
    }
    return;
  }
  if (!target || !target.closest || !target.closest('.chart-hit-target')) {
    ['hip', 'cardio', 'bio'].forEach(cid => {
      if (typeof hideChartTooltip === 'function') hideChartTooltip(cid, true);
    });
  }
}, { passive: true });
/** @type {ReturnType<typeof setTimeout> | null} */
let dashboardResizeTimer = null;
window.addEventListener('resize', () => {
  if (appState.activeTab !== 'dashboard') return;
  if (dashboardResizeTimer) clearTimeout(dashboardResizeTimer);
  dashboardResizeTimer = setTimeout(() => renderDashboard(), 180);
});
window.addEventListener('online', async () => {
  await flushPendingSyncQueue(true);
  await syncFromGoogleSheets(false);
});
document.addEventListener('focusin', (e) => {
  const t = /** @type {HTMLInputElement | null} */ (e.target);
  if (t && t.tagName === 'INPUT' && t.type === 'number' && typeof t.select === 'function') {
    try { t.select(); } catch (err) {}
  }
});

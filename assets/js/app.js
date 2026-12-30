(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;

  let activeScreen = "home";
  let inputOriginScreen = "";
  let inputOriginParents = [];
  let inputReturnContext = null;
  let originPrimary = "";
  let bound = false;
  const initialScreens = new Set([
    "home",
    "fields",
    "annual",
    "outlook",
    "notices",
    "data",
    "machines",
    "tractor-settings",
    "transplanter-settings",
    "seeder-settings",
    "calendar",
    "field-work",
    "materials",
    "herbicide",
    "growth",
    "dry-period",
    "irrigation",
    "recipes",
    "photos",
    "results",
    "harvest-performance",
    "shipments",
    "harvest-ledger",
    "other-work"
  ]);

  function initialScreen() {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("screen");
    return initialScreens.has(requested) ? requested : "home";
  }

  function screenKey(screenId) {
    return String(screenId).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
  }

  function screenModule(screenId) {
    return RiceOS.screens && RiceOS.screens[screenKey(screenId)];
  }

  function renderAll() {
    Object.keys(RiceOS.screens || {}).forEach((key) => {
      if (RiceOS.screens[key] && typeof RiceOS.screens[key].render === "function") {
        RiceOS.screens[key].render();
      }
    });
  }

  function updateBackButton() {
    const button = U.$("appBackButton");
    if (!button) return;
    const mod = screenModule(activeScreen);
    const hasRoute = Boolean(RiceOS.navigation && RiceOS.navigation.current && RiceOS.navigation.current());
    const sheetOpen = Boolean(RiceOS.bottomSheet && RiceOS.bottomSheet.isOpen && RiceOS.bottomSheet.isOpen()
      || RiceOS.screens.fertilizer?.isOpen?.());
    const canGoBack = sheetOpen || hasRoute || Boolean(inputOriginScreen) || Boolean(mod && typeof mod.canHandleBack === "function" && mod.canHandleBack());
    const annual = !sheetOpen && activeScreen === "annual" && U.$("annualTimeline");
    const detail = annual && mod?.isRecordDetailOpen?.();
    const comparison = annual && annual.querySelector?.(".annual-compare-experience");
    button.toggleAttribute?.("data-annual-record-detail-back", Boolean(detail));
    button.toggleAttribute?.("data-annual-close-compare", Boolean(comparison && !annual.querySelector("[data-annual-close-compare]")));
    button.setAttribute?.("aria-label", detail ? "実績詳細から戻る" : comparison ? "比較を閉じる" : "戻る");
    button.classList.toggle("hidden", !canGoBack);
  }

  function show(screenId, options) {
    const opts = options || {};
    if (activeScreen === "growth" && inputOriginScreen === "photos" && screenId !== "growth"
      && RiceOS.screens.photos?.canLeaveGrowth && !RiceOS.screens.photos.canLeaveGrowth()) return;
    // Saved forms also return through show(), rather than the back button.
    if (!opts.inputTransition && inputOriginScreen === screenId && inputReturnContext) {
      return returnFromInput();
    }
    if (!initialScreens.has(screenId)) screenId = "home";
    if (activeScreen === "data" && screenId !== "data") RiceOS.screens.data?.resetNavigation?.();
    activeScreen = screenId;
    U.$$(".screen").forEach((section) => {
      section.classList.toggle("active", section.id === `screen-${screenId}`);
    });
    const harvestChild = ["results", "shipments"].includes(screenId)
      && (inputOriginScreen === "harvest-ledger" || inputOriginParents.some(parent => parent.screen === "harvest-ledger"));
    const routePrimary = ["home", "fields", "calendar", "annual", "outlook", "data"].includes(opts.navOrigin) ? opts.navOrigin : "";
    const navScreen = routePrimary || (["recipes", "notices", "harvest-ledger", "results", "shipments", "harvest-performance", "irrigation", "growth", "field-work", "other-work", "materials", "herbicide", "photos"].includes(screenId) && originPrimary)
      || (harvestChild || ["machines", "tractor-settings", "transplanter-settings", "seeder-settings", "herbicide", "harvest-ledger", "photos"].includes(screenId) ? "data" : ["shipments", "harvest-performance"].includes(screenId) ? "annual" : screenId);
    U.$$(".nav-item").forEach((button) => {
      button.classList.toggle("active", button.dataset.screen === navScreen);
    });
    const section = U.$(`screen-${screenId}`);
    U.$("screen-field-work")?.classList?.toggle("material-linked-input",screenId === "field-work" && inputOriginScreen === "materials");
    if (section) document.title = `${section.dataset.title || "稲作カルテ"} - 稲作カルテ`;
    const mod = screenModule(screenId);
    if (mod && typeof mod.render === "function") mod.render();
    updateBackButton();
    window.scrollTo({ top: opts.scrollTop || 0, behavior: opts.scrollTop !== undefined ? "instant" : "smooth" });
  }

  function returnFromInput() {
    const origin = inputOriginScreen;
    const context = inputReturnContext;
    const parent = inputOriginParents.pop();
    inputOriginScreen = parent ? parent.screen : "";
    inputReturnContext = parent ? parent.context : null;
    originPrimary = context ? context.primary : "";
    show(origin, { inputTransition: true, scrollTop: context ? context.scrollTop : 0 });
  }

  function hasInputChildRoute() {
    return Boolean(inputReturnContext && RiceOS.navigation?.snapshot
      && RiceOS.navigation.snapshot().length > inputReturnContext.routeDepth);
  }

  function back() {
    if (activeScreen === "growth" && inputOriginScreen === "photos"
      && RiceOS.screens.photos?.canLeaveGrowth && !RiceOS.screens.photos.canLeaveGrowth()) return;
    if (RiceOS.screens.fertilizer?.isOpen?.()) {
      RiceOS.screens.fertilizer.close();
      updateBackButton();
      return;
    }
    // The record sheet is a temporary layer over its origin screen. Close it
    // first so Home/Calendar state and any selected calendar date remain.
    if (RiceOS.bottomSheet && RiceOS.bottomSheet.isOpen && RiceOS.bottomSheet.isOpen()) {
      RiceOS.bottomSheet.close();
      updateBackButton();
      return;
    }
    const ledger = ["machines", "materials", "seeder-settings", "recipes", "tractor-settings", "transplanter-settings", "results", "irrigation", "photos"].includes(activeScreen) ? screenModule(activeScreen) : null;
    if (ledger && ledger.canHandleBack && ledger.canHandleBack() && ledger.handleBack()) { updateBackButton(); return; }
    if (ledger && inputOriginScreen && !hasInputChildRoute()) { returnFromInput(); return; }
    if (activeScreen === "shipments" && RiceOS.screens.shipments && RiceOS.screens.shipments.canHandleBack() && RiceOS.screens.shipments.handleBack()) {
      updateBackButton();
      return;
    }
    if (activeScreen === "herbicide" && RiceOS.screens.herbicide && RiceOS.screens.herbicide.canHandleBack() && RiceOS.screens.herbicide.handleBack()) {
      updateBackButton();
      return;
    }
    if (activeScreen === "herbicide" && inputOriginScreen && !hasInputChildRoute()) {
      returnFromInput();
      return;
    }
    // Close temporary review layers before walking back through selected fields.
    if (activeScreen === "fields" && RiceOS.screens.fields?.isSettingsView?.()) {
      RiceOS.screens.fields.handleBack();
      // The annual log opens settings directly, without visiting the field list.
      if (inputOriginScreen === "annual" && !hasInputChildRoute()) {
        returnFromInput();
        return;
      }
      updateBackButton();
      return;
    }
    const currentRoute = RiceOS.navigation && RiceOS.navigation.current();
    if (activeScreen === "annual" && currentRoute?.options?.destination === "annual-compare"
      && RiceOS.screens.annual?.isComparisonRoot?.() && RiceOS.navigation.back()) {
      updateBackButton();
      return;
    }
    if (activeScreen === "annual" && RiceOS.screens.annual && RiceOS.screens.annual.hasTransientBackState && RiceOS.screens.annual.hasTransientBackState()) {
      RiceOS.screens.annual.handleBack();
      updateBackButton();
      return;
    }
    // An input layer must return before consuming its underlying field route.
    if (inputOriginScreen && !hasInputChildRoute()) { returnFromInput(); return; }
    if (activeScreen === "annual" && currentRoute?.options?.destination === "annual-history"
      && RiceOS.screens.annual?.canLeaveField?.() === false) return;
    if (RiceOS.navigation && RiceOS.navigation.back && RiceOS.navigation.back()) {
      updateBackButton();
      return;
    }
    const mod = screenModule(activeScreen);
    if (mod && typeof mod.handleBack === "function" && mod.handleBack()) {
      updateBackButton();
    }
  }

  function markSaved(message, statusValue) {
    const status = U.$("saveStatus");
    if (!status) return;
    const state = statusValue || "saved";
    status.dataset.saveState = state;
    status.textContent = message || "保存しました";
    clearTimeout(window.__riceSaveStatusTimer);
    if (state === "saved") {
      window.__riceSaveStatusTimer = setTimeout(() => {
        status.textContent = "保存済み";
        status.dataset.saveState = "idle";
      }, 1800);
    }
  }

  function openInput(screenId, originScreen, options) {
    const primary = ["home", "fields", "calendar", "annual", "outlook", "data"].includes(originScreen) ? originScreen
      : originPrimary || (U.$$(".nav-item").find(button => button.classList.contains("active")) || {}).dataset?.screen || originScreen || activeScreen;
    if (options && options.nested) inputOriginParents.push({ screen: inputOriginScreen, context: inputReturnContext });
    else inputOriginParents = [];
    inputOriginScreen = originScreen || activeScreen || "home";
    inputReturnContext = { scrollTop: window.scrollY || 0, primary, routeDepth: RiceOS.navigation?.snapshot ? RiceOS.navigation.snapshot().length : 0 };
    originPrimary = primary;
    show(screenId, { skipHistory: true, inputTransition: true });
    if (screenId === "harvest-ledger" && RiceOS.screens.harvestLedger?.setScope) RiceOS.screens.harvestLedger.setScope(options?.scope || { fieldIds: [], date: U.today() });
    updateBackButton();
  }

  function clearInputOrigin() {
    inputOriginScreen = "";
    inputOriginParents = [];
    inputReturnContext = null;
    originPrimary = "";
    updateBackButton();
  }

  function bindScreens() {
    if (bound) return;
    Object.keys(RiceOS.screens || {}).forEach((key) => {
      const mod = RiceOS.screens[key];
      if (mod && typeof mod.bind === "function") mod.bind();
    });
    bound = true;
  }

  function bindNav() {
    const primaryLabels = {
      home: "ホーム",
      calendar: "カレンダー",
      "field-work": "記録入力",
      fields: "圃場",
      annual: "振り返り",
      outlook: "見通し",
      data: "管理"
    };
    Object.keys(primaryLabels).forEach((screenId) => {
      const label = document.querySelector(`[data-screen="${screenId}"] .nav-label`);
      if (label) label.textContent = primaryLabels[screenId];
    });
    U.$$(".nav-item").forEach((button) => {
      button.addEventListener("click", () => {
        const current = screenModule(activeScreen);
        if (current && typeof current.canLeave === "function" && !current.canLeave()) return;
        if (activeScreen !== "annual" && originPrimary === "annual" && RiceOS.screens.annual?.canLeave?.() === false) return;
        clearInputOrigin();
        if (activeScreen === "annual" && RiceOS.screens.annual && RiceOS.screens.annual.resetNavigation) {
          RiceOS.screens.annual.resetNavigation();
        }
        if (button.dataset.screen === "field-work" && RiceOS.bottomSheet) {
          // Record input starts a new task. Do not leave an old field-detail
          // route behind the temporary sheet, or the next back press can jump
          // to an unrelated screen after the sheet is dismissed.
          if (RiceOS.navigation && RiceOS.navigation.clear) RiceOS.navigation.clear();
          window.scrollTo({ top: 0, behavior: "smooth" });
          RiceOS.bottomSheet.open(U.today());
          return;
        }
        if (button.dataset.screen === activeScreen) {
          if (RiceOS.navigation && RiceOS.navigation.clear) RiceOS.navigation.clear();
          const mod = screenModule(activeScreen);
          if (mod && typeof mod.resetNavigation === "function") mod.resetNavigation();
          updateBackButton();
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
        // Outlook detail is an in-screen view, not a navigation-stack route.
        // Clear it explicitly before moving to another independent tab.
        if (activeScreen === "outlook" && RiceOS.screens.outlook && RiceOS.screens.outlook.resetNavigation) RiceOS.screens.outlook.resetNavigation();
        if (activeScreen === "machines" && RiceOS.screens.machines && RiceOS.screens.machines.resetNavigation) RiceOS.screens.machines.resetNavigation();
        if (RiceOS.navigation && RiceOS.navigation.clear) RiceOS.navigation.clear();
        const destination = screenModule(button.dataset.screen);
        if (destination && typeof destination.resetNavigation === "function") destination.resetNavigation();
        show(button.dataset.screen, { skipHistory: true });
      });
    });
    const backButton = U.$("appBackButton");
    if (backButton) backButton.addEventListener("click", back);
  }

  function bindGlobalActions() {
    U.$("voiceWorkOpen").addEventListener("click", () => RiceOS.assistant.open());
    const addVarietyButton = document.querySelector('[data-action="add-variety"]');
    if (addVarietyButton) addVarietyButton.addEventListener("click", () => {
      const name = prompt("追加する品種名");
      if (name === null) return;
      const varietyId = RiceOS.state.addVariety(name);
      if (!varietyId) return;
      show("recipes");
    });

    document.addEventListener("click", (event) => {
      const action = event.target.closest("[data-action]");
      if (!action) return;
      if (action.dataset.action === "add-field") {
        const name = prompt("追加する圃場名");
        if (name === null) return;
        const fieldId = RiceOS.state.addField(name);
        if (!fieldId) return;
        show("fields");
        if (RiceOS.screens.fields && RiceOS.screens.fields.openField) RiceOS.screens.fields.openField(fieldId, "settings");
        return;
      }
      if (action.dataset.action === "refresh-home") {
        RiceOS.screens.home.render();
        U.toast("更新しました");
      }
      if (action.dataset.action === "install-pwa" && RiceOS.pwa) {
        RiceOS.pwa.promptInstall();
      }
    });

    U.$$('[data-action="enable-notifications"]').forEach((button) => {
      button.addEventListener("click", async () => {
        if (!RiceOS.pwa) return;
        const ok = await RiceOS.pwa.requestNotifications();
        if (ok && RiceOS.alerts) {
          const count = await RiceOS.pwa.notifyDueAlerts(RiceOS.alerts.notificationAlerts());
          U.toast(count ? `${count}件の通知を出しました` : "通知を有効にしました");
        }
      });
    });

    const updateButton = document.querySelector('[data-action="force-update"]');
    if (updateButton) {
      updateButton.addEventListener("click", () => {
        if (!confirm("現在の保存済みデータを更新前バックアップへ自動保存してから、最新版を読み込みます。\n\n入力途中で未保存の内容だけは残らないため、先に保存してください。")) return;
        let backedUp = false;
        try {
          backedUp = Boolean(RiceOS.storage && typeof RiceOS.storage.backupBeforeAppUpdate === "function"
            && RiceOS.storage.backupBeforeAppUpdate() === true);
        } catch (error) {
          backedUp = false;
        }
        if (!backedUp) {
          alert("更新前の自動保存に失敗したため、更新を中止しました。JSON保存を行ってから再度お試しください。");
          return;
        }
        alert("更新前データを自動保存しました。\nこれから最新版を読み込みます。");
        if (RiceOS.pwa) RiceOS.pwa.forceUpdate();
        else location.reload();
      });
    }

    document.addEventListener("click", (event) => {
      const jump = event.target.closest("[data-jump-screen]");
      if (!jump) return;
      const target = jump.dataset.jumpScreen;
      if (!target || !initialScreens.has(target)) {
        console.warn("Unknown rice-os screen target:", target);
        return;
      }
      event.preventDefault();
      const primaryScreens = new Set(["home", "fields", "calendar", "annual", "outlook", "data"]);
      const fromManagement = activeScreen === "data";
      if (activeScreen === "data" && !primaryScreens.has(target)) openInput(target, "data");
      else show(target);
      if (target === "machines" && RiceOS.screens.machines && RiceOS.screens.machines.enter) RiceOS.screens.machines.enter("data");
      if (target === "irrigation" && fromManagement && RiceOS.screens.irrigation && RiceOS.screens.irrigation.enterLedger) RiceOS.screens.irrigation.enterLedger(jump.dataset.waterType || "");
      else if (target === "irrigation" && jump.dataset.waterType && RiceOS.screens.irrigation) {
        const firstField = RiceOS.state.activeFields()[0];
        RiceOS.screens.irrigation.prefillDate(U.today(), firstField && firstField.fieldId, jump.dataset.waterType);
      }
    });

    U.$$(".quick-button[data-work-shortcut]").forEach((button) => {
      button.addEventListener("click", () => {
        show("field-work");
        RiceOS.screens.fieldWork.prefillWorkName(button.dataset.workShortcut);
      });
    });
  }

  function initializeFormDefaults() {
    renderAll();
    if (RiceOS.screens.fieldWork) RiceOS.screens.fieldWork.resetForm();
    if (RiceOS.screens.growth) RiceOS.screens.growth.resetForm();
    if (RiceOS.screens.dryPeriod) RiceOS.screens.dryPeriod.resetForm();
    if (RiceOS.screens.irrigation) RiceOS.screens.irrigation.resetForm();
    if (RiceOS.screens.otherWork) RiceOS.screens.otherWork.resetForm();
    if (RiceOS.screens.materials) RiceOS.screens.materials.resetForm();
    if (RiceOS.screens.results) RiceOS.screens.results.resetForm();
    renderAll();
  }

  function resetNestedScreens() {
    ["annual", "fields", "outlook", "machines"].forEach((screenId) => {
      const mod = screenModule(screenId);
      if (mod && typeof mod.resetNavigation === "function") mod.resetNavigation();
    });
  }

  function routeToField(route) {
    const fieldId = route && route.fieldId;
    if (!fieldId) return false;
    const options = route.options || {};
    if (options.destination === "annual-compare" && (!RiceOS.state.field(fieldId) || !RiceOS.screens.annual?.openComparison)) return false;
    if (["annual-history", "annual-compare"].includes(options.destination) && RiceOS.screens.annual && RiceOS.screens.annual.openField) {
      show("annual", { skipHistory: true, inputTransition: options.originScreen === "harvest-performance" });
      const yearSelect = U.$("annualYear");
      if (yearSelect && RiceOS.schema.validCropYear(options.season)) {
        const year = String(Number(options.season));
        if (![...yearSelect.options].some(option => option.value === year)) {
          const option = document.createElement("option");
          option.value = year; option.textContent = `${year}年`;
          yearSelect.add(option);
        }
        yearSelect.value = year;
      }
      if (options.destination === "annual-compare") return RiceOS.screens.annual.openComparison(fieldId);
      RiceOS.screens.annual.openField(fieldId, options.tab || "karte");
      return true;
    }
    if (!RiceOS.screens.fields || !RiceOS.screens.fields.openField) return false;
    // A field is always opened through the single field-detail screen.
    // Annual review remains the origin for record editing, not a competing field detail.
    show("fields", { skipHistory: true });
    RiceOS.screens.fields.openField(fieldId);
    return true;
  }

  function routeToRecord(route) {
    const kind = route && route.kind;
    const id = route && route.id;
    if (!kind || !id) return false;
    if ((kind === "work" || kind === "fieldWork") && RiceOS.screens.fieldWork) {
      show("field-work", { skipHistory: true });
      RiceOS.screens.fieldWork.editWork(id);
      return true;
    }
    if (kind === "growth" && RiceOS.screens.growth) {
      show("growth", { skipHistory: true });
      RiceOS.screens.growth.editLog(id);
      return true;
    }
    if ((kind === "dry" || kind === "irrigation") && RiceOS.screens.irrigation?.editPeriod) {
      show("irrigation", { skipHistory: true, navOrigin: route.options?.originScreen });
      RiceOS.screens.irrigation.editPeriod(kind, id);
      return true;
    }
    if (kind === "other" && RiceOS.screens.otherWork) {
      show("other-work", { skipHistory: true });
      RiceOS.screens.otherWork.editWork(id);
      return true;
    }
    return false;
  }

  function routeBack(destination, leaving) {
    const options = leaving && leaving.options || {};
    // A review field switch is a filter, so an edited B record returns to B
    // even when the underlying navigation route originated from field A.
    if (leaving && leaving.type === "record" && options.originScreen === "annual" && options.returnToAnnualFieldId && RiceOS.screens.annual && RiceOS.screens.annual.openField) {
      show("annual", { skipHistory: true });
      if (destination?.options?.destination === "annual-compare") RiceOS.screens.annual.openComparison(options.returnToAnnualFieldId);
      else RiceOS.screens.annual.openField(options.returnToAnnualFieldId, options.returnToAnnualTab || options.tab || "karte");
      return true;
    }
    if (destination && destination.type === "field") return routeToField(destination);
    if (destination && destination.type === "record") return routeToRecord(destination);
    if (options.originScreen === "fields" && options.destination === "annual-history" && options.returnToFieldList) {
      RiceOS.screens.fields.resetNavigation({ expandedFieldId: leaving.fieldId });
      show("fields", { skipHistory: true, scrollTop: options.returnScrollY || 0 });
      return true;
    }
    // Annual history can be opened from a field detail even when that detail
    // was reached without a navigation-stack entry. Keep the return target
    // deterministic instead of reopening the annual history view.
    if (options.destination === "annual-history" && options.originScreen !== "harvest-performance" && leaving && leaving.fieldId && RiceOS.screens.fields && RiceOS.screens.fields.openField) {
      show("fields", { skipHistory: true });
      RiceOS.screens.fields.openField(leaving.fieldId);
      return true;
    }
    const origin = options.originScreen || "annual";
    if (origin === "harvest-performance") {
      if (options.destination === "annual-history" && RiceOS.screens.annual?.resetNavigation) {
        RiceOS.screens.annual.resetNavigation({ preserveHub: true });
        const yearSelect = U.$("annualYear");
        if (yearSelect && (options.returnAnnualYear === "all" || RiceOS.schema.validCropYear(options.returnAnnualYear))) {
          yearSelect.value = String(options.returnAnnualYear);
        }
      }
      show("harvest-performance", { skipHistory: true });
      return true;
    }
    if (origin === "calendar") {
      if (RiceOS.screens.fields && RiceOS.screens.fields.resetNavigation) RiceOS.screens.fields.resetNavigation();
      show("calendar", { skipHistory: true });
      return true;
    }
    if (options.fieldId && RiceOS.screens.annual && RiceOS.screens.annual.openField) {
      show("annual", { skipHistory: true });
      RiceOS.screens.annual.openField(options.fieldId, options.tab || "karte");
      return true;
    }
    if (origin === "annual" && RiceOS.screens.annual && RiceOS.screens.annual.resetNavigation) {
      RiceOS.screens.annual.resetNavigation({ preserveHub: Boolean(options.returnToAnnualHub) });
    }
    if (RiceOS.screens.fields && RiceOS.screens.fields.resetNavigation) {
      RiceOS.screens.fields.resetNavigation();
    }
    show(origin, { skipHistory: true });
    if (origin === "home" && options.destination === "annual-compare" && Number.isFinite(options.returnScrollY)) {
      requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, options.returnScrollY), behavior: "instant" }));
    }
    return true;
  }

  function configureNavigation() {
    if (!RiceOS.navigation || !RiceOS.navigation.configure) return;
    RiceOS.navigation.configure({
      onOpenField: routeToField,
      onOpenRecord: routeToRecord,
      onBack: routeBack,
      onClear: () => {
        resetNestedScreens();
        return true;
      }
    });
  }

  function init() {
    activeScreen = initialScreen();
    U.$("todayLabel").textContent = U.fd(U.today());
    bindNav();
    bindScreens();
    bindGlobalActions();
    configureNavigation();
    window.addEventListener("riceos:navigationchange", updateBackButton);
    if (RiceOS.pwa) RiceOS.pwa.register();
    if (RiceOS.weather && RiceOS.weather.repairStoredWeatherLabels) {
      const meta = RiceOS.state.data().meta || {};
      if (meta.weatherLabelRepairVersion !== "20260629_ver80") RiceOS.weather.repairStoredWeatherLabels();
    }
    window.addEventListener("riceos:datachange", (event) => {
      markSaved(event.detail && event.detail.message, event.detail && event.detail.status);
      if (event.detail && event.detail.status === "saving") return;
      const mod = screenModule(activeScreen);
      // An assistant save can originate above any editor. Let show() refresh
      // inactive screens instead of rebuilding their unsaved forms.
      const assistant = event.detail?.origin === "assistant";
      if (assistant) {
        const readOnly = ["home","calendar","outlook","notices"].includes(activeScreen)
          || (activeScreen === "machines" && !document.querySelector("#screen-machines form"));
        if (readOnly && !mod?.preserveOnDataChange) mod?.render?.();
        if (activeScreen === "field-work") mod?.refreshList?.();
      } else if (!mod || !mod.preserveOnDataChange) renderAll();
      if (RiceOS.pwa && RiceOS.alerts) RiceOS.pwa.notifyDueAlerts(RiceOS.alerts.notificationAlerts());
      const message = event.detail && event.detail.message || "保存しました";
      const canUndo = event.detail && event.detail.status === "saved" && !/戻しました|復元しました/.test(message);
      U.toast(message, canUndo ? {
        actionLabel: "取り消す",
        duration: 4500,
        onAction: () => {
          if (RiceOS.state.undoLastSave(event.detail?.origin) && !assistant && activeScreen === "fields") RiceOS.screens.fields.render();
        }
      } : undefined);
    });
    initializeFormDefaults();
    show(activeScreen, { skipHistory: true });
    if (RiceOS.pwa && RiceOS.alerts) RiceOS.pwa.notifyDueAlerts(RiceOS.alerts.notificationAlerts());
    markSaved("保存準備完了", "saved");
  }

  RiceOS.app = {
    init,
    show,
    openInput,
    back,
    clearInputOrigin,
    syncBackButton: updateBackButton,
    currentScreen: () => activeScreen,
    renderAll,
    markSaved
  };

  document.addEventListener("DOMContentLoaded", init);
})();

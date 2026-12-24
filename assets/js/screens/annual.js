(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const state = RiceOS.state;

  let selectedFieldId = "";
  let selectedTab = "karte";
  let topView = "fields";
  let reflectionMode = "field";
  let reflectionScope = "";
  let reflectionFromClosure = false;
  let reflectionSourceReturn = null;
  let reflectionOrigin = "fields";
  const reflectionSelections = { field: "", variety: "" };
  const viewYears = new Map();
  let pendingUsageReturn = null;
  let comparisonExpanded = false;
  let closureOpen = false;
  let closureDraft = null;
  let receiptOrigin = "fields";
  const carryoverSelection = new Map();
  let carryoverMessage = "";
  let carryoverOpen = false;
  let workArchiveOpen = false;
  let compareFromHub = false;
  let annualSearchValue = "";
  let annualSortValue = "updated";
  let workScopeFilter = "all";
  let recordFocus = "important";
  let historyCategory = "all";
  const HISTORY_CATEGORIES = [["all", "すべての種類"], ["work", "農作業"], ["growth", "生育"], ["water", "水管理"], ["photos", "写真あり"], ["other", "その他"]];

  function historyMatches(entry, field, category = historyCategory) {
    if (category === "all") return true;
    if (category === "photos") {
      const row = annualRecordTarget(field, entry.editKind, String(entry.editId || entry.id || ""))?.row;
      return annualRecordPhotos(row).length > 0 || Boolean(row && row.photo);
    }
    if (category === "work") return ["work", "harvest"].includes(entry.tone);
    return entry.tone === category;
  }

  function renderHistoryFilter() {
    const label = HISTORY_CATEGORIES.find(([id]) => id === historyCategory)?.[1] || "すべての種類";
    const button = ([id, name]) => `<button type="button" data-annual-history-category="${id}" aria-pressed="${historyCategory === id}">${U.escapeHTML(id === "all" ? "すべて" : name)}</button>`;
    return `<details class="annual-history-controls annual-history-filter">
      <summary aria-label="履歴の絞り込み：${U.attr(label)}">${historyCategory === "all" ? "絞り込み" : U.escapeHTML(label)}${fieldPickerIcons.down}</summary>
      <div class="annual-history-filter-menu" role="group" aria-label="履歴の種類">${HISTORY_CATEGORIES.map(button).join("")}</div>
    </details>`;
  }

  function isRoutineRecord(row) {
    const raw = row.raw || row;
    if (raw.reviewImportant === true || row.milestone) return false;
    if ((row.kind || row.editKind) === "growth") return !(raw.headingObserved || Number(raw.panicleLengthMm) > 0 || raw.stageConfirmed && raw.observedStage);
    return /草刈|畦畔.*刈|見回り|見まわり|巡回|清掃|掃除/.test(String(row.title || row.label || raw.workName || ""));
  }
  function focusRecords(rows) { return rows.filter(row => recordFocus === "all" || (recordFocus === "routine" ? isRoutineRecord(row) : !isRoutineRecord(row))); }
  function renderRecordFocus(labels = ["主要な記録", "日常作業", "全履歴"]) {
    return `<div class="annual-record-focus" role="group" aria-label="記録の表示範囲">${[["important",labels[0]],["routine",labels[1]],["all",labels[2]]].map(([value,label]) => `<button type="button" data-annual-record-focus="${value}" aria-pressed="${recordFocus === value}" class="${recordFocus === value ? "active" : ""}">${label}</button>`).join("")}</div>`;
  }
  function renderArchiveEntry(row) {
    const main = row.raw || {};
    const fieldId = (row.fieldIds || []).find(id => state.field(id));
    const fieldIds = Array.from(new Set(row.fieldIds || []));
    const offField = main.targetScope === "offField" || row.targetScope === "offField" || (row.kind === "other" && !fieldIds.length);
    const targets = Array.from(new Set(fieldIds.map(id => {
      const field = state.field(id);
      return field && String(field.name || "").trim() || "対象未確認";
    })));
    const target = offField ? "圃場外" : targets.join("、") || "対象未確認";
    const info = main.material || main.machine || (!fieldIds.length && !["圃場外","対象なし",target].includes(row.target) ? row.target : "");
    const art = recordArt({ workName: main.workName || row.title, machine: main.machine, material: main.material, entry: { editKind: row.kind, label: row.title } });
    return `<button type="button" class="annual-archive-preview" data-annual-record-open-kind="${U.attr(row.kind)}" data-annual-record-open-id="${U.attr(row.id)}" data-annual-record-open-label="${U.attr(row.title)}" ${!selectedFieldId && fieldId ? `data-annual-material-field="${U.attr(fieldId)}"` : ""}><time datetime="${U.attr(row.date)}">${U.escapeHTML(annualListDate(row.date, [main.startDate, main.actualEndDate, main.endDate]))}</time><span><b>${U.escapeHTML(row.title)}</b><small class="annual-archive-target" aria-label="${U.attr(`対象: ${target}`)}">${U.escapeHTML(target)}</small>${info ? `<small>${U.escapeHTML(info)}</small>` : ""}</span>${art ? `<img class="annual-archive-art" loading="lazy" alt="" src="assets/images/${art}">` : ""}<span aria-hidden="true">›</span></button>`;
  }
  let nextSeasonIdeaDraft = null;
  let ideaFilter = "open";
  let seasonNoteDraft = null;
  let carryoverDraft = null;
  const thermalRetries = new Map();
  let waterEditDraft = null;
  let reviewView = "overview";
  let materialReviewView = null;
  let compareFilter = "work";
  let timelineActionRecord = null;
  let recordDetail = null;
  let expandedFlowRecord = "";
  let timelineLongPressTimer = null;
  let timelinePointerStart = null;
  let suppressTimelineOpenUntil = 0;
  const pendingHarvestWeather = new Set();
  const timingThermalRetries = new Map();

  const KIND_META = {
    fieldWork: { label: "作業", className: "work", icon: "作" },
    growth: { label: "生育", className: "growth", icon: "生" },
    dry: { label: "中干し", className: "water", icon: "水" },
    irrigation: { label: "水管理", className: "water", icon: "水" },
    schedule: { label: "予定", className: "schedule", icon: "予" },
    other: { label: "その他", className: "other", icon: "他" },
    milling: { label: "籾摺り", className: "harvest", icon: "米" }
  };

  const WORK_ICONS = [
    [/代かき|耕起|基肥|元肥/, "🚜"],
    [/田植え|補植/, "🌱"],
    [/除草|散布/, "🧴"],
    [/溝切り/, "〰"],
    [/中干し|落水|入水|間断|湿潤/, "💧"],
    [/防除/, "噴"],
    [/草刈り/, "刈"],
    [/追肥|肥料/, "肥"],
    [/稲刈り|収穫/, "🌾"]
  ];

  function unique(values) {
    return Array.from(new Set((values || []).filter(Boolean)));
  }

  function fieldNameList(ids) {
    return unique((ids || []).map((id) => state.field(id) && state.field(id).name));
  }

  function fieldLabel(ids) {
    const names = fieldNameList(ids);
    if (!names.length) return "対象なし";
    if (names.length <= 2) return names.join("・");
    return `${names.slice(0, 2).join("・")} ほか${names.length - 2}`;
  }

  function varietyName(field) {
    const variety = field && state.variety(field.varietyId);
    return variety && variety.name || "品種未設定";
  }

  function workIcon(name) {
    const found = WORK_ICONS.find(([pattern]) => pattern.test(String(name || "")));
    return found ? found[1] : "作";
  }

  function workIconClass(name) {
    const text = String(name || "");
    if (/田植え|補植/.test(text)) return "planter";
    if (/除草|散布|防除/.test(text)) return "sprayer";
    if (/溝切り|中干し|落水|入水|間断|飽水|湿潤/.test(text)) return "water";
    if (/肥料|基肥|元肥|追肥/.test(text)) return "fertilizer";
    if (/稲刈り|収穫/.test(text)) return "harvest";
    if (/代かき|耕起|草刈り/.test(text)) return "tractor";
    return "other";
  }

  function riceSvg(stage, cls) {
    const normalized = ["seedling", "tillering", "panicle", "mature"].includes(stage) ? stage : "panicle";
    const showPanicle = normalized === "panicle" || normalized === "mature";
    const showTillers = normalized !== "seedling";
    const mature = normalized === "mature";
    const grain = mature ? "#e8b83c" : "#f6d05a";
    const grainStroke = mature ? "#b98522" : "#d29a24";
    const leafA = mature ? "#6ca553" : "#63a866";
    const leafB = mature ? "#82b34f" : "#78ba61";
    return `
      <svg class="${cls} rice-stage-${normalized}" viewBox="0 0 96 96" aria-hidden="true">
        <ellipse cx="47" cy="82" rx="27" ry="6" fill="#eadc9d" opacity=".55"/>
        <path d="M47 82C47 65 49 48 51 28" fill="none" stroke="#4b8b55" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M48 78C40 62 29 53 15 50C23 65 34 75 48 78Z" fill="${leafA}"/>
        <path d="M50 76C60 61 72 52 84 51C76 66 65 75 50 76Z" fill="${leafB}"/>
        ${showTillers ? `
          <path d="M46 70C42 55 35 45 24 39C28 55 36 66 46 70Z" fill="#5b9f61"/>
          <path d="M52 67C62 53 71 44 83 39C80 55 69 65 52 67Z" fill="#70b65d"/>
          <path d="M48 80C44 67 38 59 29 55C31 68 38 76 48 80Z" fill="#72b45e"/>
        ` : `
          <path d="M47 75C43 64 37 58 28 55C31 66 38 73 47 75Z" fill="#73b965"/>
        `}
        ${showPanicle ? `
          <g fill="none" stroke="${grainStroke}" stroke-width="3.3" stroke-linecap="round">
            <path d="M51 28C40 17 27 16 15 23"/>
            <path d="M51 33C39 24 26 24 14 33"/>
            <path d="M50 39C38 34 27 37 17 47"/>
            <path d="M52 29C61 20 73 20 84 29"/>
            <path d="M52 35C62 31 72 34 81 43"/>
          </g>
          <g fill="${grain}" stroke="${grainStroke}" stroke-width=".8">
            <ellipse cx="17" cy="23" rx="4.1" ry="2.3" transform="rotate(-25 17 23)"/>
            <ellipse cx="25" cy="20" rx="4.1" ry="2.3" transform="rotate(-12 25 20)"/>
            <ellipse cx="34" cy="21" rx="4.1" ry="2.3" transform="rotate(4 34 21)"/>
            <ellipse cx="43" cy="24" rx="4.1" ry="2.3" transform="rotate(18 43 24)"/>
            <ellipse cx="15" cy="33" rx="4" ry="2.25" transform="rotate(-26 15 33)"/>
            <ellipse cx="24" cy="29" rx="4" ry="2.25" transform="rotate(-12 24 29)"/>
            <ellipse cx="34" cy="30" rx="4" ry="2.25" transform="rotate(5 34 30)"/>
            <ellipse cx="43" cy="33" rx="4" ry="2.25" transform="rotate(18 43 33)"/>
            <ellipse cx="18" cy="46" rx="3.8" ry="2.2" transform="rotate(-34 18 46)"/>
            <ellipse cx="27" cy="40" rx="3.8" ry="2.2" transform="rotate(-20 27 40)"/>
            <ellipse cx="37" cy="38" rx="3.8" ry="2.2" transform="rotate(-4 37 38)"/>
            <ellipse cx="46" cy="39" rx="3.8" ry="2.2" transform="rotate(11 46 39)"/>
            <ellipse cx="62" cy="27" rx="3.9" ry="2.25" transform="rotate(-17 62 27)"/>
            <ellipse cx="71" cy="25" rx="3.9" ry="2.25" transform="rotate(2 71 25)"/>
            <ellipse cx="80" cy="29" rx="3.9" ry="2.25" transform="rotate(20 80 29)"/>
            <ellipse cx="63" cy="35" rx="3.7" ry="2.15" transform="rotate(1 63 35)"/>
            <ellipse cx="72" cy="38" rx="3.7" ry="2.15" transform="rotate(18 72 38)"/>
            <ellipse cx="80" cy="43" rx="3.7" ry="2.15" transform="rotate(31 80 43)"/>
          </g>
        ` : ""}
      </svg>
    `;
  }

  function iconSvg(name, className) {
    const cls = `svg-icon ${className || ""}`.trim();
    const iconName = String(name || "");
    if (iconName === "planter" || iconName === "harvest") {
      const image = iconName === "planter" ? "rice-transplanter" : "rice-combine";
      return `<img class="${cls} annual-pop-machine" src="assets/images/ui-pop/${image}.png" alt="${iconName === "planter" ? "田植え機" : "コンバイン"}" width="32" height="32" decoding="async">`;
    }
    if (iconName === "rice" || iconName.startsWith("rice-")) {
      return riceSvg(iconName === "rice" ? "panicle" : iconName.slice(5), cls);
    }
    const icons = {
      rice: `
        <svg class="${cls}" viewBox="0 0 96 96" aria-hidden="true">
          <ellipse cx="47" cy="82" rx="27" ry="6" fill="#eadc9d" opacity=".55"/>
          <path d="M47 82C47 65 49 48 51 28" fill="none" stroke="#4b8b55" stroke-width="5.2" stroke-linecap="round"/>
          <path d="M48 78C40 62 29 53 15 50C23 65 34 75 48 78Z" fill="#63a866"/>
          <path d="M50 76C60 61 72 52 84 51C76 66 65 75 50 76Z" fill="#78ba61"/>
          <path d="M46 70C42 55 35 45 24 39C28 55 36 66 46 70Z" fill="#5b9f61"/>
          <path d="M52 67C62 53 71 44 83 39C80 55 69 65 52 67Z" fill="#70b65d"/>

          <g fill="none" stroke="#d6a229" stroke-width="3.3" stroke-linecap="round">
            <path d="M51 28C40 17 27 16 15 23"/>
            <path d="M51 33C39 24 26 24 14 33"/>
            <path d="M50 39C38 34 27 37 17 47"/>
            <path d="M52 29C61 20 73 20 84 29"/>
            <path d="M52 35C62 31 72 34 81 43"/>
          </g>

          <g fill="#f6d05a" stroke="#d29a24" stroke-width=".8">
            <ellipse cx="17" cy="23" rx="4.1" ry="2.3" transform="rotate(-25 17 23)"/>
            <ellipse cx="25" cy="20" rx="4.1" ry="2.3" transform="rotate(-12 25 20)"/>
            <ellipse cx="34" cy="21" rx="4.1" ry="2.3" transform="rotate(4 34 21)"/>
            <ellipse cx="43" cy="24" rx="4.1" ry="2.3" transform="rotate(18 43 24)"/>
            <ellipse cx="15" cy="33" rx="4" ry="2.25" transform="rotate(-26 15 33)"/>
            <ellipse cx="24" cy="29" rx="4" ry="2.25" transform="rotate(-12 24 29)"/>
            <ellipse cx="34" cy="30" rx="4" ry="2.25" transform="rotate(5 34 30)"/>
            <ellipse cx="43" cy="33" rx="4" ry="2.25" transform="rotate(18 43 33)"/>
            <ellipse cx="18" cy="46" rx="3.8" ry="2.2" transform="rotate(-34 18 46)"/>
            <ellipse cx="27" cy="40" rx="3.8" ry="2.2" transform="rotate(-20 27 40)"/>
            <ellipse cx="37" cy="38" rx="3.8" ry="2.2" transform="rotate(-4 37 38)"/>
            <ellipse cx="46" cy="39" rx="3.8" ry="2.2" transform="rotate(11 46 39)"/>
            <ellipse cx="62" cy="27" rx="3.9" ry="2.25" transform="rotate(-17 62 27)"/>
            <ellipse cx="71" cy="25" rx="3.9" ry="2.25" transform="rotate(2 71 25)"/>
            <ellipse cx="80" cy="29" rx="3.9" ry="2.25" transform="rotate(20 80 29)"/>
            <ellipse cx="63" cy="35" rx="3.7" ry="2.15" transform="rotate(1 63 35)"/>
            <ellipse cx="72" cy="38" rx="3.7" ry="2.15" transform="rotate(18 72 38)"/>
            <ellipse cx="80" cy="43" rx="3.7" ry="2.15" transform="rotate(31 80 43)"/>
          </g>
        </svg>`,
      karte: `
        <svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2.2" fill="none" stroke="currentColor" stroke-width="2"/>
          <path d="M9 4v16M7 8h1M7 12h1M7 16h1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
        </svg>`,
      growthTab: `
        <svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="5" y="4" width="14" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>
          <path d="M8 9h8M8 13h8M8 17h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <path d="M9 2h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>`,
      workTab: `
        <svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="7" width="16" height="12" rx="2" fill="none" stroke="#d94832" stroke-width="2"/>
          <path d="M9 7V5h6v2M4 12h16" fill="none" stroke="#d94832" stroke-width="2" stroke-linecap="round"/>
        </svg>`,
      photoTab: `
        <svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>
          <circle cx="16.5" cy="9" r="1.6" fill="currentColor"/>
          <path d="M6.5 17l4.4-4.4 3.1 3.1 2.1-2.1 3.2 3.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`,
      tractor: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M13 35h23l6 8h8v8H13Z" fill="#e85a2d" stroke="#7f261b" stroke-width="2" stroke-linejoin="round"/>
          <path d="M21 24h15v11H18Z" fill="#f08a2e" stroke="#7f261b" stroke-width="2" stroke-linejoin="round"/>
          <path d="M39 22h5v19" fill="none" stroke="#7f261b" stroke-width="3" stroke-linecap="round"/>
          <circle cx="23" cy="51" r="9" fill="#28352b"/>
          <circle cx="23" cy="51" r="4" fill="#f6d37b"/>
          <circle cx="48" cy="51" r="6" fill="#28352b"/>
          <circle cx="48" cy="51" r="2.5" fill="#f6d37b"/>
        </svg>`,
      planter: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <rect x="13" y="23" width="36" height="20" rx="3" fill="#eaf4e5" stroke="#3c8746" stroke-width="3"/>
          <path d="M17 28h28M17 34h28M17 40h28" stroke="#3c8746" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M20 19h22l5 4H15Z" fill="#88c777" stroke="#3c8746" stroke-width="2"/>
          <circle cx="18" cy="48" r="5" fill="#27352b"/>
          <circle cx="46" cy="48" r="5" fill="#27352b"/>
          <path d="M22 54c4-3 8-3 12 0M34 54c4-3 8-3 12 0" fill="none" stroke="#62a66d" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`,
      sprayer: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M27 14h10v8H27Z" fill="#e9f4e6" stroke="#26332a" stroke-width="2.5"/>
          <rect x="20" y="22" width="24" height="30" rx="8" fill="#6fcb56" stroke="#2d7b3b" stroke-width="3"/>
          <path d="M25 29h14M24 44h16" stroke="#2d7b3b" stroke-width="2" stroke-linecap="round"/>
          <circle cx="32" cy="37" r="4" fill="#f05a3a"/>
          <path d="M44 28h10M54 28l4-4M54 28l4 4" fill="none" stroke="#26332a" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`,
      water: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M11 42c10 8 32 8 42 0" fill="none" stroke="#55aee7" stroke-width="5" stroke-linecap="round"/>
          <path d="M14 49c9 5 27 5 36 0" fill="none" stroke="#8cccf1" stroke-width="3" stroke-linecap="round"/>
          <path d="M23 12c-4 7-8 11-8 16a8 8 0 0 0 16 0c0-5-4-9-8-16Z" fill="#5fb6ee"/>
          <path d="M42 15c-3 5-6 9-6 13a6 6 0 0 0 12 0c0-4-3-8-6-13Z" fill="#7fc8f2"/>
        </svg>`,
      fertilizer: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M20 13h24l4 42H16Z" fill="#d99a32" stroke="#8b4d1f" stroke-width="2.5" stroke-linejoin="round"/>
          <path d="M22 13h20v9H22Z" fill="#f3cf78"/>
          <rect x="22" y="29" width="20" height="15" rx="2" fill="#fff0bd"/>
          <text x="32" y="40" text-anchor="middle" font-size="10" font-weight="700" fill="#9b3328">肥料</text>
        </svg>`,
      harvest: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M14 34h31l7 10v8H14Z" fill="#e2b43d" stroke="#7c4a19" stroke-width="2.5" stroke-linejoin="round"/>
          <path d="M22 22h18v12H19Z" fill="#efcf67" stroke="#7c4a19" stroke-width="2.5"/>
          <circle cx="23" cy="52" r="7" fill="#28352b"/>
          <circle cx="48" cy="52" r="5" fill="#28352b"/>
          <path d="M46 20c4 2 8 6 10 12" fill="none" stroke="#e2b43d" stroke-width="4" stroke-linecap="round"/>
        </svg>`,
      other: `
        <svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">
          <rect x="17" y="16" width="30" height="34" rx="5" fill="#ecefe8" stroke="#6d786f" stroke-width="3"/>
          <path d="M24 27h16M24 35h16M24 43h11" stroke="#6d786f" stroke-width="3" stroke-linecap="round"/>
        </svg>`
    };
    return icons[name] || icons.other;
  }

  function makeRow(kind, item, values) {
    const meta = KIND_META[kind] || KIND_META.other;
    return {
      kind,
      kindLabel: meta.label,
      kindClass: meta.className,
      kindIcon: values.kindIcon || meta.icon,
      id: values.id,
      date: values.date || "",
      season: values.season || U.season(values.date),
      title: values.title || "",
      worker: values.worker || "",
      fieldIds: values.fieldIds || [],
      target: values.target || fieldLabel(values.fieldIds),
      hours: values.hours || "",
      status: values.status || "",
      detailParts: values.detailParts || [],
      photoData: values.photoData || "",
      photo: values.photo || "",
      raw: item
    };
  }

  function periodParts(item) {
    const planned = item.startDate && item.endDate ? U.daysBetween(item.startDate, item.endDate) : "";
    const actual = item.startDate && item.actualEndDate ? U.daysBetween(item.startDate, item.actualEndDate) : "";
    return [
      item.startDate ? `開始 ${annualListDate(item.startDate, [item.endDate, item.actualEndDate])}` : "",
      item.endDate ? `予定 ${annualListDate(item.endDate, [item.startDate])}` : "",
      item.actualEndDate ? `完了 ${annualListDate(item.actualEndDate, [item.startDate])}` : "",
      planned !== "" ? `予定${planned}日` : "",
      actual !== "" ? `実績${actual}日` : ""
    ].filter(Boolean);
  }

  function completedWaterSchedule(item) {
    return Boolean(RiceOS.calendar && RiceOS.calendar.hasActualWaterCompletion
      && RiceOS.calendar.hasActualWaterCompletion(item));
  }

  function allRows() {
    const d = state.data();
    // 専用の水管理期間として残る記録は、作業一覧との重複を避ける。
    const fieldWorks = d.fieldWorks
      .filter((w) => w.targetScope === "offField" || (!(state.waterEventForWorkName && state.waterEventForWorkName(w.workName)) && !(state.isMigratedWaterWork && state.isMigratedWaterWork(w))))
      .flatMap((w) => {
      const visibleFieldIds = (w.fieldIds || []).filter((fieldId) => !(state.isMigratedWaterWork && state.isMigratedWaterWork(w, fieldId)));
      if (!visibleFieldIds.length && w.targetScope !== "offField") return [];
      return [makeRow("fieldWork", w, {
      id: w.workId,
      date: w.date,
      season: state.cropYearForRecord ? state.cropYearForRecord(w) : w.season,
      title: w.workName,
      worker: w.worker || "",
      fieldIds: visibleFieldIds,
      target: w.targetScope === "offField" ? "圃場外" : "",
      hours: w.hours || "",
      kindIcon: workIcon(w.workName),
      photoData: w.photoData || "",
      photo: w.photo || "",
      detailParts: [
        w.machine ? `機械 ${w.machine}` : "",
        w.material ? `資材 ${w.material} ${w.amount || ""}` : "",
        w.weather ? `天気 ${w.weather}` : "",
        w.memo || ""
      ]
      })];
      });
    const growth = d.growthLogs.map((g) => makeRow("growth", g, {
      id: g.logId,
      date: g.date,
      season: g.season,
      title: "生育記録",
      fieldIds: [g.fieldId],
      photoData: g.photoData || "",
      photo: g.photo || "",
      detailParts: [
        `分げつ ${g.tillerCount || "-"}`,
        `葉色 ${g.leafColor || "-"}`,
        `草丈 ${g.plantHeightCm || "-"}cm`,
        `葉数 ${g.leafCount || "-"}`,
        `雑草 ${g.weed || "-"}`,
        `ガス ${g.gas || "-"}`,
        g.memo || ""
      ]
    }));
    const dry = (d.dryPeriods || []).map((item) => makeRow("dry", item, {
      id: item.dryPeriodId,
      date: item.date,
      season: item.season,
      title: "中干し観察",
      fieldIds: [item.fieldId],
      status: item.status || (item.actualEndDate ? "完了" : "実施中"),
      photoData: item.photoData || "",
      photo: item.photo || "",
      detailParts: [
        ...periodParts(item),
        item.crackCm ? `ひび ${item.crackCm}cm` : "",
        item.sinkCm ? `沈み込み ${item.sinkCm}cm` : "",
        item.surface ? `田面 ${item.surface}` : "",
        item.gas ? `ガス ${item.gas}` : "",
        item.memo || ""
      ]
    }));
    const irrigation = (d.irrigations || [])
      .filter((item) => /間断|飽水|深水|湿潤|稲刈り前の落水|^落水$/.test(String(item.method || "")))
      .map((item) => makeRow("irrigation", item, {
      id: item.irrigationId,
      date: item.date,
      season: item.season,
      title: item.method || "水管理",
      fieldIds: [item.fieldId],
      status: item.periodStatus || (item.actualEndDate ? "完了" : "実施中"),
      detailParts: [
        item.status ? `状態 ${item.status}` : "",
        ...periodParts(item),
        item.memo || ""
      ]
      }));
    // A completed water schedule is represented by its direct period above.
    // Keep the schedule stored for audit/editing, but do not duplicate it in the annual actual timeline.
    const schedules = (d.schedules || []).filter((item) => !completedWaterSchedule(item)).map((item) => makeRow("schedule", item, {
      id: item.scheduleId,
      date: item.date,
      season: state.cropYearForRecord ? state.cropYearForRecord(item) : item.season,
      title: item.title || item.scheduleType || "予定",
      fieldIds: item.fieldIds || [],
      target: item.targetScope === "offField" ? "圃場外" : "",
      status: item.status || "",
      detailParts: [item.scheduleType || "", item.memo || ""]
    }));
    const other = (d.otherWorks || []).map((o) => makeRow("other", o, {
      id: o.otherWorkId,
      date: o.date,
      season: state.cropYearForRecord ? state.cropYearForRecord(o) : o.season,
      title: o.workName,
      fieldIds: o.relatedFieldIds || [],
      target: (o.relatedFieldIds || []).length ? "" : "圃場外",
      hours: o.hours || "",
      detailParts: [o.quantity ? `数量 ${o.quantity}` : "", o.memo || ""]
    }));
    const milling = (d.millingRecords || []).map(row => makeRow("milling", row, {
      id: row.millingId, date: row.date, season: row.season, title: "籾摺り後の収量",
      fieldIds: row.fieldIds || [], target: (row.fieldIds || []).length ? "" : "品種集計",
      detailParts: [state.millingRecordTotals ? (state.millingRecordTotals(row).kg === null ? "数量未確認" : `${state.millingRecordTotals(row).kg}kg`) : "", row.memo || ""]
    }));
    return [...fieldWorks, ...growth, ...dry, ...irrigation, ...schedules, ...other, ...milling]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.title).localeCompare(String(b.title)));
  }

  function yearValue() {
    // The closing year stays pinned, but a record opened from harvest results
    // belongs to the year being inspected, not necessarily the closing year.
    if (closureDraft && !selectedFieldId && !recordDetail) return String(closureDraft.year);
    return U.$("annualYear") && U.$("annualYear").value || String(new Date().getFullYear());
  }

  function annualListDate(value, relatedDates = [], baseYear = yearValue()) {
    if (!isTimelineDate(value)) return U.fd(value);
    const year = value.slice(0, 4);
    const showYear = baseYear === "all" || year !== String(baseYear)
      || relatedDates.some(date => isTimelineDate(date) && date.slice(0, 4) !== year);
    return `${showYear ? `${Number(year)}/` : ""}${Number(value.slice(5, 7))}/${Number(value.slice(8, 10))}`;
  }

  function rowsForYear(rows) {
    const year = yearValue();
    return rows.filter((row) => year === "all" || String(row.season) === String(year));
  }

  function rowsForField(rows, fieldId) {
    return rows.filter((row) => (row.fieldIds || []).includes(fieldId));
  }

  function totalHours(rows) {
    return rows.reduce((sum, row) => sum + U.parseWorkHours(row.hours), 0);
  }

  function hoursForField(row, fieldId) {
    const record = row && row.raw || {};
    const allocated = record.fieldAllocatedHours && record.fieldAllocatedHours[fieldId];
    if (allocated !== undefined && allocated !== "") return U.parseWorkHours(allocated);
    const ids = record.batchFieldIds && record.batchFieldIds.length ? record.batchFieldIds : (row.fieldIds || []);
    const total = U.parseWorkHours(record.totalHours || row.hours);
    if (record.timeAccounting === "shared" && ids.length > 1) return total / ids.length;
    return total;
  }

  function totalHoursForField(rows, fieldId) {
    return rows.reduce((sum, row) => sum + hoursForField(row, fieldId), 0);
  }

  function summaryCard(label, value, tone) {
    const text = String(value || "");
    const match = text.match(/^(.*?)(件|時間|圃場)$/);
    const main = match ? match[1] : text;
    const unit = match ? match[2] : "";
    return `
      <div class="annual-summary-card ${tone || ""}">
        <span>${U.escapeHTML(label)}</span>
        <b><strong>${U.escapeHTML(main)}</strong>${unit ? `<small>${U.escapeHTML(unit)}</small>` : ""}</b>
      </div>
    `;
  }

  function renderSummary(rows) {
    rows = rows.filter(row => row.kind !== "schedule" && !/予定/.test(String(row.raw?.status || row.status || "")));
    const fields = unique(rows.flatMap((row) => row.fieldIds || []));
    const workCount = rows.filter((row) => row.kind === "fieldWork" || row.kind === "other").length;
    // Water history is read through the common resolver so older work records
    // and direct water entries use the same counting rule as field detail.
    const selectedYear = yearValue() === "all" ? undefined : yearValue();
    const waterCount = state.resolvedWaterPeriodsFor
      ? state.fields().reduce((sum, field) => sum + state.resolvedWaterPeriodsFor(field.fieldId, {
        year: selectedYear,
        includePlanned: false,
        forDisplay: false
      }).length, 0)
      : rows.filter((row) => row.kind === "dry" || row.kind === "irrigation").length;
    const growthCount = rows.filter((row) => row.kind === "growth").length;
    const facts = [
      ["田植え", rows.filter(row => row.kind === "fieldWork" && /田植/.test(row.title))],
      ["幼穂確認", rows.filter(row => row.kind === "growth" && Number(row.raw?.panicleLengthMm) > 0)],
      ["出穂確認", rows.filter(row => row.kind === "growth" && isObservedHeading(row.raw))],
      ["稲刈り", rows.filter(row => row.kind === "fieldWork" && /稲刈り|収穫/.test(row.title) && !/落水/.test(row.title))]
    ];
    const factDates = records => {
      const dates = records.map(row=>row.date).filter(isTimelineDate).sort();
      if (!dates.length) return "実績なし";
      const short = date => annualListDate(date, dates);
      return dates[0] === dates.at(-1) ? short(dates[0]) : `${short(dates[0])}〜${short(dates.at(-1))}`;
    };
    return `
      <section class="annual-summary-board">
        <div>
          <b>${U.escapeHTML(yearValue() === "all" ? "全年度のサマリー" : `${yearValue()}年のサマリー`)}</b>
          <span>選択した年産の登録実績</span>
        </div>
        <div class="annual-summary-grid annual-summary-essential">${summaryCard("主要な記録",`${rows.filter(row => row.kind !== "schedule" && !isRoutineRecord(row)).length}件`,"green")}${summaryCard("日常作業・観察",`${rows.filter(isRoutineRecord).length}件`,"amber")}${summaryCard("対象圃場",`${fields.length}圃場`,"blue")}</div>
        <div class="annual-summary-milestones">${facts.map(([label,records])=>`<div><small>${label}</small><b>${U.escapeHTML(factDates(records))}</b></div>`).join("")}</div>
        <details><summary>記録数・作業時間の内訳</summary>
        <div class="annual-summary-grid">
          ${summaryCard("記録件数", `${rows.length}件`, "green")}
          ${summaryCard("作業時間", U.formatHours(totalHours(rows)), "amber")}
          ${summaryCard("対象圃場数", `${fields.length}圃場`, "blue")}
          ${summaryCard("生育記録数", `${growthCount}件`, "purple")}
          ${summaryCard("水管理記録数", `${waterCount}件`, "blue")}
          ${summaryCard("作業記録数", `${workCount}件`, "amber")}
        </div></details>
      </section>
    `;
  }

  function maxDate(values) {
    return (values || []).filter(Boolean).sort().pop() || "";
  }

  function fieldRows(fieldId) {
    return rowsForField(rowsForYear(allRows()), fieldId);
  }

  function latestDateForField(fieldId) {
    return maxDate(fieldRows(fieldId).map((row) => row.date));
  }

  function stageAsOfDateForField(fieldId) {
    const selectedYear = yearValue();
    const currentYear = String(new Date().getFullYear());
    if (selectedYear === "all" || String(selectedYear) === currentYear) return U.today();

    const latestRecordDate = maxDate(fieldYearRows(fieldId, selectedYear)
      .filter((row) => row.kind !== "schedule" && !/(?:予定|確認候補)/.test(String(row.title || "")))
      .map((row) => row.date));
    return latestRecordDate || `${selectedYear}-12-31`;
  }

  function fieldStatus(field, stats) {
    const harvest = pickerHarvestStatus(field);
    if (harvest.status === "complete") return { label: "収穫済み", tone: "harvest" };
    if (!stats.total) return { label: "記録なし", tone: "muted", action: "work" };
    const planting = firstDate(fieldYearRows(field.fieldId, yearValue()), (row) => row.kind === "fieldWork" && /田植/.test(String(row.title || "")));
    const asOfDate = stageAsOfDateForField(field.fieldId);
    const dap = planting ? U.daysBetween(planting, asOfDate) : "";
    const dryStart = state.resolvedWaterPeriodsFor
      ? state.resolvedWaterPeriodsFor(field.fieldId, { year: yearValue() === "all" ? undefined : yearValue(), throughDate: asOfDate, forDisplay: true })
        .filter((row) => row.kind === "dry").map((row) => row.startDate).filter(Boolean).sort()[0] || ""
      : "";
    if (dap !== "" && dap >= 30 && dap <= 50 && !dryStart) {
      return { label: "中干し候補", tone: "warn", action: "dry" };
    }
    if (!stats.growth) return { label: "生育未入力", tone: "warn", action: "growth" };
    const lastDays = stats.lastDate ? U.daysBetween(stats.lastDate, asOfDate) : "";
    if (lastDays !== "" && lastDays <= 14) {
      return { label: "順調", tone: "ok" };
    }
    return { label: "記録更新", tone: "warn", action: "growth" };
  }

  function fieldStats(field) {
    const rows = fieldRows(field.fieldId);
    const actualRows = rows.filter((row) => row.kind !== "schedule" && !/(?:予定|確認候補)/.test(String(row.title || "")));
    const resolvedWater = state.resolvedWaterPeriodsFor
      ? state.resolvedWaterPeriodsFor(field.fieldId, { year: yearValue() === "all" ? undefined : yearValue(), includePlanned: true, forDisplay: true })
      : [];
    return {
      rows,
      total: actualRows.length,
      work: actualRows.filter((row) => row.kind === "fieldWork").length,
      growth: actualRows.filter((row) => row.kind === "growth").length,
      water: resolvedWater.length,
      photos: rows.filter((row) => row.photoData || row.photo).length,
      lastDate: maxDate(actualRows.map((row) => row.date))
    };
  }

  function latestGrowthForField(fieldId) {
    return fieldRows(fieldId)
      .filter((row) => row.kind === "growth")
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
  }

  function workDateForAnnualYear(fieldId, names, mode) {
    const matched = fieldRows(fieldId)
      .filter((row) => row.kind === "fieldWork" && (Array.isArray(names) ? names : [names]).some((name) => String(row.title || "").includes(name)))
      .map((row) => row.date)
      .filter(Boolean)
      .sort();
    return mode === "last" ? matched[matched.length - 1] || "" : matched[0] || "";
  }

  function annualStageForField(field) {
    if (!RiceOS.agro || !RiceOS.agro.seasonStageForField) return null;
    return RiceOS.agro.seasonStageForField(field, stageAsOfDateForField(field.fieldId));
  }

  function annualGrowthSummary(field, year, stage, plantingDate, asOfDate) {
    const latest = state.growthLogsFor(field.fieldId, year)
      .filter((row) => row.date && row.date <= asOfDate)
      .slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
    const dap = plantingDate ? U.daysBetween(plantingDate, asOfDate) : "";
    const detail = latest
      ? `最新 ${U.fd(latest.date)} / ${stage && stage.certainty || "記録あり"}`
      : plantingDate ? `${stage && stage.certainty || "記録待ち"} / 田植後${dap}日`
      : stage && stage.certainty || "記録待ち";
    return { detail };
  }

  function annualWaterSummary(field, year, asOfDate, management) {
    const periods = state.resolvedWaterPeriodsFor
      ? state.resolvedWaterPeriodsFor(field.fieldId, { year, includePlanned: false, forDisplay: true })
      : [];
    const valid = periods.filter((period) => (period.startDate || period.actualEndDate)
      && !/予定/.test(String(period.status || ""))
      && !/予定/.test(String(period.raw && (period.raw.status || period.raw.periodStatus) || "")));
    const active = valid.filter((period) => period.startDate && period.startDate <= asOfDate && (!period.actualEndDate || period.actualEndDate > asOfDate))
      .slice().sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))[0] || null;
    const completedByAsOf = valid.filter((period) => isTimelineDate(period.startDate)
      && isTimelineDate(period.actualEndDate)
      && period.actualEndDate >= period.startDate
      && period.actualEndDate <= asOfDate);
    const latest = active || completedByAsOf.slice().sort((a, b) => String(b.actualEndDate || b.startDate || "").localeCompare(String(a.actualEndDate || a.startDate || "")))[0] || null;
    if (!latest) return { label: management && management.label || "中干し未実施", detail: "水管理の記録待ち" };
    const start = latest.startDate || "";
    const end = latest.actualEndDate || "";
    const days = start && end ? U.daysBetween(start, end) : "";
    const activeLabel = active ? `${latest.label}中` : `${latest.label}完了`;
    const detail = start && end
      ? `${U.fd(start)}〜${U.fd(end)}${days === "" || days < 0 ? "" : ` / ${days}日`}`
      : start ? `${U.fd(start)}開始 / 継続中` : `${U.fd(end)}完了`;
    return { label: active ? activeLabel : management && management.label || activeLabel, detail };
  }

  function renderYearFlowStatusOverview(stage, stageImage, growth, water) {
    return `
      <section class="annual-status-overview annual-year-flow-status" aria-label="一年の流れの生育と水管理">
        <button type="button" class="annual-status-summary growth stage-${U.attr(stage && stage.current && stage.current.key || "waiting")}" data-annual-tab="growth">
          <span class="annual-status-summary-image">${annualPickerRiceImage(stageImage)}</span>
          <div><small>生育記録</small><b>${U.escapeHTML(stage && stage.current && stage.current.label || "記録待ち")}</b><p>${U.escapeHTML(growth.detail)}</p></div>
        </button>
        <button type="button" class="annual-status-summary water" data-annual-tab="water">
          <span class="annual-status-summary-icon" aria-hidden="true">💧</span>
          <div><small>水管理</small><b>${U.escapeHTML(water.label)}</b><p>${U.escapeHTML(water.detail)}</p></div>
        </button>
      </section>
    `;
  }

  function riceStageNumberForField(field) {
    const stage = annualStageForField(field);
    if (stage) return stage.image;
    const latest = latestGrowthForField(field.fieldId);
    const planting = state.plantingDateForField ? state.plantingDateForField(field.fieldId, reviewYearValue()) : firstDate(fieldYearRows(field.fieldId, yearValue()), (row) => row.kind === "fieldWork" && /田植/.test(String(row.title || "")));
    const baseDate = latest && latest.date || U.today();
    const dap = planting ? U.daysBetween(planting, baseDate) : "";
    const tillers = latest ? U.number(latest.tillerCount, 0) : 0;
    const height = latest ? U.number(latest.plantHeightCm, 0) : 0;
    const leaf = latest ? U.number(latest.leafCount, 0) : 0;
    if (!latest && !planting) return 1;
    const signal = Math.max(
      dap === "" ? 0 : U.number(dap, 0),
      height >= 95 ? 115 : height >= 82 ? 96 : height >= 70 ? 80 : height >= 58 ? 66 : height >= 45 ? 52 : height >= 32 ? 38 : height >= 18 ? 22 : 0,
      tillers >= 24 ? 64 : tillers >= 20 ? 54 : tillers >= 16 ? 44 : tillers >= 11 ? 32 : tillers >= 6 ? 20 : 0,
      leaf >= 8 ? 68 : leaf >= 7 ? 54 : leaf >= 6 ? 42 : leaf >= 5 ? 31 : leaf >= 4 ? 20 : 0
    );
    if (signal < 14) return 1;
    if (signal < 26) return 2;
    if (signal < 40) return 3;
    if (signal < 55) return 4;
    if (signal < 70) return 5;
    if (signal < 88) return 6;
    if (signal < 108) return 7;
    return 8;
  }

  function riceStageAsset(stageNumber) {
    const num = Math.max(1, Math.min(8, Number(stageNumber) || 1));
    return `assets/images/rice-stages/rice-paddy-tile-${String(num).padStart(2, "0")}.png`;
  }

  function riceStageImage(stageNumber, className) {
    const num = Math.max(1, Math.min(8, Number(stageNumber) || 1));
    return `<img class="${U.attr(className || "annual-rice-img")}" src="${U.attr(riceStageAsset(num))}" alt="" loading="lazy" data-rice-stage="${U.attr(String(num))}">`;
  }

  function annualPickerRiceAsset(stageNumber) {
    const num = Math.max(1, Math.min(8, Number(stageNumber) || 1));
    const art = ["seedling", "seedling", "tillering", "tillering", "booting", "heading", "ripening", "mature"][num - 1];
    return `assets/images/rice-stages/review-${art}.png`;
  }

  function annualPickerRiceImage(stageNumber) {
    const num = Math.max(1, Math.min(8, Number(stageNumber) || 1));
    return `<img class="annual-rice-img annual-picker-rice-img" src="${U.attr(annualPickerRiceAsset(num))}" alt="" loading="lazy" data-rice-stage="${U.attr(String(num))}">`;
  }

  function filteredFields() {
    const query = String(U.$("annualSearch") ? U.$("annualSearch").value : annualSearchValue).trim().toLowerCase();
    const sort = U.$("annualSort") ? U.$("annualSort").value : annualSortValue;
    const items = state.fields().map((field) => {
      const stats = fieldStats(field);
      const status = fieldStatus(field, stats);
      return { field, stats, status };
    }).filter(({ field }) => {
      if (!query) return true;
      const haystack = [
        field.name,
        field.district,
        varietyName(field)
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });
    return items.sort((a, b) => {
      if (sort === "name") return a.field.name.localeCompare(b.field.name);
      if (sort === "area") return U.number(b.field.areaA) - U.number(a.field.areaA) || a.field.name.localeCompare(b.field.name);
      if (sort === "variety") return varietyName(a.field).localeCompare(varietyName(b.field)) || a.field.name.localeCompare(b.field.name);
      if (sort === "status") return a.status.label.localeCompare(b.status.label) || a.field.name.localeCompare(b.field.name);
      return String(b.stats.lastDate).localeCompare(String(a.stats.lastDate)) || a.field.name.localeCompare(b.field.name);
    });
  }

  function pickerHarvestStatus(field) {
    const selectedYear = yearValue();
    const year = selectedYear === "all" ? U.today().slice(0, 4) : selectedYear;
    return state.harvestStatusForField(field.fieldId, year, U.today(), { cropYear: true });
  }

  // Lucide controls, kept inline for the offline app.
  const fieldPickerIcons = {
    search: '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>',
    sort: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg>',
    down: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    next: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    check: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
  };

  function renderFieldPickerCard({ field, comparison }) {
    const harvest = pickerHarvestStatus(field);
    const stage = annualStageForField(field);
    const riceStage = riceStageNumberForField(field);
    const harvestLabel = { complete: "収穫済み", partial: "一部刈り取り", legacy: "完了区分未確認" }[harvest.status] || "刈り取り未記録";
    const tone = harvest.status === "complete" || riceStage >= 7 ? "gold"
      : !stage?.current ? "neutral" : riceStage >= 5 ? "jade" : "green";
    const scene = comparison && !comparison.hasCurrent ? "waiting"
      : harvest.status === "complete" ? "harvest" : !stage?.current ? "waiting"
      : riceStage >= 8 ? "mature" : riceStage >= 7 ? "ripening" : "growing";
    const status = comparison
      ? `data-paired="${comparison.paired}"`
      : `data-harvest-status="${U.attr(harvest.status)}"`;
    const checked = comparison ? comparison.paired : scene === "harvest";
    return `<article class="annual-field-card" data-tone="${tone}">
      ${comparison
        ? `<button type="button" class="annual-field-card-open" data-annual-hub-compare-field="${U.attr(field.fieldId)}">`
        : `<button type="button" class="annual-field-card-open" data-annual-hub-open-field="${U.attr(field.fieldId)}" data-annual-open-field="${U.attr(field.fieldId)}">`}
        <span class="annual-field-card-copy">
          <strong>${U.escapeHTML(field.name)}</strong>
          <span class="annual-field-area">${U.escapeHTML(field.areaA ? `${field.areaA}a` : "面積未設定")}</span>
          <span>${comparison ? comparison.dates : U.escapeHTML(stage?.current ? [stage.current.label, stage.certainty].filter(Boolean).join(" / ") : "ステージ記録待ち")}</span>
        </span>
        <span class="annual-field-card-art" data-scene="${scene}" aria-hidden="true">${scene === "growing" ? annualPickerRiceImage(riceStage) : ""}</span>
        ${fieldPickerIcons.next}
        <em class="annual-field-card-harvest" ${status}><i aria-hidden="true">${checked ? fieldPickerIcons.check : ""}</i>${comparison ? comparison.label : harvestLabel}</em>
      </button>
    </article>`;
  }

  const WORK_REASON_LABELS = { rain: "雨・天候", surface: "圃場の乾き・状態", machine: "機械", labor: "人手", schedule: "作業都合", intentional: "意図的な変更", material: "資材", other: "その他" };

  function renderAnnualReadiness(year) {
    const result = state.annualReadinessFor?.(year);
    if (!result) return "";
    return `<details class="annual-year-review" data-annual-readiness><summary>締め前に確認 ${result.items.length}件</summary><p>未確認があっても締められます。登録済みの記録から確認できる項目です。</p>${result.items.map(item => `<button type="button" class="annual-year-review-link" data-readiness-key="${U.attr(item.key)}" data-readiness-year="${year}"><b>${U.escapeHTML(item.label)}</b><span>${U.escapeHTML([state.field(item.fieldId)?.name, item.kind === "shipment" ? state.data().shipments.find(row => row.shipmentId === item.id)?.recipient : "", item.detail].filter(Boolean).join(" / "))}</span><i aria-hidden="true">›</i></button>`).join("") || '<p>登録済み記録の確認候補はありません。全作業の完了や記録の網羅を保証するものではありません。</p>'}</details>`;
  }

  function renderWorkTimingReviews(field, year) {
    if (!state.workTimingFor) return "";
    const rows = state.data().fieldWorks.filter(row => state.cropYearForRecord(row) === Number(year)
      && (!field || (row.fieldIds || []).includes(field.fieldId)) && (row.scheduleSnapshot || row.timingReview))
      .map(row => ({ row, timing: state.workTimingFor(row) })).sort((a,b) => String(a.row.date).localeCompare(String(b.row.date)));
    return `<details class="annual-year-review" data-planned-work-review><summary>予定と実績・時期がずれた理由 ${rows.length}件</summary>${rows.map(({row,timing}) => `<article><h5>${U.escapeHTML(row.workName)} / ${U.escapeHTML(annualRecordDate(row.date))}</h5><p>予定 ${U.escapeHTML(annualRecordDate(timing.plannedDate))} → 実施 ${U.escapeHTML(annualRecordDate(timing.actualDate || row.date))}</p><b>${timing.deltaDays == null ? "予定との差は未計算" : timing.deltaDays === 0 ? "予定どおり" : `${Math.abs(timing.deltaDays)}日${timing.deltaDays > 0 ? "遅い" : "早い"}`}</b><p>${U.escapeHTML(WORK_REASON_LABELS[timing.reason] || "理由未記録")}${timing.memo ? `：${U.escapeHTML(timing.memo)}` : ""}</p><button type="button" class="secondary" data-year-review-work="${U.attr(row.workId)}">実績・理由を確認 ›</button></article>`).join("") || '<p>予定日と実施日を残すと、ずれた理由をここで振り返れます。過去の予定日は推測で補いません。</p>'}</details>`;
  }

  function renderCarryover(year) {
    const result = state.carryoverCandidatesFor?.(year);
    if (!result) return "";
    const selected = carryoverSelection.get(Number(year)) || new Set();
    return `<details class="annual-year-review" data-annual-carryover ${carryoverOpen ? "open" : ""}><summary>${result.targetYear || "翌年"}年産への引き継ぎ</summary><p>必要な設定・計画・メモだけを選びます。作業・生育・水管理・収量の実績はコピーしません。</p>${result.items.map(item => `<label class="annual-carryover-option"><input type="checkbox" data-carryover-choice="${U.attr(item.key)}" data-carryover-year="${year}" ${selected.has(item.key) ? "checked" : ""} ${item.alreadyCopied || !item.eligible ? "disabled" : ""}><span><b>${U.escapeHTML(item.label)}</b><small>${U.escapeHTML(item.detail || "")}${item.alreadyCopied ? " / 引き継ぎ済み" : !item.eligible ? " / 参照先の設定を確認してください" : ""}</small></span></label>`).join("") || '<p>引き継げる設定・計画・メモはまだありません。</p>'}<button type="button" class="primary" data-carryover-save="${year}" ${selected.size ? "" : "disabled"}>選んだ内容を翌年へ保存</button>${carryoverMessage ? `<p role="status">${U.escapeHTML(carryoverMessage)}</p>` : ""}</details>`;
  }

  function renderSettingExperiments(field, year) {
    const result = state.settingExperimentFor?.(year);
    if (!result) return "";
    const items = result.items.filter(item => !field || item.fieldIds.includes(field.fieldId));
    const renderItem = item => {
      const definitions = item.kind === "tractor" ? RiceOS.schema.TRACTOR_SETTING_FIELDS : RiceOS.schema.TRANSPLANTER_SETTING_FIELDS;
      const settings = (definitions || []).filter(setting => item.settings[setting.key] !== "" && item.settings[setting.key] != null);
      return `<article><h5>${U.escapeHTML(item.label)}</h5>
        <p>${U.escapeHTML(item.intent || "設定の狙いは未記録")}</p>
        <p>対象：${U.escapeHTML(item.fieldIds.map(id => state.field(id)?.name || "保存済み圃場").join("・"))} / ${item.works.length}件の作業実績</p>
        <details><summary>使用時の設定値</summary><dl class="annual-settlement-values">${settings.map(setting => `<div><dt>${U.escapeHTML(setting.label)}</dt><dd>${U.escapeHTML(item.settings[setting.key])}${U.escapeHTML(setting.unit || "")}</dd></div>`).join("")}</dl></details>
        ${item.kind === "transplanter" ? `<p>苗箱実使用数：${item.seedlingBoxesActual == null ? "未記録（目安箱数では補いません）" : `${U.escapeHTML(item.seedlingBoxesActual)}箱`}</p>` : ""}
        ${item.works.map(work => `<button type="button" class="annual-year-review-link" data-year-review-work="${U.attr(work.workId)}"><b>${U.escapeHTML(work.date)} ${U.escapeHTML(work.workName)}</b><span>${U.escapeHTML(work.memo || "感想・メモ未記録")}</span><i aria-hidden="true">›</i></button>`).join("")}
        ${item.harvestWorks.map(work => `<button type="button" class="secondary" data-year-review-work="${U.attr(work.workId)}">収穫実績 ${U.escapeHTML(work.date)} ›</button>`).join("") || '<p>関連する収穫実績はまだありません。</p>'}
        ${(item.millingRecords || []).map(record => `<button type="button" class="annual-year-review-link" data-year-review-milling="${U.attr(record.millingId)}"><b>籾摺り収量 ${record.totalKg == null ? "未集計" : `${U.escapeHTML(record.totalKg)}kg`}</b><span>${U.escapeHTML(record.date)}${record.shared ? " / 複数圃場合算・圃場別に配分していません" : ""}</span><i aria-hidden="true">›</i></button>`).join("")}
      </article>`;
    };
    return `<details class="annual-year-review" data-setting-experiments><summary>設定変更の検証 ${items.length}件</summary><p>作業時に保存した設定と記録をつなぎます。収量差を設定だけの効果とは判断しません。</p>${items.map(renderItem).join("") || '<p>設定を使用した作業実績が残ると、ここで振り返れます。</p>'}</details>`;
  }

  function renderYearClosureBackups(year) {
    try {
      const rows = RiceOS.storage.yearClosureBackupInfo?.(year) || [];
      return `<details class="annual-year-backups"><summary>締め前の全データバックアップ ${rows.length}件</summary><p>この端末内の保存です。端末故障に備えてJSON保存もできます。復元すると、この年度だけでなく全年度のデータが保存時点へ戻ります。</p>${rows.map(row => `<div><b>${U.escapeHTML(row.capturedAt)}</b><span>${Math.ceil(row.bytes / 1024)}KB</span><div class="ts-actions"><button type="button" class="secondary" data-year-backup-export="${U.attr(row.backupId)}">復元用JSON保存</button><button type="button" class="secondary" data-year-backup-restore="${U.attr(row.backupId)}" data-year-backup-year="${year}">この時点へ復元</button></div></div>`).join("")}</details>`;
    } catch (error) { return '<p class="annual-settlement-warning">年度締め前のバックアップを読み取れません。元の保存内容は変更していません。</p>'; }
  }

function closureMetric(label, value, unit = "") {
    return `<div class="closing-line${value === "未集計" ? " missing" : ""}"><span>${label}</span><b>${value}${unit ? `<small> ${unit}</small>` : ""}</b></div>`;
  }

  function closureNumber(value) {
    return Number.isFinite(value) ? value.toLocaleString("ja-JP", { maximumFractionDigits:2 }) : "未集計";
  }

  function closureYield(area, kg, target = 10, receipt = false) {
    if (!Number.isFinite(kg) || !Number.isFinite(area) || area <= 0 || !Number.isFinite(target) || target <= 0) {
      return closureMetric("10aあたり", "未集計");
    }
    const rate = kg / 60 * 10 / area;
    const percent = Math.round(rate / target * 1000) / 10;
    return `${closureMetric("10aあたり",closureNumber(rate),"俵")}
      <div class="closing-goal">目標 ${closureNumber(target)}俵${receipt ? "" : `　達成率 ${closureNumber(percent)}%`}
        <div><progress max="100" value="${Math.min(percent,100)}" aria-label="${closureNumber(target)}俵に対する達成率" aria-valuetext="${closureNumber(percent)}%"></progress><b aria-hidden="true">${closureNumber(percent)}%</b></div>
      </div>`;
  }

  function closureQuantity(year, q) {
    const bales = kg => Number.isFinite(kg) ? closureNumber(kg / 60) : "未集計";
    const groups = { shipment:0, gift:0, household:0 };
    if (Number.isFinite(q.dispatchedKg)) {
      for (const row of state.shipments()) {
        if (row.season !== year || row.riceType !== "brown" || row.inventoryRiceTypeUnverified) continue;
        const key = row.kind === "sale" ? "shipment" : row.kind;
        if (Object.hasOwn(groups,key)) groups[key] += state.inventoryPackageTotals(row.packages)?.kg || 0;
      }
    }
    return `<div class="closing-total${q.receivedKg != null && bales(q.receivedKg).length > 3 ? " wide" : ""}"><h3>今年の収穫</h3>
      ${q.receivedKg == null ? "<b>未集計</b>" : `<strong>${bales(q.receivedKg)}<small> 俵</small></strong><span>${closureNumber(q.receivedKg)} kg</span>`}</div>
      ${closureYield(state.closingReviewFor(year).areaA,q.receivedKg)}
      <h4>数量の内訳 <small>玄米</small></h4>
      ${q.dispatchedKg == null ? closureMetric("出荷・配布・自家用","未集計") :
        closureMetric("出荷・販売",bales(groups.shipment),"俵") + closureMetric("おすそ分け",bales(groups.gift),"俵") + closureMetric("自家用",bales(groups.household),"俵")}
      ${closureMetric("残り",bales(q.remainingKg),q.remainingKg == null ? "" : "俵")}
      <button type="button" class="annual-reflection-link" data-close-open-shipments>出荷・配布の記録を確認　›</button>`;
  }

  function closureSummary(current, step) {
    const { quantity:q, sales, costs, differenceYen } = current;
    const money = (label,value) => closureMetric(label,closureNumber(value),Number.isFinite(value) ? "円" : "");
    const finance = money("販売金額",sales.pricedCount ? sales.amountYen : null)
      + money("出荷対応費",costs.recordedCount > costs.unpricedCount ? costs.amountYen : null);
    if (step === 0) return closureQuantity(current.year,q);
    if (step === 1) return `<div class="closing-total wide"><h3>売上・費用</h3><span>販売金額</span>
      ${sales.pricedCount && Number.isFinite(sales.amountYen) ? `<strong class="closing-yen">${closureNumber(sales.amountYen)}<small> 円</small></strong>` : "<b>単価付き記録なし</b>"}</div>
      ${money("出荷対応費",costs.recordedCount > costs.unpricedCount ? costs.amountYen : null)}
      ${money("登録分の差額",differenceYen)}
      <h4>記録の内訳</h4>${closureMetric("単価付きの販売",sales.pricedCount,"件")}${closureMetric("費用を記録した対応",costs.recordedCount-costs.unpricedCount,"件")}`;
    return `<h3>最終確認</h3><div class="closing-checks">
      ${closureMetric("収穫量",q.receivedKg == null ? "未集計" : closureNumber(q.receivedKg / 60),q.receivedKg == null ? "" : "俵")}${finance}</div>`;
  }

  function renderCropYearSettlement(info, scope, step, saved = false) {
    if (!state.cropYearSettlementFor) return "";
    const current = saved ? info.settlementSnapshot : state.cropYearSettlementFor(info.year);
    if (!current) return "";
    const num = (value, suffix) => value === null || value === undefined || !Number.isFinite(Number(value))
      ? "未集計" : `${Number(value).toLocaleString("ja-JP", { maximumFractionDigits: 2 })}${suffix}`;
    const summary = (value) => {
      const q = value.quantity || {}, sales = value.sales || {}, costs = value.costs || {};
      return `<dl class="annual-settlement-values">
        ${scope !== "finance" ? `<div><dt>籾摺り収量</dt><dd>${num(q.receivedKg, "kg")}</dd></div>
        <div><dt>玄米の出荷・配布・自家用</dt><dd>${num(q.dispatchedKg, "kg")}</dd></div>
        <div><dt>玄米残量（記録分）</dt><dd>${num(q.remainingKg, "kg")}</dd></div>` : ""}
        ${scope !== "quantity" ? `<div><dt>売上（単価記録分）</dt><dd>${sales.pricedCount ? num(sales.amountYen, "円") : "単価付き記録なし"}</dd></div>
        <div><dt>対応費用（記録分）</dt><dd>${costs.recordedCount > costs.unpricedCount ? num(costs.amountYen, "円") : "費用記録なし"}</dd></div>
        <div><dt>売上 − 対応費用</dt><dd>${num(value.differenceYen, "円")}</dd></div>` : ""}
      </dl>`;
    };
    return `<section class="annual-settlement" data-annual-settlement>
      ${step == null ? `${saved ? "" : "<h4>数量・収支の確認</h4>"}${summary(current)}` : closureSummary(current,step)}
      ${step === 0 || step === 3 ? `<details class="closing-details"><summary>${step === 0 ? "kgで確認" : "数量・収支の詳細"}</summary>${summary(current)}` : ""}
      ${scope !== "quantity" ? '<p>生産原価全体ではなく、登録分の差額です。利益・入金済み額を示すものではありません。</p>' : ""}
      ${scope !== "quantity" ? `<p>費用の集計対象は出荷対応費のみです。資材購入費・整備費は含みません。</p>` : ""}
      ${step === 0 ? "<p>残量があっても締められます。</p>" : ""}
      ${step === 0 || step === 3 ? "</details>" : ""}
      ${(current.sales?.unpricedCount || current.sales?.unquantifiedCount || current.costs?.unpricedCount) ? `<p class="annual-settlement-warning">未計算：売上 ${(current.sales?.unpricedCount || 0) + (current.sales?.unquantifiedCount || 0)}件 / 対応費用 ${current.costs?.unpricedCount || 0}件</p>` : ""}
      ${(current.quantity?.whiteShipmentCount || current.quantity?.unquantifiedCount || current.quantity?.unclassifiedCount) ? '<p class="annual-settlement-warning">白米出荷・数量不足・品種未設定の記録は、玄米残量に未反映のものがあります。</p>' : ""}
      ${saved ? "" : info.settlementChanged ? '<p class="annual-settlement-warning" data-settlement-changed>締め後に変更あり。現在の集計を確認して再締めできます。</p>' : ""}
      ${saved ? "" : info.settlementSnapshot ? `<details data-saved-settlement><summary>締め時点の集計</summary>${summary(info.settlementSnapshot)}${info.settlementSnapshot.note ? `<p class="annual-close-note">${U.escapeHTML(info.settlementSnapshot.note)}</p>` : ""}</details>` : info.closed && step == null ? '<p>この年度の旧締めには集計保存がありません。</p>' : ""}
    </section>`;
  }

  function renderClosureWizard(info) {
    if (!closureDraft || closureDraft.year !== info.year) return "";
    const draft = closureDraft, labels = ["数量", "売上・費用", "引き継ぎ", "最終確認"];
    const nextYear = draft.year + 1;
    return `<section class="annual-close-wizard" data-close-wizard aria-label="年度締めの確認">
      <header><small>振り返り　/　${draft.year}年産</small><h2>年度の締め</h2></header>
      <ol class="annual-close-progress">${labels.map((label, index) => `<li class="${index < draft.step ? "done" : index === draft.step ? "active" : "pending"}" ${index === draft.step ? 'aria-current="step"' : ""}><span class="annual-close-progress-circle" aria-hidden="true">${index < draft.step ? "&#10003;" : index + 1}</span><span>${label}</span></li>`).join("")}</ol>
      ${draft.step < 2 ? renderCropYearSettlement({ ...info, settlementSnapshot: null }, draft.step === 0 ? "quantity" : "finance",draft.step) : ""}
      ${draft.step === 0 ? renderAnnualReadiness(draft.year) : ""}
      ${draft.step === 1 ? '<p>単価・費用が未登録の分は未計算です。ここでの確認は、入金や全費用の確認を意味しません。</p>' : ""}
      ${draft.step === 2 ? `${renderReflectionCounts(draft.year)}<label>年度全体のひとこと（任意）<textarea data-close-note rows="4">${U.escapeHTML(draft.note)}</textarea></label><p>圃場・品種の元メモは変更しません。</p><button type="button" class="secondary" data-close-open-compare>前年と作業時期を見比べる</button>` : ""}
      ${draft.step === 3 ? `${renderCropYearSettlement({ ...info, settlementSnapshot: null },null,3)}${renderClosingMemo(draft.note,state.closingReviewFor(draft.year))}<label><input type="checkbox" data-close-switch ${draft.switchToNext ? "checked" : ""} ${nextYear > 2200 ? "disabled" : ""}>新規作業を${nextYear}年度に切り替える</label><label><input type="checkbox" data-close-confirm ${draft.confirmed ? "checked" : ""}>表示内容を確認しました</label><p>保存済みの実施日・設定・履歴は変更しません。</p>` : ""}
      ${draft.error ? `<p role="alert" class="annual-settlement-warning">${U.escapeHTML(draft.error)}</p>` : ""}
      ${!info.closed && !info.counts.shipments ? '<p class="annual-settlement-warning">初めて年度を締めるには、出荷・販売・配布の記録が1件以上必要です。途中の確認は進められます。</p>' : ""}
      <div class="annual-close-actions"><button type="button" class="secondary" data-close-cancel>中止</button>${draft.step > 0 ? '<button type="button" class="secondary" data-close-prev>戻る</button>' : ""}${draft.step < 3 ? '<button type="button" class="primary" data-close-next>確認して次へ ›</button>' : `<button type="button" class="primary" data-close-save ${!draft.confirmed || !info.closed && !info.counts.shipments ? "disabled" : ""}>保存して締める</button>`}</div>
    </section>`;
  }

  function renderClosingMemo(text, review) {
    const esc = U.escapeHTML;
    const notes = Array.isArray(review?.handovers) ? review.handovers : [];
    const note = item => `<p>${esc(item.name)}：${esc(item.text)}</p>`;
    return `<div class="closing-memo"><h4>今年のひとこと</h4><p>${esc(text || "未記録")}</p>
      <h4>来年への引き継ぎ</h4>${notes.length ? note(notes[0]) : `<p>${review ? "圃場の引き継ぎは未記録" : "締め時の記録なし"}</p>`}
      ${notes.length > 1 ? `<details><summary>ほか${notes.length-1}圃場</summary>${notes.slice(1).map(note).join("")}</details>` : ""}
    </div>`;
  }

  function renderClosureReceipt(info, date, history) {
    const esc = U.escapeHTML;
    const saved = info.settlementSnapshot;
    const kg = saved?.quantity?.receivedKg;
    const sales = saved?.sales;
    const review = saved?.review;

    const bales = Number.isFinite(kg) ? closureNumber(kg / 60) : "";

    return `<div class="annual-v2-top"><section class="annual-close-entry">
      <section class="annual-close-wizard closing-receipt" data-close-receipt>
        <header><small>振り返り　/　年度の締め</small>
          <h2>${info.year}年産の記録を<br>締めました</h2>
          ${date ? `<span data-crop-year-closed-date>締め日 ${esc(date.text)}</span>` : ""}
        </header>
        ${!saved || info.settlementChanged ? `<div class="receipt-warning">
          <p data-settlement-changed>${saved ? "締め後に変更があります。<br>表示は締め時点の記録です。" : "この年度は締め時の集計が保存されていません。"}</p>
          <button type="button" data-crop-year-close="${info.year}" data-crop-year-refresh>現在の集計で再締め</button></div>` : ""}
        ${saved ? `<div class="closing-total${bales.length > 3 ? " wide" : ""}"><h3>今年の収穫</h3>
          ${bales ? `<strong>${bales}<small> 俵</small></strong><span>${closureNumber(kg)} kg</span>` : "<b>未集計</b>"}</div>
          ${review ? closureYield(review.areaA,kg,review.target,true) : closureMetric("10aあたり","締め時の面積なし")}
          ${closureMetric(sales?.unpricedCount || sales?.unquantifiedCount ? "販売金額（登録分）" : "年間販売金額",
            sales?.pricedCount && Number.isFinite(sales.amountYen) ? closureNumber(sales.amountYen) : "未集計",
            sales?.pricedCount && Number.isFinite(sales.amountYen) ? "円" : "")}
          <details data-saved-settlement><summary>数量・収支の内訳</summary>${renderCropYearSettlement(info,null,null,true)}</details>
          ${renderClosingMemo(saved.note,review)}` : ""}
        ${history}
        <div class="receipt-actions">
          <button type="button" class="primary" data-receipt-back>振り返りに戻る</button>
          <button type="button" data-crop-year-reopen="${info.year}">締めを解除</button>
        </div>
      </section></section></div>`;
  }

  function renderCropYearClosure(receipt = false) {
    const year = Number(reviewYearValue());
    const info = state.cropYearClosureFor(year);
    if (!info) return "";
    const dated = (value) => {
      if (typeof value !== "string") return null;
      const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/);
      if (!match) return null;
      const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
      const day = new Date(0);
      day.setUTCFullYear(y, m - 1, d);
      if (day.getUTCFullYear() !== y || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d
        || match[4] !== undefined && (Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6]) > 59)) return null;
      const time = Date.parse(value);
      if (!Number.isFinite(time)) return null;
      const text = match[4] === undefined ? `${y}/${m}/${d}`
        : new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric" }).format(new Date(time));
      return { time, text };
    };
    const closedDate = dated(info.closedAt);
    const history = (Array.isArray(info.history) ? info.history : []).flatMap((row, index) => {
      if (!row || !["closed", "reopened"].includes(row.action)) return [];
      const date = dated(row.at);
      return date ? [{ ...date, index, label: row.action === "closed" ? "締め" : "解除" }] : [];
    }).sort((a, b) => b.time - a.time || b.index - a.index);
    const log = history.length ? `<details data-crop-year-closure-history><summary>年度締めの履歴</summary>${history.map(row => `<p data-crop-year-history-entry>${U.escapeHTML(row.text)} · ${row.label}</p>`).join("")}</details>` : "";
    if (receipt && info.closed) return renderClosureReceipt(info, closedDate, log);
    return `<section class="annual-close-entry"><button type="button" class="primary annual-close-start" data-close-start="${year}"><b>${year}年度${info.closed ? "の締めを見る" : "を締める・清算する"}</b><span>数量・売上・振り返りを順に確認 ›</span></button>
      <details data-crop-year-closure ${closureOpen ? "open" : ""}>
      <summary>年度の締め・次年度</summary>
      <div class="annual-closure-body">
        <label>対象年度（年産）<input type="number" min="1900" max="2200" value="${year}" data-crop-year-closure-year></label>
        <strong>${year}年度 · ${info.closed ? "一区切り済み" : "未締め"}</strong>
        ${closedDate ? `<small data-crop-year-closed-date>締め日 ${U.escapeHTML(closedDate.text)}</small>` : ""}
        ${log}
        <p>出荷・販売・配布 ${info.counts.shipments}件 / 収穫作業 ${info.counts.harvestWorks}件</p>
        ${typeof renderCropYearSettlement === "function" ? renderCropYearSettlement(info) : ""}
        ${typeof renderYearClosureBackups === "function" ? renderYearClosureBackups(year) : ""}
        ${typeof renderCarryover === "function" ? renderCarryover(year) : ""}
        <p>締めた後も、この年度の記録は追加・編集できます。</p>
        ${info.closed ? `${info.settlementChanged || !info.settlementSnapshot ? `<button type="button" data-crop-year-close="${year}" data-crop-year-refresh>現在の集計で再締め</button>` : ""}<button type="button" data-crop-year-reopen="${year}">締めを解除</button>` : `
        ${info.counts.shipments ? "" : '<p>出荷・販売・配布記録がある年度から締められます。</p><button type="button" data-crop-year-shipment>出荷を記録</button>'}`}
        <form data-crop-year-active-form><label>新規作業の対象年度<input name="year" type="number" min="1900" max="2200" required value="${info.activeCropYear}"></label><button type="submit">入力年度を変更</button></form>
        <p>実施日は変更しません。追加出荷は、前年産も選べます。</p>
      </div>
    </details></section>`;
  }

  function renderAnnualTabHeader(view) {
    const year = yearValue();
    const [title, image] = {
      fields: ["圃場の一年", "annual-story/field-year-scenes.webp"],
      work: ["使用資材", "material-review/materials-paddy-watercolor.png"],
      compare: ["年の比較", "annual-story/year-comparison-watercolor.png"]
    }[view];
    const label = year === "all" ? "全年度" : `${U.escapeHTML(year)}年産`;
    return `<header class="annual-tab-art-head annual-fields-art-head${view === "work" ? " annual-work-heading" : ""}" data-annual-art="${view}">
      <span class="annual-fields-landscape" aria-hidden="true"><img src="assets/images/${image}" alt=""></span>
      <div><h2>振り返り</h2><h3>${title}</h3>
        ${closureDraft ? `<span class="annual-tab-year">${label}</span>` : `<label class="annual-tab-year">${label}${fieldPickerIcons.down}</label>`}
      </div>
    </header>`;
  }

  function renderTop(rows) {
    if (topView === "receipt") return renderCropYearClosure(true);
    if (topView === "reflection") return renderReflection();
    if (topView === "ideas") return renderNextSeasonIdeas();
    if (closureDraft) {
      if (topView === "compare") return `<div class="annual-v2-top annual-close-comparison"><div class="annual-hub-panel">${renderHubCompare()}</div></div>`;
      return `<div class="annual-v2-top"><section class="annual-close-entry">${renderClosureWizard(state.cropYearClosureFor(closureDraft.year))}</section></div>`;
    }
    const fields = topView === "fields" ? filteredFields() : [];
    return `
      <div class="annual-v2-top">
        <div class="annual-hub-panel" data-annual-hub-panel="${topView}">
        ${renderAnnualTabHeader(topView)}
        <div class="annual-hub-nav" role="group" aria-label="振り返りの表示">
          ${[["fields", "圃場の一年"], ["work", "使用資材"], ["compare", "年の比較"]].map(([value, label]) => `<button type="button" data-annual-hub-view="${value}" class="${topView === value ? "active" : ""}" aria-pressed="${topView === value}">${label}</button>`).join("")}
        </div>
        ${topView === "fields" ? `
        <section class="annual-field-picker">
          <div class="annual-filter-row annual-picker-controls">
            <label class="annual-search-label" aria-label="圃場検索">
              ${fieldPickerIcons.search}
              <input id="annualSearch" placeholder="圃場名・品種で検索" value="${U.attr(annualSearchValue)}">
            </label>
            <label class="annual-sort-button" aria-label="並び替え">
              <select id="annualSort"></select>
              <span>${fieldPickerIcons.sort}並び替え${fieldPickerIcons.down}</span>
            </label>
          </div>
          <div class="annual-field-pick-grid" data-annual-field-results>
            ${fields.length ? fields.map(renderFieldPickerCard).join("") : '<div class="empty">条件に合う圃場がありません。</div>'}
          </div>
        </section>
        ${renderOffFieldArchive(rows)}
        ` : ""}
        ${topView === "work" ? `
        ${renderUsedMaterials()}
        ` : ""}
        ${topView === "compare" ? renderHubCompare() : ""}
        </div>
        <div class="annual-review-footer">
        <button type="button" class="annual-note-entry" data-annual-reflection-open>振り返り・来年への引継ぎ <span aria-hidden="true">›</span></button>
        ${renderAnnualReadiness(Number(reviewYearValue()))}
        ${renderWorkTimingReviews(null, Number(yearValue() === "all" ? new Date().getFullYear() : yearValue()))}
        ${renderSettingExperiments(null, Number(yearValue() === "all" ? new Date().getFullYear() : yearValue()))}
        ${renderCropYearClosure()}
        </div>
        <button type="button" class="annual-shipment-entry annual-harvest-entry" data-annual-harvest-ledger><img src="assets/images/light-icons/rice-sack.png" alt=""><span><b>収穫・出荷</b><small>収量・販売額・お米の行き先を振り返る</small></span><span aria-hidden="true">›</span></button>
      </div>
    `;
  }

  function renderReflectionCounts(year) {
    const sources = reflectionSources(year);
    const groups = [
      ["field", "圃場の引継ぎ", new Set(sources.notes.filter(row => row.kind === "carryover" && row.text?.trim()).map(row => row.fieldId)).size, "圃場"],
      ["variety", "品種別の方針", new Set(sources.plans.map(row => row.varietyId)).size, "品種"],
      ["all", "全体の来年メモ", sources.ideas.length, "件"]
    ];
    return `<section class="annual-close-memos"><h3>来年への引継ぎを確認</h3>
      ${groups.map(([mode,label,count,unit]) => `<button type="button" class="annual-reflection-link" data-annual-reflection-open="${mode}"><span>${label}</span><b>${count}${unit}</b><span aria-hidden="true">›</span></button>`).join("")}
      <p>未記録の項目があっても締められます。全体メモは全年度共通です。</p></section>`;
  }

  function reflectionSources(year) {
    const fields = state.data().fields || [];
    return {
      fields,
      notes: fields.flatMap(field => (state.seasonNotesForField?.(field.fieldId, year, { includeCarryover: true }) || []).map(note => ({ ...note, fieldId: field.fieldId }))),
      works: (state.data().fieldWorks || []).filter(row => state.cropYearForRecord(row) === Number(year) && (row.harvestReview || row.fieldIds?.some(id => row.harvestTimingByField?.[id])) && isArchivedActualWork(row) && /稲刈り|収穫/.test(String(row.workName || "")) && !/落水/.test(String(row.workName || ""))),
      plans: (state.data().harvestYearReviews || []).filter(row => Number(row.season) === Number(year) && Object.values(row.plans || {}).some(text => String(text || "").trim())),
      ideas: state.nextSeasonIdeas?.() || []
    };
  }

  function renderReflection() {
    const year = reflectionFromClosure && closureDraft ? closureDraft.year : reviewYearValue(), sources = reflectionSources(year);
    const esc = U.escapeHTML;
    const options = reflectionMode === "field" ? sources.fields.map(field => [field.fieldId, field.name]) : state.varieties().map(row => [row.varietyId, row.name]);
    const withRecords = reflectionMode === "field"
      ? sources.notes.find(row => row.kind === "carryover")?.fieldId || sources.notes[0]?.fieldId || sources.works[0]?.fieldIds?.[0]
      : sources.plans[0]?.varietyId;
    const scope = [reflectionScope, withRecords, options[0]?.[0]].find(value => value && options.some(([id]) => id === value)) || "";
    if (reflectionMode !== "all") reflectionSelections[reflectionMode] = reflectionScope = scope;

    const section = (title, source, content, link = "", type = "") => `<section class="annual-reflection-section" data-reflection-part="${type}" aria-label="${source}">
      <h3>${title}</h3>
      ${content || '<p class="annual-reflection-memo muted">未記録</p>'}${link}</section>`;
    const memo = (text, prefix = "") => {
      const phrases = String(text || "").split(/(?<=[。、])/u).map(part =>
        part.length <= 18 && !part.includes("\n") ? `<span>${esc(part)}</span>` : esc(part));
      return `<p class="annual-reflection-memo">${prefix ? `<small>${esc(prefix)}</small>` : ""}${phrases.join("")}</p>`;
    };
    const datedMemo = (date, text, badge = "") => {
      const parts = timelineDateParts(date, String(date).slice(0, 4) !== String(year));
      return `<div class="reflection-date"><time>${esc(parts.day || "日付未記録")} <small>${esc(parts.weekday)}</small></time>${badge ? `<b>${esc(badge)}</b>` : ""}</div>${text ? memo(text) : ""}`;
    };
    const fieldLink = (target, label) => scope ? `<button type="button" class="annual-reflection-link" data-annual-hub-open-field="${U.attr(scope)}" data-note-section="${target}">${label} ›</button>` : "";
    let contents;
    if (reflectionMode === "field") {
      const notes = sources.notes.filter(note => note.fieldId === scope);
      const observations = notes.filter(note => note.kind !== "carryover");
      const carry = notes.find(note => note.kind === "carryover");
      const harvests = sources.works.filter(work => work.fieldIds?.includes(scope) && (work.harvestReview || work.harvestTimingByField?.[scope])).map(work => {
        const model = RiceOS.harvestReview?.describe(work, scope);
        const badge = model?.assessment.recorded ? model.assessment.label : "";
        const reason = model?.timing.memo || model?.timing.delayReasonLabel || work.memo;
        const observation = work.harvestReview?.weedNote || work.harvestReview?.surface;
        const shared = !model?.timing.memo && !model?.timing.delayReasonLabel && work.fieldIds.length > 1;
        const text = reason || observation || "";
        return datedMemo(work.date, text ? (shared ? "対象圃場共通：" : "") + text : "", badge)
          + `<button type="button" class="annual-reflection-link" data-annual-hub-open-field="${U.attr(scope)}" data-reflection-harvest="${U.attr(work.workId)}">稲刈りの詳細を見る ›</button>`;
      });
      contents = section("今年の気づき", "圃場の記録", observations.map(row => datedMemo(row.date, row.text || row.memo || row.note)).join(""),
          fieldLink("notes", observations.length ? "気づきを見る・編集" : "気づきを記録"), "notes")
        + section("刈取り時の判断", "稲刈り実績", harvests.join(""), "", "harvest")
        + section("来年への引き継ぎ", "圃場メモ", carry ? memo(carry.text || carry.memo || carry.note) : "",
          fieldLink("carry", carry ? "引き継ぎを編集" : "引き継ぎを記録"), "carry");
    } else if (reflectionMode === "variety") {
      const plans = sources.plans.filter(row => row.varietyId === scope);
      const labels = { continue: "続ける", change: "変える", undecided: "保留・未決定" };
      contents = section("品種別の方針", "年産別の収穫成績",
        plans.flatMap(row => Object.entries(row.plans || {}).filter(([,text]) => text).map(([key,text]) => memo(text, labels[key] || key))).join(""),
        '<button type="button" class="annual-reflection-link" data-annual-harvest-performance>元の収穫成績を見る ›</button>');
    } else {
      contents = section("全体の来年メモ", "全年度共通", sources.ideas.map(row =>
        memo(row.text, [row.done ? "完了" : "未完了", row.sourceSeason && `${row.sourceSeason}年産`, state.variety(row.varietyId)?.name].filter(Boolean).join(" / "))).join(""),
        '<button type="button" class="annual-reflection-link" data-annual-reflection-ideas>全体メモを開く・追加 ›</button>');
    }
    const modes = [["field","圃場別"],["variety","品種別"],["all","全体"]];
    const scopeName = options.find(([id]) => id === scope)?.[1];
    const scopeLabel = reflectionMode === "field" ? "圃場" : "品種";
    return `<div class="annual-reflection-hub reflection-journal">
      <header class="annual-reflection-head">
        <small>振り返り　/　引き継ぎ</small>
        <h2>${String(year) === U.today().slice(0,4) ? "今年の振り返り" : "年の振り返り"}</h2>
        <div class="annual-reflection-scope">
          ${reflectionMode === "all" ? "<span>全年度共通</span>" : `<label><span>${esc(scopeName || scopeLabel + "未登録")}</span>${options.length ? fieldPickerIcons.down : ""}
            <select data-annual-reflection-scope aria-label="${scopeLabel}を切り替え" ${options.length ? "" : "disabled"}>${options.map(([id,label]) => `<option value="${U.attr(id)}" ${id === scope ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>`}
          <b>${esc(year)}年産</b>
        </div>
      </header>
      <div class="annual-reflection-tabs" role="group" aria-label="振り返りの範囲">${modes.map(([id,label]) => `<button type="button" data-annual-reflection-mode="${id}" aria-pressed="${reflectionMode === id}">${label}</button>`).join("")}</div>
      ${contents}
      <div class="annual-reflection-close">${reflectionFromClosure ? '<button type="button" data-annual-reflection-back>年度の締めに戻る</button>' : `<button type="button" data-close-start="${U.attr(year)}">${state.cropYearClosureFor(year)?.closed ? "年度の締めを見る" : "年度の締めへ進む"} ›</button>`}</div>
    </div>`;
  }

  function renderComparisonYears(year, prior) {
    return `<p class="annual-compare-year-pair"><span><b>${U.escapeHTML(year)}</b> 年産 <i>⇄</i> <span><b>${U.escapeHTML(prior)}</b> 年産</span></span></p>`;
  }

  function renderComparisonCard(field, year, prior) {
    const planting = state.annualWorkTimingComparisonFor(field.fieldId, year).rows.find(row => row.key === "planting");
    const current = compareEntriesForFilter(field, year, "all").length;
    const previous = compareEntriesForFilter(field, prior, "all").length;
    const label = current && previous ? "両年の記録あり" : current ? "前年記録なし"
      : previous ? "対象年の記録なし" : "両年とも記録なし";
    const date = (side, season) => side?.firstDate
      ? `<b>${U.escapeHTML(annualListDate(side.firstDate, [], season))}</b>` : "未記録";
    const dates = `田植え ${date(planting?.current, year)}${previous ? `<small>前年 ${date(planting?.previous, prior)}</small>` : ""}`;
    return renderFieldPickerCard({ field, comparison: { dates, label, hasCurrent: Boolean(current), paired: Boolean(current && previous) } });
  }

  function renderHubCompare() {
    const year = reviewYearValue();
    const prior = String(Number(year) - 1);
    const fields = state.activeFields();
    return `<section class="annual-hub-compare">${closureDraft ? renderAnnualTabHeader("compare") : ""}${renderComparisonYears(year, prior)}
      ${yearValue() === "all" ? `<p class="muted">全年度を選択中のため、比較は${U.escapeHTML(year)}年と前年を表示します。</p>` : ""}
      <div class="annual-field-pick-grid">${fields.length ? fields.map(field => renderComparisonCard(field, year, prior)).join("") : '<div class="empty">比較する圃場がありません。</div>'}</div></section>`;
  }

  function isArchivedActualWork(work) {
    return work.targetScope === "offField" ? Boolean(work.date) && !/(?:予定|確認候補)/.test(String(work.workName || "")) : state.isActualFieldWork(work);
  }

  function renderOffFieldArchive(rows) {
    const visible = rows.filter(row => (row.kind === "fieldWork" && row.raw.targetScope === "offField" && isArchivedActualWork(row.raw))
      || (row.kind === "other" && (row.raw.targetScope === "offField" || !row.fieldIds.length)));
    if (!visible.length) return "";
    return `<details class="annual-used-materials" data-annual-work-list${workArchiveOpen ? " open" : ""}>
      <summary>圃場外の作業 <small>${visible.length}件</small></summary>
      <div class="card-list">${visible.map(renderArchiveEntry).join("")}</div></details>`;
  }

function renderNextSeasonIdeas() {
    const ideas = state.nextSeasonIdeas();
    const open = ideas.filter(item => !item.done).length;
    const tabs = [["open","未完了",open],["done","完了",ideas.length-open],["all","すべて",ideas.length]];
    const visible = ideas.filter(item => ideaFilter === "all" || Boolean(item.done) === (ideaFilter === "done"));
    const draft = nextSeasonIdeaDraft;
    const esc = U.escapeHTML;
    return `<div class="annual-reflection-hub reflection-journal" id="annualHubNotes">
      <header class="annual-reflection-head"><small>振り返り　/　全体メモ</small><h2>来年やりたいこと</h2><div class="annual-reflection-scope">全年度共通</div></header>
      <div class="annual-reflection-tabs" role="group" aria-label="メモの状態">${tabs.map(([key,label,count]) => `<button type="button" data-idea-filter="${key}" aria-pressed="${ideaFilter === key}">${label}　${count}</button>`).join("")}</div>
      <section class="next-season-ideas" aria-label="来年やりたいこと">
        <div class="idea-heading"><h3>${draft ? (draft.ideaId ? "メモを編集" : "メモを追加") : {open:"これからのこと",done:"完了したこと",all:"すべてのメモ"}[ideaFilter]}</h3>
          <button type="button" class="primary" data-next-season-idea-add>${draft ? "キャンセル" : "＋ メモを追加"}</button></div>
        ${draft ? `<form class="next-season-idea-editor" data-next-season-idea-form><textarea required aria-label="メモの内容" name="text" placeholder="例：田植え前に植付爪を点検する。">${esc(draft.text)}</textarea><button type="submit" class="primary">${draft.ideaId ? "変更を保存" : "追加する"}</button></form>` : ""}
        ${visible.map(idea => {
          const id = U.attr(idea.ideaId);
          const source = idea.reviewId && idea.sourceSeason ? `<small><em class="${idea.category === "continue" ? "keep" : ""}">${{continue:"続ける",change:"変える",undecided:"保留・未決定"}[idea.category] || "方針"}</em>${esc(state.variety(idea.varietyId)?.name || "品種未設定")}　<span>${esc(idea.sourceSeason)}年産${idea.targetSeason ? " → "+esc(idea.targetSeason)+"年" : ""}</span></small>` : "";
          return `<article class="idea-row">
            <label><input type="checkbox" data-next-season-idea-toggle="${id}" ${idea.done ? "checked" : ""} ${draft ? "disabled" : ""}><span>${esc(idea.text)}</span></label>
            ${draft ? "" : `<details name="idea-actions"><summary aria-label="メモの操作">⋮</summary><div><button type="button" class="secondary" data-idea-edit="${id}">編集</button><button type="button" class="danger" data-next-season-idea-delete="${id}">削除</button></div></details>`}
            ${source}</article>`;
        }).join("") || (draft ? "" : `<p>${ideaFilter === "done" ? "完了したメモはありません。" : open === 0 && ideas.length ? "すべて完了しました。" : "来年試したいことをメモに残せます。"}</p>`)}
        <button type="button" class="idea-return" data-annual-reflection-back><img src="assets/images/ui-pop/reflection-notebook-watercolor.png" alt=""><span>今年の振り返り<small>圃場別・品種別のメモを見る</small></span>›</button>
      </section></div>`;
  }

  function sourceLine(label, date, sourceText, emptyText) {
    return `
      <div class="annual-kv-row">
        <span>${U.escapeHTML(label)}</span>
        <b>${date ? U.escapeHTML(U.fd(date)) : U.escapeHTML(emptyText || "未登録")}</b>
        <small>${date ? U.escapeHTML(sourceText || "作業記録") : "作業記録を登録してください"}</small>
      </div>
    `;
  }

  function targetLine(label, value) {
    return `
      <div class="annual-kv-row">
        <span>${U.escapeHTML(label)}</span>
        <b>${U.escapeHTML(value || "未設定")}</b>
      </div>
    `;
  }

  function fieldInput(field, key, label, type) {
    return `
      <label>${U.escapeHTML(label)}
        <input type="${U.attr(type || "text")}" data-annual-field-edit="${U.attr(key)}" value="${U.attr(field[key] || "")}">
      </label>
    `;
  }

  function fieldSelect(field, key, label, values) {
    return `
      <label>${U.escapeHTML(label)}
        <select data-annual-field-edit="${U.attr(key)}">${optionTags(values, field[key])}</select>
      </label>
    `;
  }

  function karteSourceRow(label, date, sourceText, emptyText) {
    return `
      <div class="annual-karte-source-row">
        <span>${U.escapeHTML(label)}</span>
        <b>${date ? U.escapeHTML(annualListDate(date)) : U.escapeHTML(emptyText || "未登録")}</b>
        <small>${date ? U.escapeHTML(sourceText || "作業記録から自動取得") : "田植え作業を登録してください"}</small>
      </div>
    `;
  }

  function optionTags(values, selected) {
    return values.map((value) => `<option value="${U.attr(value)}" ${String(value) === String(selected || "") ? "selected" : ""}>${U.escapeHTML(value || "未設定")}</option>`).join("");
  }

  function latestPanicleLogForYear(fieldId, year) {
    const targetYear = year && year !== "all" ? String(year) : "";
    return state.growthSummaryFor
      ? state.growthSummaryFor(fieldId, targetYear || undefined).panicleLog
      : state.growthLogsFor(fieldId, targetYear || undefined)
        .filter((row) => U.number(row.panicleLengthMm, 0) > 0)
        .slice()
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
  }

  function dryCompletionForYear(fieldId, year) {
    if (!state.resolvedWaterPeriodsFor) return "";
    return state.resolvedWaterPeriodsFor(fieldId, { year, includePlanned: true, forDisplay: true })
      .filter((row) => row.kind === "dry")
      .map((row) => row.actualEndDate)
      .filter(Boolean)
      .sort()
      .pop() || "";
  }

  function renderKarteTab(field) {
    const variety = state.variety(field.varietyId);
    const detailYear = reviewYearValue();
    const planting = state.plantingDateForField
      ? state.plantingDateForField(field.fieldId, detailYear)
      : firstDate(fieldYearRows(field.fieldId, detailYear), (row) => row.kind === "fieldWork" && /^田植え$/.test(String(row.title || "")));
    const riceStage = riceStageNumberForField(field);
    const panicleLog = latestPanicleLogForYear(field.fieldId, yearValue());
    const growthSummary = state.growthSummaryFor ? state.growthSummaryFor(field.fieldId, yearValue()) : null;
    const headingDate = growthSummary && growthSummary.headingDate || "";
    const dryCompleted = dryCompletionForYear(field.fieldId, yearValue());
    return `
      <div class="annual-field-detail-grid">
        <section class="annual-field-detail-card annual-karte-card">
          <div class="section-title compact annual-card-title">
            <h3>圃場カルテ</h3>
            <span class="annual-card-rice stage-${U.attr(String(riceStage).padStart(2, "0"))}" aria-hidden="true">${annualPickerRiceImage(riceStage)}</span>
          </div>
          <div class="form-grid dense annual-edit-grid">
            <label>品種<select data-annual-field-edit="varietyId">${state.varieties().map((v) => `<option value="${U.attr(v.varietyId)}" ${v.varietyId === field.varietyId ? "selected" : ""}>${U.escapeHTML(v.name)}</option>`).join("")}</select></label>
            ${fieldInput(field, "areaA", "面積(a)", "number")}
            ${fieldInput(field, "district", "地区")}
            ${karteSourceRow("田植日", planting, "作業記録から自動取得")}
            ${fieldSelect(field, "waterHolding", "水持ち", ["", "良い", "やや良い", "普通", "やや悪い", "悪い"])}
            ${fieldSelect(field, "soilType", "土質", ["", "砂質", "壌土", "粘土質", "中間", "その他"])}
            ${fieldSelect(field, "ditchRequired", "溝切り要否", ["", "必要", "不要", "圃場による"])}
          </div>
          <label class="annual-wide-label">固定メモ
            <textarea data-annual-field-edit="fixedMemo">${U.escapeHTML(field.fixedMemo || "")}</textarea>
          </label>
        </section>
        <section class="annual-field-detail-card annual-target-card">
          <div class="section-title compact">
            <h3>中干し・水管理目標</h3>
          </div>
          <div class="annual-kv-list">
            ${targetLine("目標分げつ数", variety && variety.targetTillers)}
            ${targetLine("目標ひび割れ幅", field.targetCrackCm ? `${field.targetCrackCm}cm` : "")}
            ${targetLine("目標沈み込み", field.targetSinkCm ? `${field.targetSinkCm}cm` : "")}
            ${targetLine("中干し目安日数", field.drainageTargetDays ? `${field.drainageTargetDays}日` : "")}
            ${targetLine("間断灌水目安日数", field.intermittentIntervalDays ? `${field.intermittentIntervalDays}日` : "")}
            ${targetLine("中干し完了日", dryCompleted || "未記録")}
          </div>
          <div class="form-grid dense annual-edit-grid">
            ${fieldInput(field, "targetCrackCm", "ひび割れ幅(cm)")}
            ${fieldInput(field, "targetSinkCm", "沈み込み(cm)")}
            ${fieldInput(field, "drainageTargetDays", "中干し目安日数", "number")}
            ${fieldInput(field, "intermittentIntervalDays", "間断灌水目安日数", "number")}
          </div>
        </section>
        <section class="annual-field-detail-card annual-target-card annual-panicle-card">
          <div class="section-title compact">
            <h3>幼穂・出穂の実測</h3>
          </div>
          <div class="annual-kv-list">
            ${targetLine("最新の幼穂確認", panicleLog ? `${panicleLog.panicleLengthMm}mm（${annualListDate(panicleLog.date)} 実測）` : "未記録")}
            ${targetLine("出穂日", headingDate ? `${annualListDate(headingDate)}（実測）` : "未記録")}
            ${targetLine("記録の扱い", "この画面では実測のみを表示")}
          </div>
        </section>
      </div>
    `;
  }

  function photosForField(fieldId, year) {
    const targetYear = year && year !== "all" ? String(year) : undefined;
    return [
      ...state.growthLogsFor(fieldId, targetYear).map((row) => ({ date: row.date, title: "生育", photoData: row.photoData, photo: row.photo })),
      // Migrated water work is hidden from the work list to avoid duplicate
      // timeline rows, but its photos stay visible in the annual photo record.
      ...state.fieldWorksFor(fieldId, targetYear).filter((row) => !(state.waterEventForWorkName && state.waterEventForWorkName(row.workName))).map((row) => ({ date: row.date, title: row.workName || "作業", photoData: row.photoData, photo: row.photo })),
      ...state.dryPeriodsFor(fieldId, targetYear).map((row) => ({ date: row.date, title: "中干し", photoData: row.photoData, photo: row.photo }))
    ].filter((row) => row.photoData || row.photo).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function calendarDistance(dateA, dateB) {
    const a = String(dateA || "").slice(5);
    const b = String(dateB || "").slice(5);
    if (!a || !b) return Number.MAX_SAFE_INTEGER;
    return Math.abs(new Date(`2000-${a}T00:00:00`).getTime() - new Date(`2000-${b}T00:00:00`).getTime());
  }

  function plantingDateForPhotoComparison(fieldId, year) {
    if (state.plantingDateForField) return state.plantingDateForField(fieldId, year);
    return firstDate(fieldYearRows(fieldId, year), (row) => row.kind === "fieldWork" && /田植/.test(String(row.title || "")));
  }

  function photoComparisonForAnnual(field) {
    const currentYear = reviewYearValue();
    const previousYear = String(Number(currentYear) - 1);
    const current = photosForField(field.fieldId, currentYear).find((photo) => photo.photoData) || null;
    const previousPhotos = photosForField(field.fieldId, previousYear).filter((photo) => photo.photoData);
    if (!current) return { currentYear, previousYear, current: null, previous: null, label: "今年の写真がありません" };
    if (!previousPhotos.length) return { currentYear, previousYear, current, previous: null, label: "前年の写真がありません" };
    const currentPlanting = plantingDateForPhotoComparison(field.fieldId, currentYear);
    const previousPlanting = plantingDateForPhotoComparison(field.fieldId, previousYear);
    if (currentPlanting && previousPlanting) {
      const currentDap = U.daysBetween(currentPlanting, current.date);
      const previous = previousPhotos.slice().sort((a, b) => Math.abs(U.daysBetween(previousPlanting, a.date) - currentDap) - Math.abs(U.daysBetween(previousPlanting, b.date) - currentDap))[0];
      return { currentYear, previousYear, current, previous, label: `田植後 ${currentDap}日 / 前年 ${U.daysBetween(previousPlanting, previous.date)}日で比較` };
    }
    const previous = previousPhotos.slice().sort((a, b) => calendarDistance(a.date, current.date) - calendarDistance(b.date, current.date))[0];
    return { currentYear, previousYear, current, previous, label: "同じ暦日の近傍で比較" };
  }

  function renderAnnualPhotoComparison(field) {
    const comparison = photoComparisonForAnnual(field);
    const card = (year, photo, current) => photo ? `<figure><img src="${U.attr(photo.photoData)}" alt="${U.attr(`${year}年 ${photo.title}`)}"><figcaption><b>${U.escapeHTML(current ? "今年" : "前年")}</b><span>${U.escapeHTML(U.fd(photo.date))} / ${U.escapeHTML(photo.title)}</span></figcaption></figure>` : `<div class="annual-photo-compare-empty"><b>${U.escapeHTML(current ? "今年" : "前年")}</b><span>${U.escapeHTML(current ? "写真未登録" : "前年写真なし")}</span></div>`;
    return `<section class="annual-photo-period-compare"><div class="annual-photo-period-compare-head"><div><span>写真比較</span><b>${U.escapeHTML(comparison.label)}</b></div><small>${U.escapeHTML(comparison.currentYear)}年 / ${U.escapeHTML(comparison.previousYear)}年</small></div><div class="annual-photo-period-compare-grid">${card(comparison.currentYear, comparison.current, true)}${card(comparison.previousYear, comparison.previous, false)}</div></section>`;
  }

  function dryByDate(fieldId, year) {
    const map = new Map();
    const targetYear = year && year !== "all" ? String(year) : undefined;
    const periods = state.resolvedWaterPeriodsFor
      ? state.resolvedWaterPeriodsFor(fieldId, { year: targetYear, includePlanned: true, forDisplay: true }).filter((row) => row.kind === "dry")
      : [];
    periods.forEach((period) => {
      [period.startDate, period.actualEndDate].filter(Boolean).forEach((date) => {
        if (!map.has(date)) map.set(date, []);
        map.get(date).push({ ...(period.raw || {}), date, startDate: period.startDate, actualEndDate: period.actualEndDate });
      });
    });
    return map;
  }

  function renderGrowthTab(field) {
    const selectedYear = yearValue();
    const targetYear = selectedYear === "all" ? undefined : String(selectedYear);
    const dryMap = dryByDate(field.fieldId, targetYear);
    const growthRows = state.growthLogsFor(field.fieldId, targetYear);
    const dates = unique([
      ...growthRows.map((row) => row.date),
      ...Array.from(dryMap.keys())
    ]).sort((a, b) => String(b).localeCompare(String(a)));
    if (!dates.length) return '<div class="empty">生育記録はまだありません。</div>';
    return `
      <div class="annual-growth-list">
        ${dates.map((date) => {
          const sameDayGrowth = growthRows.filter((row) => row.date === date);
          // 幼穂・出穂を別々に登録しても、同日の生育カードで見落とさない。
          const growth = sameDayGrowth.reduce((merged, row) => ({
            ...merged,
            leafCount: row.leafCount || merged.leafCount,
            tillerCount: row.tillerCount || merged.tillerCount,
            plantHeightCm: row.plantHeightCm || merged.plantHeightCm,
            leafColor: row.leafColor && row.leafColor !== "-" ? row.leafColor : merged.leafColor,
            panicleLengthMm: row.panicleLengthMm || merged.panicleLengthMm,
            headingObserved: Boolean(merged.headingObserved || row.headingObserved),
            photoData: row.photoData || merged.photoData
          }), {
            leafCount: "",
            tillerCount: "",
            plantHeightCm: "",
            leafColor: "",
            panicleLengthMm: "",
            headingObserved: false,
            photoData: ""
          });
          const dry = (dryMap.get(date) || [])[0] || null;
          const photo = growth.photoData || dry && dry.photoData || "";
          return `
            <article class="annual-growth-row">
              <div>
                <b>${U.escapeHTML(annualListDate(date))}</b>
                <span>田植後 ${U.escapeHTML(String(U.daysAfterPlanting(field, date) || "-"))}日</span>
              </div>
              <dl>
                <div><dt>分げつ</dt><dd>${U.escapeHTML(growth.tillerCount || "-")}</dd></div>
                <div><dt>葉色</dt><dd>${U.escapeHTML(growth.leafColor || "-")}</dd></div>
                <div><dt>草丈</dt><dd>${U.escapeHTML(growth.plantHeightCm ? `${growth.plantHeightCm}cm` : "-")}</dd></div>
                <div><dt>幼穂</dt><dd>${U.escapeHTML(growth.panicleLengthMm ? `${growth.panicleLengthMm}mm` : "-")}</dd></div>
                <div><dt>出穂</dt><dd>${U.escapeHTML(growth.headingObserved ? "確認" : "-")}</dd></div>
                <div><dt>ひび</dt><dd>${U.escapeHTML(dry && dry.crackCm ? `${dry.crackCm}cm` : "-")}</dd></div>
                <div><dt>沈み</dt><dd>${U.escapeHTML(dry && dry.sinkCm ? `${dry.sinkCm}cm` : "-")}</dd></div>
              </dl>
              ${photo ? `<img src="${U.attr(photo)}" alt="">` : '<span class="annual-photo-empty">写真なし</span>'}
            </article>
          `;
        }).join("")}
      </div>
    `;
  }

  function chip(text, tone) {
    return text ? `<span class="annual-chip ${tone || ""}">${U.escapeHTML(text)}</span>` : "";
  }

  function compactParts(parts, max = 5) {
    const clean = (parts || []).filter(Boolean);
    if (clean.length <= max) return clean;
    return [...clean.slice(0, max), `ほか${clean.length - max}`];
  }

  function renderEntry(row, showDate) {
    const detail = compactParts(row.detailParts).join(" / ");
    return `
      <article class="annual-entry annual-${U.attr(row.kindClass)} annual-work-card">
        <div class="annual-entry-main annual-work-main">
          <span class="annual-kind-icon ${row.kind === "fieldWork" ? "annual-work-icon" : ""}">${row.kind === "fieldWork" && /草刈り/.test(row.title) ? '<img class="annual-entry-svg" src="assets/images/light-icons/mowing-worker.png" alt="草刈り作業">' : row.kind === "fieldWork" ? iconSvg(workIconClass(row.title), "annual-entry-svg") : U.escapeHTML(row.kindIcon || row.kindLabel.slice(0, 1))}</span>
          <div class="annual-entry-title">
            <time>${showDate ? U.escapeHTML(annualListDate(row.date)) : ""}</time>
            <b>${U.escapeHTML(row.title)}</b>
            <span>${U.escapeHTML(detail || row.target || "対象なし")}</span>
          </div>
          ${row.photoData ? `<img class="annual-thumb" src="${U.attr(row.photoData)}" alt="">` : ""}
          <button type="button" class="annual-work-more" aria-label="操作">…</button>
        </div>
        <div class="annual-chip-row">
          ${row.worker ? chip(row.worker, "worker") : ""}
          ${row.hours ? chip(`時間 ${row.hours}`, "hours") : ""}
          ${row.status ? chip(row.status, row.status === "完了" ? "done" : "status") : ""}
          ${chip(row.target, "target")}
          ${(row.fieldIds || []).length ? chip(`田植後 ${U.daysAfterPlanting(state.field(row.fieldIds[0]), row.date) || "-"}日`, "dap") : ""}
        </div>
        <div class="inline-actions annual-work-actions">
          <button class="secondary" data-annual-action="edit" data-kind="${U.attr(row.kind)}" data-id="${U.attr(row.id)}">編集</button>
          <button class="danger" data-annual-action="delete" data-kind="${U.attr(row.kind)}" data-id="${U.attr(row.id)}">削除</button>
        </div>
      </article>
    `;
  }

  function renderWorkTab(field) {
    const rows = state.data().fieldWorks.filter(row => (row.fieldIds || []).includes(field.fieldId)
      && (yearValue() === "all" || String(state.cropYearForRecord ? state.cropYearForRecord(row) : row.season) === String(yearValue())))
      .filter((row) => !(state.waterEventForWorkName && state.waterEventForWorkName(row.workName))
        && !(state.isMigratedWaterWork && state.isMigratedWaterWork(row, field.fieldId)))
      .map((row) => makeRow("fieldWork", row, {
        id: row.workId, date: row.date, season: state.cropYearForRecord ? state.cropYearForRecord(row) : row.season, title: row.workName,
        worker: row.worker || "", fieldIds: [field.fieldId], hours: row.hours || "",
        kindIcon: workIcon(row.workName), photoData: row.photoData || "", photo: row.photo || "",
        detailParts: [row.machine ? `機械 ${row.machine}` : "", row.material ? `資材 ${row.material} ${row.amount || ""}` : "", row.memo || ""].filter(Boolean)
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!rows.length) return '<div class="empty">作業記録はまだありません。</div>';
    const visible = focusRecords(rows);
    return `${renderRecordFocus()}<div class="annual-entry-list field-view">${visible.map(renderArchiveEntry).join("") || '<p class="empty">この表示範囲の記録はありません。</p>'}</div>`;
  }

  function waterPeriodDays(startDate, endDate) {
    if (!startDate || !endDate) return "";
    const days = U.daysBetween(startDate, endDate);
    return days === "" || days < 0 ? "" : days;
  }

  function periodCoversWaterMovements(record, startDate, endDate) {
    const movements = Array.isArray(record && record.waterMovements) ? record.waterMovements : [];
    return movements.filter((movement) => movement && movement.startDate).every((movement) => {
      if (String(movement.startDate) < String(startDate)) return false;
      return !endDate || !movement.endDate || String(movement.endDate) <= String(endDate);
    });
  }

  function waterPeriodLabel(method) {
    const text = String(method || "");
    if (/中干し/.test(text)) return "中干し";
    if (/間断/.test(text)) return "間断灌水";
    if (/飽水/.test(text)) return "飽水管理";
    if (/深水/.test(text)) return "深水管理";
    if (/稲刈り前.*落水|^落水$/.test(text)) return "稲刈り前の落水";
    if (/湿潤/.test(text)) return "湿潤灌漑（旧記録）";
    return "";
  }

  function waterPeriodTone(label) {
    if (/中干し/.test(label)) return "dry";
    if (/間断/.test(label)) return "intermittent";
    if (/飽水/.test(label)) return "saturated";
    if (/深水/.test(label)) return "deep";
    if (/落水/.test(label)) return "drain";
    if (/湿潤/.test(label)) return "legacy";
    return "water";
  }

  function waterMovementLabel(period, phase) {
    if (phase === "wait") return period.tone === "saturated" ? "給水待ち" : "入水待ち";
    if (period.tone === "saturated") return phase === "drain" ? "自然落水" : "給水・飽水";
    return phase === "drain" ? "落水" : "入水";
  }

  function renderWaterMovementTimeline(period, asOf) {
    const timeline = RiceOS.agro && RiceOS.agro.waterMovementTimeline
      ? RiceOS.agro.waterMovementTimeline({ waterMovements: period.waterMovements, actualEndDate: period.actualEndDate }, { asOf })
      : null;
    if (!timeline || !timeline.segments.length) return "";
    const label = (phase) => waterMovementLabel(period, phase);
    const summary = `${label("flood")} ${timeline.flood.count}回・計${timeline.flood.days}日 / ${label("drain")} ${timeline.drain.count}回・計${timeline.drain.days}日${timeline.wait.count ? ` / ${label("wait")} ${timeline.wait.count}回・計${timeline.wait.days}日` : ""}`;
    return `<section class="water-movement-timeline annual-water-movement-timeline" aria-label="${U.attr(`${period.label}の期間内の水の動き`)}">
      <div class="water-movement-timeline-head"><b>水の動き</b><small>${U.escapeHTML(summary)}</small></div>
      <div class="water-movement-timeline-bar">${timeline.segments.map((item) => `<span class="${U.attr(item.phase)} ${item.active ? "active" : ""}" style="--movement-days:${U.attr(String(item.days))}"><b>${U.escapeHTML(label(item.phase))}</b><em>${U.escapeHTML(`${item.days}日`)}</em></span>`).join("")}</div>
      <div class="water-movement-timeline-dates"><span>${U.escapeHTML(annualListDate(timeline.segments[0].startDate, [timeline.segments.at(-1).displayEndDate]))}</span><span>${U.escapeHTML(timeline.active ? "継続中" : annualListDate(timeline.segments.at(-1).displayEndDate, [timeline.segments[0].startDate]))}</span></div>
    </section>`;
  }

  function waterPeriodsForField(field) {
    const selectedYear = yearValue();
    const year = selectedYear === "all" ? undefined : String(selectedYear);
    const resolved = state.resolvedWaterPeriodsFor
      ? state.resolvedWaterPeriodsFor(field.fieldId, { year, includePlanned: true, forDisplay: true })
      : [];
    return resolved
      .map((period) => ({
        id: period.periodId,
        label: period.label,
        tone: waterPeriodTone(period.label),
        startDate: period.startDate || "",
        plannedEndDate: period.plannedEndDate || "",
        actualEndDate: period.actualEndDate || "",
        targetDays: period.targetDays || "",
        status: period.status || "",
        waterMovements: Array.isArray(period.raw && period.raw.waterMovements) ? period.raw.waterMovements.slice() : [],
        memo: period.raw && period.raw.memo || "",
        sourceType: period.source || "",
        editKind: period.source === "legacy-work" ? "fieldWork" : (period.kind === "dry" ? "dry" : "irrigation"),
        editId: period.source === "legacy-work" ? (period.sourceWorkIds || [])[0] || "" : period.directId || "",
        sourceWorkIds: Array.isArray(period.sourceWorkIds) ? period.sourceWorkIds.slice() : [],
        source: period.source === "legacy-work" ? "作業記録から反映" : (period.source === "mixed" ? "作業・水管理記録を統合" : "水管理記録")
      }))
      .map((period) => ({
        ...period,
        sequence: resolved.filter((other) => other.label === period.label
          && String(other.startDate || other.actualEndDate || "") <= String(period.startDate || period.actualEndDate || "")).length
      }))
      .sort((a, b) => String(b.startDate || b.actualEndDate).localeCompare(String(a.startDate || a.actualEndDate)));
  }

  function legacyWaterReviewRowsForField(field) {
    const selectedYear = yearValue();
    const year = selectedYear === "all" ? undefined : String(selectedYear);
    const rows = state.legacyWaterReviewFor ? state.legacyWaterReviewFor(field.fieldId, { year }) : [];
    return rows.map((period) => ({
      legacyKey: period.legacyKey || "",
      kind: period.kind || "",
      label: period.label || "水管理",
      startDate: period.startDate || "",
      actualEndDate: period.actualEndDate || "",
      status: period.status || "",
      migrated: Boolean(period.migrated),
      sourceWorkIds: Array.isArray(period.sourceWorkIds) ? period.sourceWorkIds.slice() : []
    })).sort((a, b) => String(b.startDate || b.actualEndDate).localeCompare(String(a.startDate || a.actualEndDate)));
  }

  function renderWaterPeriod(period) {
    const plannedDays = Number(period.targetDays) || waterPeriodDays(period.startDate, period.plannedEndDate);
    // 完了は実終了日のみで確定する。表示用の状態文言では実績を補わない。
    const hasStart = isTimelineDate(period.startDate);
    const hasEnd = isTimelineDate(period.actualEndDate);
    const dateOrderInvalid = hasStart && hasEnd && period.actualEndDate < period.startDate;
    const completed = hasStart && hasEnd && !dateOrderInvalid;
    const active = hasStart && period.startDate <= U.today() && String(yearValue()) === String(new Date().getFullYear());
    const displayEnd = completed ? period.actualEndDate : (active ? U.today() : "");
    const elapsedDays = waterPeriodDays(period.startDate, displayEnd);
    const actualDays = completed ? waterPeriodDays(period.startDate, period.actualEndDate) : "";
    const progressDays = actualDays !== "" ? actualDays : elapsedDays;
    const progress = plannedDays ? Math.max(0, Math.min(100, Math.round((Number(progressDays || 0) / Number(plannedDays)) * 100))) : 0;
    const subtitle = dateOrderInvalid ? "日付要確認" : completed ? "完了" : (period.startDate > U.today() ? "開始前" : (active ? "継続中" : (period.startDate ? "終了日未記録" : "開始日を記録してください")));
    const heading = `${period.label}${period.sequence > 1 ? ` ${period.sequence}回目` : ""}`;
    const actionLabel = "編集";
    const supportsMovements = period.tone === "intermittent" || period.tone === "saturated";
    const movements = (period.waterMovements || []).filter((movement) => movement && movement.startDate)
      .slice().sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    const movementHistory = supportsMovements && movements.length ? `<details class="annual-water-movements">
      <summary>期間内の水の動き <b>${movements.length}区間</b></summary>
      <div>${movements.map((movement) => {
        const rawDays = movement.endDate ? waterPeriodDays(movement.startDate, movement.endDate) : "";
        const days = rawDays === "" ? "" : Number(rawDays) + 1;
        return `<p><b>${U.escapeHTML(waterMovementLabel(period, movement.phase))}</b><span>${U.escapeHTML(annualListDate(movement.startDate, [movement.endDate]))} ${movement.endDate ? `- ${U.escapeHTML(annualListDate(movement.endDate, [movement.startDate]))}` : "- 継続中"}${days !== "" ? ` / ${days}日` : ""}</span></p>`;
      }).join("")}</div>
    </details>` : "";
    return `
      <article class="annual-water-period annual-water-period-${U.attr(period.tone)}">
        <div class="annual-water-period-head">
          <span class="annual-water-period-icon">${iconSvg("water", "annual-water-svg")}</span>
          <div><b>${U.escapeHTML(heading)}</b><small>${U.escapeHTML(subtitle)}${period.source ? ` / ${U.escapeHTML(period.source)}` : ""}</small></div>
          <strong>${actualDays !== "" ? `実績 ${actualDays}日` : (plannedDays ? `目安 ${plannedDays}日` : "期間確認")}</strong>
        </div>
        <div class="annual-water-period-dates">
          <span><small>開始</small><b>${U.escapeHTML(period.startDate ? annualListDate(period.startDate, [period.plannedEndDate, period.actualEndDate]) : "未記録")}</b></span>
          <span><small>予定終了</small><b>${U.escapeHTML(period.plannedEndDate ? annualListDate(period.plannedEndDate, [period.startDate]) : "未設定")}</b></span>
          <span><small>実績終了</small><b>${U.escapeHTML(completed ? annualListDate(period.actualEndDate, [period.startDate]) : (dateOrderInvalid ? "日付要確認" : (period.actualEndDate ? "日付要確認" : (active ? "継続中" : "未記録"))))}</b></span>
        </div>
        ${plannedDays ? `<div class="annual-water-period-progress"><i><em style="width:${progress}%"></em></i><span>予定 ${plannedDays}日${progressDays !== "" ? ` / ${completed ? "実績" : "経過"} ${progressDays}日` : ""}</span></div>` : ""}
        ${supportsMovements ? renderWaterMovementTimeline(period, displayEnd) : ""}
        ${movementHistory}
        ${period.memo ? `<p class="annual-water-period-memo">${U.escapeHTML(period.memo)}</p>` : ""}
        ${period.editId ? `<div class="annual-water-period-actions"><button type="button" class="secondary" data-annual-water-edit="${U.attr(period.editKind)}" data-id="${U.attr(period.editId)}">${actionLabel}</button><button type="button" class="danger" data-annual-water-delete="${U.attr(period.editKind)}" data-id="${U.attr(period.editId)}">削除</button></div>` : ""}
      </article>
    `;
  }

  function renderLegacyWaterReviewRow(period) {
    const dates = period.startDate && period.actualEndDate
      ? `${annualListDate(period.startDate, [period.actualEndDate])} - ${annualListDate(period.actualEndDate, [period.startDate])}`
      : (period.startDate ? `${annualListDate(period.startDate)} 開始` : `${annualListDate(period.actualEndDate)} 終了記録`);
    const canImport = Boolean(period.startDate && period.actualEndDate && !period.migrated);
    return `
      <article class="annual-water-review ${period.migrated ? "migrated" : ""}">
        <div><span>${U.escapeHTML(period.label)}</span><b>${U.escapeHTML(dates)}</b><small>旧作業記録 ${U.escapeHTML(String(period.sourceWorkIds.length))}件</small></div>
        <div class="annual-water-review-actions">
          ${period.migrated ? '<em>取込済み（元作業は保持）</em>' : (canImport ? `<button type="button" class="primary" data-annual-water-import="${U.attr(period.legacyKey)}">水管理へ取り込む</button>` : `<button type="button" class="secondary" data-annual-water-continue="${U.attr(period.legacyKey)}">水管理で続き入力</button>`)}
        </div>
      </article>
    `;
  }

  function waterRecord(kind, id) {
    if (kind === "dry") return state.data().dryPeriods.find((row) => row.dryPeriodId === id) || null;
    if (kind === "irrigation") return state.data().irrigations.find((row) => row.irrigationId === id) || null;
    return null;
  }

  function renderWaterEditor(field) {
    if (!waterEditDraft) return "";
    const record = waterRecord(waterEditDraft.kind, waterEditDraft.id);
    if (!record || record.fieldId !== field.fieldId) return "";
    const label = waterEditDraft.kind === "dry" ? "中干し" : (record.method || "水管理");
    return `
      <section class="annual-water-editor" data-annual-water-editor>
        <div><span>振り返りから編集</span><h3>${U.escapeHTML(label)}</h3><small>${U.escapeHTML(field.name)}の記録を修正します</small></div>
        <form data-annual-water-edit-form class="annual-season-note-editor">
          <input type="hidden" name="kind" value="${U.attr(waterEditDraft.kind)}"><input type="hidden" name="id" value="${U.attr(waterEditDraft.id)}">
          <div class="form-grid dense"><label>開始日<input name="startDate" type="date" value="${U.attr(record.startDate || record.date || "")}" required></label><label>終了日<input name="actualEndDate" type="date" value="${U.attr(record.actualEndDate || "")}"></label></div>
          <label>メモ<textarea name="memo">${U.escapeHTML(record.memo || "")}</textarea></label>
          ${record.harvestAutoEnd && !record.harvestAutoEnd.blocked ? `<p class="muted">稲刈り完了日に連動して終了しています。メモの変更では連動を維持します。</p>` : ""}
          <div class="annual-water-editor-actions"><button type="button" class="secondary" data-annual-water-cancel>キャンセル</button><button type="submit" class="primary">変更を保存</button><button type="button" class="danger" data-annual-water-editor-delete="${U.attr(waterEditDraft.kind)}" data-id="${U.attr(waterEditDraft.id)}">この水管理記録を削除</button></div>
          ${record.harvestAutoEnd && !record.harvestAutoEnd.blocked ? `<button type="submit" class="secondary" data-annual-water-manual-end>この終了日を手動確定して保存</button>` : ""}
        </form>
      </section>
    `;
  }

  function renderWaterTab(field) {
    // A future resolver can mark a direct record as "mixed" after an explicit
    // legacy link. It remains an editable water record, never a hidden row.
    const directPeriods = waterPeriodsForField(field).filter((period) => period.sourceType !== "legacy-work");
    const legacyPeriods = legacyWaterReviewRowsForField(field).filter((period) => !period.migrated);
    if (!directPeriods.length && !legacyPeriods.length) return '<div class="empty">中干し・間断灌水・飽水管理・深水管理・稲刈り前の落水を記録すると、期間をここで振り返れます。</div>';
    return `${renderWaterEditor(field)}
      <section class="annual-water-periods"><div class="annual-water-periods-heading"><div><span>水管理として登録済み</span><h3>開始日と終了日を管理</h3></div><small>${directPeriods.length}件</small></div>${directPeriods.length ? directPeriods.map(renderWaterPeriod).join("") : '<div class="empty compact">水管理として登録済みの期間はありません。</div>'}</section>
      ${legacyPeriods.length ? `<section class="annual-water-review-list"><div class="annual-water-periods-heading"><div><span>照合待ち</span><h3>旧作業記録から見つかった水管理</h3></div><small>${legacyPeriods.length}件</small></div><p class="annual-water-review-note">元の作業記録は残したまま、水管理へ取り込めます。</p>${legacyPeriods.map(renderLegacyWaterReviewRow).join("")}</section>` : ""}`;
  }

  function renderPhotoTab(field) {
    const photos = photosForField(field.fieldId, yearValue());
    return `
      ${renderAnnualPhotoComparison(field)}
      ${photos.length ? `<div class="annual-photo-compare-grid">
          ${photos.map((photo) => `
            <article>
              ${photo.photoData ? `<img src="${U.attr(photo.photoData)}" alt="">` : `<div>${U.escapeHTML(photo.photo || "写真メモ")}</div>`}
              <b>${U.escapeHTML(photo.title)}</b>
              <span>${U.escapeHTML(annualListDate(photo.date))}</span>
            </article>
          `).join("")}
        </div>` : '<div class="empty">写真はまだありません。</div>'}
    `;
  }

  function renderTabs(field) {
    if (selectedTab !== "water") return "";
    return `<section class="annual-legacy-water-route"><header><h3>水管理の記録を照合</h3><button type="button" class="secondary" data-annual-return-flow>一年の流れへ戻る</button></header>${renderWaterTab(field)}</section>`;
  }

  function fieldYearRows(fieldId, year) {
    return allRows().filter((row) => {
      const harvest = row.kind === "fieldWork" && state.isActualFieldWork(row.raw)
        && /稲刈り|収穫/.test(String(row.title || "")) && !/落水/.test(String(row.title || ""));
      const rowYear = harvest && !row.raw.cropYear ? String(row.date || "").slice(0, 4) : row.season || String(row.date || "").slice(0, 4);
      return (row.fieldIds || []).includes(fieldId) && String(rowYear) === String(year);
    });
  }

  function firstDate(rows, test) {
    return rows.filter(test).map((row) => row.date).filter(Boolean).sort()[0] || "";
  }

  function periodSnapshot(items) {
    const rows = items.map((row) => row.raw || row)
      .filter((row) => row.startDate || row.actualEndDate)
      .slice()
      .sort((a, b) => String(a.startDate || a.date).localeCompare(String(b.startDate || b.date)));
    if (!rows.length) return { text: "", days: "", startDate: "", endDate: "" };
    const first = rows[0];
    const startDate = first.startDate || first.date || "";
    const endDate = first.actualEndDate || "";
    const validEnd = isTimelineDate(startDate) && isTimelineDate(endDate) && endDate >= startDate;
    const days = validEnd ? U.daysBetween(startDate, endDate) : "";
    const isCurrent = isTimelineDate(startDate) && startDate.slice(0, 4) === String(new Date().getFullYear()) && startDate <= U.today();
    const text = validEnd
      ? `${U.fd(startDate)}〜${U.fd(endDate)}${days === "" ? "" : ` (${days}日)`}`
      : endDate ? `${U.fd(startDate)} → 日付要確認`
        : `${U.fd(startDate)} → ${startDate > U.today() ? "開始前" : (isCurrent ? "継続中" : "終了日未記録")}`;
    return {
      text,
      days,
      startDate,
      endDate
    };
  }

  function waterPeriodSnapshot(rows, pattern) {
    return periodSnapshot(rows.filter((row) => pattern.test(String(row.raw && row.raw.method || row.title || ""))));
  }

  function resolvedPeriodSnapshot(fieldId, year, kind) {
    if (!state.resolvedWaterPeriodsFor) return { text: "", days: "", startDate: "", endDate: "" };
    const rows = state.resolvedWaterPeriodsFor(fieldId, { year, includePlanned: true, forDisplay: true })
      .filter((row) => row.kind === kind)
      .map((row) => ({ startDate: row.startDate, actualEndDate: row.actualEndDate }));
    return periodSnapshot(rows);
  }

  function fieldYearSnapshot(field, year) {
    const rows = fieldYearRows(field.fieldId, year);
    const works = rows.filter((row) => row.kind === "fieldWork");
    const growth = rows.filter((row) => row.kind === "growth");
    const planting = firstDate(works, (row) => /田植/.test(String(row.title || "")));
    const growthSummary = state.growthSummaryFor ? state.growthSummaryFor(field.fieldId, year) : null;
    const heading = growthSummary && growthSummary.headingDate
      || firstDate(growth, (row) => Boolean(row.raw && row.raw.headingObserved));
    const harvestStatus = state.harvestStatusForField(field.fieldId, year, U.today(), { cropYear: true });
    const harvest = harvestStatus.harvested ? harvestStatus.date : "";
    const materialRows = works.filter((row) => String(row.raw && row.raw.material || "").trim());
    const panicle = growthSummary && growthSummary.panicleLog
      || growth.map((row) => row.raw).filter((row) => U.number(row && row.panicleLengthMm, 0) > 0).sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] || null;
    const dryPeriod = resolvedPeriodSnapshot(field.fieldId, year, "dry");
    const intermittent = resolvedPeriodSnapshot(field.fieldId, year, "intermittent");
    const deepWater = resolvedPeriodSnapshot(field.fieldId, year, "deep");
    const resultRows = (state.data().varietyResults || []).filter((row) => String(row.season) === String(year) && row.varietyId === field.varietyId);
    const result = resultRows.find((row) => row.fieldId === field.fieldId) || resultRows.find((row) => !row.fieldId) || null;
    const resultScope = result && result.fieldId ? "" : (result ? "（品種集計）" : "");
    return {
      year,
      planting,
      trays: field.seedlingBoxes || "",
      dry: dryPeriod.text,
      dryDays: dryPeriod.days,
      intermittent: intermittent.text,
      deepWater: deepWater.text,
      heading,
      panicle: panicle ? `${U.fd(panicle.date)} / ${panicle.panicleLengthMm}mm` : "",
      workHours: totalHoursForField(works, field.fieldId),
      materials: materialRows.length ? unique(materialRows.map((row) => row.raw.material)).join("・") : "",
      harvest,
      harvestStatus,
      photos: rows.filter((row) => row.photoData || row.photo).length,
      yield: result && result.yield ? `${result.yield}${resultScope}` : "",
      yieldPer10a: result && result.yieldPer10a ? `${result.yieldPer10a}${resultScope}` : "",
      quality: result && (result.quality || result.grade) ? `${result.quality || result.grade}${resultScope}` : "",
      memo: rows.map((row) => row.raw && row.raw.memo).find(Boolean) || ""
    };
  }

  function snapshotText(value, suffix) {
    if (value === "" || value === null || typeof value === "undefined" || value === 0) return "未記録";
    return suffix ? `${value}${suffix}` : String(value);
  }

  function reviewYearValue() {
    return yearValue() === "all" ? String(new Date().getFullYear()) : String(yearValue());
  }

  function seasonNotesForReview(fieldId) {
    if (!state.seasonNotesForField) return [];
    return (state.seasonNotesForField(fieldId, reviewYearValue()) || []).slice()
      .sort((a, b) => String(b.date || b.updatedAt || "").localeCompare(String(a.date || a.updatedAt || "")));
  }

  function seasonNoteId(note) {
    return String(note && (note.noteId || note.seasonNoteId || note.id) || "");
  }

  function defaultSeasonNoteDate(year) {
    const today = U.today();
    return String(today).startsWith(`${year}-`) ? today : `${year}-01-01`;
  }

  function renderSeasonNotes(field) {
    const year = reviewYearValue();
    const notes = seasonNotesForReview(field.fieldId);
    const draft = seasonNoteDraft && seasonNoteDraft.fieldId === field.fieldId && String(seasonNoteDraft.year) === year ? seasonNoteDraft : null;
    return `
      <section class="annual-season-notes" aria-label="${U.escapeHTML(year)}年の気づき">
        <div class="annual-season-notes-head"><div><span>${U.escapeHTML(year)}年の記録</span><h3>今年の気づき</h3></div><button type="button" class="secondary" data-season-note-add="${U.attr(field.fieldId)}">追加</button></div>
        ${draft ? `<div class="annual-season-note-editor" data-season-note-editor="${U.attr(field.fieldId)}"><label>日付<input type="date" data-season-note-date value="${U.attr(draft.date || defaultSeasonNoteDate(year))}"></label><label>気づき<textarea data-season-note-memo placeholder="例: この時期は水持ちが良く、落水を急がなかった。">${U.escapeHTML(draft.memo || "")}</textarea></label><div><button type="button" class="secondary" data-season-note-cancel>閉じる</button><button type="button" class="primary" data-season-note-save="${U.attr(field.fieldId)}" data-season-note-id="${U.attr(draft.noteId || "")}">保存</button></div></div>` : ""}
        <div class="annual-season-note-list">
          ${notes.length ? notes.map((note) => `<article><time>${U.escapeHTML(note.date ? U.fd(note.date) : "日付未登録")}</time><p>${U.escapeHTML(note.text || note.memo || note.note || "")}</p><div><button type="button" data-season-note-edit="${U.attr(seasonNoteId(note))}">編集</button><button type="button" class="danger" data-season-note-delete="${U.attr(seasonNoteId(note))}">削除</button></div></article>`).join("") : '<p class="annual-season-note-empty">今年の気づきを残すと、翌年の比較で思い出せます。</p>'}
        </div>
      </section>
    `;
  }

  function renderCarryoverNotes(field) {
    const year = reviewYearValue();
    const note = state.carryoverNoteForField(field.fieldId, year);
    const draft = carryoverDraft && carryoverDraft.fieldId === field.fieldId && carryoverDraft.year === year ? carryoverDraft : null;
    const legacy = String(field.nextSeasonMemo || "").trim();
    return `<section class="annual-carryover-notes"><h3>${U.escapeHTML(year)}年からの引継ぎ</h3>
      ${draft ? `<div class="annual-season-note-editor" data-carryover-editor><label>引継ぎメモ<textarea data-carryover-text>${U.escapeHTML(draft.text)}</textarea></label><div><button type="button" class="secondary" data-carryover-cancel>取消</button><button type="button" class="primary" data-carryover-note-save="${U.attr(field.fieldId)}">保存</button></div></div>`
        : note ? `<p>${U.escapeHTML(note.text)}</p><button type="button" class="secondary" data-carryover-edit="${U.attr(field.fieldId)}">編集</button><button type="button" class="danger" data-carryover-delete="${U.attr(note.noteId)}">削除</button>`
          : `<p class="muted">この年の引継ぎメモは未記録</p><button type="button" class="secondary" data-carryover-add="${U.attr(field.fieldId)}">この年の引継ぎを記録</button>`}
      ${legacy ? `<details class="annual-legacy-carryover"><summary>年度不明の旧メモ</summary><p>${U.escapeHTML(legacy)}</p><button type="button" class="secondary" data-carryover-copy="${U.attr(field.fieldId)}">この年へコピー</button></details>` : ""}</section>`;
  }

  function isTimelineDate(value) {
    const text = String(value || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const date = new Date(`${text}T00:00:00`);
    return !Number.isNaN(date.getTime()) && date.getFullYear() === Number(text.slice(0, 4)) && date.getMonth() + 1 === Number(text.slice(5, 7)) && date.getDate() === Number(text.slice(8, 10));
  }

  function timelineDays(startDate, endDate) {
    if (!isTimelineDate(startDate) || !isTimelineDate(endDate)) return "";
    const days = Number(U.daysBetween(startDate, endDate));
    return Number.isFinite(days) && days >= 0 ? days : "";
  }

  function timelineDateParts(value, includeYear) {
    if (!isTimelineDate(value)) return { text: "", day: "", weekday: "" };
    const date = new Date(`${value}T00:00:00`);
    const prefix = includeYear || yearValue() === "all" || String(date.getFullYear()) !== String(yearValue()) ? `${date.getFullYear()}/` : "";
    const day = `${prefix}${date.getMonth() + 1}/${date.getDate()}`;
    const weekday = `（${["日", "月", "火", "水", "木", "金", "土"][date.getDay()]}）`;
    return { text: `${day}${weekday}`, day, weekday };
  }

  function timelineWorkEntry(row) {
    const name = String(row.workName || "作業記録");
    const isHarvest = /収穫|稲刈り/.test(name) && !/落水/.test(name);
    return {
      id: row.workId,
      editKind: "fieldWork",
      reviewImportant: row.reviewImportant === true,
      date: String(row.date || ""),
      label: name,
      category: isHarvest ? "収穫" : "農作業",
      tone: isHarvest ? "harvest" : "work",
      lane: "work",
      detail: String(row.material || row.machine || "作業記録")
    };
  }

  function timelineWaterEntry(period) {
    const startDate = isTimelineDate(period.startDate) ? period.startDate : "";
    const endDate = isTimelineDate(period.actualEndDate) ? period.actualEndDate : "";
    const date = startDate || endDate;
    if (!date) return null;
    const validEnd = !startDate || !endDate || endDate >= startDate;
    const isCurrentYear = startDate && Number(startDate.slice(0, 4)) === new Date().getFullYear() && startDate <= U.today();
    const sameDayCompletion = startDate && endDate && validEnd && startDate === endDate;
    const range = startDate && endDate && validEnd
      ? `${timelineDateParts(startDate).text}開始 → ${timelineDateParts(endDate).text}完了`
      : startDate && endDate ? `${timelineDateParts(startDate).text}開始 → 終了日を確認`
      : startDate ? `${timelineDateParts(startDate).text}開始 → ${isCurrentYear ? "継続中" : "終了日未記録"}` : `${timelineDateParts(endDate).text}完了`;
    const days = validEnd ? timelineDays(startDate, endDate) : "";
    const legacyIds = period.sourceWorkIds || [];
    const endOnly = !startDate && Boolean(endDate);
    const periodLineEndDate = sameDayCompletion ? "" : startDate && endDate && validEnd
      ? endDate
      : startDate && isCurrentYear ? U.today() : "";
    return {
      id: period.directId || legacyIds[0] || period.periodId || "",
      editId: period.directId || period.legacyKey || legacyIds[0] || period.periodId || "",
      // Legacy water periods always return to the water review. Even a period
      // made from a single original work must not bypass its dedicated warning
      // and accidentally be treated like an ordinary farm-work deletion.
      editKind: period.directId ? (period.kind === "dry" ? "dry" : "irrigation") : "waterReview",
      date,
      label: endOnly ? `${String(period.label || "水管理")} 終了記録` : sameDayCompletion ? `${String(period.label || "水管理")} 当日完了` : String(period.label || "水管理"),
      category: "水管理",
      tone: "water",
      lane: "water",
      detail: endOnly ? `${timelineDateParts(endDate).text}終了 / 開始日未記録` : sameDayCompletion ? `${timelineDateParts(startDate).text} 当日完了` : range,
      days: "",
      periodDays: days,
      periodRole: endOnly ? "orphan-end" : "start",
      periodStartDate: startDate,
      periodEndDate: validEnd ? endDate : "",
      periodLineEndDate
    };
  }

  function waterRoleRank(entry) {
    return ({ end: 0, "end-marker": 0, "orphan-end": 1, start: 2, current: 3 })[entry.periodRole] ?? 4;
  }

  function isObservedHeading(row) {
    return Boolean(row && row.headingObserved);
  }

  function observedGrowthFact(row, fallbackHeading) {
    const heading = Boolean(fallbackHeading || isObservedHeading(row));
    const panicleLengthMm = U.number(row && row.panicleLengthMm, 0);
    const manualStage = row && row.stageConfirmed && String(row.observedStage || "");
    if (!heading && panicleLengthMm <= 0 && !manualStage) return null;
    if (heading) {
      return {
        date: String(row && row.date || ""),
        kind: "heading",
        label: "出穂確認",
        detail: "出穂を確認（実測）",
        stageFact: "記録時の段階: 出穂期"
      };
    }
    if (manualStage && panicleLengthMm <= 0) {
      const stage = ((RiceOS.agro && RiceOS.agro.SEASON_STAGES) || [])
        .find((item) => String(item.key || "") === manualStage);
      const stageName = stage ? stage.label : String(manualStage);
      return {
        date: String(row && row.date || ""),
        kind: "manual-stage",
        label: "現場ステージ",
        detail: `現地判断: ${stageName}`,
        stageFact: "現地判断（実測ではありません）"
      };
    }
    return {
      date: String(row && row.date || ""),
      kind: "panicle",
      label: "幼穂確認",
      detail: `幼穂 ${panicleLengthMm}mm（実測）`,
      // 1〜2mm は幼穂形成期の実測目安として扱い、それ以外は
      // 観察値だけを残す。将来の生育を年表から推定しないための線引き。
      stageFact: panicleLengthMm <= 2 ? "記録時の段階: 幼穂形成期" : "記録時の観察: 幼穂長を実測"
    };
  }

  function renderExpandableFlowCard(field, entry, timeline = []) {
    const id = String(entry.editId || entry.id || "");
    const target = annualRecordTarget(field, entry.editKind, id);
    const row = target && target.row || {};
    if (entry.editKind === "milling" && row.date && String(row.season) !== row.date.slice(0, 4)) {
      entry = { ...entry, detail: `${entry.detail || ""} / 籾摺り ${annualRecordDate(row.date)} / ${row.season}年産` };
    }
    const crossYear = Boolean(row.cropYear && row.date && String(row.cropYear) !== row.date.slice(0, 4));
    if (crossYear) {
      const detail = [`${row.cropYear}年産`, entry.detail !== "作業記録" && entry.detail].filter(Boolean).join(" / ");
      entry = { ...entry, detail, stageFact: "" };
    }
    const heading = entry.editKind === "growth" && isObservedHeading(row) && !crossYear;
    const panicle = entry.editKind === "growth" && !heading && U.number(row.panicleLengthMm, 0) > 0 && !crossYear;
    const manual = entry.editKind === "growth" && !heading && !panicle && row.stageConfirmed && row.observedStage;
    const workName = entry.editKind === "fieldWork" && state.isActualFieldWork(row) ? String(row.workName || "") : "";
    const harvest = /収穫|稲刈り/.test(workName) && !/落水/.test(workName) && !crossYear;
    const badge = heading || panicle ? "生育記録" : manual ? "現地判断" : harvest ? "収穫" : entry.category || "記録";
    const sourceLabel = heading ? "生育記録・現地観察" : panicle ? "生育記録・実測" : badge;
    const observedStage = manual && RiceOS.agro?.SEASON_STAGES?.find(stage => stage.key === manual);
    const art = recordArt({ heading, panicle, workName, machine: row.machine, material: row.material, observedStage, entry });
    const milestoneBadge = Boolean(heading || panicle || harvest || manual);
    const primary = [];
    if (panicle) primary.push(`幼穂長 ${Number(row.panicleLengthMm).toFixed(1)}mm`);
    else if (entry.detail && entry.detail !== entry.label && entry.detail !== "作業記録" && entry.detail !== "その他の記録") primary.push(entry.detail);
    if (heading || harvest) {
      const actual = timeline.filter(item => {
        const source = annualRecordTarget(field, item.editKind, String(item.editId || item.id))?.row;
        return source && (!source.cropYear || String(source.cropYear) === source.date?.slice(0, 4))
          && item.date.slice(0, 4) === String(reviewYearValue()) && item.date <= entry.date;
      });
      const anchor = heading
        ? actual.find(item => item.editKind === "fieldWork" && /田植/.test(item.label))
        : actual.find(item => item.milestone === "heading");
      const days = anchor ? timelineDays(anchor.date, entry.date) : "";
      if (days !== "") {
        if (heading) primary.length = 0;
        primary.push(`${heading ? "田植え" : "出穂"}から${days}日`);
      }
    }
    let thermalText = "";
    if (harvest) {
      const saved = row.harvestSnapshots;
      const snapshots = Array.isArray(saved) ? saved.filter(item => item && item.fieldId === field.fieldId && item.harvestDate === row.date) : [];
      const thermal = snapshots.length === 1 ? snapshots[0].thermal : undefined;
      const total = thermal && thermal.total;
      const absent = !thermal || total === "" || total == null;
      const numeric = typeof total === "number" || typeof total === "string" && /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(total.trim());
      const valid = !absent && numeric && Number.isFinite(Number(total)) && Number(total) >= 0;
      const status = String(thermal && thermal.status || "");
      const partial = ["partial", "missing", "一部欠測"].includes(status);
      const preliminary = status === "当日速報";
      const legacy = !status || ["legacy", "未保存"].includes(status);
      const complete = valid && !partial && !preliminary && state.isHarvestThermalComplete && state.isHarvestThermalComplete(id, field.fieldId);
      const ambiguous = snapshots.length > 1 || saved != null && !Array.isArray(saved)
        || thermal != null && (typeof thermal !== "object" || Array.isArray(thermal));
      if (ambiguous || !absent && !valid) thermalText = "収穫時積算温度 記録要確認";
      else if (!valid) thermalText = "収穫時積算温度 未取得";
      else {
        const value = `${Number(total).toLocaleString("ja-JP")}℃`;
        thermalText = complete ? `収穫時積算温度 ${value}`
          : `保存済積算温度 ${value}${partial ? "（一部取得）" : preliminary ? "（当日速報）" : legacy ? "（旧記録）" : "（要確認）"}`;
      }
    }
    let waterSummary = "";
    if (entry.tone === "water") {
      const start = entry.periodStartDate;
      const end = entry.periodEndDate;
      const range = start && end && end > start
        ? `${timelineDateParts(start).day} → ${timelineDateParts(end).day}`
        : primary.join(" / ");
      waterSummary = `${U.escapeHTML(range)}${entry.days !== "" && entry.days != null ? ` <strong class="annual-flow-duration">${U.escapeHTML(String(entry.days))}日間</strong>` : ""}`;
    }
    const facts = [];
    if (entry.editKind === "fieldWork") {
      if (row.machine && row.material && row.machine !== row.material) facts.push(`機械 ${row.machine}`);
      if (row.worker) facts.push(`作業者 ${row.worker}`);
    } else if (entry.editKind === "growth") {
      if (heading && U.number(row.panicleLengthMm, 0) > 0) facts.push(`幼穂長 ${Number(row.panicleLengthMm).toFixed(1)}mm`);
      if (row.leafColor && row.leafColor !== "-") facts.push(`葉色 ${row.leafColor}`);
    }
    if (entry.stageFact) facts.push(entry.stageFact);
    const memo = String(row.memo || row.observationSummary || "").trim();
    const extra = facts.some(fact => fact !== entry.stageFact) || Boolean(memo);
    const supplementLabel = memo ? "メモあり" : "補足あり";
    return `<article class="annual-year-flow-entry ${U.attr(entry.tone)}${entry.milestone || harvest ? " milestone" : ""}"><div class="annual-year-flow-main">
      <button type="button" class="annual-year-flow-open" data-annual-record-open-kind="${U.attr(entry.editKind)}" data-annual-record-open-id="${U.attr(id)}" data-annual-record-open-label="${U.attr(entry.label)}">
        <span class="annual-flow-category"><em aria-label="${U.attr(sourceLabel)}" class="annual-flow-category-label${milestoneBadge ? " annual-flow-milestone-badge" : ""}">${U.escapeHTML(badge)}</em>${extra ? `<span class="annual-flow-note-mark" title="${supplementLabel}"><svg role="img" aria-label="${supplementLabel}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="false"><path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z M8 8h8 M8 12h8 M8 16h5"/></svg></span>` : ""}</span>
        <span class="annual-flow-copy"><span class="annual-year-flow-title"><b>${U.escapeHTML(entry.label)}</b></span>${waterSummary || primary.length ? `<span class="annual-year-flow-detail">${waterSummary || primary.map(value => U.escapeHTML(value).replace(/(\d+日)/g, '<span class="annual-flow-day-count">$1</span>')).join("<br>")}</span>` : ""}</span>
        ${art ? `<span class="annual-flow-art scene" aria-hidden="true"><img class="annual-flow-milestone-art" src="assets/images/${art}" alt="" loading="lazy"></span>` : ""}
        ${thermalText ? `<span class="annual-flow-thermal" aria-label="${U.attr(thermalText)}">${U.escapeHTML(thermalText.replace(/^収穫時積算温度/, "積算温度"))}</span>` : ""}
      </button>
      <button type="button" class="annual-year-flow-menu" aria-label="${U.escapeHTML(entry.label)}の編集・削除" title="編集・削除" data-annual-flow-menu-kind="${U.attr(entry.editKind)}" data-annual-flow-menu-id="${U.attr(id)}" data-annual-flow-menu-label="${U.attr(entry.label)}">⋮</button>
    </div></article>`;
  }

  function fieldYearTimeline(field, year) {
    const sources = state.timelineEntriesForField
      ? state.timelineEntriesForField(field.fieldId, { year, includePlanned: false, cropYear: true })
      : { works: [], headingWorks: [], growth: [], waterPeriods: [], others: [] };
    const { works, headingWorks, growth, waterPeriods, others } = sources;
    const entries = works.map(timelineWorkEntry);

    const waterEntries = waterPeriods
      .filter((period) => !/予定/.test(String(period.status || "")) && !/予定/.test(String(period.sourceStatus || "")))
      .map(timelineWaterEntry).filter(Boolean);
    waterEntries.forEach((entry) => {
      if (entry.periodStartDate && entry.periodEndDate && entry.periodEndDate > entry.periodStartDate) {
        entry.days = entry.periodDays;
      }
      if (entry.periodStartDate && !entry.periodEndDate && entry.periodLineEndDate && entry.periodLineEndDate > entry.periodStartDate) {
        entry.days = timelineDays(entry.periodStartDate, entry.periodLineEndDate);
      }
      entries.push(entry);
      // 期間の完了日は、カードではなく帯の終点として置く。開始カードに
      // 開始・完了・日数を集約することで、同じ水管理を二度読ませない。
      if (entry.periodStartDate && entry.periodEndDate && entry.periodEndDate > entry.periodStartDate) {
        entries.push({
          ...entry,
          id: `${entry.editId}:end-marker`,
          date: entry.periodEndDate,
          label: `${entry.label} 完了`,
          detail: `${timelineDateParts(entry.periodEndDate).text}完了 / 実績${entry.periodDays}日`,
          days: "",
          periodRole: "end-marker",
          isWaterMarker: true
        });
      }
      if (entry.periodStartDate && !entry.periodEndDate && entry.periodLineEndDate && entry.periodLineEndDate > entry.periodStartDate) {
        const elapsed = timelineDays(entry.periodStartDate, entry.periodLineEndDate);
        entries.push({
          ...entry,
          id: `${entry.editId}:current-marker`,
          date: entry.periodLineEndDate,
          label: `${entry.label} 継続中`,
          detail: `${timelineDateParts(entry.periodLineEndDate).text}時点 / 継続${elapsed}日`,
          days: "",
          periodRole: "current",
          isWaterMarker: true
        });
      }
    });
    const growthFacts = growth.map((row) => ({ row, fact: observedGrowthFact(row) || {
      date: String(row.date || ""), kind: "growth-observation", label: "生育記録",
      detail: row.leafColor ? `葉色 ${row.leafColor}` : row.plantHeightCm || row.heightCm ? `草丈 ${row.plantHeightCm || row.heightCm}cm` : row.leafCount ? `葉数 ${row.leafCount}枚` : "観察記録",
      stageFact: ""
    } }));
    growthFacts.forEach(({ row, fact }) => entries.push({
      id: row.logId,
      editKind: "growth",
      reviewImportant: row.reviewImportant === true,
      date: fact.date,
      label: fact.label,
      category: fact.kind === "manual-stage" ? "現場判定" : fact.kind === "growth-observation" ? "生育記録" : "生育実測",
      tone: "growth",
      lane: "growth",
      detail: fact.detail,
      stageFact: fact.stageFact,
      milestone: fact.kind === "growth-observation" ? "" : fact.kind
    }));
    others.forEach((row) => entries.push({
      id: row.otherWorkId,
      editKind: "other",
      reviewImportant: row.reviewImportant === true,
      date: String(row.date || ""),
      label: String(row.workName || "その他の記録"),
      category: "その他",
      tone: "other",
      lane: "work",
      detail: row.quantity ? `数量 ${row.quantity}` : "その他の記録"
    }));

    if (state.millingRecordsFor) state.millingRecordsFor({ fieldId: field.fieldId, season: year }).forEach(row => {
      const total = state.millingRecordTotals(row);
      entries.push({ id: row.millingId, editKind: "milling", date: row.date, label: "籾摺り後の収量", category: "籾摺り", tone: "harvest", lane: "work",
        detail: total.kg === null ? "数量未確認" : `${total.kg}kg / ${Math.round(total.kg / 60 * 100) / 100}俵${row.fieldIds.length > 1 ? "（複数圃場合算）" : ""}` });
    });
    return entries
      .filter((entry) => isTimelineDate(entry.date) && entry.id)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.lane === "water" && b.lane === "water" ? waterRoleRank(a) - waterRoleRank(b) : 0) || String(a.category).localeCompare(String(b.category)) || String(a.label).localeCompare(String(b.label)));
  }

  function renderYearFlow(field) {
    const year = reviewYearValue();
    const entries = fieldYearTimeline(field, year);
    const planting = entries.find((entry) => entry.editKind === "fieldWork" && /田植/.test(entry.label))?.date || "";
    const harvestStatus = state.harvestStatusForField(field.fieldId, year, U.today(), { cropYear: true });
    const harvest = harvestStatus.harvested ? harvestStatus.date : "";
    const seasonDays = timelineDays(planting, harvest);
    const milestone = (label, date) => date
      ? `<span>${label}<b>${U.escapeHTML(timelineDateParts(date).day)}</b></span>`
      : `<span>${label}記録待ち</span>`;
    const timelineEntries = focusRecords(entries.filter((entry) => !entry.isWaterMarker && historyMatches(entry, field)));
    const items = timelineEntries.map((entry, index) => {
      const date = timelineDateParts(entry.date);
      const [dateYear, dateMonth, dateDay] = entry.date.split("-");
      const timeLabel = `${dateYear !== String(year) || yearValue() === "all" ? `<small class="year">${U.escapeHTML(dateYear)}年</small>` : ""}<span>${U.escapeHTML(`${Number(dateMonth)}/${Number(dateDay)}`)}</span>`;
      const isRepeatedDate = index > 0 && timelineEntries[index - 1].date === entry.date;
      const tone = entry.tone === "water" ? "water" : entry.tone === "growth" ? "growth" : entry.tone === "harvest" ? "harvest" : entry.tone === "other" ? "other" : "work";
      return `<li class="annual-year-flow-single-row ${U.attr(tone)}${isRepeatedDate ? " repeat" : ""}"><time datetime="${U.attr(entry.date)}"${isRepeatedDate ? ' class="annual-year-flow-repeat" aria-hidden="true"' : ""}>${timeLabel}<small>${U.escapeHTML(date.weekday)}</small></time><span class="annual-year-flow-rail" aria-hidden="true"><i></i></span>${renderExpandableFlowCard(field, entry, entries)}</li>`;
    }).join("");
    return `
      <section class="annual-year-flow annual-story" aria-label="${U.escapeHTML(year)}年の一年の流れ">
        <div class="annual-year-flow-season">
          ${milestone("田植え", planting)}<i></i>
          ${seasonDays !== "" ? `<span><b>${seasonDays}</b>日間</span><i></i>` : planting && harvest ? "<span>日付を確認</span><i></i>" : ""}
          ${milestone(harvest ? "稲刈り" : "収穫", harvest)}
        </div>
        ${renderRecordFocus(["重要な記録", "繰り返し作業", "すべて"])}
        <div class="annual-year-flow-head annual-story-filter-head"><h3>一年の流れ</h3><span class="annual-flow-actual-only">実績のみ</span>${renderHistoryFilter()}</div>
        ${items ? `<ol class="annual-year-flow-single">${items}</ol>` : `<div class="annual-history-empty"><p>${historyCategory === "all" ? "この表示範囲の実績はまだありません。" : "この種類の記録はまだありません。"}</p><button type="button" data-annual-history-reset>すべての記録を見る</button></div>`}
      </section>
    `;
  }

  // Read-only recorded kg totals, never annual completion, area, or yield rates.
  function harvestTotalsForFieldYear(fieldWorks, fieldId, year) {
    const result = { individualSubtotals: [], individualRecords: [], sharedRecords: [] };
    if (typeof fieldId !== "string" || !fieldId || !/^\d{4}$/.test(String(year))) return result;
    const seen = new Set();
    const subtotals = new Map();
    const bases = ["籾（乾燥前）", "籾（乾燥後）", "玄米（乾燥調製後）"];
    for (const work of Array.isArray(fieldWorks) ? fieldWorks : []) {
      if (!work || typeof work.workId !== "string" || !work.workId.trim() || seen.has(work.workId)) continue;
      // First ID wins, matching the existing detail lookup even for conflicting copies.
      seen.add(work.workId);
      if (!Array.isArray(work.fieldIds) || !work.fieldIds.includes(fieldId)
        || typeof work.date !== "string" || !isTimelineDate(work.date) || String(work.cropYear || work.date.slice(0, 4)) !== String(year)
        || !["稲刈り", "収穫"].includes(work.workName)) continue;
      const review = work.harvestReview;
      if (!review || typeof review !== "object" || Array.isArray(review)) continue;
      const ids = [...new Set(work.fieldIds)];
      const raw = review.yieldKg;
      const text = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
      const kg = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
      const basis = bases.includes(review.yieldBasis) ? review.yieldBasis : "";
      const record = { workId: work.workId, date: work.date, workName: work.workName, fieldIds: ids, yieldKg: kg, yieldBasis: basis };
      if (ids.length !== 1) {
        result.sharedRecords.push(record);
      } else {
        result.individualRecords.push(record);
        if (kg === null || !basis) continue;
        const subtotal = subtotals.get(basis) || { yieldBasis: basis, yieldKg: 0, recordCount: 0 };
        subtotal.yieldKg += kg;
        subtotal.recordCount++;
        subtotals.set(basis, subtotal);
      }
    }
    result.individualSubtotals = [...subtotals.values()];
    return result;
  }

  function renderHarvestTotals(field, year) {
    const data = state.data();
    const totals = harvestTotalsForFieldYear(data.fieldWorks, field.fieldId, year);
    const basisLabel = (basis) => basis || "測定条件未確認";
    const kgText = (kg) => String(Number(kg.toFixed(10)));
    const records = (rows) => rows.map((row) => {
      const names = row.fieldIds.map((id) => (data.fields || []).find((item) => item.fieldId === id)?.name || `圃場ID: ${id}`).join("・");
      return `<button type="button" class="annual-material-work" data-annual-record-open-kind="fieldWork" data-annual-record-open-id="${U.attr(row.workId)}" data-annual-record-open-label="${U.attr(row.workName)}"><span>${U.escapeHTML(row.date)} / ${U.escapeHTML(names)}</span><span>${U.escapeHTML(row.yieldKg === null ? "収量未記録・要確認" : `${kgText(row.yieldKg)}kg`)} / ${U.escapeHTML(basisLabel(row.yieldBasis))}</span></button>`;
    }).join("");
    return `<details class="annual-harvest-totals"><summary>収穫作業の記録量（${U.escapeHTML(String(year))}年）</summary>
      <p class="muted">記録済み分のみ。年間の全収量ではありません。</p>
      <h4>この圃場の個別記録</h4>
      ${totals.individualRecords.some((row) => !row.yieldBasis && row.yieldKg !== null) ? '<p class="muted">測定条件未確認の記録は小計対象外です。</p>' : ""}
      ${totals.individualSubtotals.map((row) => `<p>${U.escapeHTML(basisLabel(row.yieldBasis))}: ${U.escapeHTML(kgText(row.yieldKg))}kg（${row.recordCount}件）</p>`).join("") || '<p class="muted">小計対象の収量記録はありません。</p>'}
      ${records(totals.individualRecords)}
      ${totals.sharedRecords.length ? `<h4>複数圃場の共有合計記録</h4><p class="muted">複数圃場の合計です。個別小計には含みません。</p>${records(totals.sharedRecords)}` : ""}
    </details>`;
  }

  function harvestThermalDisplayStatus(row, fieldId, thermal) {
    if (row && thermalRetries.has(`${row.workId}:${fieldId}`)) return "取得中";
    const hasValue = thermal.total !== "" && thermal.total != null && Number.isFinite(Number(thermal.total));
    if (hasValue) return thermal.status && !/取得中/.test(thermal.status) ? thermal.status : "保存済み";
    const heading = row && state.headingDateForField(fieldId, U.season(row.date), row.date);
    if (!heading) return "出穂日待ち";
    const location = state.data().meta && state.data().meta.weatherLocation;
    if (!location || location.latitude == null || location.longitude == null) return "地点待ち";
    return "未取得";
  }

  function renderEndSeasonReflection(field, snapshot) {
    const harvestStatus = snapshot.harvestStatus || state.harvestStatusForField(field.fieldId, snapshot.year, U.today(), { cropYear: true });
    const latestNote = seasonNotesForReview(field.fieldId)[0] || null;
    const carryover = state.carryoverNoteForField(field.fieldId, snapshot.year);
    const legacyCarryover = String(field.nextSeasonMemo || "").trim();
    const noteStatus = latestNote
      ? `今年の気づき ${latestNote.date ? U.fd(latestNote.date) : "記録あり"}`
      : carryover ? "この年の引継ぎメモあり" : legacyCarryover ? "年度不明の旧メモあり" : "今年の気づき・引継ぎメモは未記録";
    if (!snapshot.harvest) {
      if (harvestStatus.status === "partial") return `<div class="annual-compare-check"><b>稲刈り 一部実施</b><span>${U.escapeHTML(U.fd(harvestStatus.date))} / 収穫完了は未登録</span><button type="button" class="secondary" data-annual-reflection-focus>気づき・来年メモへ</button></div>`;
      return `<div class="annual-compare-check"><b>収穫後にここで振り返る</b><span>収穫日が記録されると、この年の実績と引き継ぎメモをまとめて確認できます。</span></div>`;
    }
    const facts = [
      `収穫 ${snapshot.harvest}`,
      snapshot.yield ? `結果登録の収量 ${snapshot.yield}` : "結果登録の収量 未記録",
      snapshot.quality ? `品質 ${snapshot.quality}` : "品質 未記録",
      snapshot.panicle ? `幼穂確認 ${snapshot.panicle}` : "幼穂確認 未記録",
      snapshot.heading ? `出穂日 ${U.fd(snapshot.heading)}` : "出穂日 未記録",
      snapshot.workHours ? `作業時間 ${U.formatHours(snapshot.workHours)}` : "作業時間 未記録",
      noteStatus
    ];
    let metrics = "";
    let actions = "";
    if (harvestStatus.status === "legacy") {
      const work = state.data().fieldWorks.find((row) => harvestStatus.workIds.includes(row.workId) && row.date === harvestStatus.date);
      if (work) actions = `<button type="button" class="secondary" data-annual-harvest-confirm="${U.attr(work.workId)}" data-harvest-field="${U.attr(field.fieldId)}">この圃場の刈り取り完了を確認</button>`;
    }
    if (harvestStatus.status === "complete") {
      const work = state.data().fieldWorks.find((row) => harvestStatus.workIds.includes(row.workId) && row.date === harvestStatus.date);
      const saved = work && (work.harvestSnapshots || []).find((row) => row.fieldId === field.fieldId && row.harvestDate === harvestStatus.date);
      const thermal = saved && saved.thermal || {};
      const days = thermal.headingDate ? U.daysBetween(thermal.headingDate, harvestStatus.date) : "";
      const thermalValue = thermal.total !== "" && thermal.total !== undefined && thermal.total !== null && Number.isFinite(Number(thermal.total))
        ? `${Math.round(Number(thermal.total))}℃` : "未保存";
      metrics = `<dl class="annual-harvest-metrics"><div><dt>収穫日</dt><dd>${U.escapeHTML(timelineDateParts(harvestStatus.date).text)}</dd></div><div><dt>出穂後</dt><dd>${days !== "" && Number(days) >= 0 ? `${U.escapeHTML(days)}日` : "未記録"}</dd></div><div><dt>保存済積算</dt><dd>${U.escapeHTML(thermalValue)}</dd><small>${U.escapeHTML(harvestThermalDisplayStatus(work, field.fieldId, thermal))}</small></div></dl>`;
      if (work) {
        const yieldMissing = !work.harvestReview || work.harvestReview.yieldKg === "" || work.harvestReview.yieldKg == null;
        const busy = thermalRetries.has(`${work.workId}:${field.fieldId}`);
        actions = `${yieldMissing ? `<button type="button" class="secondary" data-annual-harvest-edit="${U.attr(work.workId)}">${(work.fieldIds || []).length > 1 ? "共有収量を入力" : "圃場収量を入力"}</button>` : ""}
          ${state.isHarvestThermalComplete(work.workId, field.fieldId) ? "" : `<button type="button" class="secondary" data-harvest-thermal-retry="${U.attr(work.workId)}" data-harvest-field="${U.attr(field.fieldId)}"${busy ? " disabled" : ""}>${busy ? "積算を取得中…" : "積算温度を再取得"}</button>${busy ? `<button type="button" class="secondary" data-harvest-thermal-cancel="${U.attr(work.workId)}" data-harvest-field="${U.attr(field.fieldId)}">取得を取消</button>` : ""}`}`;
      }
    }
    return `<div class="annual-compare-check${harvestStatus.status === "complete" ? " complete" : ""}"><b>${harvestStatus.status === "complete" ? "収穫済み・今年の一区切り" : "収穫後の振り返り（完了区分未確認）"}</b>${metrics}${actions}<details class="annual-harvest-details"><summary>結果・記録の詳細</summary><ul>${facts.map((fact) => `<li>${U.escapeHTML(fact)}</li>`).join("")}</ul></details><button type="button" class="secondary" data-annual-reflection-focus>この年のひとことを入力</button></div>`;
  }

  function compareRecordCard(entry, year, field) {
    if (!entry) return `<div class="annual-compare-record empty"><span>${U.escapeHTML(year)}年</span><b>記録なし</b><small>今年残すと、来年ここで比べられます</small></div>`;
    const date = annualListDate(entry.date, [], year) + timelineDateParts(entry.date).weekday;
    const days = entry.days !== "" && entry.days != null ? `${entry.days}日間` : "";
    const planting = state.plantingDateForField ? state.plantingDateForField(field.fieldId, year) : "";
    const dap = planting && entry.date ? timelineDays(planting, entry.date) : "";
    const endDap = planting && entry.periodEndDate ? timelineDays(planting, entry.periodEndDate) : "";
    const timing = entry.tone === "water" && endDap !== ""
      ? `${year}年 / ${date}${dap !== "" ? ` / 開始: 田植後${dap}日` : ""} / 完了: 田植後${endDap}日`
      : `${year}年 / ${date}${dap !== "" ? ` / 田植後${dap}日` : ""}`;
    return `<button type="button" class="annual-compare-record ${U.attr(entry.tone || "work")}" data-annual-record-open-kind="${U.attr(entry.editKind)}" data-annual-record-open-id="${U.attr(entry.editId || entry.id)}" data-annual-record-open-label="${U.attr(entry.label)}"><span>${U.escapeHTML(timing)}</span><b>${U.escapeHTML(entry.label)}</b><small>${U.escapeHTML(entry.detail || "記録あり")}${days ? ` / ${U.escapeHTML(days)}` : ""}</small><strong aria-hidden="true">〉</strong></button>`;
  }

  function milestoneEntry(entries, pattern) {
    return entries.find((entry) => !entry.isWaterMarker && pattern.test(`${entry.category || ""} ${entry.label || ""}`)) || null;
  }

  function compareEntriesForFilter(field, year, filter) {
    const entries = fieldYearTimeline(field, year)
      .filter(entry => !entry.isWaterMarker && isTimelineDate(entry.date) && entry.date <= U.today()
        && !(entry.editKind === "fieldWork" && /計画/.test(entry.label)));
    if (filter === "work") return entries.filter((entry) => entry.lane === "work" && entry.tone !== "harvest" && !/田植/.test(String(entry.label || "")));
    if (filter === "water") return entries.filter((entry) => entry.tone === "water");
    if (filter === "growth") return entries.filter((entry) => entry.tone === "growth");
    if (filter === "harvest") return entries.filter((entry) => entry.tone === "harvest");
    if (filter === "milestones") return entries.filter((entry) => /田植|中干し|幼穂|出穂|収穫|稲刈/.test(`${entry.category || ""} ${entry.label || ""}`));
    return entries;
  }

  function renderUsedMaterials(field, targetYear) {
    const year = targetYear || yearValue();
    const esc = U.escapeHTML;
    const today = U.today();
    const included = work => isArchivedActualWork(work) && isTimelineDate(work.date) && work.date <= today
      && !/計画/.test(work.workName) && (!field || (work.fieldIds || []).includes(field.fieldId));
    if (year === "all") {
      const years = unique(state.data().fieldWorks.filter(work => included(work) && (work.materialId || String(work.material || "").trim()))
        .map(work => state.cropYearForRecord ? state.cropYearForRecord(work) : U.dateYear(work.date)))
        .filter(value => /^\d{4}$/.test(String(value))).sort().reverse();
      return years.map(value => `<section class="annual-usage-year"><h4>${esc(value)}年産</h4>${renderUsedMaterials(field, String(value))}</section>`).join("")
        || '<p class="muted">資材使用記録はありません。</p>';
    }
    const groups = state.materialUsageForYear(year, { cropYear: true }).map(group => ({
      ...group, works: group.works.filter(included)
    })).filter(group => group.works.length);
    if (!groups.length) return '<p class="muted">この年の資材使用記録はありません。</p>';

    const materials = new Map(state.data().materials.map(item => [item.materialId, item]));
    const uses = groups.flatMap(group => group.works);
    const fields = new Set(uses.flatMap(work => work.targetScope === "offField" ? [] : work.fieldIds || []).filter(Boolean));
    return `<div class="annual-usage-list">
      <div class="annual-usage-totals">
        <span>使用資材 <b>${groups.length}</b> 種類</span>
        <span>延べ <b>${uses.length}</b> 回</span>
        <span><b>${fields.size}</b> 圃場</span>
      </div>
      ${groups.map(group => renderUsageGroup(group, materials.get(group.materialId)?.category, year, field)).join("")}
    </div>`;
  }

  function renderUsageGroup(group, category, year, field) {
    const protection = ["防除剤", "殺虫殺菌剤", "殺虫剤", "殺菌剤"].includes(category);
    const image = category === "除草剤" ? "annual-story/schedule-herbicide.png"
      : category === "肥料" ? "annual-story/watercolor-fertilizer.png"
      : protection ? "material-review/materials-rice.png" : "";
    return `<details class="annual-usage-group" data-annual-usage-group="${U.attr(`${year}:${group.key}`)}" data-category="${protection ? "防除剤" : U.attr(category || "")}">
      <summary>
        <span class="annual-usage-copy">
          <b>${U.escapeHTML(group.name)}</b>
          <span><em>${U.escapeHTML(category || "未分類")}</em><span>使用<strong>${group.works.length}</strong>回</span></span>
        </span>
        ${image ? `<img class="annual-usage-art" src="assets/images/${image}" alt="" loading="lazy">` : ""}
        ${fieldPickerIcons.down}
      </summary>
      ${group.works.map(work => renderMaterialUse(work, year, field)).join("")}
    </details>`;
  }

  function renderMaterialUse(work, year, field) {
    const fieldId = field ? field.fieldId : (work.fieldIds || []).find(id => state.field(id));
    const offField = work.targetScope === "offField";
    const names = offField ? "圃場外" : (work.fieldIds || []).map(id => state.field(id)?.name || id).join("・") || "圃場未設定";
    return `<button type="button" class="annual-material-work" data-annual-record-open-kind="fieldWork" data-annual-record-open-id="${U.attr(work.workId)}" data-annual-record-open-label="${U.attr(work.workName)}" ${!field && fieldId && !offField ? `data-annual-material-field="${U.attr(fieldId)}"` : ""} ${!fieldId && !offField ? "disabled" : ""}>
      <time datetime="${U.attr(work.date)}">${U.escapeHTML(annualListDate(work.date, [], year))}</time>
      <span><b>${U.escapeHTML(work.workName || "作業")}</b><small>${U.escapeHTML(names)}</small></span>
      ${fieldPickerIcons.next}
    </button>`;
  }

  function renderReviewOverview(field) {
    const year = reviewYearValue();
    const previousYear = String(Number(year) - 1);
    return `
      ${renderYearFlow(field)}
      <button type="button" class="annual-shipment-entry annual-harvest-entry" data-annual-results><img src="assets/images/light-icons/rice-sack.png" alt=""><span><b>収穫・出荷</b><small>${U.escapeHTML(year)}年産 / ${U.escapeHTML(varietyName(field))}</small></span><span aria-hidden="true">›</span></button>
      ${renderHarvestRecap(field, year)}
      <button type="button" class="annual-compare-compact-link" data-annual-open-compare>この圃場を「年の比較」で見る <span aria-hidden="true">›</span></button>
      ${RiceOS.materialReview ? RiceOS.materialReview.renderEntry(field, year) : renderUsedMaterials(field)}
      ${renderSeasonNotes(field)}
      ${renderCarryoverNotes(field)}
    `;
  }

  function renderHarvestRecap(field, year) {
    const works = state.data().fieldWorks.filter(work => (work.fieldIds || []).includes(field.fieldId)
      && String(state.cropYearForRecord(work)) === String(year) && state.isActualFieldWork(work)
      && isTimelineDate(work.date) && work.date <= U.today()
      && /稲刈り|収穫/.test(String(work.workName || "")) && !/落水/.test(String(work.workName || ""))
      && annualRecordTarget(field, "fieldWork", work.workId)?.row === work)
      .map(raw => ({ raw, date: raw.date, id: raw.workId }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.id).localeCompare(String(b.id)));
    if (!works.length) return "";
    const work = works[0].raw;
    const model = RiceOS.harvestReview.describe(work, field.fieldId);
    const esc = U.escapeHTML, thermal = model.metrics.thermal;
    const status = work.harvestStatusByField && work.harvestStatusByField[field.fieldId];
    const statusLabel = status === "partial" ? "一部刈取（圃場全体の完了ではありません）"
      : status === "complete" ? "この圃場の刈取完了を記録済み" : "刈取完了区分は未確認";
    const reference = value => value.available
      ? `${value.labelText}（${U.fd(value.range.start)} ～ ${U.fd(value.range.end)}）`
      : "比較できる事前記録なし";
    return `<section class="harvest-recap" aria-label="収穫の振り返り">
      <header><span>${esc(year)}年産 / ${esc(field.name)}</span><h3>収穫の振り返り</h3><p>${esc(U.fd(work.date))}の稲刈り${works.length > 1 ? "（この年の最新記録）" : ""}</p><p data-harvest-recap-status>${esc(statusLabel)}</p></header>
      <div class="harvest-recap-assessment"><small>現場での最終判断</small><strong>${esc(model.assessment.recorded ? model.assessment.label : "評価未登録")}</strong>${model.timing.delayReasonLabel ? `<p>時期がずれた理由：${esc(model.timing.delayReasonLabel)}</p>` : ""}${model.timing.memo ? `<p>${esc(model.timing.memo)}</p>` : ""}</div>
      <dl class="harvest-recap-numbers"><div><dt>作業に記録した収量</dt><dd>${model.metrics.kg === null ? "未登録" : `${esc(model.metrics.kg)} kg`}</dd><small>${esc(model.metrics.scopeLabel)} / ${esc(model.metrics.basis || "測定条件未登録")}</small></div><div><dt>収穫時の出穂後積算温度</dt><dd>${thermal.available ? `${esc(Math.round(thermal.total))} ℃` : "未確認"}</dd><small>${esc(thermal.label)}${thermal.legacy && thermal.partial ? " / 一部欠測・取得済み分のみ" : ""}</small></div></dl>
      <details class="harvest-recap-reference"><summary>データ上の参考比較</summary><p>保存した見通し：${esc(reference(model.comparison.day))}</p><p>積算温度の目安：${esc(reference(model.comparison.thermal))}</p><small>現場の適期判断とは別の参考情報です。</small></details>
      ${model.summaryLines.length ? `<details><summary>来年に引き継ぐ材料</summary><ul class="harvest-handoff-facts">${model.summaryLines.map(line => `<li>${esc(line)}</li>`).join("")}</ul></details>` : '<p class="muted">現場の評価や気づきは、稲刈り詳細から記録できます。</p>'}
      <button type="button" class="secondary" data-annual-harvest-edit="${U.attr(work.workId)}" data-harvest-edit-section="reason">${model.timing.delayReason || model.timing.memo ? "刈り取りの理由・事情を編集" : "刈り取りが遅れた理由を記入"}</button>
      <button type="button" class="secondary" data-annual-harvest-detail="${U.attr(work.workId)}">稲刈りの詳細・評価を確認 <span aria-hidden="true">›</span></button>
    </section>`;
  }

  function renderHarvestTimingComparison(field) {
    const records = state.harvestTimingComparisonFor ? state.harvestTimingComparisonFor(field.fieldId) : [];
    const years = [...new Set(records.map(row => row.season))].sort().reverse();
    const labels = { early: "早かった", appropriate: "適期", late: "遅かった", pending: "判断保留" };
    const harvestLabels = { complete: "刈取完了", partial: "一部刈取" };
    const thermalText = (thermal) => {
      if (!thermal) return "未保存";
      if (thermal.status === "unknown") return "計算条件未確認（詳細で確認）";
      const value = thermal.total !== "" && thermal.total != null && Number.isFinite(Number(thermal.total));
      return value ? `${Math.round(Number(thermal.total) * 10) / 10}℃${["missing", "partial"].includes(thermal.status) ? "（取得済み分のみ）" : ""}` : "未取得";
    };
    const idealText = (row) => {
      const dates = [...new Set([row.idealStartDate, row.idealEndDate].filter(Boolean))];
      return dates.length ? dates.map(date => annualRecordDate(date)).join(" ～ ") : row.assessment === "appropriate" ? "刈取日を適期と評価" : "未記録";
    };
    const endpointText = (thermal) => {
      if (!thermal) return "未保存";
      if (!thermal.current) return "条件変更・再計算待ち";
      const statuses = { future: "気象実績待ち", "no-heading": "出穂日待ち", "no-location": "地点待ち", "fetch-failed": "取得失敗", "invalid-range": "期間を確認" };
      return (thermal.endpoints || []).map(endpoint => `${annualRecordDate(endpoint.date)}: ${statuses[endpoint.status] || thermalText(endpoint)}`).join(" / ") || "未保存";
    };
    return `<section class="annual-harvest-timing-comparison" data-harvest-timing-comparison aria-label="刈取時期の年別比較">
      <div class="annual-compare-section-head"><div><span>この圃場の記録</span><h4>刈取時期を年ごとに振り返る</h4></div><small>全年度</small></div>
      <p class="muted">実際の刈取日と、現場で見立てた適期を分けて表示します。評価未登録の年を自動評価しません。</p>
      ${years.length ? years.map(year => `<div class="annual-harvest-timing-year"><h5>${U.escapeHTML(year)}年 <small>${records.filter(row => row.season === year).length}件の刈取記録</small></h5>
        <div class="annual-harvest-timing-grid">${records.filter(row => row.season === year).map(row => `<button type="button" class="annual-harvest-timing-card" data-harvest-timing-comparison-record="${U.attr(row.workId)}" data-annual-record-open-kind="fieldWork" data-annual-record-open-id="${U.attr(row.workId)}" data-annual-record-open-label="稲刈り">
          <span class="annual-harvest-timing-card-head"><b>稲刈り ${U.escapeHTML(annualRecordDate(row.actualDate))}</b><span class="annual-harvest-timing-assessment ${U.attr(row.assessment || "unrecorded")}">${U.escapeHTML(labels[row.assessment] || "評価未登録")}</span><span aria-hidden="true">›</span></span>
          <span class="annual-harvest-timing-reference">${U.escapeHTML(harvestLabels[row.harvestStatus] || "完了区分未確認")}</span>
          <span class="annual-harvest-timing-pair"><span><small>実際の刈取日</small><b>${U.escapeHTML(annualRecordDate(row.actualDate))}</b></span><span><small>見立てた適期</small><b>${U.escapeHTML(idealText(row))}</b></span></span>
          <span class="annual-harvest-timing-temperature"><small>刈取日の保存済み積算</small><b>${U.escapeHTML(thermalText(row.actualThermal))}</b>${row.actualThermal && row.actualThermal.startDate && row.actualThermal.expectedDays > 0 ? `<small>起点 ${U.escapeHTML(annualRecordDate(row.actualThermal.startDate))} / 取得 ${U.escapeHTML(row.actualThermal.count)} / ${U.escapeHTML(row.actualThermal.expectedDays)}日</small>` : ""}${row.actualThermal && row.actualThermal.source ? `<small>取得元: ${U.escapeHTML(row.actualThermal.source)}</small>` : ""}</span>
          <span class="annual-harvest-timing-temperature"><small>見立てた適期の積算</small><b>${U.escapeHTML(endpointText(row.idealThermal))}</b>${row.idealThermal && row.idealThermal.current && row.idealThermal.startDate ? `<small>起点 ${U.escapeHTML(annualRecordDate(row.idealThermal.startDate))}（出穂翌日）</small>` : ""}</span>
          ${row.varietyName ? `<span class="annual-harvest-timing-reference">${row.varietySource === "assessment-current-master" ? "評価入力時の品種情報" : "品種参照（出典未確認）"}: ${U.escapeHTML(row.varietyName)}</span>` : ""}
          ${row.memo ? `<span class="annual-harvest-timing-memo">${U.escapeHTML(row.memo)}</span>` : ""}
        </button>`).join("")}</div></div>`).join("") : '<div class="empty">刈取記録はまだありません。稲刈りを残すと、翌年ここで時期を比べられます。</div>'}
      <p class="muted">見立てた適期の積算は過去気象モデルの参考値です。欠測は取得済み分のみ。取得日数・根拠・再取得は各記録の詳細で確認できます。</p>
    </section>`;
  }

  function renderHarvestForecastComparison(field) {
    const rows = state.harvestForecastComparisonFor ? state.harvestForecastComparisonFor(field.fieldId) : [];
    const rangeText = range => range ? `${annualRecordDate(range.start)} ～ ${annualRecordDate(range.end)}` : "未保存";
    const differenceText = value => value ? `${value.label}${value.days ? `: ${Math.abs(value.days)}日${value.days < 0 ? "早い" : "遅い"}` : ""}` : "見立てた適期は未記録";
    const model = (label, comparison, range) => `<div class="annual-forecast-model"><b>${label}</b><span>${U.escapeHTML(rangeText(range))}</span>${comparison.available ? `<small>実際の刈取: ${U.escapeHTML(differenceText(comparison.actual))}</small><small>現場の見立て: ${U.escapeHTML(differenceText(comparison.ideal))}</small>` : `<small>${U.escapeHTML(comparison.reason)}</small>`}</div>`;
    const delays = { rain: "雨", surface: "圃場の乾き", machine: "機械", schedule: "作業都合", other: "その他" };
    return `<details class="annual-harvest-forecast-comparison" data-harvest-forecast-comparison><summary>保存した見通しと実績 <small>${rows.length}件</small></summary><p class="muted">事前に保存した参考幅と、刈取日・現場の見立てを別々に比較します。範囲内でも適期だったと自動判断しません。</p>${rows.slice().reverse().map(row => `<article data-harvest-forecast-record="${U.attr(row.workId)}"><h5>${U.escapeHTML(row.season)}年 / 稲刈り ${U.escapeHTML(annualRecordDate(row.actualDate))}</h5><p>${row.harvestStatus === "partial" ? "一部刈取" : row.harvestStatus === "complete" ? "刈取完了" : "完了区分未確認"}${row.delayReason ? ` / 記録された日程の事情: ${delays[row.delayReason]}` : ""}</p>${row.forecast ? `<small>保存見通しの基準日: ${U.escapeHTML(annualRecordDate(row.forecast.asOf))}</small>${model("日数ベース", row.dayComparison, row.forecast.harvestRange)}${model("積算温度の参考幅", row.thermalComparison, row.forecast.basis && row.forecast.basis.thermalProjection && row.forecast.basis.thermalProjection.range)}` : '<p>事前の見通し記録なし</p>'}${row.exclusions.length ? `<details><summary>比較に使わなかった記録 ${row.exclusions.length}件</summary>${[...new Set(row.exclusions.map(item => item.reason))].map(reason => `<p>${U.escapeHTML(reason)}</p>`).join("")}</details>` : ""}<button type="button" data-annual-record-open-kind="fieldWork" data-annual-record-open-id="${U.attr(row.workId)}" data-annual-record-open-label="稲刈り">刈取記録の詳細 ›</button></article>`).join("") || '<p class="empty">刈取記録が残ると、ここで保存した見通しと比較できます。</p>'}</details>`;
  }

  function renderHarvestVarietyComparison(field) {
    const comparison = state.harvestVarietyComparisonFor ? state.harvestVarietyComparisonFor(field.fieldId) : { rows: [], excluded: [] };
    const labels = { early: "早かった", appropriate: "適期", late: "遅かった" };
    const delays = { rain: "雨", surface: "圃場の乾き", machine: "機械", schedule: "作業都合", other: "その他" };
    const dateRange = row => row.idealStartDate ? [...new Set([row.idealStartDate, row.idealEndDate].filter(Boolean))].map(annualRecordDate).join(" ～ ") : "未記録";
    const dayRange = row => row.idealDaysMin !== "" && row.idealDaysMin != null ? `${row.idealDaysMin}${row.idealDaysMax !== row.idealDaysMin ? ` ～ ${row.idealDaysMax}` : ""}日` : "出穂実測の根拠待ち";
    return `<details class="annual-harvest-variety-comparison" data-harvest-variety-comparison><summary>同じ品種の刈取記録 <small>${comparison.rows.length}件</small></summary><p class="muted">比較基準: この圃場の現在の品種設定「${U.escapeHTML(comparison.varietyName || "未確認")}」。評価入力時の品種参照が一致する記録です。過去年の栽培品種確定ではありません。</p><p class="muted">圃場ごとの条件差を含む振り返り資料です。他の圃場の評価を予測へ自動採用しません。</p>${comparison.rows.slice().reverse().map(row => `<article data-harvest-variety-record="${U.attr(row.workId)}" data-harvest-variety-field="${U.attr(row.fieldId)}"><div class="annual-variety-record-head"><h5>${U.escapeHTML(row.fieldName)} <small>${U.escapeHTML(row.season)}年${row.currentField ? " / この圃場" : ""}</small></h5><span>${labels[row.assessment]}</span></div><div class="annual-variety-record-pair"><div><small>実際の刈取</small><b>${U.escapeHTML(annualRecordDate(row.actualDate))}</b><small>${row.daysAfterHeading !== "" && row.daysAfterHeading != null ? `出穂から${U.escapeHTML(row.daysAfterHeading)}日` : "出穂実測の根拠待ち"}</small></div><div><small>現場で見立てた適期</small><b>${U.escapeHTML(dateRange(row))}</b><small>${U.escapeHTML(dayRange(row))}${row.idealUsesActualDate ? " / 刈取日を適期と評価" : ""}</small></div></div>${row.delayReason ? `<p>記録された日程の事情: ${U.escapeHTML(delays[row.delayReason])}</p>` : ""}${row.memo ? `<p class="annual-variety-record-memo">${U.escapeHTML(row.memo)}</p>` : ""}<button type="button" data-annual-record-open-kind="fieldWork" data-annual-record-open-id="${U.attr(row.workId)}" data-annual-record-field="${U.attr(row.fieldId)}" data-annual-record-open-label="稲刈り">${U.escapeHTML(row.fieldName)}の刈取記録 ›</button></article>`).join("") || '<p class="empty">比較できる評価付き刈取記録はまだありません。刈取記録に現場の評価を残すと、ここで見比べられます。</p>'}${comparison.excluded.length ? `<details><summary>比較参照に含めなかった記録 ${comparison.excluded.length}件</summary>${comparison.excluded.slice().reverse().map(row => `<p>${U.escapeHTML(row.fieldName)} / ${U.escapeHTML(row.season)}年: ${U.escapeHTML(row.reason)}</p>`).join("")}</details>` : ""}</details>`;
  }

  function renderWorkTimingComparison(field, year) {
    if (!state.annualWorkTimingComparisonFor) return "";
    const comparison = state.annualWorkTimingComparisonFor(field.fieldId, year);
    if (!comparison) return "";
    const delta = days => days === null || days === undefined || !Number.isFinite(days)
      ? "両年の実績がそろっていないため比較できません" : days === 0 ? "前年と同じ時期" : `前年より${Math.abs(days)}日${days > 0 ? "遅い" : "早い"}`;
    const period = (side, cropYear) => {
      if (!side || !side.count) return `<div class="annual-work-timing-side"><small>${cropYear}年産</small><b>実績なし</b></div>`;
      return `<div class="annual-work-timing-side"><small>${cropYear}年産 / ${side.count}件</small><b>${U.escapeHTML(annualRecordDate(side.firstDate))}</b>${side.lastDate !== side.firstDate ? `<span>～ ${U.escapeHTML(annualRecordDate(side.lastDate))}</span>` : ""}</div>`;
    };
    return `<section class="annual-work-timing" data-annual-work-timing>
      <header><h4>作業時期を前年と比べる</h4><small>実施日で比較・対象年産で分類</small></header>
      <p>締め日では区切りません。複数回の作業は初回と最終日を比べます。時期の早い・遅いは良し悪しの評価ではありません。</p>
      <small>日数差は年産に対する暦上の位置で比較します。うるう日は除き、2/29は2/28と同じ位置として扱います。</small>
      ${(comparison.excluded || []).length ? `<p>${comparison.excluded.length}件は日付不正・未来日のため比較対象外です。元の記録は変更していません。</p>` : ""}
      ${(comparison.rows || []).map(row => `<article data-work-timing="${U.attr(row.key)}"><h5>${U.escapeHTML(row.label)}</h5><div class="annual-work-timing-pair">${period(row.previous, comparison.previousYear)}${period(row.current, comparison.year)}</div><p class="annual-work-timing-delta">初回：${U.escapeHTML(delta(row.firstDeltaDays))}${(row.current?.count > 1 || row.previous?.count > 1) ? `<br>最終：${U.escapeHTML(delta(row.lastDeltaDays))}` : ""}</p><details><summary>元の作業記録を確認</summary>${[[comparison.year,row.current],[comparison.previousYear,row.previous]].map(([cropYear,side]) => (side?.records || []).map(record => `<button type="button" class="annual-work-timing-record" data-annual-record-open-kind="fieldWork" data-annual-record-open-id="${U.attr(record.workId)}" data-annual-record-open-label="${U.attr(record.workName)}"><span>${cropYear}年産 / ${U.escapeHTML(annualRecordDate(record.date))}</span><b>${U.escapeHTML(record.workName)}</b><span aria-hidden="true">›</span></button>`).join("")).join("")}</details></article>`).join("") || '<p class="muted">比較できる作業実績はまだありません。実施日と対象年産を残すと、ここで比べられます。</p>'}
    </section>`;
  }

  function renderComparisonExperience(field) {
    const currentYear = reviewYearValue();
    const previousYear = String(Number(currentYear) - 1);
    const current = fieldYearSnapshot(field, currentYear);
    const previous = fieldYearSnapshot(field, previousYear);
    const currentCarryover = state.carryoverNoteForField(field.fieldId, currentYear);
    const previousCarryover = state.carryoverNoteForField(field.fieldId, previousYear);
    const currentEntries = compareEntriesForFilter(field, currentYear, "all");
    const previousEntries = compareEntriesForFilter(field, previousYear, "all");
    const heading = entries => entries.find(entry => entry.label === "出穂確認" && entry.editKind === "growth")?.date;
    const dryDays = entries => {
      const entry = entries.find(item => item.tone === "water" && /中干し/.test(item.label));
      return entry && isTimelineDate(entry.periodEndDate) && entry.periodEndDate <= U.today()
        && Number.isFinite(entry.periodDays) ? entry.periodDays : null;
    };
    const harvest = year => {
      const result = state.harvestStatusForField(field.fieldId, year, U.today(), { cropYear: true });
      return result.status === "complete" ? result.date : "";
    };
    const dateText = date => isTimelineDate(date) ? `${Number(date.slice(5,7))}/${Number(date.slice(8,10))}` : "";
    const highlight = (label, tone, a, b, delta, before, after) => `<article class="annual-compare-highlight" data-tone="${tone}"><div><b>${label}</b><small>${delta === null ? "比較対象なし" : delta === 0 ? "前年と同じ" : `前年より${Math.abs(delta)}日${delta < 0 ? before : after}`}</small></div>${[[currentYear,a],[previousYear,b]].map(([year,value]) => `<div><span>${U.escapeHTML(year)}年</span><strong${value ? "" : " data-compare-missing"}>${U.escapeHTML(value || "未記録")}</strong></div>`).join("")}</article>`;
    const dateHighlight = (label,tone,a,b) => highlight(label,tone,dateText(a),dateText(b),
      dateText(a) && dateText(b) && a.slice(0,4) === currentYear && b.slice(0,4) === previousYear
        ? U.daysBetween(`2000-${b.slice(5)}`, `2000-${a.slice(5)}`) : null,"早い","遅い");
    const aDry = dryDays(currentEntries), bDry = dryDays(previousEntries);
    const milestones = [["田植え", /田植/], ["中干し", /中干し/], ["幼穂確認", /幼穂/], ["出穂", /出穂/], ["収穫", /収穫|稲刈/]];
    const filters = [["milestones", "季節の節目"], ["all", "すべて"], ["work", "その他の作業"], ["water", "水管理"], ["growth", "生育"], ["harvest", "収穫"]];
    const history = (entries, year) => entries.length ? entries.map((entry) => compareRecordCard(entry, year, field)).join("") : `<div class="annual-compare-record empty"><span>${U.escapeHTML(year)}年</span><b>該当する記録なし</b><small>条件を変えるか、次の作業で残しましょう</small></div>`;
    return `
      <section class="annual-compare-experience" aria-label="${U.escapeHTML(field.name)}の今年と前年の比較">
        <div class="annual-compare-experience-head annual-compare-art-head"><div><span>圃場名</span><h3>${U.escapeHTML(field.name)}</h3></div><img class="annual-compare-banner" src="assets/images/annual-story/year-comparison-watercolor.png" alt=""></div>
        ${closureDraft && topView === "compare" ? '<button type="button" class="annual-reflection-link" data-annual-close-compare>年度の締めに戻る</button>' : ""}
        ${renderComparisonYears(currentYear, previousYear)}
        ${dateHighlight("出穂","green",heading(currentEntries),heading(previousEntries))}
        ${highlight("中干し","blue",aDry === null ? "" : `${aDry}日間`,bDry === null ? "" : `${bDry}日間`,aDry === null || bDry === null ? null : aDry-bDry,"短い","長い")}
        ${dateHighlight("稲刈り","gold",harvest(currentYear),harvest(previousYear))}
        <details class="annual-compare-more"${comparisonExpanded ? " open" : ""}><summary>記録を読み比べる</summary>
        ${renderWorkTimingComparison(field, currentYear)}
        ${renderWorkTimingReviews(field, currentYear)}
        ${renderSettingExperiments(field, currentYear)}
        ${renderHarvestTimingComparison(field)}
        ${renderHarvestForecastComparison(field)}
        ${renderHarvestVarietyComparison(field)}
        <section class="annual-compare-milestones"><div class="annual-compare-section-head"><div><span>季節の節目</span><h4>今年と前年の歩み</h4></div><small>実績のみ</small></div>${milestones.map(([label, pattern]) => `<article><span>${U.escapeHTML(label)}</span><div>${compareRecordCard(milestoneEntry(currentEntries, pattern), currentYear, field)}${compareRecordCard(milestoneEntry(previousEntries, pattern), previousYear, field)}</div></article>`).join("")}</section>
        <section class="annual-compare-history"><div class="annual-compare-section-head"><div><span>比べたい履歴</span><h4>記録を読み比べる</h4></div><small>${U.escapeHTML(currentYear)}年 ⇄ ${U.escapeHTML(previousYear)}年</small></div><div class="annual-compare-filter-row">${filters.map(([id, label]) => `<button type="button" class="${compareFilter === id ? "active" : ""}" data-annual-compare-filter="${U.attr(id)}">${U.escapeHTML(label)}</button>`).join("")}</div><div class="annual-compare-history-grid"><div><b>${U.escapeHTML(currentYear)}年</b>${history(compareEntriesForFilter(field, currentYear, compareFilter), currentYear)}</div><div><b>${U.escapeHTML(previousYear)}年</b>${history(compareEntriesForFilter(field, previousYear, compareFilter), previousYear)}</div></div></section>
        ${renderAnnualPhotoComparison(field)}
        </details>
        <h4 class="annual-compare-handoff-title">来年への引き継ぎ</h4>
        <section class="annual-compare-memos"><div><span>${U.escapeHTML(currentYear)}年の引き継ぎ</span><b>${U.escapeHTML(currentCarryover?.text || "まだ記録がありません")}</b></div><div><span>${U.escapeHTML(previousYear)}年の引き継ぎ</span><b>${U.escapeHTML(previousCarryover?.text || "前年のメモはありません")}</b></div></section>
      </section>
    `;
  }

  function renderYearCompare(field) {
    if (reviewView === "compare") return renderComparisonExperience(field);
    return renderReviewOverview(field);
  }

  // Kept temporarily as an internal reference while the comparison surface
  // settles; the active UI is rendered by renderComparisonExperience above.
  function renderLegacyCompareData(field, statusOverview) {
    const currentYear = yearValue() === "all" ? String(new Date().getFullYear()) : String(yearValue());
    const previousYear = String(Number(currentYear) - 1);
    const current = fieldYearSnapshot(field, currentYear);
    const previous = fieldYearSnapshot(field, previousYear);
    const rows = [
      ["田植え日", snapshotText(current.planting), snapshotText(previous.planting)],
      ["苗箱数", snapshotText(current.trays, "箱"), snapshotText(previous.trays, "箱")],
      ["中干し", snapshotText(current.dry), snapshotText(previous.dry)],
      ["間断灌水", snapshotText(current.intermittent), snapshotText(previous.intermittent)],
      ["深水管理", snapshotText(current.deepWater), snapshotText(previous.deepWater)],
      ["幼穂確認", snapshotText(current.panicle), snapshotText(previous.panicle)],
      ["出穂日", snapshotText(current.heading), snapshotText(previous.heading)],
      ["作業時間（圃場配賦）", current.workHours ? U.formatHours(current.workHours) : "未記録", previous.workHours ? U.formatHours(previous.workHours) : "未記録"],
      ["資材使用", snapshotText(current.materials), snapshotText(previous.materials)],
      ["収穫日", snapshotText(current.harvest), snapshotText(previous.harvest)],
      ["収穫量", snapshotText(current.yield), snapshotText(previous.yield)],
      ["10a当たり収量", snapshotText(current.yieldPer10a), snapshotText(previous.yieldPer10a)],
      ["品質", snapshotText(current.quality), snapshotText(previous.quality)],
      ["写真", current.photos ? `${current.photos}枚` : "未記録", previous.photos ? `${previous.photos}枚` : "未記録"]
    ];
    const keyLabels = new Set(["田植え日", "中干し", "幼穂確認", "出穂日", "収穫量"]);
    const keyRows = rows.filter((row) => keyLabels.has(row[0]));
    const detailRows = rows.filter((row) => !keyLabels.has(row[0]));
    const missing = rows.filter((row) => row[1] === "未記録").map((row) => row[0]);
    return `
      <section class="annual-compare-card">
        <div class="annual-compare-head"><div><span>来年につなぐ比較</span><h3>${U.escapeHTML(currentYear)}年と${U.escapeHTML(previousYear)}年</h3></div><small>${U.escapeHTML(field.name)} / ${U.escapeHTML(varietyName(field))}</small></div>
        <div class="annual-compare-table"><div class="annual-compare-row annual-compare-label"><b>比較項目</b><b>${U.escapeHTML(currentYear)}年</b><b>${U.escapeHTML(previousYear)}年</b></div>${keyRows.map((row) => `<div class="annual-compare-row"><span>${U.escapeHTML(row[0])}</span><b class="${row[1] === "未記録" ? "missing" : ""}">${U.escapeHTML(row[1])}</b><b class="${row[2] === "未記録" ? "missing" : ""}">${U.escapeHTML(row[2])}</b></div>`).join("")}</div>
        <details class="annual-compare-details"><summary>すべての比較項目を見る (${detailRows.length})</summary><div class="annual-compare-table">${detailRows.map((row) => `<div class="annual-compare-row"><span>${U.escapeHTML(row[0])}</span><b class="${row[1] === "未記録" ? "missing" : ""}">${U.escapeHTML(row[1])}</b><b class="${row[2] === "未記録" ? "missing" : ""}">${U.escapeHTML(row[2])}</b></div>`).join("")}</div></details>
        ${renderYearFlow(field)}
        ${missing.length ? `<div class="annual-compare-check"><b>翌年比較のため、今年はここを残す</b><span>${U.escapeHTML(missing.join(" / "))}</span></div>` : '<div class="annual-compare-check complete"><b>比較に必要な基本記録がそろっています</b><span>来年の判断材料として使えます</span></div>'}
        ${renderSeasonNotes(field)}
        ${renderCarryoverNotes(field)}
      </section>
    `;
  }

  function renderAnnualFieldSwitcher(field, story, journal = false) {
    const fieldOptions = state.activeFields()
      .slice()
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ja"))
      .map((item) => `<option value="${U.attr(item.fieldId)}" ${item.fieldId === field.fieldId ? "selected" : ""}>${U.escapeHTML(item.name)}${item.areaA ? ` / ${U.escapeHTML(String(item.areaA))}a` : ""}</option>`)
      .join("");
    const viewYear = yearValue() === "all" ? "全年度" : `${yearValue()}年産`;
    if (journal) return `<label class="journal-field"><b>${U.escapeHTML(field.name)}</b>${fieldPickerIcons.down}<select data-annual-field-switch aria-label="振り返る圃場を選択">${fieldOptions}</select></label>`;
    if (story) {
      const label = yearValue() === "all" ? `全年度 / ${reviewYearValue()}年産` : viewYear;
      return `<div class="annual-log-mast">
        <header class="annual-story-watercolor-head">
          <img src="assets/images/annual-story/log/paddy.webp" alt="">
          <div class="annual-log-kicker">振り返り <i>/</i> 圃場の一年</div>
          <label class="annual-field-switcher annual-log-field">
            <b>${U.escapeHTML(field.name)}</b>${fieldPickerIcons.down}
            <select data-annual-field-switch aria-label="振り返る圃場を選択">${fieldOptions}</select>
          </label>
          <p class="annual-flow-field-context">${U.escapeHTML(varietyName(field))}${field.areaA ? `<span>${U.escapeHTML(field.areaA)}a</span>` : ""}</p>
          <div class="annual-log-tools">
            <label class="annual-log-year"><span data-annual-view-year>${U.escapeHTML(label)}${closureDraft ? "" : fieldPickerIcons.down}</span></label>
            <button type="button" class="annual-field-settings-link" data-annual-field-settings>圃場の設定${fieldPickerIcons.next}</button>
          </div>
        </header>
      </div>`;
    }
    return `<label class="annual-field-switcher"><span><b data-annual-view-year>閲覧：${U.escapeHTML(viewYear)}</b><small>圃場を切替</small></span><select data-annual-field-switch aria-label="振り返る圃場を選択">${fieldOptions}</select></label>`;
  }

  function renderFieldDetail(field) {
    const detailYear = reviewYearValue();
    const planting = state.plantingDateForField
      ? state.plantingDateForField(field.fieldId, detailYear)
      : firstDate(fieldYearRows(field.fieldId, detailYear), (row) => row.kind === "fieldWork" && /^田植え$/.test(String(row.title || "")));
    const asOfDate = stageAsOfDateForField(field.fieldId);
    const dap = planting ? U.daysBetween(planting, asOfDate) : "";
    return `
      <div class="annual-field-detail${selectedTab === "karte" ? " annual-story-surface" : ""}">
        <div class="annual-detail-head">
          <div>
            <span>${U.escapeHTML(yearValue() === "all" ? `全年度 / 比較基準：${detailYear}年産` : `${detailYear}年産`)}の圃場履歴</span>
            <h2>${U.escapeHTML(field.name)}</h2>
            <p>${U.escapeHTML(varietyName(field))} / ${U.escapeHTML(field.areaA ? `${field.areaA}a` : "面積未設定")}${planting ? ` / 田植後${U.escapeHTML(String(dap))}日` : ""}</p>
          </div>
          <button type="button" class="annual-detail-menu" aria-label="メニュー">…</button>
        </div>
        ${selectedTab === "water" ? renderTabs(field) : renderYearCompare(field)}
      </div>
    `;
  }

  function annualRecordTarget(field, kind, id) {
    const data = state.data();
    const matchesField = (row, key) => field ? Array.isArray(row && row[key]) && row[key].includes(field.fieldId) : row && !(row.fieldIds || []).length && !(row.relatedFieldIds || []).length;
    const same = (value) => String(value || "") === String(id || "");
    if (kind === "milling") {
      const row = (data.millingRecords || []).find(item => same(item.millingId) && (field ? matchesField(item, "fieldIds") : !(item.fieldIds || []).length));
      return row ? { kind, row } : null;
    }
    if (kind === "fieldWork") {
      const row = (data.fieldWorks || []).find((item) => same(item.workId) && matchesField(item, "fieldIds"));
      return row ? { kind, row } : null;
    }
    if (kind === "growth") {
      if (!field) return null;
      const row = (data.growthLogs || []).find((item) => same(item.logId) && String(item.fieldId || "") === String(field.fieldId));
      return row ? { kind, row } : null;
    }
    if (kind === "other") {
      const row = (data.otherWorks || []).find((item) => same(item.otherWorkId) && (matchesField(item, "relatedFieldIds") || matchesField(item, "fieldIds")));
      return row ? { kind, row } : null;
    }
    if (kind === "dry" || kind === "irrigation") {
      if (!field) return null;
      const row = waterRecord(kind, id);
      return row && String(row.fieldId || "") === String(field.fieldId) ? { kind, row } : null;
    }
    if (kind === "waterReview") {
      if (!field) return null;
      const row = legacyWaterReviewRowsForField(field).find((item) => same(item.legacyKey) || (item.sourceWorkIds || []).some((workId) => same(workId)));
      return row ? { kind, row } : null;
    }
    return null;
  }

  function annualRecordDate(value) {
    return isTimelineDate(value) ? U.fd(value) : "未記録";
  }

  function annualRecordPhotos(row) {
    const photos = Array.isArray(row && row.photoData) ? row.photoData : Array.isArray(row && row.photos) ? row.photos : [];
    const storedPhoto = row && typeof row.photoData === "string" ? [row.photoData] : [];
    const single = row && typeof row.photo === "string" ? [row.photo] : [];
    return [...photos, ...storedPhoto, ...single].filter((value) => typeof value === "string" && value.startsWith("data:image/")).slice(0, 6);
  }

  function annualRecordInfoRow(label, value) {
    if (value === undefined || value === null || value === "") return "";
    return `<div class="annual-record-detail-row"><span>${U.escapeHTML(label)}</span><b>${U.escapeHTML(String(value))}</b></div>`;
  }

  function renderHarvestReview(row) {
    const review = row.harvestReview;
    if (!review || !Object.values(review).some((value) => value !== "" && value !== null && value !== undefined)) return "";
    const grouped = (row.fieldIds || []).length > 1;
    const info = [
      annualRecordInfoRow("田面の状態", review.surface || "未確認"),
      annualRecordInfoRow("機械の走行", review.traffic || "未確認"),
      annualRecordInfoRow("収穫時の残草", review.weeds || "未確認"),
      annualRecordInfoRow("残草の範囲", review.weedExtent || "未確認"),
      annualRecordInfoRow("雑草による作業への影響", review.weedImpact || "未確認"),
      annualRecordInfoRow("雑草名・気づき", review.weedNote || "未記録")
    ].join("");
    const kg = review.yieldKg !== "" && review.yieldKg != null ? Number(review.yieldKg) : NaN;
    const area = review.harvestAreaA !== "" && review.harvestAreaA != null ? Number(review.harvestAreaA) : NaN;
    const yieldRows = [
      annualRecordInfoRow(grouped ? "今回の対象圃場合計収量" : "今回の収量", Number.isFinite(kg) && kg >= 0 ? `${kg}kg` : "未記録"),
      annualRecordInfoRow("今回の収穫面積", Number.isFinite(area) && area > 0 ? `${area}a` : "未記録"),
      annualRecordInfoRow("測定条件", review.yieldBasis || "未確認"),
      annualRecordInfoRow("今回の10a換算", Number.isFinite(kg) && kg >= 0 && Number.isFinite(area) && area > 0 && review.yieldBasis ? `${Math.round(kg / area * 100) / 10}kg/10a` : "面積・収量・測定条件の記録待ち")
    ].join("");
    return `<section class="annual-record-detail-section"><h3>収穫時の振り返り</h3>${grouped ? '<p class="muted">選択した圃場に共通の観察です。収量は対象圃場の合計で、圃場別には配分していません。</p>' : ""}<div class="annual-record-detail-rows">${info}</div></section>
      <section class="annual-record-detail-section"><h3>今回の収穫結果</h3><div class="annual-record-detail-rows">${yieldRows}</div><p class="muted">収量は年間の栽培全体の結果です。落水や雑草だけの影響とは判定できません。測定条件が異なる記録は単純比較できません。</p></section>`;
  }

  function renderHarvestTiming(row, fieldId) {
    const timing = row.harvestTimingByField && row.harvestTimingByField[fieldId];
    if (!timing) return "";
    const labels = { early: "早かった", appropriate: "適期", late: "遅かった", pending: "判断保留" };
    const colors = { green: "青い籾が多い", mixed: "黄化の途中", mostlyYellow: "ほぼ黄化", unknown: "判断保留" };
    const reasons = { rain: "雨", surface: "圃場の乾き", machine: "機械", schedule: "作業都合", other: "その他" };
    const dates = [timing.idealStartDate, timing.idealEndDate].filter(Boolean).map((date) => U.fd(date)).join(" ～ ");
    const info = [
      annualRecordInfoRow("作業者の評価", labels[timing.assessment] || "未登録"),
      annualRecordInfoRow("見立てた適期", dates),
      annualRecordInfoRow("乾燥前の籾水分", timing.moisturePct !== "" && timing.moisturePct != null ? `${timing.moisturePct}％` : ""),
      annualRecordInfoRow("水分測定日", timing.moistureDate ? U.fd(timing.moistureDate) : ""),
      annualRecordInfoRow("籾の色", colors[timing.yellowing]),
      annualRecordInfoRow("日程がずれた理由", reasons[timing.delayReason]),
      annualRecordInfoRow("判断の根拠・追記", timing.memo),
      annualRecordInfoRow("評価入力時の品種情報", timing.varietySource === "assessment-current-master" ? timing.varietyName : "")
    ].join("");
    return `<section class="annual-record-detail-section"><h3>刈取時期の評価</h3><div class="annual-record-detail-rows">${info}</div><p class="muted">現場での見立てです。刈取実績日とは区別して保存しています。</p></section>${renderHarvestTimingThermal(row, fieldId, timing)}`;
  }

  function renderHarvestTimingThermal(row, fieldId, timing) {
    const thermal = timing.thermal;
    const busy = timingThermalRetries.has(`${row.workId}:${fieldId}`);
    const current = thermal && state.harvestTimingThermalIsCurrent && state.harvestTimingThermalIsCurrent(row.workId, fieldId);
    const labels = { complete: "取得済み", missing: "欠測あり", future: "気象実績待ち（当日・未来日）", "no-heading": "出穂確認の記録待ち", "no-location": "気象地点の設定待ち", "fetch-failed": "取得失敗", "invalid-range": "対象期間を確認" };
    const endpoints = thermal && Array.isArray(thermal.endpoints) ? thermal.endpoints : [];
    const rows = endpoints.map((endpoint) => {
      const hasTotal = endpoint.total !== "" && endpoint.total != null && Number.isFinite(Number(endpoint.total));
      const number = current && hasTotal && ["complete", "missing"].includes(endpoint.status)
        ? `${Math.round(Number(endpoint.total) * 10) / 10}℃${endpoint.status === "missing" ? "（取得済み分のみ）" : ""}` : "";
      const status = !current ? "条件変更・再計算待ち" : labels[endpoint.status] || "未取得";
      return annualRecordInfoRow(endpoint.date ? U.fd(endpoint.date) : "見立てた適期", [number, status].filter(Boolean).join(" / "))
        + (current && Number(endpoint.expectedDays) > 0 ? annualRecordInfoRow("気温の取得日数", `${Number(endpoint.count) || 0} / ${Number(endpoint.expectedDays)}日`) : "");
    }).join("");
    const hasDate = Boolean(timing.idealStartDate || timing.idealEndDate || timing.assessment === "appropriate");
    const complete = current && endpoints.length && endpoints.every((endpoint) => endpoint.status === "complete");
    return `<section class="annual-record-detail-section" data-harvest-timing-thermal><h3>見立てた適期の積算温度</h3>
      <div class="annual-record-detail-rows">${rows || '<p class="muted">まだ計算していません。</p>'}
        ${current && thermal.startDate ? annualRecordInfoRow("積算の起点", `${U.fd(thermal.startDate)}（出穂翌日）`) : ""}
        ${thermal ? annualRecordInfoRow("気象取得元・地点", [thermal.source, thermal.locationLabel].filter(Boolean).join(" / ")) : ""}
      </div><p class="muted">作業者が見立てた日付の参考値です。過去気象のモデル値を使用し、圃場の実測や未来の予報とは区別します。欠測日は0℃に置き換えません。</p>
      ${hasDate && !complete && state.retryHarvestTimingThermal ? `<button type="button" class="secondary" data-harvest-timing-thermal-retry data-work-id="${U.attr(row.workId)}" data-field-id="${U.attr(fieldId)}" ${busy ? "disabled" : ""}>${busy ? "積算を取得中…" : "適期の積算温度を取得"}</button>` : hasDate ? "" : '<p class="muted">見立てた適期の日付を記録すると計算できます。「適期」の評価では刈取日を使います。</p>'}
      ${busy ? `<button type="button" class="secondary" data-harvest-timing-thermal-cancel data-work-id="${U.attr(row.workId)}" data-field-id="${U.attr(fieldId)}">取得を取消</button>` : ""}</section>`;
  }

  async function fetchHarvestTimingThermal(workId, fieldId) {
    const key = `${workId}:${fieldId}`;
    if (!state.retryHarvestTimingThermal || timingThermalRetries.has(key)) return;
    const controller = new AbortController();
    timingThermalRetries.set(key, controller);
    render();
    try {
      const result = await state.retryHarvestTimingThermal(workId, fieldId, { signal: controller.signal });
      if (result && result.status === "not_saved") U.toast("記録や取得条件が変更されたため、更新しませんでした。");
      else if (result && result.status === "fetch_failed") U.toast("気象を取得できませんでした。保存済みの記録は保持しています。");
    } catch (error) {
      U.toast("積算温度を取得できませんでした。記録は保持しています。");
    } finally {
      timingThermalRetries.delete(key);
      if (selectedFieldId === fieldId && recordDetail && recordDetail.id === workId) render();
    }
  }

  async function fetchHarvestWeather(workId, fieldId) {
    const key = `${workId}:${fieldId}`;
    if (!RiceOS.harvestWeather || pendingHarvestWeather.has(key)) return;
    pendingHarvestWeather.add(key);
    render();
    try {
      const result = await RiceOS.harvestWeather.capture(workId, fieldId);
      if (result && result.status === "not_saved") U.toast("記録の変更、または取得不足のため更新しませんでした。保存済みの値は保持しています。");
      else if (result && result.status === "fetch_failed") U.toast("過去気象を取得できませんでした。時間をおいて再度お試しください。");
    } catch (error) {
      U.toast("過去気象を取得できませんでした。保存済みの記録は保持しています。");
    } finally {
      pendingHarvestWeather.delete(key);
      if (selectedFieldId === fieldId && recordDetail && recordDetail.id === workId) render();
    }
  }

  function renderHarvestWeather(row, snapshot, fieldId) {
    const weather = snapshot.weather;
    const busy = pendingHarvestWeather.has(`${row.workId}:${fieldId}`);
    const valid = (value) => value !== "" && value != null && Number.isFinite(Number(value));
    const statuses = { complete: "取得済み（固定保存）", partial: "一部取得・欠測あり", no_data: "取得できる過去データなし", missing_drain: "落水開始日の記録待ち", invalid_range: "対象期間を確認", location_missing: "気象地点の設定待ち", fetch_failed: "取得失敗" };
    const rows = weather ? [
      annualRecordInfoRow("取得状態", statuses[weather.status] || "未取得"),
      annualRecordInfoRow("対象期間", weather.startDate && weather.endDate ? `${U.fd(weather.startDate)} - ${U.fd(weather.endDate)}` : "落水開始日の記録待ち"),
      annualRecordInfoRow("降水量（取得済み分）", valid(weather.totalRain) ? `${weather.totalRain}mm / ${weather.rainCount}日分` : "取得できる値なし"),
      annualRecordInfoRow("平均気温（取得済み分）", valid(weather.meanTemp) ? `${weather.meanTemp}℃ / ${weather.tempCount}日分` : "取得できる値なし"),
      annualRecordInfoRow("対象の日数", valid(weather.expectedDays) ? `${weather.expectedDays}日（開始日を含む）` : "未計算"),
      annualRecordInfoRow("取得元・地点", [weather.source, weather.locationLabel].filter(Boolean).join(" / ") || "未取得"),
      annualRecordInfoRow("取得日時", weather.fetchedAt || "未取得")
    ].join("") : '<p class="muted">過去気象はまだ保存されていません。</p>';
    const canFetch = Boolean(snapshot.water && snapshot.water.finalDrainDate && RiceOS.harvestWeather);
    return `<section class="annual-record-detail-section"><h3>落水後の過去気象</h3><div class="annual-record-detail-rows">${rows}</div><p class="muted">過去気象のモデル参考値です。圃場の実測・乾燥日数ではありません。当日と未来の予報は含みません。</p>${weather && weather.status === "complete" ? '<p class="muted">取得済みの値を収穫実績として保存しています。</p>' : canFetch ? `<button type="button" class="secondary" data-harvest-weather="${U.attr(row.workId)}" data-harvest-weather-field="${U.attr(fieldId)}" ${busy ? "disabled" : ""}>${busy ? "取得中…" : weather && weather.status === "partial" ? "不足分を取得" : weather ? "過去気象を再取得" : "過去気象を取得"}</button>` : '<p class="muted">収穫時の落水開始記録が必要です。</p>'}</section>`;
  }

  function renderHarvestSnapshot(row, fieldId) {
    const matches = (row.harvestSnapshots || []).filter((item) => String(item.fieldId || "") === String(fieldId) && item.harvestDate === row.date);
    const snapshot = matches.length === 1 ? matches[0] : null;
    if (!snapshot) return "";
    const water = snapshot.water || {};
    const waterRows = [
      annualRecordInfoRow("最終の入水", water.lastWateringDate ? `${U.fd(water.lastWateringDate)} ${water.lastWateringLabel || ""}` : "記録なし"),
      annualRecordInfoRow("入水から収穫", water.daysFromLastWatering ? `${water.daysFromLastWatering}日` : "記録なし"),
      annualRecordInfoRow("落水開始", water.finalDrainDate ? U.fd(water.finalDrainDate) : "記録なし"),
      annualRecordInfoRow("落水開始からの経過", water.elapsedDaysFromFinalDrain !== undefined && water.elapsedDaysFromFinalDrain !== "" ? `${water.elapsedDaysFromFinalDrain}日経過` : water.daysFromFinalDrain ? `${water.daysFromFinalDrain}日間（開始日を含む旧記録）` : "記録なし"),
      annualRecordInfoRow("出穂から落水開始", water.elapsedDaysFromHeadingToDrain !== undefined && water.elapsedDaysFromHeadingToDrain !== "" ? `${water.elapsedDaysFromHeadingToDrain}日経過` : "記録なし"),
      water.rewateringAfterDrain ? annualRecordInfoRow("期間中の入水", "落水開始後に入水記録あり。連続して乾いていた期間ではありません。") : ""
    ].filter(Boolean).join("");
    return `
      <section class="annual-record-detail-section annual-harvest-snapshot"><h3>収穫時の水管理実績</h3><div class="annual-record-detail-rows">${waterRows}</div></section>
      ${renderHarvestWeather(row, snapshot, fieldId)}
    `;
  }

  function renderHarvestGoal(metrics) {
    const { balesPer10a: bales, targetBalesPer10a: target, achievementPercent: percent } = metrics;
    const label = metrics.shared ? "10a当たり<small>対象圃場の平均</small>" : "10a当たり";
    if (!Number.isFinite(percent)) {
      const missing = metrics.basis !== "玄米（乾燥調製後）" || metrics.kg === null
        ? "調製後の玄米収量で算出" : "収穫面積が未登録";
      return `<div><dt>${label}</dt><dd class="yield-missing">${missing}</dd></div>`;
    }
    const format = value => value.toLocaleString("ja-JP", { maximumFractionDigits: 2 });
    const tier = percent > 100 ? "over" : percent === 100 ? "met" : percent >= 80 ? "near" : "start";
    const rate = percent !== 100 && format(percent) === "100"
      ? (percent < 100 ? "100%未満" : "100%超") : format(percent) + "%";
    return `<div class="harvest-goal" data-tier="${tier}">
      <dt>${label}</dt><dd>${format(bales)}<small> 俵</small></dd>
      <dd class="harvest-progress"><span>目標 ${target}俵</span><progress max="100" value="${Math.min(percent, 100)}" aria-label="目標10俵の達成度" aria-valuetext="${rate}"></progress><strong>${rate}</strong></dd>
    </div>`;
  }

  function renderHarvestReflection(row, field, workInfo = "") {
    const model = RiceOS.harvestReview.describe(row, field.fieldId);
    const esc = U.escapeHTML;
    const comparison = (label, value) => `<div class="harvest-reference"><b>${esc(label)}</b>${value.available
      ? `<span>${esc(timelineDateParts(value.range.start).day)}〜${esc(timelineDateParts(value.range.end).day)}</span><strong>${esc(value.labelText)}</strong>`
      : `<span>比較できません</span><small>${esc(value.reason)}</small>`}</div>`;
    const thermal = model.metrics.thermal;
    const headingDate = thermal.available && !thermal.legacy && thermal.headingDate || state.headingDateForField(field.fieldId, U.season(row.date), row.date);
    const headingDays = timelineDays(headingDate, row.date);
    const saved = (row.harvestSnapshots || []).filter(item => item.fieldId === field.fieldId && item.harvestDate === row.date);
    const busy = thermalRetries.has(`${row.workId}:${field.fieldId}`);
    const thermalAction = saved.length === 1 && !state.isHarvestThermalComplete(row.workId, field.fieldId)
      ? `<button type="button" class="secondary" data-harvest-thermal-retry="${U.attr(row.workId)}" data-harvest-field="${U.attr(field.fieldId)}"${busy ? " disabled" : ""}>${busy ? "積算を取得中…" : "積算温度を再取得"}</button>${busy ? `<button type="button" class="secondary" data-harvest-thermal-cancel="${U.attr(row.workId)}" data-harvest-field="${U.attr(field.fieldId)}">取得を取消</button>` : ""}` : "";
    const status = row.harvestStatusByField && row.harvestStatusByField[field.fieldId];
    const note = model.year && state.carryoverNoteForField?.(field.fieldId, model.year);
    const carry = note && (note.text || note.memo || note.note);
    const metrics = model.metrics;
    const primary = model.comparison.thermal.available ? "thermal" : "day";
    const reference = key => comparison(key === "thermal" ? "積算温度の目安" : "保存した見通しの日程", model.comparison[key]);
    return `<div class="harvest-reflection">
      <section class="harvest-final-judgment" aria-label="現場での最終判断">
        <h2>収穫の振り返り</h2>
        <div class="harvest-verdict"><span>現場の判断</span><h3>${esc(model.assessment.recorded ? model.assessment.label : "刈取時期の評価は未登録")}</h3></div>
        ${model.timing.idealStartDate || model.timing.idealEndDate ? `<p>見立てた適期 ${esc([model.timing.idealStartDate, model.timing.idealEndDate].filter(Boolean).map(U.fd).join(" ～ "))}</p>` : ""}
        ${model.timing.delayReasonLabel ? `<p>日程の事情：${esc(model.timing.delayReasonLabel)}</p>` : ""}
        ${model.timing.memo ? `<p class="harvest-note">${esc(model.timing.memo)}</p>` : ""}
        ${!status ? `<button type="button" class="secondary" data-annual-harvest-confirm="${U.attr(row.workId)}" data-harvest-field="${U.attr(field.fieldId)}">この圃場の刈り取り完了を確認</button>` : ""}
      </section>
      <section><h2>収穫時の実績</h2>
        ${metrics.shared ? `<p class="muted">${esc(metrics.scopeLabel)}</p>` : ""}
        <dl class="harvest-result-metrics">
          <div><dt>収量</dt><dd>${metrics.kg === null ? "未登録" : `${metrics.kg.toLocaleString("ja-JP")}<small> kg</small>`}</dd>
          ${metrics.basis !== "玄米（乾燥調製後）" ? `<small>${esc(metrics.basis || "測定条件未登録")}</small>` : ""}</div>
          ${renderHarvestGoal(metrics)}
          <div><dt>出穂から</dt><dd>${headingDays !== "" ? `${headingDays}<small> 日</small>` : "未確認"}</dd></div>
          <div><dt>出穂後積算温度</dt><dd>${thermal.available ? `${Math.round(thermal.total).toLocaleString("ja-JP")}<small> ℃</small>` : "未確認"}</dd>
          ${thermal.status !== "complete" ? `<small>${esc(thermal.label)}${thermal.legacy && thermal.partial ? " / 一部欠測・取得済み分のみ" : ""}</small>` : ""}</div>
        </dl>${thermalAction}
      </section>
      <section aria-label="データ上の参考比較"><h2>データ上の目安</h2>${reference(primary)}</section>
      <section class="harvest-carry"><h2>来年への引き継ぎ</h2>
        <p class="harvest-note">${esc(carry || "この年の引き継ぎメモは未記録")}</p>
      </section>
      <details class="annual-harvest-details"><summary>作業・水管理・天気の詳細</summary>
        ${workInfo}
        <button type="button" class="secondary" data-annual-harvest-edit="${U.attr(row.workId)}" data-harvest-edit-section="timing">評価・遅れた理由を編集</button>
        <p class="muted">現場での適期判断とは別の比較です。</p>${reference(primary === "day" ? "thermal" : "day")}
        <p class="muted">${esc(thermal.label)} ${esc(thermal.source)}${thermal.startDate && thermal.endDate ? ` / ${esc(U.fd(thermal.startDate))} ～ ${esc(U.fd(thermal.endDate))}` : ""}</p>
        <h3>来年に引き継ぐ材料</h3>${model.summaryLines.length ? `<ul class="harvest-handoff-facts">${model.summaryLines.map(line => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
        <p class="muted">入力済みの記録の要約です。日程の差だけで遅れや収量の原因を判断しません。</p>
        ${renderHarvestTiming(row, field.fieldId)}${renderHarvestReview(row)}${renderHarvestSnapshot(row, field.fieldId)}
      </details>
    </div>`;
  }

  // Match recorded names, including older spellings, without rewriting the record.
  const workScenes = [
    [/中干|中ぼし/, "dry"], [/間断|間だん/, "intermittent"], [/飽水/, "saturated"],
    [/深水/, "deep"], [/湿潤/, "moist"], [/落水|排水/, "drainage"], [/浅水/, "shallow"], [/入水|湛水/, "inlet"],
    [/稲刈|収穫|刈り取り/, "harvest"],
    [/畦塗|畦ぬり|畦管理|くろぬり|くろ塗|あぜ塗|あぜぬり/, "bank"],
    [/秋起|秋おこし|秋耕/, "autumn"], [/代かき|代掻|しろかき/, "puddling"],
    [/耕起|耕うん|耕耘|田起|荒起/, "tillage"], [/基肥|元肥/, "basal"], [/補植|植え直し/, "replant"],
    [/除草剤|除草薬/, "herbicide"], [/(溝|みぞ|ミゾ)(切|きり|キリ)/, "ditch"], [/草刈|草かり|畦畔.*刈/, "mowing"],
    [/追肥|穂肥/, "fertilizer"], [/防除|殺虫剤|殺菌剤/, "spraying"], [/田植/, "planting"],
    [/種籾注文|種もみ注文/, "seed-order"], [/塩水選/, "salt"], [/温湯殺菌|温湯消毒/, "hot-water"],
    [/薬剤消毒|種子消毒/, "treatment"], [/浸種/, "soaking"], [/催芽/, "germination"],
    [/播種|種まき|種蒔/, "sowing"], [/苗箱準備|育苗箱/, "trays"], [/育苗土|床土/, "soil"],
    [/育苗/, "nursery"], [/乾燥/, "grain-drying"], [/籾摺|籾すり|もみすり/, "milling"],
    [/色彩選別|色選/, "sorting"], [/袋詰/, "packing"], [/等級検査/, "grading"],
    [/出荷/, "shipment"], [/売上/, "sales"], [/資材購入/, "purchase"], [/見回|巡回|観察/, "inspect"]
  ];

  function recordArt({ heading, panicle, workName, machine, material, observedStage, entry }) {
    const scene = name => `annual-story/log/${name}.webp`;
    if (heading) return scene("heading");
    if (panicle) return scene("panicle");
    if (observedStage) return annualPickerRiceAsset(observedStage.image).replace(/^assets\/images\//, "");
    if (entry.editKind === "growth") return scene("inspect");
    if (entry.editKind === "milling") return scene("milling");
    if (entry.editKind === "fertilizer") return scene("fertilizer");
    const name = String(workName || entry.label || "").replace(/\s/g, "");
    if (entry.tone === "water" || entry.editKind === "other" || workName) {
      const match = workScenes.find(([pattern]) => pattern.test(name));
      if (match?.[1] === "ditch") {
        const model = String(machine || "").normalize("NFKC").replace(/\s/g, "");
        if (/田植え?機|田植え?き/.test(model)) return scene("ditch-mounted");
        if (/歩行|手押/.test(model)) return scene("ditch-walk");
        if (/乗用|騎乗/.test(model)) return scene("ditch-ride");
        return scene("moist");
      }
      if (match?.[1] === "spraying" && /粒剤/.test(material || "")) return scene("granules");
      return scene(match ? match[1] : "notes");
    }
    return "";
  }

  function renderAnnualRecordDetail(field, detail) {
    const target = annualRecordTarget(field, detail.kind, detail.id);
    if (!target) {
      return `<section class="annual-record-detail"><div class="annual-record-detail-head annual-reflection-head"><span>実績詳細</span><h2>記録を見つけられませんでした</h2><p>削除済み、またはこの圃場に紐づいていない記録です。</p></div></section>`;
    }
    const { kind, row } = target;
    const isLegacyWater = kind === "waterReview";
    const isWater = kind === "dry" || kind === "irrigation" || isLegacyWater;
    const category = isLegacyWater ? "旧作業由来" : isWater ? "水管理" : kind === "milling" ? "籾摺り" : kind === "growth" ? "生育記録" : kind === "other" ? "その他" : /収穫|稲刈り/.test(String(row.workName || "")) && !/落水/.test(row.workName) ? "収穫" : "農作業";
    const title = kind === "dry" ? "中干し" : kind === "milling" ? "籾摺り後の収量" : isLegacyWater ? row.label : kind === "growth" ? (isObservedHeading(row) ? "出穂確認" : U.number(row.panicleLengthMm, 0) > 0 ? "幼穂確認" : row.stageConfirmed && row.observedStage ? "現場ステージ" : "生育記録") : String(row.workName || row.method || detail.label || "記録");
    const date = isWater ? String(row.startDate || row.date || row.actualEndDate || "") : String(row.date || "");
    const fieldNames = kind === "fieldWork" ? (row.fieldIds || []).map((fieldId) => state.field(fieldId)?.name).filter(Boolean).join("・") || "圃場外" : kind === "other" ? (row.relatedFieldIds || row.fieldIds || []).map((fieldId) => state.field(fieldId)?.name).filter(Boolean).join("・") || "圃場外" : field?.name || "品種集計（圃場指定なし）";
    const info = [];
    if (typeof row.photo === "string" && row.photo.trim() && !row.photo.startsWith("data:image/")) info.push(annualRecordInfoRow("写真のメモ", row.photo));
    const start = row.startDate || row.date;
    const end = row.actualEndDate;
    const completed = isWater && !isLegacyWater && isTimelineDate(start) && isTimelineDate(end) && end >= start;
    const ongoing = isWater && !isLegacyWater && isTimelineDate(start) && !end;
    if (isWater) {
      info.push(annualRecordInfoRow("開始日", timelineDateParts(start).text || "未記録"));
      info.push(annualRecordInfoRow("終了日", timelineDateParts(end).text || "未記録"));
      if (completed || ongoing) info.push(annualRecordInfoRow("状態", completed ? "完了" : "継続中"));
      if (isLegacyWater) info.push(annualRecordInfoRow("元の記録", `旧作業記録 ${(row.sourceWorkIds || []).length}件`));
    } else if (kind === "milling") {
      const total = state.millingRecordTotals(row);
      info.push(annualRecordInfoRow("籾摺り日", annualRecordDate(date)));
      info.push(annualRecordInfoRow("年産", `${row.season}年産`));
      info.push(annualRecordInfoRow("品種", state.variety(row.varietyId)?.name || "保存済みの品種"));
      info.push(annualRecordInfoRow("収量", total.kg === null ? "数量未確認" : `${total.kg}kg / ${Math.round(total.kg / 60 * 100) / 100}俵`));
      info.push(annualRecordInfoRow("袋数", (row.packages || []).map(pack => `${pack.kg}kg × ${pack.bags}袋`).join("・")));
      if (row.looseKg > 0) info.push(annualRecordInfoRow("端数", `${row.looseKg}kg`));
      info.push(annualRecordInfoRow("対象圃場", fieldNameList(row.fieldIds).join("・")));
      if (row.fieldIds.length > 1) info.push(annualRecordInfoRow("集計範囲", "複数圃場合算。圃場別に配分していません。"));
    } else if (kind === "growth") {
      info.push(annualRecordInfoRow("記録日", annualRecordDate(date)));
      info.push(annualRecordInfoRow("葉数", row.leafCount ? `${row.leafCount}枚` : ""));
      info.push(annualRecordInfoRow("分げつ数", row.tillerCount ? `${row.tillerCount}本` : ""));
      info.push(annualRecordInfoRow("草丈", row.plantHeightCm || row.heightCm ? `${row.plantHeightCm || row.heightCm}cm` : ""));
      info.push(annualRecordInfoRow("葉色", row.leafColor ? `葉色 ${row.leafColor}` : ""));
      info.push(annualRecordInfoRow("幼穂長", U.number(row.panicleLengthMm, 0) > 0 ? `${row.panicleLengthMm}mm` : ""));
      info.push(annualRecordInfoRow("出穂", isObservedHeading(row) ? "確認済み" : ""));
    } else {
      info.push(annualRecordInfoRow("作業者", row.worker));
      info.push(annualRecordInfoRow("使用機械", row.machine));
      info.push(annualRecordInfoRow("作業時間", row.hours || row.totalHours ? U.formatHours(U.parseWorkHours(row.hours || row.totalHours)) : ""));
      const timingReview = state.workTimingFor?.(row);
      if (timingReview && (row.scheduleSnapshot || row.timingReview)) {
        info.push(annualRecordInfoRow("予定日（保存した記録）", annualRecordDate(timingReview.plannedDate)));
        if (timingReview.latestPlannedDate && timingReview.latestPlannedDate !== timingReview.plannedDate) info.push(annualRecordInfoRow("変更後の予定日", annualRecordDate(timingReview.latestPlannedDate)));
        if (timingReview.source === "schedule") info.push(annualRecordInfoRow("予定日の根拠", timingReview.originalDateSource === "recorded" ? "予定登録時に保存" : "確認できた時点の予定日。過去の変更履歴は未確認"));
        info.push(annualRecordInfoRow("予定と実施日の差", timingReview.deltaDays == null ? "未計算" : timingReview.deltaDays === 0 ? "予定どおり" : `${Math.abs(timingReview.deltaDays)}日${timingReview.deltaDays > 0 ? "遅い" : "早い"}`));
        info.push(annualRecordInfoRow("日程変更の理由", WORK_REASON_LABELS[timingReview.reason] || "未記録"));
        info.push(annualRecordInfoRow("日程変更の事情", timingReview.memo));
      }
      const tractor = row.tractorSettingsSnapshot;
      if (tractor && tractor.settings) {
        info.push(annualRecordInfoRow("使用時のトラクター設定", tractor.profileName));
        info.push(annualRecordInfoRow("トラクター", [tractor.machineName, tractor.machineMaker, tractor.machineModel].filter(Boolean).join(" / ")));
        (RiceOS.schema.TRACTOR_SETTING_FIELDS || []).forEach(setting => {
          const value = tractor.settings[setting.key];
          if (value !== "" && value !== undefined && value !== null) info.push(annualRecordInfoRow(setting.label, `${value}${setting.unit ? ` ${setting.unit}` : ""}`));
        });
        info.push(annualRecordInfoRow("設定の適用条件", tractor.conditions));
        info.push(annualRecordInfoRow("設定メモ", tractor.memo));
      }
      const transplanter = row.transplanterSettingsSnapshot;
      if (transplanter && transplanter.settings) {
        info.push(annualRecordInfoRow("使用時の田植え機設定", `${transplanter.cropYear}年産 / ${transplanter.profileName}`));
        info.push(annualRecordInfoRow("田植機", [transplanter.machineName, transplanter.machineMaker, transplanter.machineModel].filter(Boolean).join(" / ")));
        info.push(annualRecordInfoRow("設定の品種", transplanter.varietyName));
        (RiceOS.schema.TRANSPLANTER_SETTING_FIELDS || []).forEach(setting => {
          const value = transplanter.settings[setting.key];
          if (value !== "" && value !== undefined && value !== null) info.push(annualRecordInfoRow(setting.label, `${value}${setting.unit ? ` ${setting.unit}` : ""}`));
        });
        info.push(annualRecordInfoRow("設定の意図・条件", transplanter.intent));
        info.push(annualRecordInfoRow("設定メモ", transplanter.memo));
      }
      info.push(annualRecordInfoRow("資材", row.material));
      info.push(annualRecordInfoRow("除草の処理区分", row.herbicideCategory));
      info.push(annualRecordInfoRow("この時期に使った理由", row.herbicidePurpose));
      info.push(annualRecordInfoRow("使用量", row.amount || row.quantity));
    }
    const memo = String(row.memo || row.note || "").trim();
    const matchedRecord = allRows().find(item => item.kind === kind && item.id === detail.id);
    const recordYear = matchedRecord && matchedRecord.season || row.season || row.cropYear;
    const recordYearLabel = recordYear ? `${recordYear}年産の記録` : "年度未設定";
    const photos = annualRecordPhotos(row);
    const workInfo = info.some(Boolean) ? `<section class="annual-record-detail-section"><h3>${isWater ? "水管理の記録" : kind === "growth" ? "生育の記録" : "作業の記録"}</h3><div class="annual-record-detail-rows">${info.filter(Boolean).join("")}</div></section>` : "";
    const harvestSnapshot = category === "収穫" && field ? renderHarvestReflection(row, field, workInfo) : "";
    const art = recordArt({ heading: kind === "growth" && isObservedHeading(row), machine: row.machine,
      panicle: kind === "growth" && U.number(row.panicleLengthMm, 0) > 0, material: row.material,
      observedStage: kind === "growth" && row.stageConfirmed && RiceOS.agro?.SEASON_STAGES?.find(stage => stage.key === row.observedStage),
      workName: kind === "fieldWork" || kind === "other" ? title : "", entry: { editKind: kind, label: title, tone: isWater ? "water" : "" } })
      || (kind === "milling" ? "harvest-input/harvest-notebook.png" : isWater ? "annual-story/field-year-watercolor.png" : "ui-pop/reflection-notebook-watercolor.png");
    return `
      <section class="annual-record-detail" data-journal="${harvestSnapshot ? 'harvest' : isWater ? 'water' : 'work'}" aria-label="${U.attr(title)}の実績詳細">
        <div class="annual-log-kicker">振り返り <i>/</i> 圃場の一年</div>
        <div class="journal-place">
          ${field ? renderAnnualFieldSwitcher(field, false, true) : `<strong>${U.escapeHTML(fieldNames)}</strong>`}
          <span data-annual-record-year>${U.escapeHTML(recordYearLabel.replace("年産の記録","年産"))}</span>
        </div>
        ${field && fieldNames !== field.name ? `<small>対象：${U.escapeHTML(fieldNames)}</small>` : ""}
        <header class="annual-record-detail-head">
          <div><span>${U.escapeHTML(category)}</span><h2>${U.escapeHTML(title)}</h2>
            <time>${U.escapeHTML(completed ? `${timelineDateParts(start).day} → ${timelineDateParts(end).day}` : timelineDateParts(date).text || "日付未記録")}</time>
            ${completed || ongoing ? `<b>${completed ? timelineDays(start, end) + "日間" : "継続中"}</b>` : ""}
          </div>
          <img src="assets/images/${U.attr(art)}" alt="">
        </header>
        ${harvestSnapshot || workInfo}
        ${memo ? `<section class="annual-record-detail-section"><h3>メモ</h3><p class="annual-record-detail-memo">${U.escapeHTML(memo)}</p></section>` : ""}
        ${photos.length ? `<section class="annual-record-detail-section"><h3>写真</h3><div class="annual-record-detail-photos">${photos.map((photo) => `<img src="${U.attr(photo)}" alt="${U.escapeHTML(title)}の記録写真">`).join("")}</div></section>` : ""}
        ${!isLegacyWater ? '<div class="journal-actions"><button type="button" data-annual-record-detail-edit>編集する</button><button type="button" class="danger" data-annual-record-detail-delete>削除</button></div>' : ""}
        ${isLegacyWater ? '<p class="annual-record-detail-legacy">旧作業記録から確認できる水管理候補です。元作業の実績は変更していません。</p><button type="button" class="secondary annual-record-detail-water" data-annual-record-detail-open-water>水管理の記録を開く</button>' : ""}
      </section>
    `;
  }

  function openAnnualRecordDetail(kind, id, label) {
    const field = selectedFieldId && state.field(selectedFieldId);
    if (!annualRecordTarget(field || null, kind, id)) return false;
    recordDetail = { kind, id, label: label || "記録" };
    expandedFlowRecord = "";
    timelineActionRecord = null;
    waterEditDraft = null;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  }

  function renderOptions(selection = yearValue()) {
    const years = new Set([String(new Date().getFullYear())]);
    if (RiceOS.schema.validCropYear(selection)) years.add(String(selection));
    const data = state.data();
    for (const row of [...(data.shipments || []), ...(data.harvestYearReviews || []),
      ...data.fields.flatMap(field => field.seasonNotes || [])]) {
      if (RiceOS.schema.validCropYear(row.season)) years.add(String(row.season));
    }
    years.add(String(state.defaultCropYear(U.today())));
    ((state.data().meta || {}).cropYearClosures || []).forEach(row => years.add(String(row.year)));
    allRows().forEach((row) => years.add(String(row.season)));
    if (RiceOS.herbicide) RiceOS.herbicide.assignments().forEach((row) => years.add(String(row.year)));
    const sorted = Array.from(years).sort((a, b) => Number(b) - Number(a));
    U.setOptions(U.$("annualYear"), [{ value: "all", label: "全年度" }, ...sorted.map((year) => ({ value: year, label: `${year}年` }))], selection);
    renderSortOptions();
  }

  function renderSortOptions() {
    if (!U.$("annualSort")) return;
    U.setOptions(U.$("annualSort"), [
      { value: "updated", label: "更新日順" },
      { value: "name", label: "圃場名順" },
      { value: "area", label: "面積順" },
      { value: "variety", label: "品種順" },
      { value: "status", label: "ステータス順" }
    ], annualSortValue);
  }

  function materialEditorValues(editor) {
    return Object.fromEntries(["date", "status", "weeds", "memo"].map(key => [key, String(editor[key] ?? "")]));
  }

  function captureMaterialReviewEditor(form) {
    const editor = materialReviewView && materialReviewView.editor;
    const host = U.$("annualTimeline");
    const source = form || (host && typeof host.querySelector === "function" ? host.querySelector("[data-mr-observation-form]") : null);
    if (!editor || !source) return editor;
    ["date", "status", "weeds", "memo"].forEach(key => {
      const input = source.elements.namedItem(key);
      if (input) editor[key] = input.value;
    });
    return editor;
  }

  function discardMaterialReviewEditor() {
    const editor = captureMaterialReviewEditor();
    if (!editor) return true;
    if (JSON.stringify(materialEditorValues(editor)) !== editor.original && !confirm("入力中の評価・メモを保存せずに戻りますか？")) return false;
    materialReviewView.editor = null;
    return true;
  }

  function materialReviewAssignment(id) {
    if (!selectedFieldId || !RiceOS.herbicide || !materialReviewView) return null;
    return RiceOS.herbicide.assignments(selectedFieldId, materialReviewView.year).find(row => row.assignmentId === id && row.fieldId === selectedFieldId && String(row.year) === materialReviewView.year) || null;
  }

  function handleMaterialReviewCommand(button) {
    if (button.disabled || !selectedFieldId || !RiceOS.materialReview) return;
    const field = state.field(selectedFieldId);
    if (!field) return;
    if (button.hasAttribute("data-mr-open")) {
      materialReviewView = { fieldId: selectedFieldId, year: String(reviewYearValue()), selectorYear: yearValue(), tab: "result", editor: null };
      recordDetail = null;
      expandedFlowRecord = "";
    } else if (button.hasAttribute("data-mr-back") || button.hasAttribute("data-mr-cancel-editor")) {
      handleBack(); return;
    } else if (button.hasAttribute("data-mr-tab")) {
      if (!materialReviewView || !["result", "program", "materials"].includes(button.dataset.mrTab) || !discardMaterialReviewEditor()) return;
      materialReviewView.tab = button.dataset.mrTab;
    } else if (button.hasAttribute("data-mr-edit-observation") || button.hasAttribute("data-mr-new-observation")) {
      if (!materialReviewView || !discardMaterialReviewEditor()) return;
      const assignment = materialReviewAssignment(button.dataset.mrEditObservation || button.dataset.mrNewObservation);
      if (!assignment) { U.toast("対象の年度・圃場・体系を確認してください。"); return; }
      const id = button.dataset.observationId || "";
      const saved = id && RiceOS.herbicide.observations(assignment.assignmentId).find(row => row.observationId === id && row.fieldId === selectedFieldId);
      if (id && !saved) { U.toast("編集する観察記録が見つかりません。"); return; }
      const weeds = saved ? saved.weeds ?? "" : "";
      const editor = { assignmentId: assignment.assignmentId, assignmentName: assignment.name, observationId: id,
        date: saved ? saved.date : materialReviewView.year === String(U.season(U.today())) ? U.today() : `${materialReviewView.year}-09-01`,
        status: saved ? saved.status : "経過観察中", weeds: Array.isArray(weeds) ? weeds.join("・") : String(weeds || ""), memo: saved ? saved.memo : "", error: "",
        originalWeeds: U.clone(weeds), originalWeedsText: Array.isArray(weeds) ? weeds.join("・") : String(weeds || ""), recordToken: saved ? JSON.stringify(saved) : "" };
      editor.original = JSON.stringify(materialEditorValues(editor));
      materialReviewView.editor = editor;
    } else if (button.hasAttribute("data-mr-delete-observation")) {
      if (!materialReviewView || !discardMaterialReviewEditor()) return;
      const assignments = RiceOS.herbicide.assignments(selectedFieldId, materialReviewView.year);
      const saved = assignments.flatMap(row => RiceOS.herbicide.observations(row.assignmentId)).find(row => row.observationId === button.dataset.mrDeleteObservation && row.fieldId === selectedFieldId);
      if (!saved || !confirm(`${U.fd(saved.date)}の効果確認を削除しますか？体系・使用資材・作業履歴は残ります。`)) return;
      RiceOS.herbicide.deleteObservation(saved.observationId);
    } else if (button.hasAttribute("data-mr-management") || button.hasAttribute("data-mr-material-master")) {
      if (!discardMaterialReviewEditor()) return;
      if (button.hasAttribute("data-mr-material-master")) {
        const id = button.dataset.mrMaterialMaster;
        if (!state.data().materials.some(row => row.materialId === id) || !RiceOS.screens.materials?.openDetail) return;
        RiceOS.app.openInput("materials", "annual");
        RiceOS.screens.materials.openDetail(id);
      } else RiceOS.app.openInput("herbicide", "annual");
      return;
    } else return;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function saveMaterialReviewObservation(form) {
    const editor = captureMaterialReviewEditor(form);
    const assignment = editor && materialReviewAssignment(editor.assignmentId);
    if (!editor || !assignment) return;
    const current = editor.observationId && RiceOS.herbicide.observations(assignment.assignmentId).find(row => row.observationId === editor.observationId && row.fieldId === selectedFieldId);
    if (editor.observationId && (!current || JSON.stringify(current) !== editor.recordToken)) {
      editor.error = "記録が変更または削除されています。入力内容は保持しています。開き直して確認してください。";
      render(); return;
    }
    const saved = RiceOS.herbicide.saveObservation({ ...(current || {}), observationId: editor.observationId || undefined,
      assignmentId: assignment.assignmentId, fieldId: selectedFieldId, date: editor.date, status: editor.status,
      weeds: editor.weeds === editor.originalWeedsText ? editor.originalWeeds : editor.weeds, memo: editor.memo });
    if (!saved) { editor.error = "保存できませんでした。観察日・評価を確認してください。入力内容は保持しています。"; render(); return; }
    materialReviewView.editor = null;
    materialReviewView.tab = "result";
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function updateStoryMast() {
    const timeline = U.$("annualTimeline");
    const mast = timeline?.querySelector?.(".annual-log-mast");
    if (!mast) return;
    const header = document.querySelector(".app-header");
    const offset = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
    const pinned = timeline.getBoundingClientRect().top <= offset - 99;
    const top = pinned ? offset + "px" : "";
    if (mast.style.top !== top) mast.style.top = top;
    mast.classList.toggle("pinned", pinned);
  }

  function render() {
    captureMaterialReviewEditor();
    renderOptions();
    const field = selectedFieldId && state.field(selectedFieldId);
    const rows = rowsForYear(allRows());
    const fieldlessMilling = Boolean(recordDetail && !selectedFieldId);
    const screen = U.$("screen-annual");
    if (materialReviewView && (!field || materialReviewView.fieldId !== field.fieldId || materialReviewView.year !== String(reviewYearValue()))) materialReviewView = null;
    if (screen) screen.classList.toggle("annual-detail-mode", Boolean(field || fieldlessMilling));
    if (screen) screen.classList.toggle("annual-reflection-active", !field && (topView === "reflection" || topView === "ideas" || topView === "receipt" || Boolean(closureDraft)));
    if (screen) screen.classList.toggle("annual-material-review-mode", Boolean(materialReviewView && !recordDetail));
    // Keep a single bound year control when the picker replaces the standard heading.
    const yearSelect = U.$("annualYear");
    const story = !recordDetail && !materialReviewView && selectedTab !== "water" && reviewView !== "compare";
    U.$("annualTimeline").innerHTML = (recordDetail ? renderAnnualRecordDetail(field || null, recordDetail) : field ? `${renderAnnualFieldSwitcher(field, story)}${materialReviewView && RiceOS.materialReview ? RiceOS.materialReview.renderDetail(field, reviewYearValue(), materialReviewView) : renderFieldDetail(field)}` : renderTop(rows)) + renderTimelineActionSheet();
    const pickerYear = screen?.querySelector?.(".annual-fields-art-head label.annual-tab-year");
    const storyYear = screen?.querySelector?.(".annual-log-year");
    const yearHost = pickerYear || storyYear || screen?.querySelector?.(".annual-phone-head");
    // A year-end draft can link to a different year's performance and records.
    if (yearSelect) yearSelect.disabled = Boolean(storyYear && closureDraft);
    if (yearHost && yearSelect && yearSelect.parentElement !== yearHost) yearHost.append(yearSelect);
    if (screen) screen.classList.toggle("annual-fields-active", Boolean(pickerYear));
    updateStoryMast();
    renderSortOptions();
    if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
  }

  function editRow(kind, id) {
    if (kind === "milling" && RiceOS.screens.results?.editMillingRecord) {
      const origin = { fieldId: selectedFieldId, tab: selectedTab, review: reviewView,
        year: yearValue(), fromHub: compareFromHub, filter: compareFilter, top: topView, detail: recordDetail };
      if (RiceOS.navigation && RiceOS.navigation.current()?.options?.destination !== "annual-compare") RiceOS.navigation.clear();
      selectedFieldId = origin.fieldId;
      selectedTab = origin.tab;
      reviewView = origin.review;
      compareFromHub = origin.fromHub;
      compareFilter = origin.filter;
      topView = origin.top;
      recordDetail = origin.detail;
      if (U.$("annualYear")) U.$("annualYear").value = origin.year;
      RiceOS.app.openInput("results", "annual");
      RiceOS.screens.results.editMillingRecord(id);
      return;
    }
    if (RiceOS.navigation && RiceOS.navigation.openRecord) {
      const opened = RiceOS.navigation.openRecord(kind, id, {
        fieldId: selectedFieldId,
        originScreen: "annual",
        returnToAnnualHub: !selectedFieldId,
        tab: selectedTab,
        returnToAnnualFieldId: selectedFieldId,
        returnToAnnualTab: selectedTab
      });
      if (opened) return;
    }
    if (kind === "fieldWork" && RiceOS.screens.fieldWork && RiceOS.screens.fieldWork.editWork) {
      RiceOS.app.show("field-work");
      RiceOS.screens.fieldWork.editWork(id);
      return;
    }
    if (kind === "growth" && RiceOS.screens.growth && RiceOS.screens.growth.editLog) {
      RiceOS.app.show("growth");
      RiceOS.screens.growth.editLog(id);
      return;
    }
    if (kind === "other" && RiceOS.screens.otherWork && RiceOS.screens.otherWork.editWork) {
      RiceOS.app.show("other-work");
      RiceOS.screens.otherWork.editWork(id);
      return;
    }
    if (kind === "dry" || kind === "irrigation") {
      openWaterEditor(kind, id);
      return;
    }
    if (kind === "schedule") {
      const item = (state.data().schedules || []).find((row) => row.scheduleId === id);
      if (!item) return;
      const title = prompt("予定名", item.title || "");
      if (title === null) return;
      const memo = prompt("メモ", item.memo || "");
      if (memo === null) return;
      state.saveSchedule({ ...item, title, memo });
    }
  }

  function openWaterEditor(kind, id) {
    const record = waterRecord(kind, id);
    if (!record) return false;
    const water = RiceOS.screens.irrigation;
    if (!water?.editPeriod) return false;
    RiceOS.app.openInput("irrigation", "annual");
    return water.editPeriod(kind, id) !== false;
  }

  function deleteWaterPeriod(kind, id) {
    if (!id) return false;
    const legacy = kind === "fieldWork";
    const legacyPeriod = legacy && selectedFieldId ? waterPeriodsForField(state.field(selectedFieldId)).find((row) => row.editId === id && row.editKind === "fieldWork") : null;
    const legacyIds = legacyPeriod && legacyPeriod.sourceWorkIds.length ? legacyPeriod.sourceWorkIds : [id];
    const legacyWorks = legacy ? state.data().fieldWorks.filter((row) => legacyIds.includes(row.workId)) : [];
    const targetCount = legacyWorks.reduce((count, row) => Math.max(count, (row.fieldIds || []).length), 0);
    const directRecord = legacy ? null : waterRecord(kind, id);
    const directLabel = directRecord && (kind === "dry" ? "中干し" : directRecord.method || "水管理") || "水管理";
    const directStart = directRecord && (directRecord.startDate || directRecord.date) || "";
    const directEnd = directRecord && directRecord.actualEndDate || "";
    const message = legacy
      ? `この旧作業記録由来の水管理を削除しますか？\n\n開始・終了を含む${legacyIds.length}件の元作業記録も削除されます。${targetCount > 1 ? `対象の${targetCount}圃場にも反映されます。` : ""}`
      : `${directLabel}の記録を削除しますか？\n${directStart ? `開始: ${U.fd(directStart)}` : "開始日未登録"}${directEnd ? ` / 終了: ${U.fd(directEnd)}` : " / 継続中"}`;
    if (!confirm(message)) return false;
    const saved = legacy
      ? (state.deleteFieldWorks ? state.deleteFieldWorks(legacyIds, "旧作業由来の水管理を削除しました") : legacyIds.map((workId) => state.deleteFieldWork(workId)).every(Boolean))
      : (kind === "dry" ? state.deleteDryPeriod(id) : state.deleteIrrigation(id));
    if (!saved) return false;
    waterEditDraft = null;
    render();
    return true;
  }

  function discardFieldDrafts() {
    const note = seasonNoteDraft;
    const saved = note?.noteId && seasonNotesForReview(note.fieldId).find(item => seasonNoteId(item) === note.noteId);
    const changed = note && (note.memo !== (saved?.text || saved?.memo || saved?.note || "")
      || note.date !== (saved?.date || defaultSeasonNoteDate(note.year)));
    if ((changed || carryoverDraft && carryoverDraft.text !== carryoverDraft.original)
      && !confirm("入力中のメモを保存せずに閉じますか？")) return false;
    seasonNoteDraft = null;
    carryoverDraft = null;
    return true;
  }

  function discardIdeaDraft() {
    if (nextSeasonIdeaDraft && nextSeasonIdeaDraft.text !== nextSeasonIdeaDraft.original && !confirm("入力中の全体メモを保存せずに閉じますか？")) return false;
    nextSeasonIdeaDraft = null;
    return true;
  }

  function canLeave() {
    if (closureDraft && closureDraft.note !== closureDraft.originalNote
      && !confirm("年度の締めを中止し、入力中のひとことを破棄しますか？")) return false;
    return discardMaterialReviewEditor() && discardFieldDrafts() && discardIdeaDraft();
  }

  function beginClosure(year) {
    if (closureDraft || year !== Number(reviewYearValue())) return;
    const info = state.cropYearClosureFor(year);
    if (!info) return;
    const note = info.settlementSnapshot?.note || "";
    closureDraft = { year, step: 0, note, originalNote: note, origin: topView, selectorYear: yearValue(),
      switchToNext: !info.closed && year < 2200, confirmed: false, error: "" };
    topView = "closure";
    renderFromTop();
  }

  function leaveClosure(saved = false) {
    if (!closureDraft) return;
    if (!saved && !canLeave()) return;
    const { origin, selectorYear } = closureDraft;
    closureDraft = null;
    if (saved && origin !== "receipt") receiptOrigin = origin === "reflection" ? reflectionOrigin : origin;
    topView = saved ? "receipt" : origin;
    renderOptions(selectorYear);
    renderFromTop();
  }

  function renderFromTop() {
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function restoreUsage(position) {
    if (!position) return;
    const groups = [...document.querySelectorAll("[data-annual-usage-group]")];
    groups.forEach(group => { group.open = position.open.includes(group.dataset.annualUsageGroup); });
    const item = groups.flatMap(group => [...group.querySelectorAll("[data-annual-record-open-id]")])
      .find(button => button.dataset.annualRecordOpenId === position.id);
    if (item) {
      item.focus({ preventScroll: true });
      window.scrollBy({ top: item.getBoundingClientRect().top - position.top, behavior: "instant" });
    }
  }

  function closeFieldDetail() {
    if (!discardFieldDrafts()) return true;
    if (!selectedFieldId) return false;
    selectedFieldId = "";
    materialReviewView = null;
    compareFromHub = false;
    selectedTab = "karte";
    seasonNoteDraft = null;
    waterEditDraft = null;
    reviewView = "overview";
    compareFilter = "work";
    timelineActionRecord = null;
    recordDetail = null;
    expandedFlowRecord = "";
    restoreReflectionSource();
    renderFromTop();
    restoreUsage(pendingUsageReturn);
    pendingUsageReturn = null;
    if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
    return true;
  }

  function canHandleBack() {
    return Boolean(topView === "reflection" || topView === "receipt" || reflectionSourceReturn || closureDraft || recordDetail || expandedFlowRecord || selectedFieldId || reviewView === "compare");
  }

  function rememberReflectionSource() {
    if (topView !== "reflection" || selectedFieldId) return;
    reflectionSourceReturn = { mode: reflectionMode, scope: reflectionScope, fromClosure: reflectionFromClosure, draft: closureDraft, year: yearValue() };
  }

  function restoreReflectionSource() {
    if (!reflectionSourceReturn) return false;
    const origin = reflectionSourceReturn;
    reflectionSourceReturn = null;
    topView = "reflection";
    reflectionMode = origin.mode;
    reflectionScope = origin.scope;
    reflectionFromClosure = origin.fromClosure;
    closureDraft = origin.draft;
    if (U.$("annualYear")) U.$("annualYear").value = origin.year;
    return true;
  }

  function resumeClosure() {
    const draft = closureDraft;
    if (RiceOS.navigation?.current()?.options?.destination === "annual-compare") RiceOS.navigation.back();
    closureDraft = draft;
    selectedFieldId = ""; recordDetail = null; compareFromHub = false;
    reviewView = "overview"; compareFilter = "work"; topView = "closure";
    reflectionFromClosure = false;
    renderFromTop();
  }

  function handleBack() {
    if (topView === "receipt") {
      topView = receiptOrigin;
      renderFromTop(); return true;
    }
    if (!selectedFieldId && !recordDetail && reflectionSourceReturn) {
      if (!discardIdeaDraft()) return true;
      restoreReflectionSource(); renderFromTop(); return true;
    }
    if (topView === "reflection" && !selectedFieldId && !recordDetail) {
      if (reflectionFromClosure && closureDraft) resumeClosure();
      else { topView = reflectionOrigin; renderFromTop(); }
      return true;
    }
    if (closureDraft && !selectedFieldId && !recordDetail) {
      if (topView === "compare") resumeClosure();
      else if (closureDraft.step > 0) { closureDraft.step -= 1; closureDraft.confirmed = false; renderFromTop(); }
      else leaveClosure();
      return true;
    }
    if (recordDetail) {
      if (recordDetail.returnToHarvestPerformance) {
        const origin = recordDetail.performanceContext;
        recordDetail = null; expandedFlowRecord = ""; reviewView = "overview";
        RiceOS.app.show("harvest-performance");
        if (origin) {
          selectedFieldId = origin.fieldId; selectedTab = origin.tab; topView = origin.top;
          compareFromHub = origin.fromHub; reviewView = origin.review; compareFilter = origin.filter;
          recordDetail = origin.detail; expandedFlowRecord = origin.expanded;
          waterEditDraft = origin.waterDraft; timelineActionRecord = origin.action;
          if (U.$("annualYear")) U.$("annualYear").value = origin.year;
        }
        render();
        return true;
      }
      if (recordDetail.fromReflection) return closeFieldDetail();
      if (recordDetail.fromMaterialsTop) selectedFieldId = "";
      if (recordDetail.returnComparisonField && state.field(recordDetail.returnComparisonField)) selectedFieldId = recordDetail.returnComparisonField;
      const { usageReturn, compareScroll } = recordDetail;
      recordDetail = null;
      render();
      if (usageReturn) restoreUsage(usageReturn);
      else window.scrollTo({ top: compareScroll || 0, behavior: "instant" });
      return true;
    }
    if (materialReviewView) {
      if (materialReviewView.editor) {
        if (!discardMaterialReviewEditor()) return true;
      } else materialReviewView = null;
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
      return true;
    }
    if (expandedFlowRecord) {
      expandedFlowRecord = "";
      render();
      return true;
    }
    if (reviewView === "compare") {
      if (closureDraft && topView === "compare" && RiceOS.navigation?.current()?.options?.destination === "annual-compare") {
        resumeClosure(); return true;
      }
      if (compareFromHub) return closeFieldDetail();
      reviewView = "overview";
      compareFilter = "work";
      renderFromTop();
      return true;
    }
    return closeFieldDetail();
  }

  function deleteRow(kind, id) {
    if (kind === "milling") {
      const row = (state.data().millingRecords || []).find(item => item.millingId === id);
      if (!row || !confirm(`${U.fd(row.date)}の籾摺り後収量を削除しますか？${(row.fieldIds || []).length > 1 ? "複数圃場の合算記録も一覧から消えます。" : ""}出荷記録は残り、残量が再計算されます。`)) return false;
      const saved = state.deleteMillingRecord(id);
      if (saved) render();
      return Boolean(saved);
    }
    const work = kind === "fieldWork" ? state.data().fieldWorks.find((item) => item.workId === id) : null;
    const growth = kind === "growth" ? state.data().growthLogs.find((item) => item.logId === id) : null;
    const other = kind === "other" ? state.data().otherWorks.find((item) => item.otherWorkId === id) : null;
    const schedule = kind === "schedule" ? (state.data().schedules || []).find((item) => item.scheduleId === id) : null;
    const fieldNames = work ? (work.fieldIds || []).map((fieldId) => state.field(fieldId)?.name).filter(Boolean).join("・") : "";
    const fieldCount = work ? (work.fieldIds || []).length : 0;
    const message = work
      ? `${U.fd(work.date)} ${work.workName}を削除しますか？${fieldNames ? `\n対象: ${fieldNames}` : ""}${fieldCount > 1 ? `（${fieldCount}圃場すべての履歴から削除されます）` : ""}`
      : growth
        ? `${U.fd(growth.date)} 生育記録を削除しますか？\n圃場: ${state.field(growth.fieldId)?.name || "未設定"}`
        : other
          ? `${U.fd(other.date)} ${other.workName}を削除しますか？\n圃場: ${(other.relatedFieldIds || []).map((fieldId) => state.field(fieldId)?.name).filter(Boolean).join("・") || "未設定"}`
          : schedule
            ? `${U.fd(schedule.date)} ${schedule.title || schedule.scheduleType || "予定"}を削除しますか？\n圃場: ${(schedule.fieldIds || []).map((fieldId) => state.field(fieldId)?.name).filter(Boolean).join("・") || "未設定"}`
            : "この記録を削除しますか？";
    const ok = confirm(message);
    if (!ok) return false;
    const deleted = kind === "fieldWork" ? state.deleteFieldWork(id)
      : kind === "growth" ? state.deleteGrowthLog(id)
        : kind === "dry" ? state.deleteDryPeriod(id)
          : kind === "irrigation" ? state.deleteIrrigation(id)
            : kind === "schedule" ? state.deleteSchedule(id)
              : kind === "other" ? state.deleteOtherWork(id)
                : kind === "milling" ? state.deleteMillingRecord(id) : false;
    if (deleted) render();
    return Boolean(deleted);
  }

  function renderTimelineActionSheet() {
    if (!timelineActionRecord) return "";
    const record = timelineActionRecord;
    const isLegacyWater = record.kind === "waterReview";
    return `
      <div class="annual-record-action-backdrop" data-annual-record-action="cancel">
        <section class="annual-record-action-sheet" role="dialog" aria-modal="true" aria-label="${U.attr(record.label)}の操作">
          <p>記録の操作</p>
          <b>${U.escapeHTML(record.label)}</b>
          ${isLegacyWater
            ? '<button type="button" class="primary" data-annual-record-action="open-water">水管理の記録を開く</button>'
            : '<button type="button" class="primary" data-annual-record-action="edit">編集する</button><button type="button" class="danger" data-annual-record-action="delete">削除する</button>'}
          <button type="button" class="secondary" data-annual-record-action="cancel">キャンセル</button>
        </section>
      </div>`;
  }

  function openTimelineAction(record) {
    timelineActionRecord = record;
    suppressTimelineOpenUntil = Date.now() + 800;
    render();
  }

  function closeTimelineAction() {
    timelineActionRecord = null;
    render();
  }

  function openAdd(fieldId) {
    const targetFieldId = fieldId || selectedFieldId || (state.activeFields()[0] && state.activeFields()[0].fieldId) || "";
    if (RiceOS.bottomSheet) {
      RiceOS.bottomSheet.open(U.today(), targetFieldId);
      return;
    }
    RiceOS.app.show("field-work");
    if (targetFieldId && RiceOS.screens.fieldWork) RiceOS.screens.fieldWork.prefillDate(U.today(), targetFieldId);
  }

  function openStatusInput(action, fieldId) {
    if (!fieldId || !state.field(fieldId) || !RiceOS.app || !RiceOS.app.openInput) return;
    if (action === "dry" && RiceOS.screens.dryPeriod) {
      RiceOS.app.openInput("dry-period", "annual");
      RiceOS.screens.dryPeriod.prefillDate(U.today(), fieldId);
      return;
    }
    if (action === "growth" && RiceOS.screens.growth) {
      RiceOS.app.openInput("growth", "annual");
      RiceOS.screens.growth.prefillDate(U.today(), fieldId);
      if (U.$("growthBasicSection")) U.$("growthBasicSection").open = true;
      U.$("growthForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (action === "work" && RiceOS.screens.fieldWork) {
      RiceOS.app.openInput("field-work", "annual");
      RiceOS.screens.fieldWork.prefillDate(U.today(), fieldId);
    }
  }

  function openField(fieldId, tab) {
    materialReviewView = null;
    if (fieldId !== selectedFieldId) historyCategory = "all";
    compareFromHub = false;
    selectedFieldId = fieldId || "";
    selectedTab = "karte";
    if (["growth", "work", "water", "photos"].includes(tab)) { historyCategory = tab; recordFocus = "all"; }
    waterEditDraft = null;
    reviewView = "overview";
    compareFilter = "work";
    timelineActionRecord = null;
    recordDetail = null;
    expandedFlowRecord = "";
    render();
    if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openComparison(fieldId) {
    if (!state.field(fieldId)) return false;
    const continuing = reviewView === "compare";
    materialReviewView = null;
    selectedFieldId = fieldId;
    selectedTab = "karte";
    reviewView = "compare";
    topView = "compare";
    compareFromHub = true;
    if (!continuing) { compareFilter = "work"; comparisonExpanded = false; }
    recordDetail = null;
    expandedFlowRecord = "";
    timelineActionRecord = null;
    waterEditDraft = null;
    seasonNoteDraft = null;
    render();
    if (RiceOS.app?.syncBackButton) RiceOS.app.syncBackButton();
    window.scrollTo({ top: 0, behavior: "instant" });
    return true;
  }

  function openPerformanceEvidence(kind, id, fieldId, year) {
    const field = state.field(fieldId), value = Number(year);
    if ((!field && (fieldId || kind !== "milling")) || !Number.isInteger(value) || value < 1900 || value > 2200 || !annualRecordTarget(field || null,kind,id)) return false;
    const origin = { fieldId:selectedFieldId,tab:selectedTab,top:topView,fromHub:compareFromHub,review:reviewView,filter:compareFilter,detail:recordDetail,expanded:expandedFlowRecord,waterDraft:waterEditDraft,action:timelineActionRecord,year:yearValue() };
    if (U.$("annualYear")) U.$("annualYear").value = String(value);
    openField(fieldId,"karte");
    if (field) { if (!openAnnualRecordDetail(kind,id,KIND_META[kind]?.label || "実績")) return false; }
    else recordDetail = {kind,id,label:"籾摺り"};
    recordDetail.returnToHarvestPerformance = true;
    recordDetail.performanceContext = origin;
    render();
    return true;
  }

  function switchFieldWithinAnnual(fieldId) {
    if (!fieldId || fieldId === selectedFieldId || !state.field(fieldId)) return false;
    if (!discardMaterialReviewEditor() || !discardFieldDrafts()) return false;
    if (recordDetail?.usageReturn) pendingUsageReturn = recordDetail.usageReturn;
    if (reviewView === "compare" && !recordDetail) {
      const route = RiceOS.navigation?.current();
      if (route?.options?.destination === "annual-compare") {
        return RiceOS.navigation.openField(fieldId, { ...route.options, season: reviewYearValue(), replace: true });
      }
      selectedFieldId = fieldId;
      render();
      return true;
    }
    if (materialReviewView) materialReviewView = { fieldId, year: String(reviewYearValue()), selectorYear: yearValue(), tab: materialReviewView.tab, editor: null };
    compareFromHub = false;
    // The selector is a review filter, not a new navigation destination.
    // Editing still receives the selected field as its explicit return target.
    selectedFieldId = fieldId;
    selectedTab = "karte";
    seasonNoteDraft = null;
    waterEditDraft = null;
    reviewView = "overview";
    compareFilter = "work";
    timelineActionRecord = null;
    recordDetail = null;
    expandedFlowRecord = "";
    render();
    if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  }

  function resetNavigation(options) {
    materialReviewView = null;
    const returningReflection = Boolean(options?.preserveHub && reflectionSourceReturn);
    if (!options || !options.preserveHub) {
      if (closureDraft) renderOptions(closureDraft.selectorYear);
      closureDraft = null;
      topView = "fields";
      reflectionSourceReturn = null;
      reflectionFromClosure = false;
      reflectionOrigin = "fields";
      pendingUsageReturn = null;
      nextSeasonIdeaDraft = null;
      carryoverDraft = null;
      viewYears.clear();
      workArchiveOpen = false;
    }
    compareFromHub = false;
    selectedFieldId = "";
    historyCategory = "all";
    selectedTab = "karte";
    seasonNoteDraft = null;
    waterEditDraft = null;
    reviewView = "overview";
    compareFilter = "work";
    timelineActionRecord = null;
    recordDetail = null;
    expandedFlowRecord = "";
    if (returningReflection) restoreReflectionSource();
    render();
  }

  function openHarvestResults() {
    const field = state.field(selectedFieldId);
    const ledger = RiceOS.screens.harvestLedger;
    if (!ledger) return;
    const scope = { season: reviewYearValue(), varietyId: field?.varietyId || "", fieldIds: field ? [field.fieldId] : [], date: U.today() };
    RiceOS.app.openInput("harvest-ledger", "annual", { scope });
  }

  function openHarvestWork(workId, section) {
    const fieldId = selectedFieldId;
    const work = state.data().fieldWorks.find((row) => row.workId === workId && (row.fieldIds || []).includes(fieldId));
    if (!work) return;
    const origin = { fieldId, tab: selectedTab, review: reviewView, year: yearValue(), fromHub: compareFromHub, filter: compareFilter, top: topView };
    if (RiceOS.navigation && RiceOS.navigation.clear && RiceOS.navigation.current()?.options?.destination !== "annual-compare") RiceOS.navigation.clear();
    selectedFieldId = origin.fieldId; selectedTab = origin.tab; reviewView = origin.review;
    compareFromHub = origin.fromHub; compareFilter = origin.filter; topView = origin.top;
    U.$("annualYear").value = origin.year;
    RiceOS.app.openInput("field-work", "annual");
    RiceOS.screens.fieldWork.editWork(workId);
    U.$("fwHarvestReview").open = true;
    if (section === "timing" || section === "reason") {
      U.$("fwHarvestTiming").open = true;
      const fieldForm = Array.from(U.$("fwHarvestTimingFields").querySelectorAll("[data-field-id]")).find(node => node.dataset.fieldId === fieldId);
      const target = section === "reason" && fieldForm?.querySelector('[data-timing-key="delayReason"]');
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "center" });
      } else (fieldForm || U.$("fwHarvestTiming")).scrollIntoView({ block: "start" });
    } else U.$("fwHarvestYieldKg").focus();
  }

  async function retryThermal(workId, fieldId) {
    const key = `${workId}:${fieldId}`;
    if (thermalRetries.has(key)) return;
    const controller = new AbortController();
    thermalRetries.set(key, controller);
    render();
    try {
      const result = await state.retryHarvestThermal(workId, fieldId, { signal: controller.signal });
      if (result.status === "saved") U.toast("積算温度を保存しました");
      else if (result.status !== "cancelled" && result.status !== "unchanged") U.toast("取得不足・記録変更・取得失敗のため、保存済みの値は変更していません");
    } finally {
      if (thermalRetries.get(key) === controller) thermalRetries.delete(key);
      if (selectedFieldId === fieldId) render();
    }
  }

  function bind() {
    window.addEventListener("scroll", updateStoryMast, { passive: true });
    window.addEventListener("resize", updateStoryMast);
    U.$("annualTimeline").addEventListener("input", (event) => {
      if (seasonNoteDraft && event.target.matches("[data-season-note-date]")) seasonNoteDraft.date = event.target.value;
      if (seasonNoteDraft && event.target.matches("[data-season-note-memo]")) seasonNoteDraft.memo = event.target.value;
      if (nextSeasonIdeaDraft && event.target.matches("[data-next-season-idea-form] textarea")) nextSeasonIdeaDraft.text = event.target.value;
      if (event.target.matches("[data-carryover-text]") && carryoverDraft) carryoverDraft.text = event.target.value;
      if (event.target.matches("[data-close-note]") && closureDraft) closureDraft.note = event.target.value;
    });
    U.$("annualTimeline").addEventListener("change", (event) => {
      if (event.target.matches("[data-annual-reflection-scope]")) { reflectionScope = event.target.value; render(); return; }
      if (event.target.matches("[data-carryover-choice]")) {
        const year = Number(event.target.dataset.carryoverYear), selected = carryoverSelection.get(year) || new Set();
        if (event.target.checked) selected.add(event.target.dataset.carryoverChoice); else selected.delete(event.target.dataset.carryoverChoice);
        carryoverSelection.set(year, selected);
        const button = U.$("annualTimeline").querySelector(`[data-carryover-save="${year}"]`);
        if (button) button.disabled = !selected.size;
      }
      if (!closureDraft) return;
      if (event.target.matches("[data-close-switch]")) closureDraft.switchToNext = event.target.checked;
      if (event.target.matches("[data-close-confirm]")) {
        closureDraft.confirmed = event.target.checked;
        const button = U.$("annualTimeline").querySelector("[data-close-save]");
        const info = state.cropYearClosureFor(closureDraft.year);
        if (button) button.disabled = !closureDraft.confirmed || !info?.closed && !info?.counts.shipments;
      }
    });
    const year = U.$("annualYear");
    if (year) year.addEventListener("change", () => {
      if (closureDraft) { year.value = String(closureDraft.year); return; }
      if ((seasonNoteDraft || carryoverDraft) && !discardFieldDrafts()) {
        year.value = String(seasonNoteDraft?.year || carryoverDraft.year); return;
      }
      carryoverMessage = "";
      if (materialReviewView && !discardMaterialReviewEditor()) { year.value = materialReviewView.selectorYear; return; }
      if (materialReviewView) materialReviewView = { ...materialReviewView, year: String(reviewYearValue()), selectorYear: yearValue(), editor: null };
      render();
    });
    U.$("annualTimeline").addEventListener("toggle", (event) => {
      if (event.target.matches(".annual-compare-more")) comparisonExpanded = event.target.open;
      if (event.target.matches("[data-crop-year-closure]")) closureOpen = event.target.open;
      if (event.target.matches("[data-annual-carryover]")) carryoverOpen = event.target.open;
      if (event.target.matches("[data-annual-work-list]")) workArchiveOpen = event.target.open;
    }, true);
    U.$("annualTimeline").addEventListener("click", (event) => {
      const reflectionEntry = event.target.closest("[data-annual-reflection-open]");
      if (reflectionEntry) {
        reflectionFromClosure = Boolean(closureDraft);
        if (!reflectionFromClosure) reflectionOrigin = topView;
        reflectionMode = reflectionEntry.dataset.annualReflectionOpen || "field";
        reflectionScope = reflectionFromClosure ? "" : reflectionSelections[reflectionMode] || "";
        topView = "reflection";
        renderFromTop(); return;
      }
      const reflectionTab = event.target.closest("[data-annual-reflection-mode]");
      if (reflectionTab) {
        reflectionMode = reflectionTab.dataset.annualReflectionMode;
        reflectionScope = reflectionSelections[reflectionMode] || "";
        render(); return;
      }
      if (event.target.closest("[data-annual-reflection-back]")) { handleBack(); return; }
      if (event.target.closest("[data-annual-reflection-ideas]")) {
        rememberReflectionSource();
        topView = "ideas"; renderFromTop(); return;
      }
      const materialCommand = event.target.closest("[data-mr-open], [data-mr-back], [data-mr-tab], [data-mr-edit-observation], [data-mr-new-observation], [data-mr-cancel-editor], [data-mr-delete-observation], [data-mr-management], [data-mr-material-master]");
      if (materialCommand) { handleMaterialReviewCommand(materialCommand); return; }
      const reviewWork = event.target.closest("[data-year-review-work], [data-year-review-milling]");
      if (reviewWork) {
        const kind = reviewWork.hasAttribute("data-year-review-milling") ? "milling" : "fieldWork";
        const id = kind === "milling" ? reviewWork.dataset.yearReviewMilling : reviewWork.dataset.yearReviewWork;
        const work = kind === "milling" ? state.data().millingRecords.find(row => row.millingId === id) : state.data().fieldWorks.find(row => row.workId === id);
        if (!work) return;
        const fieldId = (work.fieldIds || []).find(id => state.field(id));
        if (fieldId) {
          const fromHub = !selectedFieldId;
          selectedFieldId = fieldId;
          if (openAnnualRecordDetail(kind, id, kind === "milling" ? "籾摺り収量" : work.workName) && fromHub) recordDetail.fromMaterialsTop = true;
        } else editRow(kind, id);
        return;
      }
      const readiness = event.target.closest("[data-readiness-key]");
      if (readiness) {
        const year = Number(readiness.dataset.readinessYear);
        const item = state.annualReadinessFor(year)?.items.find(row => row.key === readiness.dataset.readinessKey);
        if (!item) return;
        if (["dry", "irrigation"].includes(item.kind) && item.id) { openWaterEditor(item.kind, item.id); return; }
        if (item.kind === "fieldWork" && item.id) { editRow("fieldWork", item.id); return; }
        if (item.kind === "fieldWork" && item.fieldId) {
          openStatusInput("work", item.fieldId);
          U.$("fwName").value = "稲刈り"; U.$("fwName").dispatchEvent(new Event("change", { bubbles: true }));
          U.$("fwCropYear").value = String(year); U.$("fwCropYear").dispatchEvent(new Event("change", { bubbles: true })); return;
        }
        if (item.kind === "shipment") { RiceOS.app.openInput("shipments", "annual"); RiceOS.screens.shipments.openDetail(item.id); return; }
        if (item.kind === "shipmentIssue") { RiceOS.app.openInput("results", "annual"); RiceOS.screens.results.openShipmentIssues(); return; }
        RiceOS.app.openInput("results", "annual");
        if (item.kind === "milling" && item.id) { RiceOS.screens.results.editMillingRecord(item.id); return; }
        RiceOS.screens.results.openMillingForYear(year, item.varietyId || ""); return;
      }
      const carryover = event.target.closest("[data-carryover-save]");
      if (carryover) {
        const year = Number(carryover.dataset.carryoverSave), keys = [...(carryoverSelection.get(year) || [])];
        if (!keys.length || !confirm(`${keys.length}件を${year + 1}年産の設定・計画として保存します。実績はコピーせず、既存の翌年設定も上書きしません。続けますか？`)) return;
        if (state.carryoverToNextYear(year, keys)) { carryoverSelection.delete(year); carryoverMessage = `${year + 1}年産へ保存しました。実績は変更していません。`; }
        else carryoverMessage = "保存できませんでした。選択内容は保持しています。";
        render(); return;
      }
      const backupExport = event.target.closest("[data-year-backup-export]");
      if (backupExport) {
        try { RiceOS.storage.exportYearClosureBackup(backupExport.dataset.yearBackupExport); } catch (error) { U.toast(error.message); }
        return;
      }
      const backupRestore = event.target.closest("[data-year-backup-restore]");
      if (backupRestore) {
        if (!confirm("全年度のデータを、この締め前の保存時点へ戻します。現在の全データも先に自動バックアップします。復元しますか？")) return;
        try {
          const savedData = RiceOS.storage.yearClosureBackupData(backupRestore.dataset.yearBackupRestore);
          RiceOS.storage.createYearClosureBackup(Number(backupRestore.dataset.yearBackupYear));
          if (state.replace(savedData, "年度締め前のデータへ復元しました")) { closureDraft = null; closureOpen = true; render(); }
        } catch (error) { U.toast(error.message); }
        return;
      }
      if (event.target.closest("[data-receipt-back]")) { handleBack(); return; }
      const startClosure = event.target.closest("[data-close-start]");
      if (startClosure) {
        if (state.cropYearClosureFor(Number(startClosure.dataset.closeStart))?.closed) {
          receiptOrigin = topView;
          topView = "receipt"; renderFromTop(); return;
        }
        beginClosure(Number(startClosure.dataset.closeStart));
        return;
      }
      if (event.target.closest("[data-close-cancel]")) { leaveClosure(); return; }
      if (closureDraft && event.target.closest("[data-close-open-compare]")) {
        topView = "compare"; renderFromTop(); return;
      }
      if (event.target.closest("[data-close-open-shipments]")) {
        openHarvestResults(); return;
      }
      if (closureDraft && event.target.closest("[data-close-next], [data-close-prev]")) {
        closureDraft.step += event.target.closest("[data-close-next]") ? 1 : -1;
        closureDraft.confirmed = false;
        if (closureDraft.step === 3 && state.cropYearSettlementFor) {
          closureDraft.fingerprint = state.cropYearSettlementFor(closureDraft.year)?.fingerprint;
          closureDraft.review = JSON.stringify(state.closingReviewFor(closureDraft.year));
        }
        renderFromTop(); return;
      }
      if (closureDraft && event.target.closest("[data-close-save]")) {
        if (!closureDraft.confirmed || closureDraft.step !== 3) return;
        const current = state.cropYearSettlementFor?.(closureDraft.year);
        if (current && (current.fingerprint !== closureDraft.fingerprint || closureDraft.review !== JSON.stringify(state.closingReviewFor(closureDraft.year)))) {
          closureDraft.step = 0; closureDraft.confirmed = false; closureDraft.error = "確認中に記録が変わりました。最新の内容をもう一度確認できます。"; render(); return;
        }
        const saved = state.closeCropYear(closureDraft.year, { switchToNext: closureDraft.switchToNext, refresh: true, note: closureDraft.note });
        if (!saved) { closureDraft.error = state.lastSaveError?.() || "保存できませんでした。確認内容は残しています。"; render(); return; }
        leaveClosure(true); return;
      }
      if (event.target.closest("[data-annual-harvest-performance]")) {
        if (RiceOS.screens.harvestPerformance) {
          const varietyId = topView === "reflection" && reflectionMode === "variety" ? reflectionScope : "";
          RiceOS.screens.harvestPerformance.open(reviewYearValue(), varietyId);
          RiceOS.app.openInput("harvest-performance", "annual");
        }
        return;
      }
      const close = event.target.closest("[data-crop-year-close]");
      const reopen = event.target.closest("[data-crop-year-reopen]");
      if (close || reopen) {
        const targetYear = Number((close || reopen).dataset[close ? "cropYearClose" : "cropYearReopen"]);
        if (close) {
          beginClosure(targetYear); return;
        }
        if (!window.confirm(`${targetYear}年度の締めを解除します。新規作業の対象年度は変更しません。`)) return;
        const saved = state.reopenCropYear(targetYear);
        if (!saved) return;
        if (topView === "receipt") {
          topView = receiptOrigin === "reflection" ? reflectionOrigin : receiptOrigin;
          closureOpen = true;
          renderOptions(String(targetYear)); renderFromTop();
          U.$("annualTimeline").querySelector("[data-crop-year-closure]")?.scrollIntoView({block:"start"});
          return;
        }
        renderOptions(); render(); return;
      }
      if (event.target.closest("[data-annual-harvest-ledger], [data-annual-shipments], [data-crop-year-shipment]")) {
        openHarvestResults();
        return;
      }
      const hubView = event.target.closest("[data-annual-hub-view]");
      if (hubView && ["fields", "work", "compare"].includes(hubView.dataset.annualHubView)) {
        viewYears.set(topView, yearValue());
        topView = hubView.dataset.annualHubView;
        if (viewYears.has(topView)) renderOptions(viewYears.get(topView));
        carryoverMessage = "";
        render();
        return;
      }
      const hubCompare = event.target.closest("[data-annual-hub-compare-field]");
      if (hubCompare) {
        openComparison(hubCompare.dataset.annualHubCompareField);
        return;
      }
      const hubField = event.target.closest("[data-annual-hub-open-field]");
      if (hubField) {
        const id = hubField.dataset.annualHubOpenField;
        if (state.field(id)) {
          rememberReflectionSource();
          if (hubField.dataset.reflectionHarvest) {
            selectedFieldId = id;
            if (openAnnualRecordDetail("fieldWork", hubField.dataset.reflectionHarvest, "稲刈り")) recordDetail.fromReflection = true;
            else closeFieldDetail();
            return;
          }
          openField(id, "karte");
          const section = hubField.dataset.noteSection;
          if (section) {
            if (section === "carry") {
              const control = U.$("annualTimeline").querySelector("[data-carryover-edit], [data-carryover-add]");
              control?.click();
            } else if (section === "notes" && !seasonNotesForReview(id).length) {
              U.$("annualTimeline").querySelector("[data-season-note-add]")?.click();
            }
            const target = { notes: ".annual-season-notes", carry: ".annual-carryover-notes" }[section];
            const node = target && U.$("annualTimeline").querySelector(target);
            if (node) node.scrollIntoView({ block: "center", behavior: "instant" });
          }
        }
        return;
      }
      const scopeButton = event.target.closest("[data-annual-work-scope]");
      const categoryButton = event.target.closest("[data-annual-history-category]");
      if (categoryButton && HISTORY_CATEGORIES.some(([id]) => id === categoryButton.dataset.annualHistoryCategory)) {
        historyCategory = categoryButton.dataset.annualHistoryCategory;
        recordFocus = "all"; expandedFlowRecord = ""; render(); return;
      }
      if (event.target.closest("[data-annual-history-reset]")) { historyCategory = "all"; recordFocus = "all"; render(); return; }
      if (event.target.closest("[data-annual-return-flow]")) { selectedTab = "karte"; historyCategory = "water"; recordFocus = "all"; waterEditDraft = null; render(); return; }
      if (event.target.closest("[data-annual-field-settings]") && selectedFieldId) {
        RiceOS.app.openInput("fields", "annual", { nested: true });
        RiceOS.screens.fields.openField(selectedFieldId, "settings");
        return;
      }
      const focusButton = event.target.closest("[data-annual-record-focus]");
      if (focusButton && ["important", "routine", "all"].includes(focusButton.dataset.annualRecordFocus)) {recordFocus = focusButton.dataset.annualRecordFocus; workArchiveOpen = true; expandedFlowRecord = "";render();return;}
      if (scopeButton) {
        workScopeFilter = scopeButton.dataset.annualWorkScope;
        workArchiveOpen = true;
        render();
        return;
      }
      const statusAction = event.target.closest("[data-annual-status-action]");
      if (statusAction) {
        event.preventDefault();
        event.stopPropagation();
        openStatusInput(statusAction.dataset.annualStatusAction, statusAction.dataset.annualStatusField);
        return;
      }
      const open = event.target.closest("[data-annual-open-field]");
      if (open) {
        // A card on the review top opens the same review detail, never the
        // fixed-information field screen. The label and destination match.
        if (RiceOS.navigation && RiceOS.navigation.openField && RiceOS.navigation.openField(open.dataset.annualOpenField, {
          originScreen: "annual",
          destination: "annual-history",
          tab: "karte"
        })) return;
        selectedFieldId = open.dataset.annualOpenField;
        selectedTab = "karte";
        waterEditDraft = null;
        render();
        if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const filter = event.target.closest("[data-idea-filter]");
      if (filter) {
        if (filter.dataset.ideaFilter === ideaFilter || !discardIdeaDraft()) return;
        ideaFilter = filter.dataset.ideaFilter;
        render(); return;
      }
      const editIdea = event.target.closest("[data-idea-edit]");
      if (editIdea || event.target.closest("[data-next-season-idea-add]")) {
        if (nextSeasonIdeaDraft) {
          if (!discardIdeaDraft()) return;
        } else {
          const idea = editIdea && state.nextSeasonIdeas().find(row => String(row.ideaId) === editIdea.dataset.ideaEdit);
          if (editIdea && !idea) return;
          const text = idea?.text || "";
          nextSeasonIdeaDraft = { ideaId: idea?.ideaId, text, original:text };
        }
        render();
        if (nextSeasonIdeaDraft) setTimeout(() => U.$("annualTimeline").querySelector("[data-next-season-idea-form] textarea")?.focus(), 30);
        return;
      }
      const ideaDelete = event.target.closest("[data-next-season-idea-delete]");
      if (ideaDelete && state.deleteNextSeasonIdea && confirm("このメモを削除しますか？")) {
        state.deleteNextSeasonIdea(ideaDelete.dataset.nextSeasonIdeaDelete);
        render();
        return;
      }
      if (event.target.closest("[data-annual-record-detail-delete]") && recordDetail) {
        const { kind, id } = recordDetail;
        const deleted = kind === "dry" || kind === "irrigation" ? deleteWaterPeriod(kind, id) : deleteRow(kind, id);
        if (deleted && recordDetail) handleBack();
        return;
      }
      if (event.target.closest("[data-annual-record-detail-edit]")) {
        if (recordDetail) editRow(recordDetail.kind, recordDetail.id);
        return;
      }
      if (event.target.closest("[data-annual-record-detail-open-water]")) {
        recordDetail = null;
        selectedTab = "water";
        waterEditDraft = null;
        render();
        setTimeout(() => U.$("annualTimeline").querySelector(".annual-water-review-list, .annual-water-periods")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
        return;
      }
      if (event.target.closest("[data-annual-back]")) {
        if (RiceOS.navigation && RiceOS.navigation.current && RiceOS.navigation.current() && RiceOS.app && RiceOS.app.back) {
          RiceOS.app.back();
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
        handleBack();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (event.target.closest("[data-annual-open-compare]")) {
        if (!discardFieldDrafts()) return;
        reviewView = "compare";
        compareFromHub = false;
        comparisonExpanded = false;
        compareFilter = "work";
        renderFromTop();
        return;
      }
      if (event.target.closest("[data-annual-close-compare]")) {
        if (closureDraft) resumeClosure();
        else handleBack();
        return;
      }
      const compareFilterButton = event.target.closest("[data-annual-compare-filter]");
      if (compareFilterButton) {
        compareFilter = compareFilterButton.dataset.annualCompareFilter || "work";
        comparisonExpanded = true;
        render();
        return;
      }
      const recordAction = event.target.closest("[data-annual-record-action]");
      if (recordAction) {
        const actionName = recordAction.dataset.annualRecordAction;
        // A long-press release can click the backdrop that was just rendered.
        if (actionName === "cancel" && recordAction.classList.contains("annual-record-action-backdrop") && Date.now() < suppressTimelineOpenUntil) return;
        if (actionName === "cancel" && recordAction.classList.contains("annual-record-action-backdrop") && event.target !== recordAction) return;
        const record = timelineActionRecord;
        if (actionName === "cancel" || !record) {
          closeTimelineAction();
          return;
        }
        if (actionName === "open-water") {
          timelineActionRecord = null;
          selectedTab = "water";
          waterEditDraft = null;
          render();
          setTimeout(() => U.$("annualTimeline").querySelector(".annual-water-review-list, .annual-water-periods")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
          return;
        }
        timelineActionRecord = null;
        if (actionName === "edit") {
          render();
          editRow(record.kind, record.id);
          return;
        }
        if (actionName === "delete") {
          render();
          if (record.kind === "dry" || record.kind === "irrigation") deleteWaterPeriod(record.kind, record.id);
          else deleteRow(record.kind, record.id);
          return;
        }
      }
      const flowSummary = event.target.closest("[data-annual-flow-summary]");
      if (flowSummary) {
        const key = flowSummary.dataset.annualFlowSummary || "";
        expandedFlowRecord = expandedFlowRecord === key ? "" : key;
        render();
        return;
      }
      const flowMenu = event.target.closest("[data-annual-flow-menu-kind]");
      if (flowMenu) {
        openTimelineAction({
          kind: flowMenu.dataset.annualFlowMenuKind,
          id: flowMenu.dataset.annualFlowMenuId,
          label: flowMenu.dataset.annualFlowMenuLabel || "記録"
        });
        return;
      }
      const timingRetry = event.target.closest("[data-harvest-timing-thermal-retry]");
      if (timingRetry) { fetchHarvestTimingThermal(timingRetry.dataset.workId, timingRetry.dataset.fieldId); return; }
      const timingCancel = event.target.closest("[data-harvest-timing-thermal-cancel]");
      if (timingCancel) {
        timingThermalRetries.get(`${timingCancel.dataset.workId}:${timingCancel.dataset.fieldId}`)?.abort();
        return;
      }
      const harvestWeather = event.target.closest("[data-harvest-weather]");
      if (harvestWeather) {
        void fetchHarvestWeather(harvestWeather.dataset.harvestWeather, harvestWeather.dataset.harvestWeatherField);
        return;
      }
      const harvestDetail = event.target.closest("[data-annual-harvest-detail]");
      if (harvestDetail) {
        openAnnualRecordDetail("fieldWork", harvestDetail.dataset.annualHarvestDetail, "稲刈り");
        return;
      }
      const recordOpen = event.target.closest("[data-annual-record-open-kind]");
      if (recordOpen) {
        if (Date.now() < suppressTimelineOpenUntil) return;
        const returnComparisonField = selectedFieldId;
        const compareScroll = reviewView === "compare" || recordOpen.closest(".annual-story") ? window.scrollY : null;
        const comparisonField = recordOpen.dataset.annualRecordField;
        if (comparisonField && state.field(comparisonField)) selectedFieldId = comparisonField;
        const fromMaterialsTop = Boolean(recordOpen.dataset.annualMaterialField);
        const usageReturn = recordOpen.closest('[data-annual-hub-panel="work"]') ? {
          id: recordOpen.dataset.annualRecordOpenId, top: recordOpen.getBoundingClientRect().top,
          open: [...document.querySelectorAll("[data-annual-usage-group][open]")].map(group => group.dataset.annualUsageGroup)
        } : null;
        if (fromMaterialsTop) selectedFieldId = recordOpen.dataset.annualMaterialField;
        const opened = openAnnualRecordDetail(recordOpen.dataset.annualRecordOpenKind, recordOpen.dataset.annualRecordOpenId, recordOpen.dataset.annualRecordOpenLabel);
        if (opened && fromMaterialsTop) recordDetail.fromMaterialsTop = true;
        if (opened && usageReturn) recordDetail.usageReturn = usageReturn;
        if (opened && compareScroll !== null) recordDetail.compareScroll = compareScroll;
        if (opened && comparisonField) recordDetail.returnComparisonField = returnComparisonField;
        if (!opened && fromMaterialsTop) selectedFieldId = "";
        if (!opened && comparisonField) selectedFieldId = returnComparisonField;
        return;
      }
      const tab = event.target.closest("[data-annual-tab]");
      if (tab) {
        selectedTab = tab.dataset.annualTab;
        waterEditDraft = null;
        render();
        return;
      }
      const waterEdit = event.target.closest("[data-annual-water-edit]");
      if (waterEdit) {
        if (waterEdit.dataset.annualWaterEdit === "fieldWork") editRow("fieldWork", waterEdit.dataset.id);
        else {
          const kind = waterEdit.dataset.annualWaterEdit;
          const rows = kind === "dry" ? (state.data().dryPeriods || []) : (state.data().irrigations || []);
          const record = rows.find((row) => String(kind === "dry" ? row.dryPeriodId : row.irrigationId) === String(waterEdit.dataset.id));
          if (record && RiceOS.recordActions && RiceOS.recordActions.edit && RiceOS.recordActions.edit(kind, record, {
            originScreen: "annual",
            tab: "water",
            returnToAnnualFieldId: selectedFieldId,
            returnToAnnualTab: "water"
          })) return;
          openWaterEditor(kind, waterEdit.dataset.id);
        }
        return;
      }
      const waterDelete = event.target.closest("[data-annual-water-delete]");
      if (waterDelete) {
        deleteWaterPeriod(waterDelete.dataset.annualWaterDelete, waterDelete.dataset.id);
        return;
      }
      const waterEditorDelete = event.target.closest("[data-annual-water-editor-delete]");
      if (waterEditorDelete) {
        deleteWaterPeriod(waterEditorDelete.dataset.annualWaterEditorDelete, waterEditorDelete.dataset.id);
        return;
      }
      const waterImport = event.target.closest("[data-annual-water-import]");
      if (waterImport && selectedFieldId && state.importLegacyWaterPeriod) {
        const candidate = legacyWaterReviewRowsForField(state.field(selectedFieldId)).find((item) => item.legacyKey === waterImport.dataset.annualWaterImport);
        if (!candidate) return;
        const matches = state.directWaterMatchesForLegacy ? state.directWaterMatchesForLegacy(selectedFieldId, candidate.legacyKey) : [];
        if (matches.length > 1) {
          alert("同じ期間の水管理記録が複数あります。先に登録済みの水管理を確認・整理してから取り込んでください。");
          return;
        }
        const existingId = matches[0] && matches[0].directId || "";
        const prompt = existingId
          ? `${candidate.label}（${U.fd(candidate.startDate)} - ${U.fd(candidate.actualEndDate)}）と同じ期間の水管理記録があります。\n既存の水管理記録へ関連付けます。元の作業記録は削除されません。`
          : `${candidate.label}（${U.fd(candidate.startDate)} - ${U.fd(candidate.actualEndDate)}）を水管理へ取り込みます。\n元の作業記録は削除されません。`;
        if (!confirm(prompt)) return;
        const savedId = state.importLegacyWaterPeriod(selectedFieldId, candidate.legacyKey, existingId);
        if (savedId) render();
        return;
      }
      const waterContinue = event.target.closest("[data-annual-water-continue]");
      if (waterContinue && selectedFieldId && state.adoptLegacyWaterPeriod) {
        const candidate = legacyWaterReviewRowsForField(state.field(selectedFieldId)).find((item) => item.legacyKey === waterContinue.dataset.annualWaterContinue);
        if (!candidate || !confirm(`${candidate.label}の旧作業記録を水管理の下書きへ引き継ぎます。\n元の作業記録は残したまま、足りない開始日または終了日を確認できます。`)) return;
        const adopted = state.adoptLegacyWaterPeriod(selectedFieldId, candidate.legacyKey);
        if (!adopted) return;
        waterEditDraft = { kind: adopted.kind === "dry" ? "dry" : "irrigation", id: adopted.id };
        render();
        setTimeout(() => U.$("annualTimeline").querySelector("[data-annual-water-editor]")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
        return;
      }
      if (event.target.closest("[data-annual-water-cancel]")) {
        waterEditDraft = null;
        render();
        return;
      }
      const harvestConfirm = event.target.closest("[data-annual-harvest-confirm]");
      if (harvestConfirm) {
        const fieldId = harvestConfirm.dataset.harvestField;
        if (fieldId === selectedFieldId && confirm("この圃場の刈り取りが完了したことを確認しますか？")) {
          if (state.confirmHarvestCompletion(harvestConfirm.dataset.annualHarvestConfirm, fieldId)) render();
        }
        return;
      }
      const harvestEdit = event.target.closest("[data-annual-harvest-edit]");
      if (harvestEdit) { openHarvestWork(harvestEdit.dataset.annualHarvestEdit, harvestEdit.dataset.harvestEditSection); return; }
      const thermalRetry = event.target.closest("[data-harvest-thermal-retry]");
      if (thermalRetry) { void retryThermal(thermalRetry.dataset.harvestThermalRetry, thermalRetry.dataset.harvestField); return; }
      const thermalCancel = event.target.closest("[data-harvest-thermal-cancel]");
      if (thermalCancel) {
        const key = `${thermalCancel.dataset.harvestThermalCancel}:${thermalCancel.dataset.harvestField}`;
        const controller = thermalRetries.get(key);
        if (controller) controller.abort();
        thermalRetries.delete(key); render(); return;
      }
      const carryoverAction = event.target.closest("[data-carryover-add], [data-carryover-edit], [data-carryover-copy]");
      if (carryoverAction && selectedFieldId) {
        const field = state.field(selectedFieldId);
        const year = reviewYearValue();
        const existing = state.carryoverNoteForField(selectedFieldId, year);
        if (!discardFieldDrafts()) return;
        carryoverDraft = { fieldId: selectedFieldId, year, noteId: existing && existing.noteId || "",
          date: existing?.date || defaultSeasonNoteDate(year), original: existing?.text || "",
          text: carryoverAction.hasAttribute("data-carryover-copy") ? field.nextSeasonMemo || "" : existing && existing.text || "" };
        render(); return;
      }
      if (event.target.closest("[data-carryover-cancel]")) { carryoverDraft = null; render(); return; }
      const carryoverSave = event.target.closest("[data-carryover-note-save]");
      if (carryoverSave && carryoverDraft && carryoverDraft.fieldId === selectedFieldId && carryoverDraft.year === reviewYearValue()) {
        if (!carryoverDraft.text.trim()) { U.toast("引継ぎメモが空です"); return; }
        const id = state.saveCarryoverNote({ fieldId: selectedFieldId, season: carryoverDraft.year,
          noteId: carryoverDraft.noteId, text: carryoverDraft.text, date: carryoverDraft.date });
        if (id) { carryoverDraft = null; render(); }
        else U.toast("引継ぎメモを保存できませんでした。入力は残っています");
        return;
      }
      const carryoverDelete = event.target.closest("[data-carryover-delete]");
      if (carryoverDelete && confirm("この年の引継ぎメモを削除しますか？")) {
        const note = state.carryoverNoteForField(selectedFieldId, reviewYearValue());
        if (note && note.noteId === carryoverDelete.dataset.carryoverDelete
          && state.deleteSeasonNote(note.noteId, selectedFieldId)) { carryoverDraft = null; render(); }
        return;
      }
      if (event.target.closest("[data-annual-results]")) {
        openHarvestResults();
        return;
      }
      if (event.target.closest("[data-annual-reflection-focus]")) {
        if (carryoverDraft && !discardFieldDrafts()) return;
        const target = U.$("annualTimeline").querySelector(".annual-season-notes") || U.$("annualTimeline").querySelector(".annual-carryover-note");
        if (!target) return;
        if (selectedFieldId && !target.querySelector("textarea, input")) {
          seasonNoteDraft = { fieldId: selectedFieldId, year: reviewYearValue(), date: defaultSeasonNoteDate(reviewYearValue()), memo: "" };
          render();
        }
        const refreshedTarget = U.$("annualTimeline").querySelector(".annual-season-notes") || U.$("annualTimeline").querySelector(".annual-carryover-note");
        refreshedTarget.scrollIntoView({ behavior: "smooth", block: "center" });
        const input = refreshedTarget.querySelector("textarea, input");
        if (input) setTimeout(() => input.focus(), 280);
        return;
      }
      const noteAdd = event.target.closest("[data-season-note-add]");
      if (noteAdd) {
        if (!discardFieldDrafts()) return;
        seasonNoteDraft = { fieldId: noteAdd.dataset.seasonNoteAdd, year: reviewYearValue(), date: defaultSeasonNoteDate(reviewYearValue()), memo: "" };
        render();
        return;
      }
      if (event.target.closest("[data-season-note-cancel]")) {
        seasonNoteDraft = null;
        render();
        return;
      }
      const noteEdit = event.target.closest("[data-season-note-edit]");
      if (noteEdit && selectedFieldId) {
        const note = seasonNotesForReview(selectedFieldId).find((item) => seasonNoteId(item) === noteEdit.dataset.seasonNoteEdit);
        if (!note) return;
        if (!discardFieldDrafts()) return;
        seasonNoteDraft = { fieldId: selectedFieldId, year: reviewYearValue(), noteId: seasonNoteId(note), date: note.date || defaultSeasonNoteDate(reviewYearValue()), memo: note.text || note.memo || note.note || "" };
        render();
        return;
      }
      const noteSave = event.target.closest("[data-season-note-save]");
      if (noteSave && selectedFieldId && seasonNoteDraft?.fieldId === selectedFieldId && String(seasonNoteDraft.year) === reviewYearValue() && state.saveSeasonNote) {
        const editor = noteSave.closest("[data-season-note-editor]");
        const date = editor && editor.querySelector("[data-season-note-date]") && editor.querySelector("[data-season-note-date]").value || "";
        const memo = editor && editor.querySelector("[data-season-note-memo]") && editor.querySelector("[data-season-note-memo]").value.trim() || "";
        if (!memo) { U.toast("気づきが空です"); return; }
        if (!String(date).startsWith(`${reviewYearValue()}-`)) {
          alert(`${reviewYearValue()}年の気づきとして保存するため、日付も同じ年にしてください。`);
          return;
        }
        const saved = state.saveSeasonNote({ noteId: noteSave.dataset.seasonNoteId || "", fieldId: selectedFieldId, season: reviewYearValue(), date, text: memo });
        if (!saved) return;
        seasonNoteDraft = null;
        render();
        return;
      }
      const noteDelete = event.target.closest("[data-season-note-delete]");
      if (noteDelete && state.deleteSeasonNote && confirm("この気づきを削除しますか？")) {
        const saved = state.deleteSeasonNote(noteDelete.dataset.seasonNoteDelete, selectedFieldId);
        if (!saved) return;
        seasonNoteDraft = null;
        render();
        return;
      }
      const action = event.target.closest("[data-annual-action]");
      if (action) {
        if (action.dataset.annualAction === "edit") editRow(action.dataset.kind, action.dataset.id);
        if (action.dataset.annualAction === "delete") deleteRow(action.dataset.kind, action.dataset.id);
      }
    });
    U.$("annualTimeline").addEventListener("pointerdown", (event) => {
      const card = event.target.closest("[data-annual-record-open-kind]");
      if (!card || card.dataset.annualRecordField || (event.pointerType === "mouse" && event.button !== 0)) return;
      clearTimeout(timelineLongPressTimer);
      const record = {
        kind: card.dataset.annualRecordOpenKind,
        id: card.dataset.annualRecordOpenId,
        label: card.dataset.annualRecordOpenLabel || "記録"
      };
      timelinePointerStart = { x: event.clientX, y: event.clientY };
      timelineLongPressTimer = setTimeout(() => openTimelineAction(record), 550);
    });
    U.$("annualTimeline").addEventListener("pointermove", (event) => {
      if (!timelinePointerStart) return;
      const moved = Math.hypot(event.clientX - timelinePointerStart.x, event.clientY - timelinePointerStart.y);
      if (moved > 8) clearTimeout(timelineLongPressTimer);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((eventName) => {
      U.$("annualTimeline").addEventListener(eventName, () => {
        clearTimeout(timelineLongPressTimer);
        timelinePointerStart = null;
      });
    });
    U.$("annualTimeline").addEventListener("contextmenu", (event) => {
      const card = event.target.closest("[data-annual-record-open-kind]");
      if (!card) return;
      event.preventDefault();
      if (card.dataset.annualRecordField) return;
      openTimelineAction({ kind: card.dataset.annualRecordOpenKind, id: card.dataset.annualRecordOpenId, label: card.dataset.annualRecordOpenLabel || "記録" });
    });
    U.$("annualTimeline").addEventListener("input", (event) => {
      if (event.target && event.target.id === "annualSearch") {
        annualSearchValue = event.target.value;
        const grid = document.querySelector("[data-annual-field-results]");
        if (!grid) return;
        const fields = filteredFields();
        grid.innerHTML = fields.length ? fields.map(renderFieldPickerCard).join("") : '<div class="empty">条件に合う圃場がありません。</div>';
      }
    });
    U.$("annualTimeline").addEventListener("change", (event) => {
      if (event.target.matches("[data-crop-year-closure-year]")) {
        const value = Number(event.target.value);
        if (!Number.isInteger(value) || value < 1900 || value > 2200) return;
        renderOptions(String(value));
        carryoverMessage = "";
        render(); return;
      }
      const ideaToggle = event.target.closest("[data-next-season-idea-toggle]");
      if (ideaToggle && state.toggleNextSeasonIdea) {
        state.toggleNextSeasonIdea(ideaToggle.dataset.nextSeasonIdeaToggle, ideaToggle.checked);
        render();
        return;
      }
      if (event.target && event.target.matches("[data-annual-field-switch]")) {
        if (!switchFieldWithinAnnual(event.target.value)) event.target.value = selectedFieldId;
        return;
      }
      if (event.target && event.target.id === "annualSort") {
        annualSortValue = event.target.value || "updated";
        render();
        return;
      }
      const el = event.target.closest("[data-annual-field-edit]");
      if (!el || !selectedFieldId) return;
      const key = el.dataset.annualFieldEdit;
      let value = el.value;
      if (["areaA"].includes(key)) value = U.number(value, 0);
      state.updateField(selectedFieldId, { [key]: value });
    });
    U.$("annualTimeline").addEventListener("submit", (event) => {
      const materialForm = event.target.closest("[data-mr-observation-form]");
      if (materialForm) { event.preventDefault(); saveMaterialReviewObservation(materialForm); return; }
      const activeForm = event.target.closest("[data-crop-year-active-form]");
      if (activeForm) {
        event.preventDefault();
        if (!state.setActiveCropYear(new FormData(activeForm).get("year"))) return;
        renderOptions(); render(); return;
      }
      const ideaForm = event.target.closest("[data-next-season-idea-form]");
      if (ideaForm && state.saveNextSeasonIdea) {
        event.preventDefault();
        const ideaId = nextSeasonIdeaDraft?.ideaId;
        const saved = state.saveNextSeasonIdea({ ideaId, text: new FormData(ideaForm).get("text") });
        if (!saved) return;
        if (!ideaId && ideaFilter === "done") ideaFilter = "open";
        nextSeasonIdeaDraft = null;
        render();
        return;
      }
      const form = event.target.closest("[data-annual-water-edit-form]");
      if (!form) return;
      event.preventDefault();
      const formData = new FormData(form);
      const kind = String(formData.get("kind") || "");
      const id = String(formData.get("id") || "");
      const record = waterRecord(kind, id);
      const startDate = String(formData.get("startDate") || "");
      const actualEndDate = String(formData.get("actualEndDate") || "");
      if (!record) return;
      if (!startDate) { alert("開始日を入力してください。"); return; }
      if (actualEndDate && actualEndDate < startDate) {
        alert("終了日は開始日以降の日付にしてください。");
        return;
      }
      if (kind === "irrigation" && !periodCoversWaterMovements(record, startDate, actualEndDate)) {
        alert("親期間の日付は、期間内の入水・落水の記録を含む範囲にしてください。");
        return;
      }
      if (record.actualEndDate && !actualEndDate && !confirm("この完了済み水管理を継続中に戻しますか？")) return;
      const manualEnd = Boolean(actualEndDate && event.submitter && event.submitter.matches("[data-annual-water-manual-end]"));
      const next = { ...record, ...(manualEnd ? { harvestEndOverride: true } : {}), date: startDate, season: String(startDate).slice(0, 4), startDate, actualEndDate, status: actualEndDate ? "完了" : "実施中", periodStatus: actualEndDate ? "完了" : "実施中", memo: String(formData.get("memo") || "").trim() };
      const saved = kind === "dry" ? state.saveDryPeriod(next) : state.saveIrrigation(next);
      if (!saved) return;
      waterEditDraft = null;
      render();
    });
  }

  // A small pure surface for the record-preservation verifier. It is only
  // exposed when the Node test harness opts in, never in the running app.
  if (window.__RICEOS_TEST__) RiceOS.annualTest = { waterRoleRank, fieldYearTimeline, harvestTotalsForFieldYear, renderHarvestTotals, annualRecordTarget, allRows, rowsForField, renderOffFieldArchive, historyMatches, isRoutineRecord };

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.annual = {
    render,
    bind,
    openField,
    openComparison,
    isComparisonRoot: () => reviewView === "compare" && !recordDetail && !expandedFlowRecord && !materialReviewView && !closureDraft,
    openPerformanceEvidence,
    openWaterEditor,
    handleBack,
    canHandleBack,
    resetNavigation,
    isRecordDetailOpen: () => Boolean(recordDetail),
    canLeaveField: discardFieldDrafts,
    canLeave,
    hasTransientBackState: () => Boolean((!selectedFieldId && (topView === "reflection" || topView === "receipt" || closureDraft)) || reflectionSourceReturn || recordDetail || expandedFlowRecord || materialReviewView || reviewView === "compare")
  };
})();

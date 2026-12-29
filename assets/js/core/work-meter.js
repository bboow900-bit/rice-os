(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};

  function validDate(date) {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }

  function validHours(hours) {
    return (typeof hours === "number" || typeof hours === "string" && /^\d+(?:\.\d+)?$/.test(hours.trim()))
      && Number.isFinite(Number(hours)) && Number(hours) >= 0;
  }

  function duration(value) {
    const text = String(value ?? "").normalize("NFKC").trim().toLowerCase();
    // Match the work form's conventions for bare numbers. Do not extract
    // numbers from ambiguous free text such as a range or a crew size.
    let minutes;
    const clock = text.match(/^(\d+):([0-5]\d)$/);
    const units = text.match(/^(?:(\d+(?:\.\d+)?)\s*(?:時間|h))?\s*(?:(\d+(?:\.\d+)?)\s*(?:分|m))?$/);
    if (clock) minutes = Number(clock[1]) * 60 + Number(clock[2]);
    else if (units) minutes = Number(units[1] || 0) * 60 + Number(units[2] || 0);
    else if (validHours(text)) minutes = Number(text) * (Number(text) <= 12 ? 60 : 1);
    return Number.isSafeInteger(Math.round(minutes)) ? Math.round(minutes) : 0;
  }

  function reading(hours, date, works, machineId) {
    if (!machineId || !validHours(hours) || !validDate(date)) return null;
    // A correction already covers records present at that point. Work IDs
    // distinguish new same-day work from edits to previously counted work.
    const ids = (works || []).filter(w => w.machineId === machineId && w.workId && w.date <= date)
      .map(w => w.workId);
    return { hours: Number(hours), date, workIds: [...new Set(ids)] };
  }

  function estimate(machine, works, base) {
    if (!machine?.machineId || !validHours(base?.hours) || !validDate(base.date)) {
      return { hours: null, minutes: 0 };
    }
    const seen = new Set(Array.isArray(base.workIds) ? base.workIds : []);
    const today = RiceOS.utils.today();
    let minutes = 0;
    for (const work of works || []) {
      if (!work.workId || work.machineId !== machine.machineId || seen.has(work.workId)) continue;
      if (!validDate(work.date) || work.date < base.date || work.date > today) continue;
      if (work.date === base.date && !Array.isArray(base.workIds)) continue;
      seen.add(work.workId);
      // One shared job can cover several fields. Never sum field allocations.
      minutes += duration(work.hours);
    }
    return { hours: Number(base.hours) + minutes / 60, minutes };
  }

  RiceOS.workMeter = { reading, estimate };
})();

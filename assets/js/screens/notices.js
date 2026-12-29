(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;

  function renderNotice(item, today) {
    const days = U.daysBetween(item.date, today);
    const date = U.fd(item.date).split("(")[0];
    const label = date && item.date.slice(0, 4) === today.slice(0, 4) ? date.slice(5) : date;
    const status = days === "" ? "日付を確認" : days > 0 ? `${days}日超過` : "今日";
    return `
      <article class="notice-card">
        <b>${U.escapeHTML(item.title || "予定")}</b>
        <span>${U.escapeHTML(item.fieldName || "全圃場")}</span>
        <strong>${label}<small>${status}</small></strong>
      </article>`;
  }

  function renderGroup(items, today, overdue) {
    if (!items.length) return "";
    return `
      <section class="notice-group${overdue ? " overdue" : ""}">
        <h3>${overdue ? "期限超過" : "今日の予定"}<span>${items.length}件</span></h3>
        ${items.map(item => renderNotice(item, today)).join("")}
      </section>`;
  }

  function machineNotices(today) {
    const center = RiceOS.serviceCenter;
    if (!center) return "";
    const rows = [];
    for (const m of RiceOS.state.machines().filter(center.enabled)) {
      let text;
      try {
        const {status,book} = center.details(m);
        const counts = [
          ["期限到達・超過",status.filter(i=>i.status==="due").length],
          ["整備間近",status.filter(i=>["soon","watch"].includes(i.status)).length],
          ["日常点検の要対応",book.daily[today]?.issues.length],
          ["在庫不足",book.stock.filter(s=>s.qty!=="" && Number(s.qty)<Number(s.need)).length]
        ];
        text = counts.filter(([,n])=>n).map(([title,n])=>title+" "+n+"件").join(" ／ ");
      } catch (e) { text = e.message; }
      if (text) rows.push(`<button type="button" class="secondary" data-service-notice="${U.attr(m.machineId)}"><b>${U.escapeHTML(m.name)}</b>　${U.escapeHTML(text)} ›</button>`);
    }
    return rows.length ? '<section class="notice-group"><h3>機械メンテ</h3>'+rows.join("")+'</section>' : "";
  }
  document.addEventListener("click", e=>{
    const btn=e.target.closest("[data-service-notice]");
    if (!btn) return;
    RiceOS.app.openInput("machines","notices",{nested:true});
    RiceOS.screens.machines.enter("notices");
    RiceOS.screens.machines.open(btn.dataset.serviceNotice);
  });

  function render() {
    const list = U.$("noticeList");
    if (!list) return;
    const today = U.today();
    const [, month, day] = today.split("-");
    const date = U.$("noticeToday");
    date.dateTime = today;
    date.textContent = `${Number(month)}月${Number(day)}日（${U.weekday(today)}）`;
    const items = RiceOS.alerts.scheduledAlerts(today);
    const overdue = items.filter(item => item.date < today);
    const due = items.filter(item => item.date === today);
    const machines = machineNotices(today);
    list.innerHTML = machines + (items.length
      ? renderGroup(overdue, today, true) + renderGroup(due, today, false)
      : machines ? "" : `<div class="notice-empty">
          <span aria-hidden="true">✓</span>
          <b>今日の予定と期限超過はありません</b>
          登録した作業は、予定日になると<br>ここに表示されます。
        </div>`);
  }

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.notices = { render };
})();

(function () {
  "use strict";

  // Convert counters and clock readings without changing kanji in place names.
  function numeral(value) {
    const digits = value.replace(/[〇零一二三四五六七八九]/g, c => String("零一二三四五六七八九".indexOf(c === "〇" ? "零" : c)));
    if (!digits.includes("十")) return digits;
    const [tens, ones] = digits.split("十");
    return String(Number(tens || 1) * 10 + Number(ones || 0));
  }
  function normalize(value) {
    return String(value || "").normalize("NFKC").toUpperCase().replace(/(\d)\s+(?=\d)/g, "$1、").replace(/\s+/g, "")
      .replace(/[〇零一二三四五六七八九十]+(?=年|月|日|時|分|番|号)/g, numeral)
      .replace(/ジーエム/g, "GM").replace(/エスアール/g, "SR").replace(/エヌエスユー/g, "NSU")
      .replace(/(GM|SR|NSU)[‐‑−ー-](?=\d)/g, "$1");
  }
  const pad = n => String(n).padStart(2, "0");
  function dateOf(text, today, defaultDate, warnings) {
    const offsets = {一昨日:-2, おととい:-2, 昨日:-1, きのう:-1, 今日:0, きょう:0, 本日:0, 明日:1, あした:1};
    const dates = Array.from(text.matchAll(/一昨日|おととい|昨日|きのう|今日|きょう|本日|明日|あした|(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})日?/g));
    if (!dates.length && !/\d+日前|先週|先月|\d+日/.test(text)) return defaultDate || today;
    if (dates.length === 1) {
      const [word,year,month,day] = dates[0];
      if (month) {
        const date = (year || today.slice(0,4)) + "-" + pad(month) + "-" + pad(day);
        const check = new Date(date + "T00:00:00Z");
        if (Number.isFinite(check.getTime()) && check.toISOString().slice(0,10) === date) return date;
      } else if (today) {
        const check = new Date(today + "T00:00:00Z");
        check.setUTCDate(check.getUTCDate() + offsets[word]);
        if (Number.isFinite(check.getTime())) return check.toISOString().slice(0,10);
      }
    }
    warnings.push("作業日を確認してください。");
    return "";
  }

  function timing(text, warnings) {
    const empty = {start:"", end:"", minutes:null};
    const clocks = [];
    let afternoon = false;
    const rest = text.replace(/(午前|朝|午後|夕方|夜|昼)?(\d+)(?:時(?!間)(半|\d+分)?|:(\d+))/g, (_,prefix,h,m,mm) => {
      let hour = Number(h);
      const minute = m === "半" ? 30 : Number(m ? m.slice(0,-1) : mm || 0);
      if (prefix) afternoon = ["午後","夕方","夜","昼"].includes(prefix);
      if (afternoon && hour < 12) hour += 12;
      if (prefix === "午前" && hour === 12) hour = 0;
      clocks.push(hour < 24 && minute < 60 ? hour * 60 + minute : NaN);
      return " ";
    });
    const durations = Array.from(rest.matchAll(/(\d+(?:\.\d+)?)時間(半|\d+分)?|(\d+)分/g));
    if (!clocks.length && !durations.length) return empty;
    const duration = durations.map(([,h,m,mins]) => Math.round(Number(h || 0)*60 + (m === "半" ? 30 : Number(m ? m.slice(0,-1) : mins || 0))));
    const [start, end] = clocks;
    const minutes = clocks.length === 2 ? end-start : duration[0];
    const format = n => pad(Math.floor(n/60)) + ":" + pad(n%60);
    if (minutes > 0 && minutes < 1440 && duration.length <= 1 && !/休憩|中断/.test(text)) {
      if (!clocks.length) return {...empty,minutes};
      if (clocks.length === 2 && (!duration.length || duration[0] === minutes)) {
        return {start:format(start),end:format(end),minutes};
      }
      if (clocks.length === 1 && start + minutes < 1440 && !text.includes("まで")) {
        return {start:format(start),end:format(start+minutes),minutes};
      }
    }
    warnings.push("休憩を除いた作業時間を確認してください。");
    return empty;
  }

  // Prefer a complete name to its substring. Never resolve duplicate names by list order.
  function matches(text, rows, label, warnings) {
    const hits = [];
    for (const [id, names] of rows) {
      for (const key of new Set(names.map(normalize).filter(Boolean))) {
        for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + key.length)) {
          const end = i + key.length;
          if (/^[A-Z0-9]/.test(key) && /[A-Z0-9]/.test(text.charAt(i-1))) continue;
          if (/[A-Z0-9]$/.test(key) && /[A-Z0-9]/.test(text.charAt(end))) continue;
          hits.push({id,i,end});
        }
      }
    }
    hits.sort((a,b) => (b.end-b.i)-(a.end-a.i) || a.i-b.i);
    const selected = [];
    for (const hit of hits) {
      const overlap = selected.find(s => s.i < hit.end && hit.i < s.end);
      if (!overlap) selected.push(hit);
      else if (overlap.id !== hit.id && (overlap.i === hit.i && overlap.end === hit.end || hit.end > overlap.end || hit.i < overlap.i)) {
        warnings.push(label+"の候補が複数あります。選び直してください。");
        return [];
      }
    }
    if (label === "圃場" && selected.length) {
      const numbers = Array.from(text.matchAll(/\d+番/g));
      if (numbers.some(m => !selected.some(s => s.i <= m.index && s.end >= m.index + m[0].length))) {
        warnings.push("一致しない圃場番号があります。対象圃場を確認してください。");
      }
    }
    const ids = new Set(selected.sort((a,b) => a.i-b.i).map(s => s.id));
    if (label !== "圃場" && ids.size > 1) {
      warnings.push(label+"は1つずつ登録してください。");
      return [];
    }
    return [...ids];
  }
  const aliases = {
    "代かき":["代掻き","代掻","しろかき","シロカキ","しろ掻き","代かいた"],
    "耕起":["田起こし","田おこし","耕した","耕うん","耕運"],
    "田植え":["田植","たうえ"],
    "稲刈り":["稲刈","稲を刈","いねかり","収穫"],
    "草刈り":["草刈","草を刈","草刈った","くさかり"],
    "溝切り":["溝切","溝を切","みぞきり"],
    "畦塗り・畦管理":["畦塗り","あぜ塗り","畔塗り","畦管理"],
    "基肥・元肥":["基肥","元肥","もとごえ"]
  };
  function fieldNames(field) {
    const name = normalize(field.name);
    const number = name.match(/^(\d+)番?(?:の?田(?:んぼ|圃)?)?$/);
    // A number alone might be a time, date or model number.
    if (!number) return [field.id,[name]];
    const alias = number[1]+"番";
    return [field.id,/^\d+$/.test(name) ? [alias] : [name,alias]];
  }
  function parse(input, {today="", defaultDate="", fields=[], machines=[], works=[]}) {
    const text = normalize(input);
    const warnings = [];
    const date = dateOf(text,today,defaultDate,warnings);
    const time = timing(text,warnings);
    const fieldIds = matches(text,fields.map(fieldNames),"圃場",warnings);
    const [work=""] = matches(text.replace(/田植え?機|草刈り?機|溝切り?機|稲刈り?機/g," "),works.map(w => [w,[w,...(aliases[w] || [])]]),"作業内容",warnings);
    // Do not treat a numeric model as a date, hour or field number.
    const machineNames = machines.map(m => [m.id,[m.name,m.model].filter(name => !/^\d+$/.test(normalize(name)))]);
    const [machineId=""] = matches(text,machineNames,"使用機械",warnings);
    return {date,fieldIds,work,machineId,...time,warnings};
  }
  const R = window.RiceOS = window.RiceOS || {};
  R.voiceWork = {parse};
})();

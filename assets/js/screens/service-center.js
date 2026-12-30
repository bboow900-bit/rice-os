(function () {
  "use strict";
  const R = window.RiceOS, S = R.state, U = R.utils, DB = R.serviceBooks, plan = R.servicePlan;
  const esc = x => U.escapeHTML(String(x ?? ""));
  const number = n => Number(n).toLocaleString("ja-JP",{maximumFractionDigits:2});
  const fmt = n => n == null || n === "" ? "未登録" : number(n) + " h";
  const stamp = r => r.date + (r.time || "");
  const sorted = rows => rows.slice().reverse().sort((a,b)=>stamp(b).localeCompare(stamp(a)));
  const root = () => U.$("machineMaintenanceRoot");
  const active = () => root()?.querySelector("#gm");
  const model = plan.identify;
  // Old name-only machines can keep their editable notebook until the
  // owner confirms the model. Activation retains the original machine ID.
  const needsConfirmation = m => !m.serviceKey && !m.model && ["SR75","NSU65"].includes(model(m))
    && (S.maintenanceRecordsFor(m.machineId).length || m.customItems?.length);
  const enabled = m => !!(m.serviceKey || (model(m) && !needsConfirmation(m)));
  const levels = {due:["⚠","r"],soon:["◷","o"],watch:["◷","y"],ok:["✓","g"],unknown:["?","u"]};
  const alerting = i => ["due","soon","watch"].includes(i.status);
  const badge = i => '<span class="tag '+levels[i.status][1]+'">'+levels[i.status][0]+' '+esc(i.reason)+'</span>';
  const btn = (label,page,param="",css="") => `<button type="button" class="btn ${css}" data-go="${page}" data-param="${U.attr(param)}">${esc(label)}</button>`;
  const submit = label => `<button type="submit" class="btn primary">${label}</button>`;
  const print = '<button type="button" class="btn" data-print>印刷</button>';
  const field = (key,label,value="",type="text",extra="") => `<label>${esc(label)}<input name="${U.attr(key)}" type="${type}" value="${U.attr(String(value??""))}" ${type==="number"?'min="0" step="any"':''} ${extra}></label>`;
  const toggle = (name,label,checked=false) => `<label class="gm-line"><input type="checkbox" name="${name}" ${checked?"checked":""}>${esc(label)}</label>`;
  const photo = (name,label) => `<label>${label}<input type="file" name="${name}" accept="image/*"></label>`;
  const art = (title,sub,mode="check",pic="") => `<div class="hero ${mode}"><b>${esc(sub)}</b><div class="title">${esc(title)}</div>${pic?`<img src="${pic}" alt="登録機械">`:""}</div>`;
  const costKeys = {parts:"部品代",oil:"オイル代",labor:"工賃",other:"その他費用"};
  const bill = r => Object.values(r.costs||{}).reduce((a,v)=>a+Number(v||0),0);
  const serviceNames = {check:"整備チェック",daily:"日常点検",history:"整備履歴",meter:"実測値を登録",repair:"修理・臨時整備",edit:"履歴の訂正",settings:"整備設定",rule:"周期・通知",costs:"維持費",stock:"消耗品在庫","stock-edit":"消耗品の登録",sim:"整備予定",past:"過去の整備を登録"};
  let page="home", param="", current, dirty=false, busy=false;
  function details(machine) {
    const book = DB.get(machine), today = U.today();
    const kind = (enabled(machine) && plan.models[book.model || model(machine)]) || {items:[],daily:[]};
    const allowed = item => !item.option || book.equipment[item.option] !== "no";
    const all = kind.items.map(item=>{
      const rule=book.rules[item.id] || {};
      const tuned={...item};
      // A saved blank explicitly disables that condition, including a factory default.
      if (item.configurable && Object.hasOwn(book.rules,item.id)) {
        delete tuned.hours;
        delete tuned.months;
      }
      for (const key of ["hours","months","count","soon","watch","daysNotice","hidden"]) if (rule[key]!==undefined) tuned[key]=rule[key];
      if (item.id==="coolant" && book.equipment.cab) tuned.qty=book.equipment.cab==="yes"?9:8;
      return tuned;
    });
    const items=all.filter(i=>allowed(i)&&!i.hidden);
    const base=machine.meterReading;
    const estimate=R.workMeter.estimate(machine,S.data().fieldWorks,base);
    const hours=estimate.hours ?? (machine.meterHours!=="" ? Number(machine.meterHours) : null);
    const status=plan.evaluate(items,book.records,hours,today);
    const fuel=status.find(i=>i.id==="fuel-filter")?.last;
    if(fuel && !fuel.bled) status.unshift({id:"fuel-bleed",name:"燃料系統のエア抜き",reason:"付随作業未確認",status:"due",parent:fuel.id});
    status.sort((a,b)=>Object.keys(levels).indexOf(a.status)-Object.keys(levels).indexOf(b.status) || (a.remaining??Infinity)-(b.remaining??Infinity));
    const daily=kind.daily.filter(allowed);
    const issues=daily.filter(i=>book.daily[today]?.issues.includes(i.id)).length;
    return {machine,book,kind,items,all,daily,issues,status,today,hours,minutes:estimate.minutes,base};
  }
  function list(rows) {
    const counts={due:0,near:0};
    const entries = rows.map(m=>{
      let hours=m.meterHours, info="", label="";
      try {
        const x=details(m);
        hours=x.hours;
        const first=x.status[0];
        if (first) {
          if(m.status!=="使用停止") {
            counts.due+=x.status.filter(i=>i.status==="due").length;
            counts.near+=x.status.filter(i=>["soon","watch"].includes(i.status)).length;
          }
          label=badge(first);
          const overdue=x.status.filter(i=>i.status==="due").length;
          const unknown=x.status.filter(i=>i.status==="unknown" && !i.last).length;
          info=[overdue?"期限到達 "+overdue+"件":"",unknown?"履歴不明 "+unknown+"件":""].filter(Boolean).join(" ／ ")||first.name;
        } else info=S.maintenanceRecordsFor(m.machineId)[0]?.item || "整備履歴なし";
        if (x.minutes) hours="推定 "+fmt(hours);
      } catch(e) {info=e.message;}
      return `<button type="button" data-machine-open="${U.attr(m.machineId)}" class="item"><span><small>${esc(m.category)}</small><b class="name">${esc(m.name)} ${m.model && !m.name.includes(m.model)?esc(m.model):""}</b><small>${String(hours).startsWith("推定")?esc(hours):fmt(hours)}</small></span><span class="right">${label}<small>${esc(info)}</small></span><span class="ar">›</span></button>`;
    });
    const used=rows.filter(m=>m.status!=="使用停止").length;
    const section = retired=>entries.filter((_,i)=>(rows[i].status==="使用停止")===retired).join("");
    return `<div id="gm">${art("機械一覧","機械メンテ","list")}<div class="block metrics">${[["使用中",used,"台"],["期限到達・超過",counts.due,"件"],["整備間近",counts.near,"件"]].map(([l,n,u])=>`<div><small>${l}</small><div><strong>${n}</strong>${u}</div></div>`).join("")}</div>
      <div class="head"><b>使用中の機械</b><button type="button" class="btn primary" data-machine-add>＋ 機械を追加</button></div>
      ${section(false)||"<p>登録した機械がここに並びます。</p>"}
      <h3>クボタの機械を登録</h3>
      ${Object.entries(plan.models).map(([key,spec])=>`<button type="button" class="btn" data-machine-add data-gm-preset="${key}">${spec.category}　${key} を登録</button>`).join("")}
      <details><summary>使用停止中の機械（${rows.length-used}台）</summary>${section(true)}</details></div>`;
  }
  function home(c) {
    const {book,machine,hours,minutes,base,status,daily,issues,today}=c;
    const last=sorted([...S.maintenanceRecordsFor(machine.machineId),...book.records])[0];
    const done=daily.filter(i=>book.daily[today]?.done.includes(i.id)).length;
    const due=status.filter(i=>i.status==="due").length;
    const unknown=status.filter(i=>i.status==="unknown" && !i.last).length;
    const pending=status.filter(i=>i.configurable && !i.hours && !i.months).length;
    const low=book.stock.filter(r=>r.qty!=="" && Number(r.qty)<Number(r.need)).length;
    const next=status.filter(i=>i.remaining!=null).sort((a,b)=>a.remaining-b.remaining)[0];
    const upcoming=status.filter(i=>i.nextDate).map(i=>i.nextDate).sort()[0];
    const alert=status.filter(alerting);
    const live=machine.status!=="使用停止";
    const name=[machine.maker,machine.model||machine.name].filter(Boolean).join(" ");
    return art(name,machine.name===name?machine.category:machine.name,"home "+(c.kind.art||""),book.photos[book.photo])+`
      <div class="block"><div class="meterNow"><b>現在のアワーメーター</b><span class="tag soft">${minutes?"推定値":base?"実測値":"台帳値"}</span></div>
      <div class="flex"><div><span class="reading">${hours===null?"未登録":number(hours)}</span> h</div>${live?btn("実測値を登録","meter"):"使用停止"}</div>
      <div class="line"></div><div class="flex gray"><span>前回の実測 ${base?esc(base.date.slice(5).replace("-","/")):""}</span><b>${fmt(base?.hours)}</b></div>
      <div class="flex gray"><span>作業入力から加算</span><b>${base?"＋ "+Math.floor(minutes/60)+"時間"+minutes%60+"分":"実測値を登録後に開始"}</b></div></div>
      ${live?`<div class="tools">${btn("日常点検","daily")}${btn("✓ 整備をチェック","check","","primary")}</div>`:""}
      <div class="head"><b>優先する整備</b><small>${minutes?"推定・":""}期限到達・超過 ${due}件</small></div>
      ${alert.slice(0,3).map(i=>`<button class="service" data-go="check" data-param="${i.id}"><b>${esc(i.name)}</b>${badge(i)}<span>›</span></button>`).join("")}
      ${pending?`<button type="button" class="flex more" data-go="settings"><span>整備周期 未設定 ${pending}件</span><span class="link">周期を設定 ›</span></button>`:""}
      ${unknown?btn("履歴不明 "+unknown+"件　過去の整備を登録","past"):""}
      ${daily.length?`<button class="flex more" data-go="daily"><span>今日の日常点検　${done} / ${daily.length}</span><span class="link">${issues?"要対応 "+issues+"件":Math.round(done*100/daily.length)+"%"} ›</span></button><div class="progress"><div style="width:${done*100/daily.length}%"></div></div>`:""}
      ${live?btn("＋ 修理・臨時整備を記録","repair"):""}
      <div class="nav">${btn("整備履歴","history")}${btn("維持費","costs")}${btn(low?"在庫不足 "+low+"件":"消耗品在庫","stock")}</div>
      <div class="gm-line">前回の整備 <b>${last?esc(last.date+" "+(last.time||"")):"履歴不明"}</b></div>
      <div class="gm-line">次の時間予定 <b>${next?fmt(next.nextHours)+(next.remaining<0?"（"+number(-next.remaining)+"h超過）":"（残り"+number(next.remaining)+"h）"):"未定"}</b></div>
      <div class="gm-line">日付の期限 <b>${esc(upcoming||"未定")}</b></div>
      <div class="gm-actions">${btn("整備予定・見積り","sim")}${btn("整備設定","settings")}</div>
      <button type="button" class="btn" data-machine-edit="${U.attr(machine.machineId)}">機械情報を編集</button>
      ${live?'<button type="button" class="btn" data-machine-retire="'+U.attr(machine.machineId)+'">使用停止にする</button>':""}`;
  }
  const cycle = i => [i.hours && i.hours+"h",i.months && i.months+"か月",i.count && "清掃"+i.count+"回"].filter(Boolean).join(" または ");
  function step(i) {
    return `<div class="step"><label><input type="checkbox" name="task" value="${i.id}"><span><b>${esc(i.name)}</b><small>${badge(i)} ${i.qty?esc(i.qty+i.unit):""}</small></span></label>
      <button type="button" data-guide="${i.id}">詳細</button></div>`;
  }
  function params(c,r={}) {
    const old=page==="past"||page==="edit";
    const time=new Date().toTimeString().slice(0,5);
    return `<div class="gm-actions">${field("date","実施日",r.date||c.today,"date",'required max="'+c.today+'"')}${field("hours","実施時アワー",old?r.meterHours??"":c.hours==null?"":Number(c.hours.toFixed(2)),"number")}</div>
      ${old?"":`<small>${c.minutes?"作業から推定した値です。実測時は値を直してください。":"未確認のときは空欄にできます。"}</small>${toggle("measured","今回の値を実測として登録")}`}
      <details><summary>時刻・費用・部品・写真・メモ（任意）</summary>
      ${field("time","実施時刻",r.time??(old?"":time),"time")}
      <label>作業者<select name="operator"><option>自分</option><option ${r.operator==="業者依頼"?"selected":""}>業者依頼</option></select></label>
      ${field("vendor","依頼先",r.vendor)}${field("parts","交換部品",r.parts)}${field("oil","使用オイル",r.oil)}${field("amount","使用量・単位",r.amount)}
      <small>複数項目の共通費用は先頭の1件に計上します。</small><div class="gm-actions">${Object.entries(costKeys).map(([k,v])=>field("cost-"+k,v+"（円）",r.costs?.[k],"number")).join("")}</div>
      ${photo("before","整備前")}${photo("after","整備後")}${field("memo","備考",r.memo)}</details>`;
  }
  function checklist(c) {
    const priority=c.status.filter(alerting);
    const all=page==="past" || !priority.length;
    const rest=c.status.filter(i=>!alerting(i));
    return `<form data-gm-form>${params(c)}
      <div class="head"><b>${page==="past"?"前回の実績を選択":"済んだ作業にチェック"}</b>${print}</div>
      <small>チェックした項目だけを記録します。手順と規定値は必ず取扱説明書で確認してください。</small>
      ${priority.sort((a,b)=>Number(b.id===param)-Number(a.id===param)).map(step).join("")}
      ${all?rest.map(step).join(""):rest.length?`<details><summary>その他・履歴不明（${rest.length}件）</summary>${rest.map(step).join("")}</details>`:""}
      <div data-extra></div>
      <div class="gm-sticky">${submit("チェックした項目を記録")}</div></form>`;
  }
  function extras(form,c) {
    const fd=new FormData(form), ids=fd.getAll("task");
    const box=form.querySelector("[data-extra]");
    const old=c.book.records.find(r=>r.id===param);
    const used=old?.usage||{};
    const selected=page==="edit"?[old.itemId]:ids;
    const rows=c.book.stock.filter(s=>selected.includes(s.itemId)||used[s.id]);
    box.innerHTML=(selected.includes("fuel-filter")?toggle("bled","燃料系統のエア抜きも実施",fd.has("bled")||old?.bled):"")+
      (rows.length?"<h3>在庫から使用する数量</h3><small>空欄は差し引きません。</small>"+rows.map(s=>field("use-"+s.id,s.name+"（"+s.unit+"）",fd.get("use-"+s.id)??used[s.id]??"","number")).join(""):"");
    if (page!=="edit") {
      const save=form.querySelector('[type="submit"]');
      save.disabled=!ids.length;
      save.textContent=ids.length?"チェックした "+ids.length+" 件を記録":"実施項目を選択してください";
    }
  }
  function daily(c) {
    const date=param||c.today, entry=c.book.daily[date]||{done:[],issues:[]};
    return `<form data-gm-form>${field("date","作業日",date,"date",'required max="'+c.today+'"')}
      <div class="head"><b>確認した箇所を選択</b>${print}</div>
      <small>異常があれば「要対応」にもチェック。未確認のまま途中保存できます。</small>
      ${c.daily.map(i=>`<div class="step"><label><input type="checkbox" name="done" value="${i.id}" ${entry.done.includes(i.id)?"checked":""}>${esc(i.name)}</label>
      <label><input type="checkbox" name="issue" value="${i.id}" ${entry.issues.includes(i.id)?"checked":""}>要対応</label></div>`).join("")}
      ${field("memo","異常箇所・メモ",entry.memo)}<div class="gm-sticky">${submit("点検を保存")}</div></form>
      <h3>過去の点検</h3>${Object.keys(c.book.daily).sort().reverse().map(d=>btn(d+"　確認 "+c.book.daily[d].done.length+"件　要対応 "+c.book.daily[d].issues.length+"件","daily",d)).join("")}`;
  }
  function history(c) {
    const old=S.maintenanceRecordsFor(c.machine.machineId);
    const rows=c.history=sorted([...c.book.records,...old.map(r=>({...r,legacy:true,name:r.item}))]);
    const pic=id=>id && c.book.photos[id]?`<img loading="lazy" alt="整備写真" src="${c.book.photos[id]}">`:"";
    return `<div class="no-print"><div class="gm-actions gm-filter">${field("search","項目名・アワー・メモ")}${field("day","実施日","","date")}</div>
      <details><summary>日付・アワーの範囲を指定</summary><div class="gm-actions">
      ${field("from","開始日","","date")}${field("until","終了日","","date")}
      ${field("minHours","最小アワー","","number")}${field("maxHours","最大アワー","","number")}</div></details>
      <div class="gm-actions"><button data-csv class="btn">CSV出力</button>${print}</div>${btn("＋ 過去の整備を登録","past")}</div>
      ${rows.map((r,i)=>`<div class="gm-row" data-history="${i}" data-date="${esc(r.date)}">
        <div><small>${esc(r.date)} ${esc(r.time)}　${fmt(r.meterHours)} ${r.estimated?"（推定）":""}</small>
        <h3>${esc(r.name)}</h3><small>${esc([r.operator,r.vendor,r.parts,r.oil,r.amount,r.memo,r.temporary?"臨時":""].filter(Boolean).join("・"))}</small>
        <div>${r.legacy?esc(r.cost):bill(r)||""}${r.legacy?r.cost?"円":"":bill(r)?"円":""}</div>
        ${r.legacy && (r.nextDueHours || r.nextDueDate)?`<small>旧記録の次回目安　${esc(r.nextDueDate)} ${r.nextDueHours?fmt(r.nextDueHours):""}</small>`:""}
        ${pic(r.before)}${pic(r.after)}</div>
        ${r.legacy?`<small>旧記録</small>`:btn("訂正","edit",r.id)}</div>`).join("")||"<p>整備履歴はありません。</p>"}
      <details><summary>訂正前の記録（${c.book.corrections.length}件）</summary>${c.book.corrections.map(r=>`<p>${esc(r.date+" "+r.name+" "+fmt(r.meterHours)+" "+(r.memo||""))}　${bill(r)}円　${esc(r.reason)}</p>`).join("")}</details>`;
  }
  function settings(c) {
    const b=c.book;
    return `<form data-gm-form>${photo("photo","機械の写真")}
      ${Object.entries(c.kind.equipment).map(([k,title])=>`<label>${title}<select name="${k}"><option value="">未確認</option><option value="yes" ${b.equipment[k]==="yes"?"selected":""}>あり</option><option value="no" ${b.equipment[k]==="no"?"selected":""}>なし${k==="cab"?"（安全フレーム）":""}</option></select></label>`).join("")}
      ${submit(Object.keys(c.kind.equipment).length?"装備・写真を保存":"写真を保存")}</form><h3>項目別の周期・通知</h3>
      ${c.all.some(i=>i.configurable)?"<p>取説で確認できた定期整備には周期を設定済みです。摩耗や作業時期で判断する項目は、周期が空欄でも記録できます。</p>":""}
      ${c.all.map(i=>btn(i.name+"　"+(i.hidden?"非表示":cycle(i)||"周期未設定"),"rule",i.id)).join("")}`;
  }
  function rule(c) {
    const i=c.all.find(i=>i.id===param);
    const labels={hours:"周期（h）",months:"周期（月）",count:"清掃回数"};
    return `<h3>${esc(i.name)}</h3><form data-gm-form>
      ${i.guide?"<p>"+esc(i.guide)+"</p>":""}
      ${i.configurable?"<p>時間と月数の両方を入力すると、早い方でお知らせします。空欄の条件は判定しません。</p>":""}
      ${Object.entries(labels).filter(([k])=>i[k] || (i.configurable && k!=="count")).map(([k,v])=>field(k,v,i[k],"number",i.configurable?"":"required")).join("")}
      ${i.hours||i.configurable?field("soon","橙の予告（残りh）",i.soon??10,"number","required")+field("watch","黄の予告（残りh）",i.watch??30,"number","required"):""}
      ${i.months||i.configurable?field("daysNotice","予告日数",i.daysNotice??30,"number","required"):""}
      ${toggle("hidden","対象外として非表示",i.hidden)}${submit("この機械に保存")}</form>`;
  }
  function simulation(c) {
    const [hours,end]=param.split("|");
    const rows=hours?plan.simulate(c.items,c.book.records,c.hours,c.today,Number(hours),end):[];
    let total=0,missing=0;
    const summary=rows.filter(i=>i.times).map(i=>{
      const stock=c.book.stock.filter(s=>s.itemId===i.id);
      if (!stock.length) missing++;
      const lines=stock.map(s=>{
        const q=Number(s.need)*i.times;
        if (!q || s.price==="" || s.price==null) missing++;
        else total+=q*Number(s.price);
        return esc(s.name)+"　"+(q?number(q)+esc(s.unit)+"（不足 "+number(Math.max(0,q-Number(s.qty)))+esc(s.unit)+"）":"必要量未設定");
      });
      return `<div class="gm-row"><div><b>${esc(i.name)}　${i.times}回</b>
        <small>${i.qty?esc(i.parts+" "+number(i.qty*i.times)+i.unit):esc(i.parts||"")} ${i.unknown?"条件要確認":""}</small>
        ${lines.map(v=>"<div>"+v+"</div>").join("")}</div></div>`;
    }).join("");
    return `<p>現在 ${fmt(c.hours)}　期限超過分は今1回実施すると仮定します。</p>
      <form data-gm-form>${field("target","終了予定アワー",hours,"number","required")}${field("end","終了予定日（任意）",end,"date",'min="'+c.today+'"')}${submit("必要な整備を試算")}</form>
      ${hours?`<div class="gm-box">登録単価の小計（条件要確認を含む概算）　<b>${number(total)} 円</b><p>単価・数量未設定 ${missing}件。工賃等は含みません。</p></div>
      ${summary||"入力済みの条件で該当する予定はありません"}<details><summary>履歴・条件不足（${rows.filter(i=>i.unknown).length}件）</summary>${rows.filter(i=>i.unknown).map(i=>"<p>"+esc(i.name)+"</p>").join("")}</details>${print}`:""}`;
  }
  function body(c) {
    if (page==="check" || page==="past") return checklist(c);
    if (page==="daily") return daily(c);
    if (page==="settings") return settings(c);
    if (page==="rule") return rule(c);
    if (page==="sim") return simulation(c);
    if (page==="history") return history(c);
    if (page==="meter") return `<div class="gm-box">現在 ${fmt(c.hours)} ${c.minutes?"（推定）":""}</div><form data-gm-form>
      ${field("date","実測日",c.today,"date",'required max="'+c.today+'"')}${field("hours","実機のアワーメーター（h）","","number","required")}
      <p>この日までに入力済みの作業は再加算しません。整備の実施履歴にはなりません。</p>${submit("実測値を保存")}</form>
      <h3>実測の履歴</h3>${[...c.book.readings].reverse().map(r=>`<div class="gm-line">${esc(r.date)}<b>${fmt(r.hours)}</b></div>`).join("")}`;
    if (page==="repair" || page==="edit") {
      const old=c.book.records.find(r=>r.id===param);
      return `<form data-gm-form>${old?old.itemId==="repair"?field("name","修理・整備の内容",old.name,"text","required"):"<h3>"+esc(old.name)+"</h3>":`<label>作業区分<select name="kind"><option>修理</option><option>臨時整備</option>${c.kind.art==="harvest"?'<option>収穫後の給脂</option>':'<option>湿田作業後の給脂</option>'}</select></label>
        ${field("name","修理・整備の内容","","text",'list="service-custom"')}
        <datalist id="service-custom">${(c.machine.customItems||[]).map(v=>`<option value="${U.attr(v)}"></option>`).join("")}</datalist>
        <details><summary>給脂箇所を選択</summary>${c.items.filter(i=>i.kind==="給脂").map(i=>`<label class="gm-line"><input type="checkbox" name="task" value="${i.id}">${esc(i.name)}</label>`).join("")}
        ${toggle("regular","定期の給脂にも反映")}</details>`}
        ${params(c,old)}${old?field("reason","訂正理由（任意）"):""}<div data-extra></div>${submit(old?"訂正を保存":"整備を記録")}</form>`;
    }
    return R.serviceCosts.render(page,c);
  }
  function render(m) {
    if(dirty && !busy && active() && current?.machine.machineId===m.machineId) return;
    dirty=false;
    try {
      const c=details(m);
      const books=[], missing=[];
      if (page==="costs") {
        for (const machine of S.machines({includeRetired:true})) {
          try { books.push({machine,book:DB.get(machine)}); }
          catch { missing.push(machine.name); }
        }
      }
      current=Object.assign(c,{esc,btn,go,param,save,books});
      const title=[m.maker,m.model||m.name].filter(Boolean).join(" ");
      root().innerHTML='<div id="gm">'+(page==="home"?home(c):art(serviceNames[page],title)+(missing.length?"<p>台帳未読のため比較対象外　"+esc(missing.join("、"))+"</p>":"")+body(c))+'</div>';
      if (m.status==="使用停止") {
        active().querySelectorAll('[data-go="check"],[data-go="past"],[data-go="stock-edit"],[data-go="edit"]').forEach(el=>el.hidden=true);
        if(page==="daily") active().querySelectorAll("input,button[type=submit]").forEach(el=>el.disabled=true);
      }
      if (page==="check" || page==="past" || page==="edit") extras(active().querySelector("form"),c);
    } catch(e) {
      root().innerHTML='<div id="gm"><p role="alert">'+esc(e.message)+'</p><button class="btn" data-machine-back>一覧に戻る</button></div>';
    }
  }
  function canLeave() { return !busy && (!dirty || confirm("未保存の変更を取り消しますか？")); }
  function go(name,value="") {
    page=name;param=value;dirty=false;
    render(S.machine(current.machine.machineId));
    window.scrollTo({top:0,behavior:"instant"});
  }
  function reset() { page="home";param="";dirty=false;current=null; }
  function back() {
    if (!current || page==="home") return false;
    go(({rule:"settings","stock-edit":"stock",edit:"history"})[page]||"home");
    return true;
  }
  async function save(book,target="home",reading) {
    const c=current;
    book.model ||= model(c.machine);
    if (await DB.save(c.machine,book,reading)) {
      current=c;
      go(target);
    }
  }
  async function attach(book,fd,key) {
    const file=fd.get(key);
    if (!file?.size) return "";
    const id=U.id("photo");
    book.photos[id]=await U.imageFileToDataUrl(file,1200);
    return id;
  }
  function setReading(c,b,fd) {
    const date=fd.get("date");
    if (fd.get("hours")==="") throw Error("実測値を入力してください。");
    if (date<c.base?.date) throw Error("前回の実測日より前です。過去の整備は履歴から登録してください。");
    const reading=R.workMeter.reading(fd.get("hours"),date,S.data().fieldWorks,c.machine.machineId);
    if (!reading) throw Error("実測日時と数値を確認してください。");
    if (c.base && reading.hours<c.base.hours && !confirm("前回実測値を下回ります。訂正として登録しますか？")) return null;
    b.readings.push(reading);
    return reading;
  }
  async function record(form,c,fd,b) {
    const vals=Object.fromEntries(fd);
    const old=b.records.find(r=>r.id===param);
    const ids=old?[old.itemId]:fd.getAll("task");
    if (!ids.length && page==="repair" && vals.name.trim()) ids.push("repair");
    if (!ids.length) throw Error("実施した項目または修理内容を入力してください。");
    const reading=fd.has("measured")?setReading(c,b,fd):null;
    if (fd.has("measured")&&!reading) return;
    if (page==="past" && vals.hours!=="" && c.hours!=null && Number(vals.hours)>c.hours)
      throw Error("実施時アワーが現在値を超えています。先に実測値を確認してください。");
    const before=await attach(b,fd,"before"),after=await attach(b,fd,"after");
    const batch=U.id("batch");
    const costs=Object.fromEntries(Object.keys(costKeys).map(k=>[k,vals["cost-"+k]]));
    if (old) b.corrections.push({...old,correctedAt:U.now(),reason:vals.reason||""});
    for (const [index,itemId] of ids.entries()) {
      const item=c.all.find(i=>i.id===itemId);
      if (itemId==="fuel-bleed" && !old) {
        const fuel=b.records.find(r=>r.id===c.status.find(i=>i.id===itemId)?.parent);
        if(fuel) {
          if(stamp(vals)<stamp(fuel) && (vals.date!==fuel.date || vals.time)) throw Error("エア抜きの実施日時が燃料フィルターの交換より前です。");
          fuel.bled=true;
        }
      }
      const usage={};
      for(const row of b.stock) {
        if(row.itemId!==itemId && !old?.usage?.[row.id]) continue;
        const amount=Number(fd.get("use-"+row.id)||0);
        const delta=(old?.usage?.[row.id]||0)-amount;
        if(!Number.isFinite(amount)||amount<0||Number(row.qty)+delta<0) throw Error(row.name+" の在庫を確認してください。");
        if(amount) usage[row.id]=amount;
        if(delta) {
          row.qty=Number((Number(row.qty)+delta).toFixed(6));
          row.moves=[...(row.moves||[]),{date:vals.date,delta}];
        }
      }
      const entry={...old,id:old?.id||U.id("entry"),itemId,batch:old?.batch||batch,
        name:itemId==="repair"?vals.name.trim():old?.name||item?.name||(itemId==="fuel-bleed"?"燃料系統のエア抜き":vals.name.trim()),
        date:vals.date,time:vals.time,meterHours:vals.hours,operator:vals.operator,vendor:vals.vendor,
        parts:vals.parts,oil:vals.oil,amount:vals.amount,memo:page==="repair" && item && vals.name.trim()?[vals.name,vals.memo].filter(Boolean).join("　"):vals.memo,usage,
        temporary:old?.temporary??(page==="repair"&&!fd.has("regular")),
        estimated:old?old.estimated && old.meterHours===vals.hours:!!(c.minutes && page!=="past" && !reading && vals.hours!=="" && Number(vals.hours)===Number(c.hours.toFixed(2))),
        bled:fd.has("bled"),costs:index?{}:costs,kind:old?.kind||vals.kind||item?.kind||"点検",
        before:before||old?.before||"",after:after||old?.after||""};
      if(old) b.records[b.records.indexOf(old)]=entry;
      else b.records.push(entry);
    }
    await save(b,old?"history":"home",reading);
  }
  async function commit(form) {
    const c=current, b=U.clone(c.book), fd=new FormData(form), vals=Object.fromEntries(fd);
    if (["costs","stock","stock-edit"].includes(page)) return R.serviceCosts.submit(form,c);
    if(page==="sim") {
      if(c.hours!=null && Number(vals.target)<c.hours) throw Error("現在のアワー以上で指定してください。");
      go("sim",vals.target+"|"+vals.end);return;
    }
    if(c.machine.status==="使用停止" && !["edit","settings","rule"].includes(page)) throw Error("使用停止中です。");
    if(page==="meter") {
      const reading=setReading(c,b,fd);
      if(reading) await save(b,"home",reading);
    } else if(page==="daily") {
      const old=b.daily[vals.date]||{done:[],issues:[]};
      const visible=new Set(c.daily.map(i=>i.id));
      const keep=(key,name)=>[...old[key].filter(id=>!visible.has(id)),...fd.getAll(name)];
      b.daily[vals.date]={done:keep("done","done"),issues:keep("issues","issue"),memo:vals.memo};
      await save(b);
    } else if(page==="settings") {
      for (const key of Object.keys(c.kind.equipment)) b.equipment[key]=vals[key];
      b.photo=await attach(b,fd,"photo")||b.photo||"";
      await save(b);
    } else if(page==="rule") {
      const rule={hidden:fd.has("hidden")};
      for(const key of ["hours","months","count","soon","watch","daysNotice"]) {
        if(!fd.has(key) || vals[key]==="") continue;
        const v=Number(vals[key]);
        if (!Number.isFinite(v) || v<0 || (!v && ["hours","months","count"].includes(key)) ||
          (["months","count","daysNotice"].includes(key)&&!Number.isInteger(v))) throw Error("周期は正の数、月数・回数・日数は整数で指定してください。");
        rule[key]=v;
      }
      if(rule.soon>rule.watch) throw Error("橙の時間は黄の時間以下にしてください。");
      b.rules[param]=rule;
      await save(b,"settings");
    } else await record(form,c,fd,b);
  }
  function csv() {
    const cells=[["機械名","実施日","時刻","アワー","推定","区分","項目","作業者","依頼先","交換部品","オイル","使用量",...Object.values(costKeys),"合計","備考"]];
    for (const el of active().querySelectorAll("[data-history]:not([hidden])")) {
      const r=current.history[Number(el.dataset.history)];
      cells.push([current.machine.name,r.date,r.time,r.meterHours,r.estimated?"推定":"",r.kind,r.name,r.operator,r.vendor,r.parts,r.oil,r.amount,
        ...Object.keys(costKeys).map(k=>r.costs?.[k]),r.legacy?r.cost:bill(r),r.memo]);
    }
    const cell=v=>'"'+String(v??"").replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"';
    U.download("整備履歴-"+U.today()+".csv","\uFEFF"+cells.map(row=>row.map(cell).join(",")).join("\r\n"),"text/csv;charset=utf-8");
  }
  function bind() {
    const el=root();
    el.addEventListener("click",e=>{
      if (!active()||busy) return;
      const button=e.target.closest("button");
      if(!button) return;
      const d=button.dataset;
      if (d.go && canLeave()) go(d.go,d.param||"");
      if (button.hasAttribute("data-print")) window.print();
      if (button.hasAttribute("data-csv")) csv();
      if (d.guide) {
        const i=current.status.find(i=>i.id===d.guide);
        alert([i.name,cycle(i),i.note,i.guide,i.qty?"参考量 "+i.qty+i.unit:"",i.last?"前回 "+i.last.date+"　"+fmt(i.last.meterHours):"履歴不明",i.nextDate?"次回 "+i.nextDate:"",i.nextHours!=null?"予定 "+fmt(i.nextHours):"", "詳細な作業手順は未収録です。対象機の取扱説明書を確認してください。"].filter(Boolean).join("\n"));
      }
    });
    el.addEventListener("input",e=>{
      if(!active()) return;
      if (page==="history") {
        const q=el.querySelector('[name=search]').value.trim(), day=el.querySelector('[name=day]').value;
        const value=k=>el.querySelector("[name="+k+"]").value;
        const start=value("from"), end=value("until"), min=value("minHours"), max=value("maxHours");
        el.querySelectorAll("[data-history]").forEach(node=>{
          const r=current.history[Number(node.dataset.history)];
          const noMeter=r.meterHours==null||r.meterHours==="";
          node.hidden=!!((day && day!==r.date)||(start && r.date<start)||(end && r.date>end)||
            (min && (noMeter||Number(r.meterHours)<Number(min)))||(max && (noMeter||Number(r.meterHours)>Number(max)))||
            !node.textContent.replaceAll(",","").includes(q.replaceAll(",","")));
        });
      } else if(e.target.form?.hasAttribute("data-gm-form") && !["sim","costs"].includes(page) && !(page==="daily"&&e.target.name==="date")) dirty=true;
    });
    el.addEventListener("change",e=>{
      if(!active()) return;
      const t=e.target;
      if(t.name==="task" && page!=="repair") extras(t.form,current);
      if(t.name==="date" && page==="daily") {
        if(t.value && t.value<=current.today && canLeave()) go("daily",t.value);
        else t.value=param||current.today;
      }
      if(t.name==="date" && ["check","repair"].includes(page) && t.value!==current.today) {
        t.form.elements.hours.value="";
        t.form.elements.measured.checked=false;
      }
      if(t.name==="issue" && t.checked) t.closest(".step").querySelector("[name=done]").checked=true;
      if(t.name==="done" && !t.checked) t.closest(".step").querySelector("[name=issue]").checked=false;
    });
    el.addEventListener("submit",async e=>{
      if(!e.target.hasAttribute("data-gm-form")) return;
      e.preventDefault();
      if(busy) return;
      busy=true;
      try {await commit(e.target);}
      catch(error) {alert(error.message);}
      finally {busy=false;}
    });
  }
  R.serviceCenter={list,needsConfirmation,enabled,render,reset,canLeave,back,bind,details};
})();

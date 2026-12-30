(function () {
  "use strict";
  const R = window.RiceOS = window.RiceOS || {};
  const labels = {parts:"部品代", oil:"オイル代", labor:"工賃", other:"その他"};
  const matches = text => /修理|整備|メンテナンス|オイル(?:を|の)?(?:交換|替え|換え)|フィルタ|エレメント|給脂|グリスアップ|点検|部品代|工賃|オイル代|交換し/.test(text);

  function values(text) {
    const phrase = text.normalize("NFKC").replace(/(\d),(?=\d{3}(?:,|[^\d]|$))/g,"$1").replace(/\s+/g,"");
    // A duration such as "修理に2時間" is not a meter reading.
    const readings = Array.from(phrase.matchAll(/(?:アワー(?:メーター?)?|現在|実測値?|実施時|メーター?)(?:が|は|で|の)?(\d+(?:\.\d+)?)/g));
    if (!readings.length) {
      // Long unlabelled readings are common in "1850時間で交換".
      const atService=phrase.match(/(?:^|[^0-9.,])([0-9]{3,}(?:\.[0-9]+)?)(?:時間|[hH])で(?:交換|点検|修理|整備)/);
      if (atService) readings.push(atService);
    }
    const costs = {parts:"", oil:"", labor:"", other:""};
    let ambiguous = false;
    for (const m of phrase.matchAll(/(部品代|オイル代|工賃|その他費用|その他|修理代|費用|合計)?(?:は|が)?(\d+)(?:万(\d*))?円/g)) {
      const key = {部品代:"parts",オイル代:"oil",工賃:"labor"}[m[1]] || "other";
      if (costs[key] || m[1]==="合計" || /[\d.,万千百十]/.test(phrase.charAt(m.index-1))) ambiguous = true;
      const amount = m[3]===undefined ? Number(m[2]) : Number(m[2])*10000 + Number(m[3]);
      costs[key] = String(amount);
    }
    if (Object.values(costs).filter(Boolean).length!==phrase.split("円").length-1) ambiguous=true;
    if (ambiguous) for(const key of Object.keys(costs)) costs[key]="";
    // Extract only a recognised part, not the raw utterance.
    const part=phrase.match(/(刈刃|植付爪|ミッション|ラジエーター|ベルト|タイヤ|クローラー|ブレーキ|バッテリー|エアコン|エンジン|マフラー|油圧ホース)(?:を|の)?修理/);
    return {costs, ambiguous, repair:part ? part[1]+"の修理" : "", hours:readings.length===1 ? readings[0][1] : ""};
  }

  function suggest(text,items) {
    const phrase=text.normalize("NFKC").replace(/[\sをの・、]/g,"").replace(/フィルタ(?!ー)/g,"フィルター").replace(/オイル(?:替え|換え)/g,"オイル交換");
    const exact=items.filter(i=>phrase.includes(i.name.replace(/・/g,"")));
    if (exact.length===1) return exact[0].id;
    if (!exact.length && /オイル交換/.test(phrase) && !/ミッション|油圧|車軸|デフ|ケース|フィルター/.test(phrase)) {
      return items.find(i=>i.name==="エンジンオイル交換")?.id || "";
    }
    return !exact.length && /修理/.test(phrase) ? "repair" : "";
  }

  function review({text,dialog,show,button,esc,context,setApplying,cleanup,afterSave}) {
    const S=R.state, U=R.utils, DB=R.serviceBooks, center=R.serviceCenter;
    const title="整備・修理の確認";
    const machines=S.machines().filter(center.enabled);
    const back=button("retry","話し直す")+button("cancel","キャンセル");
    if (!machines.length) {
      show(title,'<p>「管理 → 機械メンテ」で整備台帳に対応する機械を登録してください。</p>'+back);
      return;
    }
    if (document.querySelector("#screen-machines.active #machineMaintenanceRoot form")) {
      show(title,'<p>機械の入力画面を開いています。入力中の内容を保存するか閉じてから、もう一度お試しください。</p>'+back);
      return;
    }
    const parsed=R.voiceWork.parse(text,context);
    const data=values(text);
    const option=(key,name)=>'<option value="'+esc(key)+'">'+esc(name)+'</option>';
    const costs=Object.entries(labels).map(([key,label])=>
      `<label>${label}<input type="number" name="cost-${key}" min="0" step="1" inputmode="numeric" placeholder="円" value="${esc(data.costs[key])}"></label>`).join("");
    show(title,`<form id="voice-service-form">
      <div class="vw-grid">
        <label>機械<select name="machineId" required><option value="">選択してください</option>${machines.map(m=>option(m.machineId,[m.name,m.model].filter(Boolean).join(" "))).join("")}</select></label>
        <label>実施日<input type="date" name="date" required max="${esc(U.today())}" value="${esc(parsed.date)}"></label>
        <label>整備項目<select name="itemId" required></select></label>
        <label hidden>修理内容<input name="repair" maxlength="120" placeholder="例　刈刃の修理"></label>
        <label>実施時 h<input type="number" name="hours" min="0" step="any" inputmode="decimal" value="${esc(data.hours)}" placeholder="不明なら空欄"></label>
        <label>作業者<select name="operator"><option>自分</option><option>業者依頼</option></select></label>
      </div>
      <p class="vw-info">1回に1項目を登録します。実測値・在庫は変更しません。</p>
      <div class="vw-grid">${costs}<div class="vw-total">費用合計<strong></strong></div></div>
      ${data.ambiguous?'<p class="vw-warning">費用の内訳を確認し、円単位で入力してください。</p>':""}
      <p class="vw-warning" role="alert"></p>
      ${button("service-save","整備を登録",true)}
      </form>${back}`);
    const form=dialog.querySelector("#voice-service-form");
    const field=name=>form.elements.namedItem(name);
    const save=form.querySelector("[data-voice=service-save]");
    const error=form.querySelector("[role=alert]");
    field("machineId").value=parsed.machineId;
    field("repair").value=data.repair;
    if (/業者|依頼|販売店|頼ん/.test(text)) field("operator").value="業者依頼";
    const costValues=()=>Object.fromEntries(Object.keys(labels).map(key=>[key,field("cost-"+key).value]));
    let selected=null;
    function sync() {
      const repair=field("itemId").value==="repair";
      field("repair").parentElement.hidden=!repair;
      field("repair").required=repair;
      const total=Object.values(costValues()).reduce((sum,n)=>sum+Number(n),0);
      form.querySelector("strong").textContent=total.toLocaleString("ja-JP")+" 円";
      save.disabled=!selected || !form.checkValidity() || (repair && !field("repair").value.trim()) ||
        !Number.isSafeInteger(total) || (data.ambiguous && !Object.values(costValues()).some(Boolean));
    }
    async function choose() {
      const machine=machines.find(m=>m.machineId===field("machineId").value);
      selected=null;
      error.textContent="";
      field("itemId").innerHTML=option("","選択してください");
      sync();
      if (!machine) return;
      try {
        await DB.prepare([machine]);
        if (machine.machineId!==field("machineId").value || !form.isConnected) return;
        const details=center.details(machine);
        field("itemId").innerHTML+=option("repair","修理（自由入力）")+details.items.map(i=>option(i.id,i.name)).join("");
        field("itemId").value=suggest(text,details.items);
        selected=details;
        sync();
      } catch (e) {error.textContent=e.message;}
    }
    form.addEventListener("input",sync);
    field("machineId").addEventListener("change",choose);
    form.addEventListener("submit",e=>e.preventDefault());
    save.addEventListener("click",async()=>{
      if (save.disabled) return;
      sync();
      if (save.disabled) return;
      const {machine,book,hours,items}=selected;
      const vals=Object.fromEntries(new FormData(form));
      const item=items.find(i=>i.id===vals.itemId);
      if (machine.machineId!==vals.machineId || (!item && vals.itemId!=="repair")) return;
      if (vals.hours!=="" && hours!=null && Number(vals.hours)>Number(hours.toFixed(2))) {
        error.textContent="現在のアワーを超えています。機械メンテで実測値を確認してください。";
        return;
      }
      setApplying(true);
      form.inert=true;
      save.disabled=true;
      try {
        const next=U.clone(book);
        next.model ||= R.servicePlan.identify(machine);
        next.records.push({id:U.id("entry"),batch:U.id("batch"),itemId:vals.itemId,
          name:item?.name || vals.repair.trim(),kind:item?.kind || "修理",temporary:!item,
          date:vals.date,time:vals.date===U.today()?new Date().toTimeString().slice(0,5):"",
          meterHours:vals.hours,operator:vals.operator,costs:costValues(),usage:{},estimated:false,
          bled:false,vendor:"",parts:"",oil:"",amount:"",memo:"",before:"",after:""});
        if (await DB.save(machine,next,undefined,"assistant")) {
          cleanup();
          afterSave?.();
        }
      } catch(e) {error.textContent=e.message;}
      finally {setApplying(false);form.inert=false;sync();}
    });
    choose();
  }
  R.voiceService={matches,review};
})();

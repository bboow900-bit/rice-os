(function () {
  "use strict";
  const R = window.RiceOS = window.RiceOS || {};
  const duration = n => !n ? "未入力" : [Math.floor(n/60) && Math.floor(n/60)+"時間", n%60 && n%60+"分"].filter(Boolean).join("");
  const toMinutes = t => t ? Number(t.slice(0,2))*60+Number(t.slice(3)) : NaN;
  const button = (action, title, primary=false) =>
    `<button type="button" data-voice="${action}" class="${primary?"vw-primary":"vw-link"}">${title}</button>`;

  function open(defaultDate, afterSave) {
    const context = R.screens.fieldWork.voiceContext(defaultDate, afterSave);
    if (document.getElementById("voice-work")) return;
    const {today, fields, machines, works, onApply, machineCategory, cropYear} = context;
    const esc = R.utils.attr;
    const fieldName = f => f.group && fields.some(other=>other.id!==f.id && other.name===f.name)
      ? f.group+"・"+f.name : f.name;
    const dialog = document.createElement("dialog");
    dialog.id = "voice-work";
    dialog.setAttribute("aria-labelledby","vw-title");
    document.body.append(dialog);
    dialog.showModal();
    const $ = selector => dialog.querySelector(selector);
    const input = name => $('[name="'+name+'"]');
    const action = name => $('[data-voice="'+name+'"]');
    let recognition, timer, draft, text="", adding=false, applying=false;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    function silence() {
      clearTimeout(timer);
      const old = recognition;
      recognition = null;
      try { old?.abort(); } catch { /* Already inactive. */ }
    }
    function cleanup() {
      silence();
      document.removeEventListener("visibilitychange",background);
      window.removeEventListener("pagehide",cleanup);
      dialog.close();
      dialog.remove();
    }
    function background() {
      if (document.hidden && recognition) fallback("画面を離れたため聞き取りを停止しました。");
    }
    function cancel() {
      if (applying) return;
      if (recognition) fallback("聞き取りを停止しました。");
      if ((draft || $("#voice-service-form") || $("#voice-text")?.value.trim()) && !confirm("音声入力の下書きを破棄しますか？")) return;
      cleanup();
    }
    document.addEventListener("visibilitychange",background);
    window.addEventListener("pagehide",cleanup);
    dialog.addEventListener("close",cleanup,{once:true});
    dialog.addEventListener("cancel",event=>{event.preventDefault();cancel();});

    function show(title,body) {
      dialog.innerHTML = `<div class="vw-heading"><h2 id="vw-title" tabindex="-1">${title}</h2>
        <button type="button" data-voice="close" aria-label="閉じる">×</button></div>${body}`;
      dialog.scrollTop=0;
      $("#vw-title").focus({preventScroll:true});
    }
    function fallback(message) {
      silence();
      $("#vw-state").textContent = message;
      $(".vw-capture").classList.remove("listening");
      $("#voice-text").readOnly = false;
      action("stop").hidden = true;
      action("review").hidden = false;
      action("retry").hidden = !Recognition;
    }
    function capture() {
      silence();
      show(adding?"追加で話す":"音声アシスタント",`
        ${adding?"":'<p class="vw-subtitle">作業を記録　・　記録を検索　・　整備を記録</p>'}
        <div class="vw-capture listening">
          <div class="vw-mic" aria-hidden="true"></div>
          <div class="vw-wave" aria-hidden="true">${[8,14,20,12,28,38,18,26,14,10,22,34,46,28,18,22,10,16,8].map(h=>`<i style="height:${h}px"></i>`).join("")}</div>
          <p id="vw-state" role="status">マイクの準備中…</p>
          <textarea id="voice-text" aria-label="聞き取った内容" rows="4" placeholder="例　今日、朝8時から11時まで、1番と2番の田んぼをGM64で代かきした" readonly></textarea>
          ${button("stop","■　聞き取りを終了",true)}
          ${button("review","内容を確認",true)}
          ${button("retry","話し直す")}
          ${draft?button("back","確認に戻る"):""}
          ${button("cancel","キャンセル")}
          <details class="vw-raw"><summary>話し方の例</summary>
            <p>「1番でGM64を使って2時間代かき」</p>
            <p>「去年の田植えはいつから？」</p>
            <p>「GM64のエンジンオイルを交換。オイル代は12,000円」</p>
          </details>
          <small>音声認識には端末やブラウザのサービスが使われます。音声が外部に送信される場合があります。アプリに録音は残りません。</small>
        </div>`);
      action("review").hidden = action("retry").hidden = true;
      if (!Recognition) return fallback("このブラウザでは、下の欄に文字かキーボードの音声入力で記入してください。");
      try {
        const speech = recognition = new Recognition();
        speech.lang="ja-JP";
        speech.continuous=true;
        speech.interimResults=true;
        speech.onstart=()=>{if (recognition===speech) $("#vw-state").textContent="聞き取り中…";};
        speech.onresult=e=>{
          if (recognition!==speech) return;
          $("#voice-text").value = Array.from(e.results, r=>r[0].transcript).join("");
        };
        speech.onerror=e=>{
          if (recognition!==speech) return;
          const error = {
            "not-allowed":"マイクの使用が許可されていません。",
            "service-not-allowed":"音声認識が許可されていません。",
            "network":"音声認識に接続できません。",
            "audio-capture":"マイクを利用できません。"
          }[e.error] || "聞き取れませんでした。";
          fallback(error+" 下の欄に入力できます。");
        };
        speech.onend=()=>{if (recognition===speech) review();};
        speech.start();
      } catch { fallback("音声認識を開始できません。下の欄に入力してください。"); }
    }
    function stop() {
      if (!recognition) return;
      action("stop").disabled=true;
      $("#vw-state").textContent="聞き取りを終了しています…";
      timer=setTimeout(review,1500);
      try { recognition.stop(); } catch { review(); }
    }
    function review() {
      silence();
      const phrase=$("#voice-text").value.trim();
      if (!phrase) return fallback("作業内容を入力するか、もう一度話してください。");
      // Questions always take precedence over any write intent.
      if (R.voiceSearch.matches(phrase)) {
        const result=R.voiceSearch.find(phrase,context);
        show(esc(result.title),`
          <p class="vw-info">${esc(phrase)}</p>
          <p class="vw-note" role="status">${esc(result.summary)}</p>
          <div class="vw-results">${result.rows.map(row=>`<article><strong>${esc(row.name)}</strong><small>${esc(row.detail)}</small></article>`).join("")}</div>
          ${button("retry","もう一度話す",true)}
          ${draft?button("back","下書きに戻る"):""}
          ${button("cancel","閉じる")}`);
        return;
      }
      if (!adding && R.voiceService.matches(phrase)) {
        draft=null;
        return R.voiceService.review({text:phrase,dialog,show,button,esc,context,cleanup,
          setApplying:value=>{applying=value;},afterSave});
      }
      if (!fields.length) {
        fallback("圃場作業には圃場の登録が必要です。整備の記録や作業の検索もできます。");
        return;
      }
      const next=R.voiceWork.parse(phrase,adding && draft ? {...context,defaultDate:draft.date} : context);
      if (adding && draft) {
        // An extra answer supplies missing values without replacing unrelated manual corrections.
        next.harvestStatusByField=draft.harvestStatusByField;
        if (!next.fieldIds.length && !next.warnings.some(w=>w.includes("圃場")) && !/番/.test(phrase)) next.fieldIds=draft.fieldIds;
        if (!next.work && !next.warnings.some(w=>w.includes("作業内容"))) next.work=draft.work;
        if (!next.machineId && !next.warnings.some(w=>w.includes("使用機械"))) next.machineId=draft.machineId;
        if (!next.minutes && !next.start && !next.end && !next.warnings.some(w=>w.includes("作業時間"))) {
          next.start=draft.start; next.end=draft.end; next.minutes=draft.minutes;
        }
      }
      text=adding?text+"、"+phrase:phrase;
      draft=next;
      renderReview();
    }
    function renderReview() {
      const d=draft;
      show("登録内容の確認",`
        <div class="vw-grid">
          <label>作業日<input name="date" type="date" value="${esc(d.date)}"></label>
          <details data-voice-fields>
            <summary><span>圃場</span><span id="vw-fields"></span></summary>
            <div class="vw-list">${fields.map(f=>`<label><input type="checkbox" name="fieldId" value="${esc(f.id)}" ${d.fieldIds.includes(f.id)?"checked":""}>${esc(fieldName(f))}</label>`).join("")||"先に圃場を登録してください。"}</div>
          </details>
          <label>作業内容<select name="work"><option value="">選択してください</option>
            ${works.map(w=>`<option ${w===d.work?"selected":""}>${esc(w)}</option>`).join("")}</select></label>
          <div id="vw-harvest"></div>
          <label>使用機械<select name="machineId"><option value="">指定なし</option>
            ${machines.map(m=>`<option value="${esc(m.id)}" ${m.id===d.machineId?"selected":""}>${esc(m.name)}${m.model && !m.name.includes(m.model)?" ・ "+esc(m.model):""}</option>`).join("")}</select></label>
          <details data-voice-time>
            <summary><span>作業時間</span><span id="vw-time"></span></summary>
            <div class="vw-time-inputs">
              <label>開始<input type="time" name="start" value="${esc(d.start)}"></label>
              <label>終了<input type="time" name="end" value="${esc(d.end)}"></label>
              <label>合計（分）<input type="number" inputmode="numeric" name="minutes" min="1" max="1439" value="${esc(d.minutes||"")}"></label>
            </div>
          </details>
          <div class="vw-total">合計<strong id="vw-total"></strong></div>
        </div>
        <p class="vw-info"><span id="vw-year"></span>作業者は「自分」で新規登録します。詳細は履歴から追記できます。</p>
        <div id="vw-meter" class="vw-note"></div>
        <div id="vw-request" role="status"></div>
        ${d.warnings?.length?`<p class="vw-warning">${d.warnings.map(esc).join("<br>")}</p>`:""}
        ${button("apply","この内容で登録",true)}
        <div class="vw-actions">${button("retry","話し直す")}${button("add","追加で話す")}</div>
        <details class="vw-raw"><summary>聞き取った内容</summary>${esc(text)}</details>
        ${button("cancel","キャンセル")}`);
      sync();
    }
    function sync() {
      const d=draft;
      d.fieldIds=Array.from(dialog.querySelectorAll("[name=fieldId]:checked"),el=>el.value);
      for(const k of ["work","date","machineId","start","end"]) d[k]=input(k).value;
      d.minutes=Number(input("minutes").value)||null;
      const machine=machines.find(m=>m.id===d.machineId);
      const count=d.fieldIds.length;
      const category=machineCategory?.(d.work);
      $("#vw-year").textContent=d.date && cropYear ? cropYear(d.date)+"年産 ・ ":"";
      const harvest=$("#vw-harvest");
      const harvestIds=category==="コンバイン"?d.fieldIds:[];
      const key=JSON.stringify(harvestIds);
      if (harvest.dataset.key!==key) {
        harvest.dataset.key=key;
        harvest.hidden=!harvestIds.length;
        harvest.innerHTML=fields.filter(f=>harvestIds.includes(f.id)).map(f=>
          `<label>${esc(fieldName(f))}<select data-voice-harvest="${esc(f.id)}"><option value="">稲刈りの状況</option><option value="partial">一部</option><option value="complete">完了</option></select></label>`).join("");
        for (const select of harvest.querySelectorAll("select")) select.value=d.harvestStatusByField?.[select.dataset.voiceHarvest]||"";
      }
      d.harvestStatusByField=Object.fromEntries(Array.from(harvest.querySelectorAll("select"),el=>[el.dataset.voiceHarvest,el.value]));
      const mismatch=machine && machineCategory && category!==machine.category;
      $("#vw-fields").innerHTML=fields.filter(f=>d.fieldIds.includes(f.id)).map(f=>`<b>${esc(fieldName(f))}</b>`).join("")||"選択してください";
      $("#vw-time").textContent=d.start || d.end ? (d.start||"未入力")+"〜"+(d.end||"未入力") : d.minutes?"合計で指定":"入力してください";
      $("#vw-total").textContent=duration(d.minutes);
      const invalidTime=!Number.isInteger(d.minutes) || d.minutes<1 || d.minutes>1439 ||
        ((d.start||d.end) && toMinutes(d.end)-toMinutes(d.start)!==d.minutes);
      const question=!d.date?"作業日はいつですか？":!count?"どの圃場で作業しましたか？":!d.work?"何の作業をしましたか？":
        harvestIds.some(id=>!d.harvestStatusByField[id])?"各圃場の稲刈りの状況を選んでください。":
        mismatch?"作業に合う機械を選ぶか、指定なしにしてください。":invalidTime?"作業時間を確認してください。開始・終了か、合計の分数で入力できます。":"";
      $("#vw-request").textContent=question;
      action("apply").disabled=!!question;
      const note=$("#vw-meter");
      note.hidden=!machine || !!question;
      if (!note.hidden) {
        note.textContent=!machine.meterReading?"実測値の登録前のため、アワーメーターへの加算はありません。":
          d.date<machine.meterReading.date?"実測日より前の作業は加算されません。":
          d.date>today?"未来日の作業は当日から加算されます。":"アワーメーター ＋"+duration(d.minutes);
        if (note.textContent.includes("＋") && count>1) note.innerHTML+=`<small>${count}圃場合わせて1回だけ加算</small>`;
      }
    }
    function edit(event) {
      if (!action("apply")) return;
      const key=event.target.name;
      if (key==="minutes") input("start").value=input("end").value="";
      if (key==="start" || key==="end") {
        const delta=toMinutes(input("end").value)-toMinutes(input("start").value);
        input("minutes").value=delta>0?String(delta):"";
      }
      sync();
    }
    dialog.addEventListener("input",edit);
    dialog.addEventListener("change",edit);
    dialog.addEventListener("click",async event=>{
      const mode=event.target.closest("[data-voice]")?.dataset.voice;
      if (!mode || applying) return;
      switch(mode) {
        case "stop": stop(); break;
        case "cancel": case "close": cancel(); break;
        case "retry":
          if ($("#voice-service-form") && !confirm("入力中の整備内容を破棄して話し直しますか？")) return;
          adding=false; capture(); break;
        case "back": renderReview(); break;
        case "add": adding=true; capture(); break;
        case "review": review(); break;
        case "apply":
          sync();
          if (action("apply").disabled) return;
          applying=true;
          action("apply").disabled=true;
          try {
            if (await onApply({...draft})!==false) cleanup();
          } finally {
            applying=false;
            if (dialog.open) sync();
          }
      }
    });
    capture();
  }
  R.assistant={open};
})();

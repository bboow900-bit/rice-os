(function () {
  "use strict";
  const R = window.RiceOS = window.RiceOS || {};
  const clean = value => String(value || "").normalize("NFKC").replace(/\s+/g,"");
  function matches(text) {
    return /\?|検索|調べ|教えて|教えろ|おしえて|見せて|確認したい|確認して|何をした|なにをした|探して|知りたい|表示して|一覧|実績を見|履歴|いつ|何時|何分|何日|何月|何回|何件|何枚|何年|どれ|どこ|どの|どんな|どう|だれ|誰|いくら|最新|直近|最近の|最後の|最初の|前回|何だった|覚えてる|ありますか|ですか|ましたか|したか|だったか|あるか|なのか|(?:まとめて|作業時間は|済んでる|済んでいる|終わってる|したの|かな|したっけ|何|なに|だったっけ|あるの|ある|できる|済んだの|ってるの|してたの|の記録は|の作業は)[。!]?$/u.test(clean(text));
  }
  const two = n => String(n).padStart(2,"0");
  const valid = date => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10)===date;
  const empty = summary => ({title:"作業記録の検索",summary,rows:[]});
  const duration = minutes => [Math.floor(minutes/60) && Math.floor(minutes/60)+"時間", minutes%60 && minutes%60+"分"].filter(Boolean).join("") || "0分";

  // Searches use calendar dates, not the currently selected crop year or input date.
  function period(text, today) {
    const year = Number(today.slice(0,4)), month = Number(today.slice(5,7));
    const lookup = {今日:0,きょう:0,本日:0,昨日:-1,きのう:-1,一昨日:-2,おととい:-2};
    const found = [...text.matchAll(/一昨日|おととい|今日|きょう|本日|昨日|きのう|今月|先月|(?:(今年|昨年|去年|一昨年|\d{4}年)の?)?(\d{1,2})月(?:(\d{1,2})日)?|(今年|昨年|去年|一昨年|\d{4}年)/g)];
    if (!found.length) return "";
    if (found.length!==1) return null;
    const [word,prefix,m,d,yearOnly] = found[0];
    if (word in lookup) return R.utils.dateAddDays(today,lookup[word]);
    if (word==="今月") return today.slice(0,7);
    if (word==="先月") return month===1 ? (year-1)+"-12" : year+"-"+two(month-1);
    const y = prefix || yearOnly || "今年";
    const target = ({今年:year,去年:year-1,昨年:year-1,一昨年:year-2})[y] || Number(y.slice(0,4));
    if (!m) return String(target);
    if (Number(m)<1 || Number(m)>12) return null;
    const key = target+"-"+two(m);
    return d ? valid(key+"-"+two(d)) ? key+"-"+two(d) : null : key;
  }

  function minutesOf(work) {
    const value = clean(work.totalHours || work.hours).toLowerCase();
    if (!value) return null;
    const clock = value.match(/^(\d+):([0-5]\d)$/);
    if (clock) return Number(clock[1])*60+Number(clock[2]);
    if (!/^(?:\d+(?:\.\d+)?(?:時間|h)(?:\d+(?:分|m))?|\d+(?:分|m)|\d+(?:\.\d+)?)$/.test(value)) return null;
    const n = Math.round(R.utils.parseWorkHours(value)*60);
    return Number.isSafeInteger(n) ? n : null;
  }

  function find(input, context) {
    const text = clean(input);
    if (/整備|点検|交換|修理|オイル|費用|経費|料金|円|いくら|残り|予[定測]|計画|天気|気温|未実施|してない|していない|まだ|以外|比較|比べ|収量|売上|どのくらい前|何日前|何時から|何時まで|アワー|年産|年度|何枚|圃場外/.test(text))
      return empty("今は圃場作業の実績を日付・作業名・圃場・機械で検索できます。");
    const {today, fields, machines} = context;
    const key = period(text,today);
    if (key===null || /週|明日|来月|来年|再来年|年[間度]|[一二三四五六七八九十]月|[一二三四五六七八九十]日|\d+年前|今シーズン|昨シーズン|\d+日前|\d+日間|\d+日から|以降|以前|今朝|昨晩|先日|\d+\/\d+/.test(text) ||
        (/\d+日/.test(text) && key.length!==10))
      return empty("日付は「昨日」「去年」「5月12日」など、ひとつの期間で指定してください。");

    const parsed = R.voiceWork.parse(text,context);
    const {fieldIds,work,machineId} = parsed;
    const warning = parsed.warnings.find(w => /圃場|作業内容|使用機械/.test(w));
    if (warning) return empty(warning);
    if (!fieldIds.length && /[\d〇一二三四五六七八九十]番|田んぼ|圃場|田[のでを]|[東西南北]の/.test(text))
      return empty("圃場名を特定できません。登録名で話してください。");
    if (!machineId && /[a-z]+[-ー]?\d+|トラクター|コンバイン|田植え?機/i.test(text))
      return empty("機械を特定できません。登録名または型式で話してください。");
    if (!work && !/作業|記録|実績|履歴|何をした|なにをした/.test(text) && !machineId && !fieldIds.length)
      return empty("作業名を特定できません。「昨日の作業を教えて」のように話してください。");

    const names = new Map(fields.map(f=>[f.id,f.name]));
    const fieldName = id => names.get(id) || R.state.field(id)?.name || "圃場不明";
    const scope = [key || "全期間",fieldIds.map(fieldName).join("・"),work,machines.find(m=>m.id===machineId)?.name].filter(Boolean).join(" ／ ");
    const seen = new Set();
    const works = R.state.data().fieldWorks.filter(w => {
      if (!R.state.isActualFieldWork(w) || /計画/.test(w.workName) || !valid(w.date) || w.date>today || !w.date.startsWith(key)) return false;
      if (fieldIds.length && !fieldIds.some(id=>w.fieldIds?.includes(id))) return false;
      if ((work && w.workName!==work) || (machineId && w.machineId!==machineId)) return false;
      if (w.workId && seen.has(w.workId)) return false;
      if (w.workId) seen.add(w.workId);
      return true;
    }).sort((a,b)=>b.date.localeCompare(a.date));
    if (!works.length) return empty(scope+" の作業実績はありません。");

    const first = /最初|いつから|何日から|始め|開始/.test(text);
    if (first) works.reverse();
    const focus = first || /最新|直近|最後|前回|いつ/.test(text);
    const selected = focus ? works.filter(w=>w.date===works[0].date) : works;
    let total=0, missing=0, shared=false;
    const rows=[];
    for (const w of selected) {
      const minutes=minutesOf(w);
      if (minutes===null) missing++;
      else total+=minutes;
      const ids=w.fieldIds || [];
      if (ids.length>1) shared=true;
      if (rows.length<8) rows.push({
        name:w.date+"　"+w.workName,
        detail:[ids.map(fieldName).join("・"),w.machine,minutes===null?"時間未記録":duration(minutes)].filter(Boolean).join(" ／ ")
      });
    }
    const summary=[scope,focus?(first?"最初の作業日 ":"直近の作業日 ")+works[0].date:"",
      selected.length+"件",missing===selected.length?"時間不明":(missing?"記録分 ":"合計 ")+duration(total),
      missing && missing<selected.length?missing+"件は時間不明":"",
      shared?"複数圃場の作業は全体の時間を1回だけ集計":"",
      selected.length>rows.length?"先頭8件を表示":""].filter(Boolean).join(" ・ ");
    return {title:"作業記録の検索",summary,rows};
  }
  R.voiceSearch={matches,find};
})();

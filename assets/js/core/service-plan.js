(function () {
  "use strict";
  const R = window.RiceOS = window.RiceOS || {};

  // GM64: recurring intervals (see docs/GM64.md) and reference quantities, not recorded consumption.
  const hourly = (id, name, hours, kind = "点検", options = {}) => ({ id, name, hours, kind, ...options });
  const biennial = (id, name, options = {}) => ({ id, name, months: 24, kind: "交換", ...options });
  const grease = (id, name, options) => hourly(id, name + "給脂", 100, "給脂", { guide:"泥水に入った日は作業終了後も給脂", ...options });
  const items = [
    hourly("starter", "エンジン始動システム点検", 50),
    hourly("wheel-bolts", "タイヤ取付ボルト・ナット点検", 50),
    hourly("wiring", "ワイヤハーネス・バッテリーコード点検", 50),
    hourly("clutch-drain", "クラッチハウジング水抜き", 50, "水抜き", { guide:"代かき・洗車・雨などで多量の水がかかった後も確認" }),
    hourly("steering-check", "パワーステアリングホース点検", 50),
    hourly("fuel-check", "燃料パイプ・締付バンド点検", 50),
    hourly("battery", "バッテリー電解液点検・補水", 100, "点検・補水", { months: 12, note: "時間と日付のうち、先に達した条件で点検" }),
    hourly("air-clean", "エアクリーナーエレメント清掃", 100, "清掃"),
    hourly("fan-belt", "ファンベルト点検調整", 100, "点検調整", { guide: "98Nで約7mm" }),
    hourly("clutch-pedal", "クラッチペダル調整", 100, "調整", { guide: "遊び35～45mm" }),
    hourly("brake-pedal", "ブレーキペダル調整", 100, "調整", { guide: "遊び35～45mm、左右差5mm以内" }),
    grease("top-link", "トップリンク"),
    grease("top-bracket", "トップリンクブラケット"),
    grease("assist-cylinder", "アシストシリンダ", { option: "assist" }),
    grease("wheel-support", "前輪ケースサポート左右"),
    grease("front-bearing", "前車軸受部前後"),
    grease("battery-terminal", "バッテリーターミナル"),
    grease("steering-joint", "ステアリングジョイント軸"),
    hourly("engine-oil", "エンジンオイル交換", 200, "交換", { parts: "エンジンオイル", qty: 10.5, unit: "L" }),
    hourly("hydraulic-filter", "油圧オイルフィルター交換", 200, "交換", { parts: "油圧オイルフィルター", qty: 2, unit: "個", guide:"異なる品番を各1個" }),
    hourly("magnet-filter", "マグネットフィルター清掃", 200, "清掃"),
    hourly("radiator-check", "ラジエーターホース・締付バンド点検", 200),
    hourly("toe-in", "トーイン点検・調整", 200, "点検調整", { guide: "2～8mm" }),
    hourly("tie-rod", "タイロッド点検", 200),
    hourly("tank-drain", "燃料タンク水抜き", 200, "水抜き"),
    hourly("cab-inner", "エアコン内気フィルター清掃", 200, "清掃", { option: "cab" }),
    hourly("cab-outer", "エアコン外気フィルター清掃", 200, "清掃", { option: "cab" }),
    hourly("condenser", "エアコンコンデンサー清掃", 200, "清掃", { option: "cab" }),
    hourly("ac-belt", "エアコンベルト調整", 200, "調整", { option: "cab", guide: "59～69Nで10～12mm" }),
    hourly("engine-filter", "エンジンオイルフィルター交換", 400, "交換", { parts: "エンジンオイルフィルター" }),
    hourly("fuel-filter", "燃料フィルター交換", 400, "交換", { parts: "燃料フィルター", note: "燃料系統のエア抜きは別途完了を確認", guide:"配管を外した時、セパレーター排水後、燃料切れや長期不使用の後も必要" }),
    hourly("transmission-oil", "ミッションオイル交換", 600, "交換", { parts: "ミッションオイル", qty: 50, unit: "L" }),
    hourly("front-axle-oil", "前車軸ケースオイル交換", 600, "交換", { parts: "前車軸ケースオイル", qty: 9, unit: "L" }),
    hourly("front-diff", "前部デフケース前後の遊び点検調整", 600, "点検調整"),
    hourly("valve", "エンジンバルブクリアランス点検", 800, "点検", { guide: "販売店に依頼" }),
    { id: "air-replace", name: "エアクリーナーエレメント交換", months: 12, count: 6, source: "air-clean", kind: "交換", parts: "エアクリーナーエレメント", note: "日付と清掃回数のうち、先に達した条件で交換" },
    { id: "ac-hose", name: "エアコン配管・ホース点検", months: 12, kind: "点検", option: "cab" },
    biennial("radiator-wash", "ラジエーター内部洗浄", { kind: "洗浄" }),
    biennial("coolant", "冷却水交換", { parts: "冷却水", unit: "L", guide: "キャビン9L、安全フレーム8L" }),
    biennial("radiator-hose", "ラジエーターホース・締付バンド交換", { guide:"購入先に依頼" }),
    biennial("steering-hose", "パワーステアリングホース交換", { guide:"購入先に依頼" }),
    biennial("fuel-pipe", "燃料パイプ・締付バンド交換", { guide:"購入先に依頼。交換後はエア抜き" }),
    biennial("assist-hose", "アシストシリンダホース交換", { guide:"購入先に依頼", option:"assist" }),
    biennial("monroe-hose", "モンローシリンダホース交換", { guide:"購入先に依頼" })
  ];
  const daily = [
    ["oil", "エンジンオイル量・汚れ"], ["transmission", "ミッションオイル量・汚れ"],
    ["coolant", "冷却水量"], ["fuel", "燃料残量"], ["separator", "燃料セパレーター確認（排出レベルなら水抜き後にエア抜き）"],
    ["vacuator", "バキュエータバルブ清掃"], ["tires", "タイヤ空気圧・摩耗・損傷"],
    ["radiator", "ラジエーター防虫網清掃"], ["condenser", "エアコンコンデンサー防虫網清掃"],
    ["dust", "集塵皿清掃"], ["leaks", "オイル漏れ・水漏れ"], ["bolts", "ボルト・ナットの緩み"],
    ["pedals", "ブレーキ・クラッチの遊び"], ["parking", "駐車ブレーキ作動"],
    ["lights", "メーター・警告灯・灯火類・ホーン作動"], ["straw", "エンジン・排気管・配線・バッテリー周辺のゴミ除去"],
    ["previous","前日の異常箇所"], ["body","車体の変形・損傷"], ["pins","作業機の取付ピンの脱落"]
  ].map(([id, name]) => ({ id: "daily-" + id, name, ...(id === "condenser" ? { option: "cab" } : {}) }));

  const nonnegative = value => {
    if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value);
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const round = value => Number(value.toFixed(8));
  const day = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const ms = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms / 86400000 : null;
  };
  function addMonths(date, months) {
    if (day(date) === null || !Number.isInteger(months) || months <= 0) return null;
    const d = new Date(date + "T00:00:00Z");
    const originalDay = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
    if (!(d.getUTCFullYear() <= 9999)) return null;
    d.setUTCDate(Math.min(originalDay, d.getUTCDate()));
    return d.toISOString().slice(0, 10);
  }

  // Input records belong to one machine. Stable sorting keeps entry order for tied timestamps.
  function evaluate(plan, records, currentHours, today) {
    const meter = nonnegative(currentHours), now = day(today);
    const byItem = new Map();
    const stamp = row => (row.date || "") + "T" + (row.time || "00:00");
    const ordered = records.filter(r => r && !r.temporary && !r.voided && !r.deleted && r.itemId &&
      (now === null || day(r.date) === null || r.date <= today)).sort((a, b) => stamp(a).localeCompare(stamp(b)));
    ordered.forEach((record, index) => {
      if (!byItem.has(record.itemId)) byItem.set(record.itemId, []);
      byItem.get(record.itemId).push({ record, index });
    });
    return plan.map(item => {
      const latest = byItem.get(item.id)?.at(-1);
      const last = latest?.record || null;
      const interval = nonnegative(item.hours), months = nonnegative(item.months), count = nonnegative(item.count);
      const watch = nonnegative(item.watch) ?? 30;
      const soon = Math.min(watch, nonnegative(item.soon) ?? 10);
      const notice = nonnegative(item.daysNotice) ?? 30;
      let nextHours = null, nextDate = null, remaining = null, days = null, countDone = null;
      const checks = [], missing = [];
      if (interval) {
        const previous = nonnegative(last?.meterHours);
        if (previous !== null && Number.isFinite(previous + interval)) nextHours = round(previous + interval);
        if (nextHours === null || meter === null) missing.push(nextHours === null ? "前回アワー不明" : "現在アワー不明");
        else if (meter < previous) missing.push("アワー逆転・要確認");
        else {
          remaining = round(nextHours - meter);
          const status = remaining <= 0 ? "due" : remaining <= soon ? "soon" : remaining <= watch ? "watch" : "ok";
          checks.push([status, remaining < 0 ? -remaining + "h超過" : remaining === 0 ? "期限到達（残り0h）" : "残り" + remaining + "h"]);
        }
      }
      if (months) {
        nextDate = addMonths(last?.date, months);
        if (!nextDate || now === null) missing.push(!nextDate ? "前回日不明" : "基準日不明");
        else {
          days = day(nextDate) - now;
          checks.push([days <= 0 ? "due" : days <= notice ? "watch" : "ok",
            days < 0 ? -days + "日超過" : days === 0 ? "本日期限" : "残り" + days + "日"]);
        }
      }
      if (count) {
        const events = byItem.get(item.source) || [];
        const observed = events.filter(event => !latest || event.index > latest.index).length;
        if (!latest) missing.push("前回交換不明");
        if (latest || observed) {
          countDone = observed;
          checks.push([observed >= count ? "due" : "ok", "清掃" + observed + "/" + count + "回"]);
        }
      }
      const status = ["due", "soon", "watch"].find(level => checks.some(([s]) => s === level))
        || (missing.length || !checks.length ? "unknown" : "ok");
      const partial = Boolean(missing.length && checks.length);
      const reason = !last && !checks.length ? "履歴不明" : [...checks.map(([, label]) => label), ...missing].join("・") || "周期未設定";
      return { ...item, last, nextHours, nextDate, remaining, days, countDone, status, reason, partial };
    });
  }

  function simulate(plan, records, currentHours, today, targetHours, endDate) {
    const rows = evaluate(plan, records, currentHours, today);
    const start = nonnegative(currentHours), end = nonnegative(targetHours);
    const dated = day(today) !== null && day(endDate) !== null && endDate >= today;
    const projections = rows.map(row => {
      const dueTimes = row.status === "due" ? 1 : 0;
      let byHours = 0, byDate = 0, unknown = row.status === "unknown" || row.partial;
      if (nonnegative(row.hours)) {
        if (start === null || end === null || end < start || (!dueTimes && row.remaining === null)) unknown = true;
        else {
          // An overdue service is performed once now, never charged for past missed intervals.
          const first = dueTimes ? round(start + Number(row.hours)) : row.nextHours;
          if (first <= end) {
            const n = Math.floor(round((end - first) / row.hours)) + 1;
            if (Number.isSafeInteger(n)) byHours = n;
            else unknown = true;
          }
        }
      }
      if (nonnegative(row.months)) {
        let date = dueTimes ? addMonths(today, Number(row.months)) : row.nextDate;
        if (!dated || !date) unknown = true;
        else while (date && date <= endDate) {
          byDate++;
          date = addMonths(date, Number(row.months));
        }
      }
      return { ...row, dueTimes, byHours, byDate, unknown };
    });
    const lookup = new Map(projections.map(row => [row.id, row]));
    return projections.map(row => {
      let byCount = 0, unknown = row.unknown;
      if (nonnegative(row.count)) {
        const source = lookup.get(row.source);
        if (!source || source.unknown || (!row.dueTimes && row.countDone === null)) unknown = true;
        else {
          const done = row.dueTimes ? 0 : row.countDone;
          byCount = Math.floor((done + source.dueTimes + Math.max(source.byHours, source.byDate)) / row.count);
        }
      }
      // Without a dated usage curve, count overlapping triggers once and flag the uncertainty.
      const triggers = [row.byHours, row.byDate, byCount];
      const overlap = triggers.filter(n => n > 0).length > 1;
      const futureTimes = Math.max(...triggers);
      return { ...row, byCount, futureTimes, times: row.dueTimes + futureTimes, unknown: unknown || overlap, overlap };
    });
  }

  // Recurring service only. See docs/SR75-NSU65.md for editions and conditions.
  const defaults = {
    "sr75-element-check": {"hours": 50},
    "sr75-hose-check": {"hours": 200},
    "sr75-wiring": {"hours": 50},
    "sr75-crawler-tension": {"hours": 100},
    "sr75-drive": {"hours": 100},
    "sr75-thresh-belt": {"hours": 100},
    "sr75-cut-belt": {"hours": 100},
    "sr75-pickup-chain": {"hours": 100},
    "sr75-fan-one": {"hours": 100, "guide": "初回50時間の点検は別途確認"},
    "sr75-fan-two": {"hours": 100},
    "sr75-oil": {"hours": 100, "qty": 9.7, "unit": "L", "parts": "エンジンオイル"},
    "sr75-filter": {"hours": 200, "parts": "エンジンオイルフィルター", "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-fuel": {"hours": 400, "parts": "燃料フィルター", "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-gear": {"hours": 300, "qty": 10, "unit": "L", "parts": "ミッションオイル"},
    "sr75-radiator": {"hours": 50, "guide": "防じん網・ラジエーターとオイルクーラーのフィンを清掃"},
    "sr75-cutter": {"hours": 100, "guide": "刈刃のすき間調整。刃の交換は別に記録"},
    "sr75-cutter-change": {"hours": 200, "parts": "刈刃", "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-element": {"hours": 300, "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-hose": {"months": 24, "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-fuel-pipe": {"months": 24, "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-hydraulic": {"hours": 300, "qty": 26, "unit": "L", "parts": "油圧オイル"},
    "sr75-bush": {"hours": 50},
    "sr75-pulley": {"hours": 200},
    "sr75-hst": {"hours": 300, "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-suction": {"hours": 300, "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-hyd-filter": {"hours": 300, "guide": "交換は販売店・JA整備工場に依頼"},
    "sr75-battery": {"guide": "作業シーズンの前後に液量を確認"},
    "sr75-chain-oil": {"guide": "毎作業前に確認。刈刃も注油"},
    "nsu65-oil": {"hours": 200, "qty": 1.4, "unit": "L", "parts": "エンジンオイル", "guide": "約1.4L。実量はオイルゲージで確認"},
    "nsu65-filter": {"hours": 200, "parts": "エンジンオイルフィルター", "guide": "交換は購入先に連絡または整備工場へ"},
    "nsu65-air": {"hours": 50, "guide": "汚れがひどいときはその都度清掃。交換は汚れに応じる"},
    "nsu65-gear": {"hours": 100, "months": 36, "qty": 9.3, "unit": "L", "parts": "ミッションオイル", "guide": "約9.3L。実量はオイルゲージで確認"},
    "nsu65-rear": {"hours": 100, "months": 36, "qty": 4.9, "unit": "L", "parts": "後車軸ケースオイル"},
    "nsu65-gear-filter": {"hours": 100, "guide": "購入先に連絡または整備工場へ"},
    "nsu65-plug": {"hours": 200},
    "nsu65-gap": {"hours": 500, "guide": "すき間0.6～0.7mm。購入先に相談"},
    "nsu65-timing": {"hours": 500, "guide": "購入先に連絡または整備工場へ"},
    "nsu65-fuel-pipe": {"months": 24, "guide": "購入先に連絡または整備工場へ"},
    "nsu65-hose": {"months": 24, "guide": "購入先に連絡または整備工場へ"},
    "nsu65-case": {"hours": 100, "guide": "シーズン前後にも確認。規定量200～250ccは補給量とは異なります"},
    "nsu65-arm": {"hours": 50, "guide": "シーズン前後にも給脂。分解整備は購入先に相談"},
    "nsu65-pot": {"guide": "作業シーズン前後に清掃・洗浄"},
    "nsu65-battery": {"guide": "作業シーズン前後に液量を確認"},
    "nsu65-claw-change": {"guide": "摩耗3mm以上が交換目安。購入先に相談"},
    "nsu65-wheel": {"guide": "摩耗8mm以上で交換。購入先に相談"},
    "nsu65-rail": {"guide": "しゅう動板・苗のせ台受けは摩耗1mm以上で交換。購入先に相談"}
  };
  const engineTasks = [
    ["oil","エンジンオイル交換","交換"], ["filter","エンジンオイルフィルター交換","交換"],
    ["fuel","燃料フィルター交換","交換"], ["air","エアクリーナー清掃","清掃"],
    ["battery","バッテリー点検"], ["gear","ミッションオイル交換","交換"],
    ["belt","駆動ベルト点検"], ["brake","ブレーキ点検"]
  ];
  const dailyBase = ["エンジンオイル量・汚れ","燃料残量","油漏れ・燃料漏れ","ブレーキ・操作レバー","警告灯・灯火類","カバー・ボルトの緩み"];
  function template(prefix,category,art,equipment,tasks,checks) {
    return {
      category,art,equipment,
      items:[...engineTasks,...tasks].map(([key,name,kind="点検",option])=>({
        id:prefix+"-"+key,name,kind,option,configurable:true,...defaults[prefix+"-"+key]
      })),
      daily:[...dailyBase,...checks].map((check,index)=>{
        const [name,option]=Array.isArray(check)?check:[check];
        return {id:prefix+"-daily-"+index,name,option};
      })
    };
  }
  const models = {
    GM64:{category:"トラクター",items,daily,equipment:{cab:"キャビン",assist:"アシストシリンダ"},
      legacyEquipment:{monroe:true},legacyItems:[grease("lift-rods","左右リフトロッド")]},
    SR75:template("sr75","コンバイン","harvest",{},[
      ["coolant","冷却水交換","交換"], ["radiator","ラジエーター・防虫網清掃","清掃"],
      ["crawler","クローラー・転輪点検"], ["cutter","刈刃点検・調整"], ["cutter-change","刈刃交換","交換"],
      ["pickup","引起し部点検"], ["feed","搬送チェーン点検"], ["chain-oil","チェーン注油","注油"],
      ["thresh","こぎ胴・受網点検"], ["sort","選別部清掃","清掃"], ["auger","排出オーガ点検"],
      ["grease","指定箇所の給脂","給脂"],
      ["element-check","エアクリーナーエレメント点検"], ["hose-check","ラジエーターホース締付け点検"],
      ["wiring","ワイヤハーネス・バッテリーコード点検"], ["crawler-tension","クローラーテンション調整","調整"],
      ["drive","ミッション駆動ベルト調整","調整"], ["thresh-belt","脱こく駆動ベルト調整","調整"],
      ["cut-belt","刈取駆動ベルト調整","調整"], ["pickup-chain","引起しチェーン調整","調整"],
      ["fan-one","ファン駆動ベルト（1）点検"], ["fan-two","ファン駆動ベルト（2）調整","調整"],
      ["element","エアクリーナーエレメント交換","交換"], ["hose","ラジエーターホース交換","交換"],
      ["fuel-pipe","燃料パイプ交換","交換"], ["hydraulic","油圧タンクオイル交換","交換"],
      ["bush","レール台ブッシュ部注油","注油"], ["pulley","トウミプーリ給脂","給脂"],
      ["hst","HSTオイルフィルター洗浄・交換","洗浄・交換"], ["suction","HST吸入フィルター交換","交換"],
      ["hyd-filter","油圧オイルフィルター交換","交換"],
      ["storage","収穫後の清掃・保管","清掃"]
    ],["冷却水量・水漏れ","防虫網の詰まり","クローラー・転輪","刈刃・引起し部","搬送・供給チェーン","脱こく・選別部","排出オーガ","エンジン・排気管周辺のわらやごみ","作業前のチェーン・刈刃注油","エアクリーナーの状態"]),
    NSU65:template("nsu65","田植機","planting",{fertilizer:"施肥機",applicator:"箱施用機"},[
      ["wheel","前輪・後輪の点検"], ["claw","植付爪・掻取部点検"], ["claw-change","植付爪交換","交換"],
      ["plant","植付部の給脂","給脂"], ["rail","苗載台・レール点検"], ["feed","苗送りベルト点検"],
      ["float","フロート・整地部点検"], ["hydraulic","昇降・油圧部点検"], ["spacing","株間・植付設定の確認"],
      ["fertilizer","施肥機の点検・清掃","清掃","fertilizer"], ["applicator","箱施用機の点検・清掃","清掃","applicator"],
      ["rear","後車軸ケースオイル交換","交換"], ["gear-filter","ミッションオイルフィルター交換","交換"],
      ["plug","点火プラグ清掃","清掃"], ["gap","点火プラグすき間調整","調整"],
      ["timing","タイミングベルト張り調整","調整"], ["fuel-pipe","燃料パイプ交換","交換"],
      ["hose","ラジエーターホース交換","交換"], ["case","植付ケースオイル補給","補給"],
      ["arm","植付アーム給脂","給脂"], ["pot","燃料フィルタポット清掃","清掃"],
      ["storage","田植え後の清掃・保管","清掃"]
    ],["前輪・後輪","植付爪・掻取部","苗載台・苗送りベルト","フロート・整地部","株間・植付深さ","昇降部の状態",["施肥機の詰まり","fertilizer"],["箱施用機の状態","applicator"],"植付部の泥・異物","冷却水量・ホースの水漏れ","ワイヤハーネス・バッテリーコード"])
  };
  function identify(machine) {
    const normalize = v=>String(v||"").normalize("NFKC").toUpperCase().replace(/[\s‐‑−ー-]/g,"");
    const code=normalize(machine.model), name=normalize(machine.name);
    return Object.keys(models).find(k=>{
      if (k==="GM64") return !["コンバイン","田植機"].includes(machine.category) && [code,name].some(v=>/GM64(?![0-9])/.test(v));
      return machine.category===models[k].category && new RegExp("(^|[^A-Z0-9]|KUBOTA)"+k+"(?![A-Z0-9])").test(code||name);
    });
  }
  R.servicePlan = {models,identify,evaluate,simulate};
})();

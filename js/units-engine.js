/* units-engine.js — কেন্দ্রীয় একক-রূপান্তর ইঞ্জিন (৩.১৯)
   সব ইউনিট/SFT/বক্স-পিস হিসাব এই একটি ফাইলেই। কোথাও আলাদা করে ratio গুণ-ভাগ লেখা যাবে না।
   - ফ্লোটিং-পয়েন্ট ত্রুটি এড়াতে সব গুণ/ভাগ BigInt (১e৬ স্কেল) দিয়ে, শেষে একবারই রাউন্ড (half-up)।
   - পুরনো পণ্য (altUnit/factor) কোনো পরিবর্তন ছাড়াই কাজ করে: conv না থাকলে altUnit/factor থেকে একক তৈরি হয়।
   ইউনিট-সংজ্ঞা: {name, ratio} = ১ ইউনিট = ratio বেস-একক;  অথবা {name, inv} = ১ বেস-একক = inv ইউনিট (যেমন SFT: inv = SFT/পিস)। */
(function(root){
  'use strict';
  const S = 1000000n;                       // স্কেল
  const P10 = n => 10n ** BigInt(n);

  /* সংখ্যা → স্কেলড BigInt (স্ট্রিং থেকে, যাতে ফ্লোট না ঢোকে) */
  function big(n){
    const x = Number(n);
    if(!isFinite(x)) throw new Error('অবৈধ সংখ্যা: '+n);
    const s = x.toFixed(6);                  // ৬ দশমিক পর্যন্ত সঠিক
    const neg = s[0]==='-'; const t = neg ? s.slice(1) : s;
    const [i,f] = t.split('.');
    const v = BigInt(i + f);
    return neg ? -v : v;
  }
  function absB(x){ return x<0n ? -x : x; }
  /* scaledValue (BigInt, স্কেল 10^scaleDigits) → Number, dp দশমিকে half-up রাউন্ড */
  function roundScaled(v, scaleDigits, dp){
    const neg = v<0n; const a = absB(v);
    let q;
    if(scaleDigits<=dp){ q = a * P10(dp-scaleDigits); }
    else { const d = P10(scaleDigits-dp); q = (a + d/2n) / d; }
    const r = Number(q) / Math.pow(10, dp);
    return neg ? -r : r;
  }
  /* a × b → dp দশমিকে */
  function mul(a, b, dp){ dp = dp==null?6:dp; return roundScaled(big(a)*big(b), 12, dp); }
  /* a ÷ b → dp দশমিকে */
  function div(a, b, dp){
    dp = dp==null?6:dp; const B = big(b);
    if(B===0n) throw new Error('শূন্য দিয়ে ভাগ');
    const num = big(a) * P10(dp) * 2n, den = B;      // ×২ দিয়ে half-up রাউন্ডিং
    let q = num / den; const neg = q<0n; q = absB(q); q = (q+1n)/2n;
    const r = Number(q) / Math.pow(10, dp);
    return neg ? -r : r;
  }
  const r2 = x => roundScaled(big(x), 6, 2);          // টাকা: ২ দশমিক
  function round(x, dp){ return roundScaled(big(x), 6, dp); }
  function add(a,b,dp){ return roundScaled(big(a)+big(b), 6, dp==null?6:dp); }
  function sub(a,b,dp){ return roundScaled(big(a)-big(b), 6, dp==null?6:dp); }

  /* ---------- পণ্যের একক-তালিকা ---------- */
  /* ফেরত: {base, units:[{name, ratio?, inv?, kind}] } — বেস সবসময় প্রথমে (ratio 1) */
  function unitsOf(p){
    const base = (p && p.unit) || 'পিস';
    const out = [{name:base, ratio:1, kind:'base'}];
    const seen = {}; seen[base] = 1;
    const push = u => { if(!u || !u.name || seen[u.name]) return; seen[u.name] = 1; out.push(u); };
    const c = p && p.conv;
    if(c && Array.isArray(c.units)) c.units.forEach(u=>{
      if(u.ratio>0) push({name:u.name, ratio:Number(u.ratio), kind:'conv', sell:Number(u.sell)||0});
      else if(u.inv>0) push({name:u.name, inv:Number(u.inv), kind:'conv', sell:Number(u.sell)||0});
    });
    if(c && c.type==='tile' && c.tile && Number(c.tile.sftPerPiece)>0 && (!c.units || !c.units.some(u=>u.name==='SFT')))
      push({name:'SFT', inv:Number(c.tile.sftPerPiece), kind:'tile', sell:Number(c.tile.sellSft)||0});
    if(p && p.altUnit && Number(p.factor)>0) push({name:p.altUnit, ratio:Number(p.factor), kind:'legacy'});   // পুরনো পণ্য
    return {base, units:out};
  }
  /* বক্স/ব্যাগের মতো "বড় একক" (১ একক > ১ বেস) আছে কিনা — "+খুচরা" ঘর দেখানোর জন্য */
  function isBulkUnit(p, name){ const u = findUnit(p,name); return !!(u && u.ratio>1); }
  function findUnit(p, name){ return unitsOf(p).units.find(u=>u.name===name) || null; }
  /* ১ ইউনিট = কত বেস (ভগ্নাংশ: [স্কেলড-লব, স্কেলড-হর]) */
  function frac(u){ return u.ratio>0 ? [big(u.ratio), S] : [S, big(u.inv)]; }
  /* qty (from ইউনিটে) → to ইউনিটে */
  function convert(p, qty, fromName, toName, dp){
    dp = dp==null?6:dp;
    const f = findUnit(p, fromName), t = findUnit(p, toName);
    if(!f) throw new Error(`"${fromName}" এই পণ্যের একক নয়`);
    if(!t) throw new Error(`"${toName}" এই পণ্যের একক নয়`);
    const [nf, df] = frac(f), [nt, dt] = frac(t);
    // qty × (nf/df) ÷ (nt/dt) = qty × nf × dt / (df × nt)
    const num = big(qty) * nf * dt;              // স্কেল ১e১৮
    const den = df * nt;                          // স্কেল ১e১২
    if(den===0n) throw new Error('অবৈধ রূপান্তর');
    const q = (num * P10(6)) / den;               // স্কেল ১e১২ (বেশি নির্ভুলতায়), তারপর একবারই dp-তে রাউন্ড
    const r = roundScaled(q, 12, dp);
    return r;
  }
  const toBase = (p, qty, unitName, dp) => convert(p, qty, unitName, unitsOf(p).base, dp);
  const fromBase = (p, baseQty, unitName, dp) => convert(p, baseQty, unitsOf(p).base, unitName, dp);

  /* মিশ্র পরিমাণ: [{unit,qty}...] → মোট বেস (যেমন 20 বক্স + 2 পিস) */
  function partsToBase(p, parts, dp){
    let sum = 0n; dp = dp==null?6:dp;
    (parts||[]).forEach(x=>{ if(Number(x.qty)) sum += big(toBase(p, x.qty, x.unit, 6)); });
    return roundScaled(sum, 6, dp);
  }
  /* বেস-পরিমাণ → বড় একক থেকে ভাঙা (greedy). যেমন 43 পিস, [বক্স] → [{বক্স:10},{পিস:3}] */
  function breakdown(p, baseQty, unitNames){
    const info = unitsOf(p); let rest = big(baseQty);
    const us = (unitNames||[]).map(n=>findUnit(p,n)).filter(u=>u && u.ratio>0).sort((a,b)=>b.ratio-a.ratio);
    const out = [];
    us.forEach(u=>{
      const r = big(u.ratio);
      const cnt = rest / r * 1n;               // r স্কেলড, rest স্কেলড → পূর্ণসংখ্যা ভাগফল
      if(cnt>0n){ out.push({unit:u.name, qty:Number(cnt)}); rest -= cnt * r; }
    });
    out.push({unit:info.base, qty: roundScaled(rest, 6, 6)});
    return out;
  }
  /* এক ইউনিটের দাম থেকে অন্য ইউনিটের দাম — যেমন ১২০/SFT → ৪৮০/পিস → ১৯২০/বক্স */
  function priceFor(p, price, fromName, toName, dp){
    // দাম ∝ ১/পরিমাণ: দাম(to) = দাম(from) × (১ to কত from)
    return convert(p, price, toName, fromName, dp==null?2:dp);
  }
  /* মিশ্র লাইনের মোট দাম: parts=[{unit,qty,price}] — প্রতিটির দাম প্রকৃত দেওয়া দামে (অনুমান নয়), টাকায় ২ দশমিক */
  function lineTotal(parts){
    let t = 0n; (parts||[]).forEach(x=>{ t += big(mul(x.qty, x.price, 2)); });
    return roundScaled(t, 6, 2);
  }

  /* ---------- টাইলস ---------- */
  function sftPerPiece(lengthIn, widthIn){ return div(mul(lengthIn, widthIn, 6), 144, 4); }
  function tileCalc(t){
    t = t || {};
    const spp = Number(t.sftPerPiece)>0 ? Number(t.sftPerPiece) : (t.lengthIn>0 && t.widthIn>0 ? sftPerPiece(t.lengthIn, t.widthIn) : 0);
    const calcBox = (spp>0 && t.pcsPerBox>0) ? mul(spp, t.pcsPerBox, 4) : 0;
    const manual = Number(t.sftPerBoxManual)>0 ? Number(t.sftPerBoxManual) : 0;
    const box = manual || calcBox;
    const warn = (manual && calcBox && Math.abs(manual-calcBox) > 0.005) ? {manual, calc:calcBox, diff: sub(manual, calcBox, 4)} : null;
    return {sftPerPiece:spp, sftPerBoxCalc:calcBox, sftPerBox:box, warning:warn};
  }
  /* টাইলসের লিঙ্কড পরিমাণ — pcs/sft/box যেকোনো একটি দিলে বাকিগুলো। ফেরত: {pieces, sft, fullBoxes, loosePieces, wholePieces, partialSft} */
  function tileLinked(p, input){
    const c = p.conv && p.conv.tile; if(!c) throw new Error('এটি টাইলস পণ্য নয়');
    const calc = tileCalc(c); const spp = calc.sftPerPiece;
    if(!(spp>0)) throw new Error('টাইলসের SFT/পিস ঠিক করা নেই');
    const ppb = Number(c.pcsPerBox)||0;
    let pieces;
    if(input.pieces!=null) pieces = Number(input.pieces);
    else if(input.sft!=null) pieces = div(input.sft, spp, 6);
    else if(input.boxes!=null || input.loose!=null) pieces = add(mul(input.boxes||0, ppb, 6), input.loose||0, 6);
    else throw new Error('কোনো পরিমাণ দেওয়া হয়নি');
    const sft = mul(pieces, spp, 4);
    const whole = Math.floor(pieces + 1e-9);
    const partialPieces = sub(pieces, whole, 6);
    const fullBoxes = ppb>0 ? Math.floor(whole/ppb) : 0;
    return {pieces, sft, fullBoxes, loosePieces: ppb>0 ? whole - fullBoxes*ppb : whole, wholePieces:whole, partialPieces, partialSft: mul(partialPieces, spp, 4)};
  }

  /* ---------- যাচাই ---------- */
  function validateConv(p){
    const errs = [], base = (p && p.unit) || 'পিস'; const names = {}; names[base]=1;
    const c = p && p.conv;
    if(c && Array.isArray(c.units)) c.units.forEach((u,i)=>{
      if(!u.name || !String(u.name).trim()) errs.push(`একক #${i+1}: নাম নেই`);
      else if(names[u.name]) errs.push(`"${u.name}" একাধিকবার বা বেস-এককের নামে আছে`);
      else names[u.name]=1;
      if(!(Number(u.ratio)>0) && !(Number(u.inv)>0)) errs.push(`"${u.name}": কনভার্সন রেশিও শূন্যের বেশি হতে হবে`);
    });
    if(c && c.type==='tile'){
      const t = c.tile||{};
      if(!(Number(t.pcsPerBox)>0)) errs.push('টাইলস: প্রতি বক্সে পিস দিন');
      if(!(Number(t.sftPerPiece)>0) && !(t.lengthIn>0 && t.widthIn>0)) errs.push('টাইলস: দৈর্ঘ্য ও প্রস্থ (ইঞ্চি) অথবা SFT/পিস দিন');
    }
    return errs;
  }
  /* পণ্যের ধরন অনুযায়ী স্টক precision (দশমিক ঘর) */
  function stockDp(p){
    if(p && p.conv && Number(p.conv.dp)>=0) return Number(p.conv.dp);
    if(p && p.conv && p.conv.type==='tile') return 0;
    const u = (p&&p.unit)||'';
    return /কেজি|kg|মিটার|meter|লিটার|ltr|গ্রাম|ফুট/i.test(u) ? 3 : 2;
  }
  /* এক টাকা (দাম): পিস-যোগ্য ও ঋণাত্মক-নিরোধ */
  const api = {big, mul, div, add, sub, r2, round, unitsOf, findUnit, convert, toBase, fromBase, partsToBase, breakdown, priceFor, lineTotal,
               sftPerPiece, tileCalc, tileLinked, validateConv, stockDp, isBulkUnit};
  if(typeof module!=='undefined' && module.exports) module.exports = api;
  root.UE = api;
})(typeof window!=='undefined' ? window : globalThis);

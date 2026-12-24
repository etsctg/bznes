/* =================================================================
   ক্যাশবুক (নগদ হিসাব খাতা) — ঐতিহ্যবাহী "T" ফরম্যাট
   -----------------------------------------------------------------
   একপাশে প্রাপ্তি (নগদ জমা), অন্যপাশে পরিশোধ (নগদ খরচ) — একদম কাগজের
   ক্যাশবইয়ের মতো। প্রতিদিনের জন্য আলাদা পাতা (তারিখ বেছে দেখা যায়),
   শুরুর জের + প্রাপ্তি − পরিশোধ = সমাপনী জের।

   হিসাবের নিয়ম (খাতার ভাষায়):
   প্রাপ্তি (ডেবিট — ক্যাশ হাতে আসে)        পরিশোধ (ক্রেডিট — ক্যাশ হাতে থেকে যায়)
   ───────────────────────────────        ──────────────────────────────────
   • বিক্রয়ে নগদ জমা (sale.paid)           • ক্রয়ে নগদ পরিশোধ (purchase.paid)
   • কাস্টমারের কাছ থেকে বাকি আদায়          • সাপ্লায়ারকে বাকি পরিশোধ
   • —                                     • খরচ (এক্সপেন্স)
   • —                                     • বিক্রয় ফেরতে নগদ ফেরত দেওয়া

   বিঃদ্রঃ বিক্রয়ে কাস্টমার বেশি টাকা দিয়ে ফেরত (change) নিলে, সেটা
   sale.paid ফিল্ডেই নিট (কাটা বাদে) হিসাবে থাকে বলে এখানে আলাদা লাইন
   লাগে না — ডাবল-কাউন্ট হয় না।
   ================================================================= */
let cbDate = todayStr();
let cbData = null;

function prevDateStr(d){
  const dt = new Date(d+'T00:00:00'); dt.setDate(dt.getDate()-1);
  const z = n=>String(n).padStart(2,'0');
  return `${dt.getFullYear()}-${z(dt.getMonth()+1)}-${z(dt.getDate())}`;
}
function nextDateStr(d){
  const dt = new Date(d+'T00:00:00'); dt.setDate(dt.getDate()+1);
  const z = n=>String(n).padStart(2,'0');
  return `${dt.getFullYear()}-${z(dt.getMonth()+1)}-${z(dt.getDate())}`;
}

/* বিক্রয়/ক্রয়ের `paid`-এ পরে ভাউচারে নেওয়া টাকাও যুক্ত থাকে — তাই ভাউচার ধরে সেই অঙ্ক বের করা হয় (পরিশোধের তারিখ আগে-পরে যাই হোক) */
async function loadInvoicePaid(docs){
  const ids = docs.map(d=>d.data().id), invPaid = {};
  for(let i=0;i<ids.length;i+=30){
    const snap = await fsDB.collection('erp_due_payments').where('voucherId','in',ids.slice(i,i+30)).get();
    snap.docs.forEach(x=>{ const p = x.data(); invPaid[p.voucherId] = r2((invPaid[p.voucherId]||0) + (Number(p.amount)||0)); });
  }
  return invPaid;
}
async function loadCashbookData(date){
  const [salesSnap, purchSnap, dueSnap, retSnap, openSnap, pretSnap] = await Promise.all([
    fsDB.collection('erp_sales').where('date','==',date).get(),
    fsDB.collection('erp_purchases').where('date','==',date).get(),
    fsDB.collection('erp_due_payments').where('date','==',date).get(),
    fsDB.collection('erp_returns').where('date','==',date).get(),
    fsDB.collection('erp_cash_opening').doc(date).get(),
    fsDB.collection('erp_purchase_returns').where('date','==',date).get().catch(()=>({docs:[]}))
  ]);
  const invPaid = await loadInvoicePaid([...salesSnap.docs, ...purchSnap.docs]);
  return {
    sales: salesSnap.docs.map(d=>d.data()),
    purchases: purchSnap.docs.map(d=>d.data()),
    duePayments: dueSnap.docs.map(d=>d.data()),
    returns: retSnap.docs.map(d=>d.data()),
    purReturns: pretSnap.docs.map(d=>d.data()),
    invPaid,
    expenses: DB.expenses.filter(e=>e.date===date),
    opening: openSnap.exists ? Number(openSnap.data().amount)||0 : null,          // নগদ প্রারম্ভিক জের
    openingBank: openSnap.exists ? Number(openSnap.data().bank)||0 : null          // ব্যাংক প্রারম্ভিক জের
  };
}
/* প্রতিটা লেনদেনকে প্রাপ্তি/পরিশোধ লাইনে রূপান্তর — এন্ট্রির id দিয়ে সময়ক্রম অনুমান করা হয় */
function cbLines(d){
  const inLines = [], outLines = [];
  const tag = rec => payModeOf(rec)==='bank' ? ` [${payLabel(rec).replace(' (মোবাইল ব্যাংকিং)','')}]` : '';
  const L = (arr, t, desc, amount, rec)=>arr.push({t, desc: desc + tag(rec), amount, mode: payModeOf(rec)});
  const basePaid = rec => r2(Math.max(0, (Number(rec.paid)||0) - ((d.invPaid&&d.invPaid[rec.id])||0)));   // শুধু মেমো-তৈরির সময়ের জমা; পরে ভাউচারে নেওয়া টাকা আলাদা "বাকি আদায়/পরিশোধ" লাইনে
  d.sales.forEach(s=>{ const a = basePaid(s); if(a>0) L(inLines, s.id, `বিক্রয় ${refNo('INV',s.id)} — ${s.customerName}`, a, s); });
  d.duePayments.filter(p=>p.type==='customer').forEach(p=>L(inLines, p.id, `বাকি আদায় — ${p.partyName}${p.voucherRef?` (${p.voucherRef})`:''}`, p.amount, p));
  d.purchases.forEach(p=>{ const a = basePaid(p); if(a>0) L(outLines, p.id, `ক্রয় ${refNo('PUR',p.id)} — ${p.supplierName}`, a, p); });
  d.duePayments.filter(p=>p.type==='supplier').forEach(p=>L(outLines, p.id, `বাকি পরিশোধ — ${p.partyName}${p.voucherRef?` (${p.voucherRef})`:''}`, p.amount, p));
  d.expenses.forEach(e=>L(outLines, e.id, `খরচ — ${e.category}${e.note?': '+e.note:''}`, Number(e.amount), e));
  d.purchases.forEach(p=>(p.extras||[]).filter(e=>!e.onBill).forEach((e,i)=>L(outLines, p.id+i/100, `ক্রয়-সংশ্লিষ্ট খরচ — ${e.label||'অতিরিক্ত'}${e.note?': '+e.note:''} (${refNo('PUR',p.id)})`, e.amount, null)));
  (d.purReturns||[]).forEach(r=>{ if(r.cashRefund>0) L(inLines, r.id, `ক্রয় ফেরত — ${r.supplierName} (${r.purRef})`, r.cashRefund, r); });
  d.returns.forEach(r=>{ if(r.cashRefund>0) L(outLines, r.id, `বিক্রয় ফেরত — ${r.customerName} (${r.saleRef})`, r.cashRefund, r); });
  inLines.sort((a,b)=>a.t-b.t); outLines.sort((a,b)=>a.t-b.t);
  return {inLines, outLines};
}
/* mode: 'all' | 'cash' | 'bank' — নির্বাচিত দৃশ্যের লাইন ও মোট */
function cbTotals(d, mode){
  mode = mode || 'all';
  let {inLines, outLines} = cbLines(d);
  if(mode!=='all'){ inLines = inLines.filter(l=>l.mode===mode); outLines = outLines.filter(l=>l.mode===mode); }
  return {inLines, outLines, inTotal: r2(inLines.reduce((s,l)=>s+l.amount,0)), outTotal: r2(outLines.reduce((s,l)=>s+l.amount,0))};
}
/* নগদ ও ব্যাংকের আলাদা প্রারম্ভিক/সমাপ্তি জের এবং সম্মিলিত মোট */
function cbAccounts(d){
  const oc = d.opening!=null ? d.opening : 0, ob = d.openingBank!=null ? d.openingBank : 0;
  const tc = cbTotals(d,'cash'), tb = cbTotals(d,'bank');
  const cashClose = r2(oc + tc.inTotal - tc.outTotal), bankClose = r2(ob + tb.inTotal - tb.outTotal);
  return {oc, ob, cashClose, bankClose, totalOpen:r2(oc+ob), totalClose:r2(cashClose+bankClose)};
}
/* বর্তমান দৃশ্যের (সব/নগদ/ব্যাংক) টেবিলের ইনপুট */
let cbView = 'all';
function cbViewData(d){
  const A = cbAccounts(d), t = cbTotals(d, cbView);
  const opening = cbView==='cash' ? A.oc : (cbView==='bank' ? A.ob : A.totalOpen);
  const closing = r2(opening + t.inTotal - t.outTotal);
  return {A, t, opening, closing};
}
function cbSetView(v){ cbView = v; drawCashbook(); }
const CB_VIEW_LABEL = {all:'সম্মিলিত (নগদ + ব্যাংক)', cash:'নগদ', bank:'ব্যাংক'};

/* এক ছকে দুই পাশ: বামে প্রাপ্তি, ডানে পরিশোধ; নিচে তিন সারি — মোট / জের / সর্বমোট (দুই পাশের সর্বমোট সবসময় সমান) */
function cbPairedTable(t, opening, closing, print){
  const n = Math.max(t.inLines.length, t.outLines.length);
  let rows = '';
  for(let i=0;i<n;i++){
    const a = t.inLines[i], b = t.outLines[i];
    rows += `<tr><td>${a?esc(a.desc):''}</td><td class="num">${a?money(a.amount):''}</td><td style="border-left:1px solid var(--line);">${b?esc(b.desc):''}</td><td class="num">${b?money(b.amount):''}</td></tr>`;
  }
  if(!n) rows = `<tr><td colspan="4" style="text-align:center;color:var(--muted);">এই দিনে কোনো নগদ লেনদেন নেই</td></tr>`;
  const left = r2(t.inTotal + opening), right = r2(t.outTotal + closing);
  const B = 'font-weight:800;';
  const sumRow = (l1, v1, l2, v2, extra)=>`<tr style="${extra||''}"><td style="${B}">${l1}</td><td class="num" style="${B}">${v1}</td><td style="${B}border-left:1px solid var(--line);">${l2}</td><td class="num" style="${B}">${v2}</td></tr>`;
  return `<table${print?' class="inv-table"':''} style="width:100%;">
    <tr><th colspan="2" style="color:var(--success);">⬇️ প্রাপ্তি (জমা)</th><th colspan="2" style="color:var(--danger-text);border-left:1px solid var(--line);">⬆️ পরিশোধ (খরচ)</th></tr>
    ${rows}
    ${sumRow('মোট প্রাপ্তি', money(t.inTotal), 'মোট পরিশোধ', money(t.outTotal), 'border-top:2px solid var(--line);')}
    ${sumRow('প্রারম্ভিক জের', money(opening), 'সমাপ্তি জের', money(closing))}
    ${sumRow('সর্বমোট', money(left), 'সর্বমোট', money(right), 'border-top:2px solid var(--line);font-size:1.08em;')}
  </table>`;
}
function renderCashbook(){
  document.getElementById('mainArea').innerHTML = `
    <div class="topbar">
      <div><h2>📒 ক্যাশবুক</h2><div class="sub">দৈনিক নগদ হিসাব — একপাশে প্রাপ্তি, অন্যপাশে পরিশোধ (T-ছক)</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-outline" onclick="shareCashbook()">📤 শেয়ার</button>
        <button class="btn btn-outline" onclick="printCashbook()">🖨️ প্রিন্ট</button>
      </div>
    </div>
    <div class="toolbar">
      <button class="btn btn-outline small-btn" onclick="cbShiftDay(-1)" title="আগের দিন">◀</button>
      <input type="date" id="cb_date" value="${cbDate}" onchange="cbDateChanged()">
      <button class="btn btn-outline small-btn" onclick="cbShiftDay(1)" title="পরের দিন">▶</button>
      <button class="btn btn-outline small-btn" onclick="cbGoToday()">আজ</button>
      <span style="color:var(--muted);font-size:12.5px;">${fmtDate(cbDate)}</span>
    </div>
    <div id="cbBody"><div style="padding:30px;text-align:center;color:var(--muted);">লোড হচ্ছে...</div></div>
  `;
  loadAndDrawCashbook();
}
function cbShiftDay(n){ cbDate = n<0 ? prevDateStr(cbDate) : nextDateStr(cbDate); renderCashbook(); }
function cbGoToday(){ cbDate = todayStr(); renderCashbook(); }
function cbDateChanged(){ cbDate = document.getElementById('cb_date').value || todayStr(); loadAndDrawCashbook(); }
async function loadAndDrawCashbook(){
  const host = document.getElementById('cbBody');
  const askedDate = cbDate;
  try{ cbData = await loadCashbookData(askedDate); }
  catch(err){
    if(host) host.innerHTML = `<div class="help-warn" style="font-size:13px;line-height:1.8;">⚠️ লোড করা যায়নি${DEBUG_UI?': '+esc(err.message||err):''}<br>পেজ রিফ্রেশ করে আবার চেষ্টা করুন; সমস্যা থাকলে বিক্রেতাকে জানান।</div>`;
    return;
  }
  if(cbDate !== askedDate || currentPage!=='cashbook') return;   // ততক্ষণে তারিখ/পেজ বদলে গেলে থামুন
  drawCashbook();
}
function drawCashbook(){
  const host = document.getElementById('cbBody'); if(!host || !cbData) return;
  const {A, t, opening, closing} = cbViewData(cbData);
  const tab = (k,l)=>`<button class="btn ${cbView===k?'btn-gold':'btn-outline'} small-btn" onclick="cbSetView('${k}')">${l}</button>`;
  host.innerHTML = `
    <div class="grid g3" style="margin-bottom:12px;">
      <div class="stat-card teal"><div class="lbl">💵 নগদ জের (সমাপ্তি)</div><div class="val">${money(A.cashClose)}</div></div>
      <div class="stat-card blue"><div class="lbl">🏦 ব্যাংক জের (সমাপ্তি)</div><div class="val">${money(A.bankClose)}</div></div>
      <div class="stat-card gold"><div class="lbl">মোট জের (নগদ + ব্যাংক)</div><div class="val">${money(A.totalClose)}</div></div>
    </div>
    <div class="sum-compact" style="max-width:640px;">
      <div class="sum-line"><span>প্রারম্ভিক জের (ওপেনিং ব্যালেন্স) ${hintIc('দিনের শুরুতে হাতে নগদ কত আর ব্যাংক/মোবাইল ব্যাংকিংয়ে কত ছিল। একবার সেভ করে রাখুন — পরের দিন "গতকালের সমাপনী আনুন" চাপলেই দুটোই চলে আসবে।')}</span></div>
      <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;">
        <div style="flex:1;min-width:120px;"><label>💵 নগদ</label><input id="cb_opening" type="number" inputmode="decimal" value="${cbData.opening!=null?cbData.opening:''}" placeholder="০"></div>
        <div style="flex:1;min-width:120px;"><label>🏦 ব্যাংক</label><input id="cb_openingBank" type="number" inputmode="decimal" value="${cbData.openingBank!=null?cbData.openingBank:''}" placeholder="০"></div>
        <button class="btn btn-outline small-btn" onclick="saveCbOpening(true)">💾 সেভ</button>
        <button class="btn btn-outline small-btn" onclick="pullPrevClosing()">⬅️ গতকালের সমাপনী আনুন</button>
      </div>
      ${cbData.opening==null?`<div style="font-size:11px;color:var(--warn-text);margin-top:6px;">⚠️ এই দিনের শুরুর জের সেভ করা নেই — আপাতত ০ ধরে নিচের হিসাব দেখানো হচ্ছে।</div>`:''}
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:12px 0 0;">${tab('all','সম্মিলিত')}${tab('cash','💵 নগদ')}${tab('bank','🏦 ব্যাংক')}</div>
    <div class="card" style="margin-top:10px;">
      <h3 style="margin-top:0;">${CB_VIEW_LABEL[cbView]}</h3>
      <div class="tbl-wrap">${cbPairedTable(t, opening, closing, false)}</div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:8px;">সমাপ্তি জের = প্রারম্ভিক জের + মোট প্রাপ্তি − মোট পরিশোধ। দুই পাশের সর্বমোট সবসময় সমান। সম্মিলিত মোট = নগদ + ব্যাংক (কার্ড ও মোবাইল ব্যাংকিংসহ)।</div>
    </div>
  `;
}
function saveCbOpening(manual){
  if(!cbData) return;
  const v = r2(Number(document.getElementById('cb_opening').value)||0), vb = r2(Number(document.getElementById('cb_openingBank').value)||0);
  fireWrite(fsDB.collection('erp_cash_opening').doc(cbDate).set({amount:v, bank:vb, setBy:currentUser?currentUser.name:'', at:new Date().toISOString()}), 'ওপেনিং ব্যালেন্স');
  cbData.opening = v; cbData.openingBank = vb;
  if(manual){ logAudit('ওপেনিং ব্যালেন্স সেভ', `${cbDate}: নগদ ${money(v)}, ব্যাংক ${money(vb)}`); toast('✅ সংরক্ষণ হয়েছে'); }
  drawCashbook();
}
/* গতকালের শুরুর জের + প্রাপ্তি − পরিশোধ হিসাব করে আজকের শুরুর জের হিসেবে বসিয়ে দেয় — প্রতিদিন হাতে টাইপ করা লাগে না */
async function pullPrevClosing(){
  const prev = prevDateStr(cbDate);
  toast('⏳ গতকালের হিসাব আনা হচ্ছে...');
  let d;
  try{ d = await loadCashbookData(prev); }catch(err){ alert('গতকালের হিসাব আনা যায়নি ('+userErr(err)+')'); return; }
  if(d.opening==null){ alert(`${fmtDate(prev)}-এর শুরুর জেরও সেভ করা নেই, তাই চেইন করে সমাপনী বের করা যাচ্ছে না। ওই তারিখে গিয়ে আগে সেটা বসান, অথবা আজকেরটা হাতে লিখুন।`); return; }
  const A = cbAccounts(d);
  document.getElementById('cb_opening').value = A.cashClose;
  document.getElementById('cb_openingBank').value = A.bankClose;
  saveCbOpening(false);
  toast(`✅ ${fmtDate(prev)}-এর সমাপনী জের বসানো হলো — নগদ ${money(A.cashClose)}, ব্যাংক ${money(A.bankClose)}`);
}

/* ---- প্রিন্ট (A4-তে পাশাপাশি দুই কলাম, থার্মালে একটার পর একটা) ---- */
function printCashbook(){
  if(!cbData){ toast('আগে পেজ লোড হতে দিন'); return; }
  const {A, t, opening, closing} = cbViewData(cbData);
  const mode = paperMode(), pa = document.getElementById('printArea');
  setPageStyle(mode);
  const inRows = t.inLines.map(l=>`<tr><td>${esc(l.desc)}</td><td class="num">${money(l.amount)}</td></tr>`).join('') || '<tr><td colspan="2" style="text-align:center;">—</td></tr>';
  const outRows = t.outLines.map(l=>`<tr><td>${esc(l.desc)}</td><td class="num">${money(l.amount)}</td></tr>`).join('') || '<tr><td colspan="2" style="text-align:center;">—</td></tr>';
  if(mode==='a4'){
    pa.className = '';
    pa.innerHTML = `
      <div class="inv-head"><div>${shopHeaderHtml()}<div><b>ক্যাশবুক — ${fmtDate(cbDate)} • ${CB_VIEW_LABEL[cbView]}</b></div></div></div>
      ${cbPairedTable(t, opening, closing, true)}
      ${cbView==='all'?`<p style="margin-top:10px;font-size:13px;">সমাপ্তি জের: নগদ <b>${money(A.cashClose)}</b> • ব্যাংক <b>${money(A.bankClose)}</b> • মোট <b>${money(A.totalClose)}</b></p>`:''}`;
  } else {
    pa.className = mode;
    pa.innerHTML = `
      <div class="rc-center">${shopHeaderHtml()}</div>
      <div class="rc-center rc-title">ক্যাশবুক — ${fmtDate(cbDate)} (${CB_VIEW_LABEL[cbView]})</div>
      <div class="rc-hr"></div>
      <div><b>প্রাপ্তি</b></div>
      ${t.inLines.map(l=>`<div class="rc-row"><span>${esc(l.desc)}</span><span>${money(l.amount)}</span></div>`).join('') || '<div>—</div>'}
      <div class="rc-row rc-big"><span>মোট প্রাপ্তি</span><span>${money(t.inTotal)}</span></div>
      <div class="rc-row"><span>প্রারম্ভিক জের</span><span>${money(opening)}</span></div>
      <div class="rc-row rc-big"><span>সর্বমোট</span><span>${money(r2(t.inTotal+opening))}</span></div>
      <div class="rc-hr"></div>
      <div><b>পরিশোধ</b></div>
      ${t.outLines.map(l=>`<div class="rc-row"><span>${esc(l.desc)}</span><span>${money(l.amount)}</span></div>`).join('') || '<div>—</div>'}
      <div class="rc-row rc-big"><span>মোট পরিশোধ</span><span>${money(t.outTotal)}</span></div>
      <div class="rc-row"><span>সমাপ্তি জের</span><span>${money(closing)}</span></div>
      <div class="rc-row rc-big"><span>সর্বমোট</span><span>${money(r2(t.outTotal+closing))}</span></div>
      ${cbView==='all'?`<div class="rc-hr"></div><div class="rc-row"><span>নগদ জের</span><span>${money(A.cashClose)}</span></div><div class="rc-row"><span>ব্যাংক জের</span><span>${money(A.bankClose)}</span></div><div class="rc-row rc-big"><span>মোট জের</span><span>${money(A.totalClose)}</span></div>`:''}`;
  }
  window.print();
}
/* ---- ছবি করে শেয়ার (একই canvas-রেন্ডারার, যেটা ইনভয়েস/ভাউচারেও ব্যবহার হয়) ---- */
function buildCashbookModel(){
  const {A, t, opening, closing} = cbViewData(cbData);
  const items = [{name:'── প্রাপ্তি ──', qty:'', rate:'', sub:''}];
  t.inLines.forEach(l=>items.push({name:esc(l.desc), qty:'', rate:'', sub:money(l.amount)}));
  items.push({name:'── পরিশোধ ──', qty:'', rate:'', sub:''});
  t.outLines.forEach(l=>items.push({name:esc(l.desc), qty:'', rate:'', sub:money(l.amount)}));
  return {title:`ক্যাশবুক — ${fmtDate(cbDate)} (${CB_VIEW_LABEL[cbView]})`, file:`cashbook-${cbDate}`,
    meta:[['তারিখ',fmtDate(cbDate)]],
    items,
    totals:[{label:'মোট প্রাপ্তি', value:money(t.inTotal)},{label:'প্রারম্ভিক জের', value:money(opening)},{label:'সর্বমোট', value:money(r2(t.inTotal+opening)), bold:true},
            {label:'মোট পরিশোধ', value:money(t.outTotal)},{label:'সমাপ্তি জের', value:money(closing)},{label:'সর্বমোট', value:money(r2(t.outTotal+closing)), bold:true},
            ...(cbView==='all'?[{label:'নগদ জের', value:money(A.cashClose)},{label:'ব্যাংক জের', value:money(A.bankClose)},{label:'মোট জের', value:money(A.totalClose), bold:true}]:[])],
    footer: esc(DB.settings?.footer||'')};
}
function shareCashbook(){
  if(!cbData){ toast('আগে পেজ লোড হতে দিন'); return; }
  shareDoc(buildCashbookModel());
}

/* রিপোর্টের জন্য: বেছে নেওয়া সময়ে ক্যাশ ও ব্যাংকে কত এলো/গেল (ক্যাশবুকের একই হিসাব-নিয়মে) */
async function renderPayModeCard(from, to){
  const host = document.getElementById('payModeCard'); if(!host) return;
  try{
    const get = c=>{ let q = fsDB.collection(c); if(from) q = q.where('date','>=',from); if(to) q = q.where('date','<=',to); return q.get(); };
    const [sa, pu, du, re, pr] = await Promise.all(['erp_sales','erp_purchases','erp_due_payments','erp_returns','erp_purchase_returns'].map(get));
    const arr = x=>x.docs.map(d=>d.data());
    const d = {sales:arr(sa), purchases:arr(pu), duePayments:arr(du), returns:arr(re), purReturns:arr(pr), invPaid:await loadInvoicePaid([...sa.docs, ...pu.docs]),
      expenses:DB.expenses.filter(e=>(!from||e.date>=from) && (!to||e.date<=to))};
    const c = cbTotals(d,'cash'), b = cbTotals(d,'bank');
    const row = (l,t)=>`<tr><td>${l}</td><td class="num">${money(t.inTotal)}</td><td class="num">${money(t.outTotal)}</td><td class="num"><b>${money(r2(t.inTotal-t.outTotal))}</b></td></tr>`;
    host.innerHTML = `<h3>💵 ক্যাশ ও 🏦 ব্যাংক লেনদেন</h3><div class="tbl-wrap"><table><tr><th>মাধ্যম</th><th class="num">প্রাপ্তি</th><th class="num">পরিশোধ</th><th class="num">নীট</th></tr>${row('💵 ক্যাশ (নগদ)',c)}${row('🏦 ব্যাংক / কার্ড / মোবাইল',b)}</table></div>`;
  }catch(e){ console.warn(e); host.innerHTML = '<h3>💵 ক্যাশ ও 🏦 ব্যাংক লেনদেন</h3><div class="help-warn">লোড করা যায়নি</div>'; }
}

/* inv-reports.js — ইনভেন্টরি, টাইলস ও ক্ষতির রিপোর্ট (৩.১৯, ধাপ ৪)
   বিদ্যমান রিপোর্ট-পেজে নতুন ট্যাব যোগ করে (তারিখ-ফিল্টার, CSV ও প্রিন্ট বিদ্যমান ব্যবস্থাই ব্যবহার করে)।
   গণনার অংশ (INVR.*) খাঁটি ফাংশন — UI থেকে আলাদা, তাই স্বাধীনভাবে টেস্ট করা যায়।
   ড্যামেজ/অপচয়ের ক্ষতি লাভ থেকে আলাদা লাইনে দেখানো হয় (বিক্রয়ের COGS-এ মেশে না)। */
(function(root){
  'use strict';
  const M = () => root.UE;
  const INVR = {};
  const catOf = p => (p && p.category) || 'ক্যাটাগরি নেই';
  const brandOf = p => (p && p.brand) || 'ব্র্যান্ড নেই';
  const nameOf = p => p ? (p.name + (p.color?' ('+p.color+')':'') + (p.size?' '+p.size:'')) : '(মুছে ফেলা পণ্য)';
  const pid = x => String(x);
  const isTile = p => !!(p && p.conv && p.conv.type==='tile');
  const brk = (p, n, units) => { try{ units = units || M().unitsOf(p).units.filter(u=>u.ratio>1).map(u=>u.name); return M().breakdown(p, n, units).filter(x=>x.qty!==0).map(x=>`${M().round(x.qty,3)} ${x.unit}`).join(' + ') || ('0 '+(p.unit||'')); }catch(e){ return String(n); } };
  const sftOf = (p, n) => isTile(p) ? M().convert(p, n, p.unit||'পিস', 'SFT', 2) : null;
  const sum = (arr, f) => arr.reduce((s,x)=>M().add(s, f(x)||0, 6), 0);

  /* ---------- ১. স্টক ও মূল্যায়ন ---------- */
  INVR.stockRows = (products, lots, opts) => {
    opts = opts || {}; const q = String(opts.q||'').trim().toLowerCase();
    let list = (products||[]).filter(p=>p.status!=='inactive' || opts.includeInactive);
    if(opts.category) list = list.filter(p=>catOf(p)===opts.category);
    if(opts.brand) list = list.filter(p=>brandOf(p)===opts.brand);
    if(q) list = list.filter(p=>[p.name,p.code,p.brand,p.category,p.color,p.size].some(x=>String(x||'').toLowerCase().includes(q)));
    if(opts.status==='out') list = list.filter(p=>Number(p.stock)<=0);
    else if(opts.status==='low') list = list.filter(p=>Number(p.stock)>0 && Number(p.stock)<=Number(p.lowStock||0));
    else if(opts.status==='in') list = list.filter(p=>Number(p.stock)>0);
    const rows = list.map(p=>{
      const stock = Number(p.stock)||0, wac = Number(p.buyPrice)||0;
      let value = M().mul(Math.max(0,stock), wac, 2);
      // টাইলস: লটের কস্ট-মূল্য + লট-ছাড়া অংশ গড় কস্টে
      if(isTile(p)){
        const pl = (lots||[]).filter(l=>pid(l.productId)===pid(p.id) && Number(l.qty)>0);
        if(pl.length){ const inLots = sum(pl, l=>Number(l.qty)), un = Math.max(0, M().sub(stock, inLots, 6)); value = M().r2(sum(pl, l=>Number(l.value)) + un*wac); }
      }
      return {p, id:p.id, name:nameOf(p), category:catOf(p), brand:brandOf(p), unit:p.unit||'', stock, wac, value, low:Number(p.lowStock||0),
              text: (UE.unitsOf(p).units.some(u=>u.ratio>1)) ? `${stock} ${p.unit||''} (${brk(p, stock)}${isTile(p)?' • '+sftOf(p,stock)+' SFT':''})` : `${stock} ${p.unit||''}`};
    });
    const key = opts.groupBy==='brand' ? 'brand' : (opts.groupBy==='category' ? 'category' : null);
    rows.sort((a,b)=> key ? (String(a[key]).localeCompare(String(b[key])) || a.name.localeCompare(b.name)) : a.name.localeCompare(b.name));
    return rows;
  };
  INVR.stockTable = (rows, groupBy) => {
    const head = ['পণ্য','ক্যাটাগরি','ব্র্যান্ড','স্টক','গড় কস্ট/একক','স্টকের মূল্য'];
    const raw = [], disp = [];
    const push = (r)=>{ raw.push([r.name, r.category, r.brand, r.stock, r.wac, r.value]); disp.push([r.name, r.category, r.brand, r.text, money(r.wac), money(r.value)]); };
    if(groupBy){
      const key = groupBy==='brand'?'brand':'category'; let cur = null, sub = 0;
      const flush = ()=>{ if(cur!==null){ raw.push(['মোট — '+cur,'','','','',M().r2(sub)]); disp.push(['মোট — '+cur,'','','','',money(M().r2(sub))]); } };
      rows.forEach(r=>{ if(r[key]!==cur){ flush(); cur = r[key]; sub = 0; } sub = M().add(sub, r.value, 2); push(r); }); flush();
    } else rows.forEach(push);
    const tv = M().r2(sum(rows, r=>r.value));
    raw.push(['সর্বমোট স্টক-মূল্য','','','','',tv]); disp.push(['সর্বমোট স্টক-মূল্য','','','','',money(tv)]);
    return {head, raw, disp, total:tv};
  };

  /* ---------- ২. টাইলস ---------- */
  INVR.tileSummary = (products, lots, remnants, q) => {
    q = String(q||'').trim().toLowerCase();
    return (products||[]).filter(isTile).filter(p=>!q || nameOf(p).toLowerCase().includes(q)).map(p=>{
      const stock = Number(p.stock)||0, ppb = Number(p.conv.tile.pcsPerBox)||0;
      const whole = Math.floor(stock+1e-9), boxes = ppb>0 ? Math.floor(whole/ppb) : 0, loose = ppb>0 ? whole - boxes*ppb : whole;
      const rem = sum((remnants||[]).filter(r=>pid(r.productId)===pid(p.id) && r.status==='available'), r=>r.remainingSft);
      const st = INVR.stockRows([p], lots, {})[0];
      return {name:nameOf(p), pieces:stock, boxes, loose, sft:sftOf(p, stock), remnantSft:M().round(rem,4), lots:(lots||[]).filter(l=>pid(l.productId)===pid(p.id)&&Number(l.qty)>0).length, value:st?st.value:0};
    });
  };
  INVR.tileSummaryTable = rows => {
    const head = ['টাইলস','মোট পিস','পূর্ণ বক্স','খোলা/লুজ পিস','মোট SFT','রেমন্যান্ট SFT (আলাদা)','লট সংখ্যা','স্টকের মূল্য'];
    const raw = rows.map(r=>[r.name,r.pieces,r.boxes,r.loose,r.sft,r.remnantSft,r.lots,r.value]);
    raw.push(['সর্বমোট', M().r2(sum(rows,r=>r.pieces)), M().r2(sum(rows,r=>r.boxes)), M().r2(sum(rows,r=>r.loose)), M().round(sum(rows,r=>r.sft),2), M().round(sum(rows,r=>r.remnantSft),4), '', M().r2(sum(rows,r=>r.value))]);
    return {head, raw, disp: raw.map((r,i)=>[r[0], r[1], r[2], r[3], r[4], r[5], r[6], i<raw.length-1 || true ? money(r[7]) : '']), total:raw[raw.length-1][7]};
  };
  /* by: 'shade' | 'batch' — লট থেকে গুচ্ছ */
  INVR.lotGroup = (products, lots, by, q) => {
    q = String(q||'').trim().toLowerCase(); const g = {};
    (lots||[]).filter(l=>Number(l.qty)>1e-9).forEach(l=>{
      const p = (products||[]).find(x=>pid(x.id)===pid(l.productId)); if(!p || (q && !nameOf(p).toLowerCase().includes(q))) return;
      const label = by==='shade' ? (l.shade||'-') : (l.batch||'-'); const k = pid(p.id)+'|'+label;
      const o = g[k] || (g[k] = {p, name:nameOf(p), label, pieces:0, value:0, lots:0}); o.pieces = M().add(o.pieces, l.qty, 6); o.value = M().add(o.value, l.value||0, 2); o.lots++;
    });
    return Object.values(g).sort((a,b)=>a.name.localeCompare(b.name)||String(a.label).localeCompare(String(b.label)));
  };
  INVR.lotGroupTable = (rows, by) => {
    const head = ['টাইলস', by==='shade'?'শেড':'ব্যাচ','পিস','বক্স + লুজ','SFT','মূল্য (লট-কস্টে)'];
    const raw = rows.map(r=>[r.name, r.label, r.pieces, brk(r.p, r.pieces), sftOf(r.p, r.pieces), M().r2(r.value)]);
    raw.push(['সর্বমোট','',M().r2(sum(rows,r=>r.pieces)),'',M().round(sum(rows,r=>sftOf(r.p,r.pieces)),2),M().r2(sum(rows,r=>r.value))]);
    return {head, raw, disp: raw.map(r=>[r[0],r[1],r[2],r[3],r[4],money(r[5])])};
  };
  INVR.remnantTable = (products, remnants) => {
    const rows = (remnants||[]).filter(r=>r.status==='available' && Number(r.remainingSft)>1e-9).map(r=>{ const p=(products||[]).find(x=>pid(x.id)===pid(r.productId)); return [nameOf(p), r.shade||'-', r.batch||'-', M().round(r.remainingSft,4), M().round(r.sft,4), r.location||'', M().r2((Number(r.costPerSft)||0)*Number(r.remainingSft))]; });
    const head = ['টাইলস','শেড','ব্যাচ','অবশিষ্ট SFT','মূল রেমন্যান্ট SFT','জায়গা','মূল্য (কস্টে)'];
    rows.push(['সর্বমোট','','',M().round(sum(rows,r=>r[3]),4),'','',M().r2(sum(rows,r=>r[6]))]);
    return {head, raw:rows, disp:rows.map(r=>[r[0],r[1],r[2],r[3],r[4],r[5],money(r[6])])};
  };

  /* ---------- ৩. কাটিং, অপচয়, ড্যামেজ ---------- */
  INVR.cuttingTable = (products, cuts) => {
    const act = (cuts||[]).filter(c=>c.status!=='void').sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const head = ['তারিখ','টাইলস','শেড','ব্যাচ','কাটা পিস','বিক্রিত SFT','রেমন্যান্ট SFT','অপচয় SFT','অপচয়ের কস্ট'];
    const raw = act.map(c=>{ const p=(products||[]).find(x=>pid(x.id)===pid(c.productId)); return [c.date, nameOf(p), c.shade||'-', c.batch||'-', c.pieces, c.soldSft, c.remnantSft, c.wasteSft, c.wasteCost||0]; });
    raw.push(['সর্বমোট','','','',M().r2(sum(raw,r=>r[4])),M().round(sum(raw,r=>r[5]),4),M().round(sum(raw,r=>r[6]),4),M().round(sum(raw,r=>r[7]),4),M().r2(sum(raw,r=>r[8]))]);
    return {head, raw, disp:raw.map(r=>[r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],money(r[8])]), wasteCost: raw[raw.length-1][8]};
  };
  INVR.damageTable = (products, damages) => {
    const act = (damages||[]).filter(d=>d.status!=='void').sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const head = ['তারিখ','ধরন','পণ্য','শেড/ব্যাচ','পরিমাণ','SFT','ক্ষতি','কারণ','দায়ী'];
    const raw = act.map(d=>{ const p=(products||[]).find(x=>pid(x.id)===pid(d.productId)); return [d.date, d.type, nameOf(p), (d.shade||d.batch)?`${d.shade||'-'}/${d.batch||'-'}`:'', `${d.baseQty} ${d.unit||''}`, d.sft!=null?d.sft:'', Number(d.loss)||0, d.reason||'', d.person||'']; });
    raw.push(['সর্বমোট ড্যামেজ ক্ষতি','','','','','',M().r2(sum(raw,r=>r[6])),'','']);
    return {head, raw, disp:raw.map(r=>[r[0],r[1],r[2],r[3],r[4],r[5],money(r[6]),r[7],r[8]]), loss: raw[raw.length-1][6]};
  };
  INVR.adjustTable = (products, adjs) => {
    const act = (adjs||[]).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const KIND = {opening:'ওপেনিং',in:'সংশোধন (+)',out:'সংশোধন (−)',count:'ফিজিক্যাল গণনা',assign:'লটে বরাদ্দ'};
    const head = ['তারিখ','ধরন','পণ্য','শেড/ব্যাচ','দিক','পরিমাণ','মূল্য','কারণ','ইউজার'];
    const raw = act.map(a=>{ const p=(products||[]).find(x=>pid(x.id)===pid(a.productId)); return [a.date, KIND[a.kind]||a.kind, nameOf(p), (a.shade||a.batch)?`${a.shade||'-'}/${a.batch||'-'}`:'', a.lotOnly?'বরাদ্দ':(a.direction==='in'?'+':'−'), `${a.baseQty} ${a.unit||''}`, Number(a.value)||0, a.reason||'', a.by||'']; });
    return {head, raw, disp:raw.map(r=>[r[0],r[1],r[2],r[3],r[4],r[5],money(r[6]),r[7],r[8]])};
  };

  /* ---------- ৪. ইনভেন্টরি মুভমেন্ট (স্টক-লেজার থেকে) ---------- */
  INVR.moveSummary = (products, ledger, productId) => {
    const g = {};
    (ledger||[]).forEach(e=>{
      if(e.affectsStock===false) return; if(productId && pid(e.productId)!==pid(productId)) return;
      const p = (products||[]).find(x=>pid(x.id)===pid(e.productId)); const o = g[e.productId] || (g[e.productId] = {name:nameOf(p), unit:p?p.unit:'', in:0, out:0, by:{}});
      o.in = M().add(o.in, e.stockIn||0, 6); o.out = M().add(o.out, e.stockOut||0, 6);
      const t = o.by[e.type] || (o.by[e.type] = 0); o.by[e.type] = M().add(t, M().sub(e.stockIn||0, e.stockOut||0, 6), 6);
    });
    const TN = {opening:'ওপেনিং',purchase:'ক্রয়',purchase_return:'ক্রয় ফেরত',sale:'বিক্রয়',sale_return:'বিক্রয় ফেরত',damage:'ড্যামেজ',adjustment:'অ্যাডজাস্টমেন্ট',cutting:'কাটিং',void:'বাতিল/রিভার্স'};
    const types = Object.keys(TN);
    const head = ['পণ্য','একক','মোট ইন','মোট আউট','নেট', ...types.map(t=>TN[t])];
    const raw = Object.values(g).sort((a,b)=>a.name.localeCompare(b.name)).map(o=>[o.name, o.unit, o.in, o.out, M().sub(o.in,o.out,6), ...types.map(t=>o.by[t]||0)]);
    return {head, raw, disp:raw};
  };
  INVR.moveDetail = (products, ledger, productId) => {
    const TN = {opening:'ওপেনিং',purchase:'ক্রয়',purchase_return:'ক্রয় ফেরত',sale:'বিক্রয়',sale_return:'বিক্রয় ফেরত',damage:'ড্যামেজ',adjustment:'অ্যাডজাস্টমেন্ট',cutting:'কাটিং',remnant_creation:'রেমন্যান্ট তৈরি',remnant_sale:'রেমন্যান্ট বিক্রয়',void:'বাতিল/রিভার্স'};
    const rows = (ledger||[]).filter(e=>!productId || pid(e.productId)===pid(productId)).sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.createdAt).localeCompare(String(b.createdAt)));
    const head = ['তারিখ','ধরন','রেফারেন্স','পণ্য','শেড/ব্যাচ','ইন','আউট','ব্যালেন্স','ইউনিট কস্ট'];
    const raw = rows.map(e=>{ const p=(products||[]).find(x=>pid(x.id)===pid(e.productId)); return [e.date, (TN[e.type]||e.type)+(e.affectsStock===false?' *':''), e.refId, nameOf(p), (e.shadeId||e.batchId)?`${e.shadeId||'-'}/${e.batchId||'-'}`:'', e.stockIn||0, e.stockOut||0, e.runningBalance==null?'':e.runningBalance, Number(e.unitCost)||0]; });
    return {head, raw, disp:raw.map(r=>[r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8]?money(r[8]):''])};
  };

  /* ---------- ৫. ক্যাটাগরি-ওয়াইজ বিক্রয় ও লাভ; Damage/Waste Loss আলাদা ---------- */
  INVR.categoryProfit = (products, sales, agg, damageLoss, wasteLoss) => {
    const rows = agg(sales); const g = {};
    rows.forEach(r=>{ const p=(products||[]).find(x=>pid(x.id)===pid(r.id)); const c = catOf(p); const o = g[c] || (g[c] = {cat:c, rev:0, cogs:0, items:0}); o.rev = M().add(o.rev, r.rev, 2); o.cogs = M().add(o.cogs, r.cogs, 2); o.items++; });
    const list = Object.values(g).map(o=>({...o, profit:M().r2(o.rev-o.cogs), margin:o.rev>0?(o.rev-o.cogs)/o.rev*100:0})).sort((a,b)=>b.profit-a.profit);
    const T = {rev:M().r2(sum(list,o=>o.rev)), cogs:M().r2(sum(list,o=>o.cogs))}; T.profit = M().r2(T.rev-T.cogs);
    const head = ['ক্যাটাগরি','পণ্য-সংখ্যা','বিক্রয়','COGS','মোট লাভ','লাভ%'];
    const raw = list.map(o=>[o.cat,o.items,o.rev,o.cogs,o.profit,M().r2(o.margin)]);
    raw.push(['বিক্রয় থেকে মোট লাভ (Gross Profit)','',T.rev,T.cogs,T.profit, T.rev>0?M().r2(T.profit/T.rev*100):0]);
    const dl = M().r2(damageLoss||0), wl = M().r2(wasteLoss||0);
    raw.push(['Damage Loss (ড্যামেজ ক্ষতি) — লাভ থেকে আলাদা','','','',-dl,'']);
    raw.push(['Waste Loss (কাটার অপচয় ক্ষতি) — লাভ থেকে আলাদা','','','',-wl,'']);
    raw.push(['ক্ষতি-পরবর্তী হিসাব (শুধু তথ্য)','','','',M().r2(T.profit-dl-wl),'']);
    return {head, raw, disp:raw.map((r,i)=>[r[0],r[1],r[2]===''?'':money(r[2]),r[3]===''?'':money(r[3]),money(r[4]),r[5]===''?'':r[5].toFixed(1)+'%']), totals:{...T, damageLoss:dl, wasteLoss:wl}};
  };
  /* টাইলস বিক্রয় এককভিত্তিক: বক্স / পিস / SFT যেভাবে এন্ট্রি হয়েছে */
  INVR.tileSalesByUnit = (products, sales) => {
    const g = {};
    (sales||[]).forEach(s=>(s.items||[]).forEach(it=>{
      const p = (products||[]).find(x=>pid(x.id)===pid(it.productId)); if(!isTile(p)) return;
      const u = it.dispUnit || (p.unit||'পিস'); const k = pid(p.id)+'|'+u;
      const o = g[k] || (g[k] = {name:nameOf(p), unit:u, entered:0, pieces:0, sft:0, amount:0, remn:0});
      o.entered = M().add(o.entered, it.dispQty!=null?it.dispQty:it.qty, 4); o.pieces = M().add(o.pieces, it.qty, 6); o.sft = M().add(o.sft, M().mul(it.qty, M().tileCalc(p.conv.tile).sftPerPiece, 4), 4);
      o.amount = M().add(o.amount, M().mul(it.price, it.qty, 2), 2); if(it.remnantId) o.remn = M().add(o.remn, M().mul(it.qty, M().tileCalc(p.conv.tile).sftPerPiece, 4), 4);
    }));
    const rows = Object.values(g).sort((a,b)=>a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit));
    const head = ['টাইলস','এন্ট্রির একক','এন্ট্রির পরিমাণ','সমতুল্য পিস','সমতুল্য SFT','বিক্রয় (ছাড়ের আগে)','এর মধ্যে রেমন্যান্ট SFT'];
    const raw = rows.map(o=>[o.name,o.unit,o.entered,o.pieces,o.sft,o.amount,o.remn]);
    raw.push(['সর্বমোট','','',M().round(sum(rows,o=>o.pieces),4),M().round(sum(rows,o=>o.sft),4),M().r2(sum(rows,o=>o.amount)),M().round(sum(rows,o=>o.remn),4)]);
    return {head, raw, disp:raw.map(r=>[r[0],r[1],r[2],r[3],r[4],money(r[5]),r[6]])};
  };
  root.INVR = INVR;
  if(typeof module!=='undefined' && module.exports) module.exports = INVR;

  /* ================= UI: রিপোর্ট-পেজের নতুন ট্যাব ================= */
  if(typeof document === 'undefined') return;
  const INV_TABS = ['inv','tiles','cut','move','catp'];
  const st = {inv:{q:'',category:'',brand:'',status:'all',groupBy:''}, tiles:{view:'sum',q:''}, cut:{view:'cut'}, move:{view:'sum',product:''}, catp:{view:'cat'}};
  const cache = {};
  const el = id => document.getElementById(id);
  const host = () => el('reportBody');
  if(typeof REP_TABS!=='undefined' && !REP_TABS.some(t=>t.k==='inv')){
    REP_TABS.push({k:'inv', ic:'📦', label:'স্টক ও মূল্যায়ন'}, {k:'tiles', ic:'🧱', label:'টাইলস স্টক'}, {k:'cut', ic:'✂️', label:'কাটিং ও ড্যামেজ'}, {k:'move', ic:'🔄', label:'ইনভেন্টরি মুভমেন্ট'}, {k:'catp', ic:'🏷️', label:'ক্যাটাগরি ও লাভ'});
  }
  function tableHtml(t, opts){
    opts = opts || {};
    const numCol = i => i>0 && !(opts.textCols||[]).includes(i);
    return `<div class="card"><div class="tbl-wrap"><table><tr>${t.head.map((h,i)=>`<th ${numCol(i)?'class="num"':''}>${esc(h)}</th>`).join('')}</tr>
      ${t.disp.map((r,ri)=>{ const last = ri===t.disp.length-1 && opts.lastTotal!==false; return `<tr>${r.map((c,i)=>`<td class="${last?'foot-total ':''}${numCol(i)?'num':''}">${esc(c)}</td>`).join('')}</tr>`; }).join('') || `<tr><td colspan="${t.head.length}" style="text-align:center;color:var(--muted);">কোনো তথ্য নেই</td></tr>`}</table></div></div>${opts.note?`<div class="set-note">${opts.note}</div>`:''}`;
  }
  function subTabs(tab, items, cur){ return `<div class="toolbar">${items.map(([k,l])=>`<button class="btn ${k===cur?'btn-gold':'btn-outline'} small-btn" onclick="invRepSub('${tab}','${k}')">${l}</button>`).join('')}</div>`; }
  root.invRepSub = (tab,k)=>{ st[tab].view = k; invRepRender(tab); };
  root.invRepSet = (tab,f,v)=>{
    st[tab][f] = v; const ae = document.activeElement, keep = ae && ae.dataset && ae.dataset.keep, pos = ae && ae.selectionStart;
    if(tab==='inv'||tab==='tiles') invRepRender(tab); else invRepDraw(tab);
    if(keep){ const n = host().querySelector(`[data-keep="${keep}"]`); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(e){} } }   // টাইপ করার সময় ফোকাস না হারায়
  };
  function exportSet(name, t){ setRepExport(name, t.head, t.raw, t.disp); }
  function loading(msg){ host().innerHTML = `<div style="color:var(--muted);padding:30px;text-align:center;">${msg||'⏳ লোড হচ্ছে...'}</div>`; }
  function needGenerate(tab, title, note){
    host().innerHTML = `<div class="card set-card" style="text-align:center;"><h3 style="justify-content:center;">${title}</h3><div class="set-note" style="margin-top:0;">সময়: <b>${repRangeText()}</b><br>${note}</div>
      <button class="btn btn-gold" style="margin-top:12px;" onclick="invRepLoad('${tab}')">📊 রিপোর্ট তৈরি করুন</button></div>`;
  }
  root.invRepRender = function(tab){
    if(!host()) return;
    if(tab==='inv') return drawInv();
    if(tab==='tiles') return drawTiles();
    if(tab==='cut'){ const c = cache.cut; if(c && c.from===repRange.from && c.to===repRange.to) return invRepDraw('cut'); repExport = null; return needGenerate('cut','✂️ কাটিং, অপচয় ও ড্যামেজ','ওই সময়ের কাটিং, ড্যামেজ ও অ্যাডজাস্টমেন্ট রেকর্ড পড়া হবে।'); }
    if(tab==='move'){ const c = cache.move; if(c && c.from===repRange.from && c.to===repRange.to) return invRepDraw('move'); repExport = null; return needGenerate('move','🔄 ইনভেন্টরি মুভমেন্ট (স্টক-লেজার)','ওই সময়ের সব স্টক-লেজার এন্ট্রি পড়া হবে (সর্বোচ্চ '+REPORT_CAP+'টি)।'); }
    if(tab==='catp'){ const c = cache.catp; if(c && c.from===repRange.from && c.to===repRange.to) return invRepDraw('catp'); repExport = null; return needGenerate('catp','🏷️ ক্যাটাগরি-ওয়াইজ বিক্রয় ও লাভ','ওই সময়ের সব বিক্রয় এন্ট্রি পড়া হবে (সর্বোচ্চ '+REPORT_CAP+'টি)। ড্যামেজ/অপচয়ের ক্ষতি আলাদা লাইনে দেখাবে।'); }
  };
  root.invRepLoad = async function(tab){
    loading('⏳ এন্ট্রি পড়া ও হিসাব চলছে...'); const from = repRange.from||null, to = repRange.to||null;
    try{
      if(tab==='cut'){ const [c,d,a] = await Promise.all([loadAllInRange('erp_cutting',from,to), loadAllInRange('erp_damage',from,to), loadAllInRange('erp_stock_adjustments',from,to)]); cache.cut = {from:repRange.from, to:repRange.to, cuts:c.rows, damages:d.rows, adjs:a.rows, truncated:c.truncated||d.truncated||a.truncated}; }
      else if(tab==='move'){ const l = await loadAllInRange('erp_stock_ledger',from,to); cache.move = {from:repRange.from, to:repRange.to, ledger:l.rows, truncated:l.truncated}; }
      else if(tab==='catp'){ const [s,d,c] = await Promise.all([loadAllInRange('erp_sales',from,to), loadAllInRange('erp_damage',from,to), loadAllInRange('erp_cutting',from,to)]); cache.catp = {from:repRange.from, to:repRange.to, sales:s.rows, damages:d.rows, cuts:c.rows, truncated:s.truncated||d.truncated||c.truncated}; }
    }catch(err){ repError(err); return; }
    if(repTab===tab) invRepDraw(tab);
  };
  function warnHtml(c){ return c && c.truncated ? `<div class="help-warn" style="margin-bottom:12px;">⚠️ এন্ট্রি অনেক বেশি — সর্বোচ্চ ${REPORT_CAP}টি পর্যন্ত হিসাব হয়েছে। তারিখের রেঞ্জ ছোট করুন।</div>` : ''; }
  function invRepDraw(tab){
    const P = DB.products||[];
    if(tab==='cut'){
      const c = cache.cut, v = st.cut.view; let t, name, note='';
      if(v==='cut'){ t = INVR.cuttingTable(P, c.cuts); name='কাটিং ও অপচয় রিপোর্ট'; note='কাটা পিস স্টক থেকে কমেছে; রেমন্যান্ট আলাদা স্টকে। অপচয়ের কস্ট = মূল টাইলসের লট-কস্টের আনুপাতিক।'; }
      else if(v==='dmg'){ t = INVR.damageTable(P, c.damages); name='ড্যামেজ রিপোর্ট'; note='ড্যামেজ ক্ষতি বিক্রয়ের COGS-এ মেশে না — "ক্যাটাগরি ও লাভ" ট্যাবে আলাদা লাইনে দেখায়।'; }
      else { t = INVR.adjustTable(P, c.adjs); name='স্টক অ্যাডজাস্টমেন্ট লগ'; }
      exportSet(name, t);
      host().innerHTML = warnHtml(c) + subTabs('cut',[['cut','✂️ কাটিং ও অপচয়'],['dmg','💥 ড্যামেজ'],['adj','🔧 অ্যাডজাস্টমেন্ট']], v) + tableHtml(t, {note, textCols: v==='cut'?[1,2,3]:[1,2,3,4,7,8]});
    } else if(tab==='move'){
      const c = cache.move, v = st.move.view; const opts = P.map(p=>`<option value="${p.id}" ${String(p.id)===String(st.move.product)?'selected':''}>${esc(nameOf(p))}</option>`).join('');
      const t = v==='sum' ? INVR.moveSummary(P, c.ledger, st.move.product) : INVR.moveDetail(P, c.ledger, st.move.product);
      exportSet(v==='sum'?'ইনভেন্টরি মুভমেন্ট (সারসংক্ষেপ)':'ইনভেন্টরি মুভমেন্ট (বিস্তারিত)', t);
      host().innerHTML = warnHtml(c) + `<div class="toolbar"><select onchange="invRepSet('move','product',this.value)"><option value="">সব পণ্য</option>${opts}</select><button class="btn ${v==='sum'?'btn-gold':'btn-outline'} small-btn" onclick="invRepSub('move','sum')">সারসংক্ষেপ</button><button class="btn ${v==='det'?'btn-gold':'btn-outline'} small-btn" onclick="invRepSub('move','det')">বিস্তারিত</button></div>` + tableHtml(t, {lastTotal:false, textCols: v==='sum'?[1]:[1,2,3,4], note: v==='det'?'* চিহ্নিত এন্ট্রি (রেমন্যান্ট/কাটা-বিক্রি/লট-বরাদ্দ) পিস-স্টক বদলায় না। অফলাইনে হওয়া এন্ট্রির ব্যালেন্স আনুমানিক হতে পারে।':'ইন/আউট শুধু পিস-স্টক বদলানো লেনদেন; ধরনভিত্তিক কলামে নেট (ইন − আউট)।'});
    } else if(tab==='catp'){
      const c = cache.catp, v = st.catp.view; let t, name, note='';
      if(v==='cat'){ const dl = INVR.damageTable(P, c.damages).loss, wl = INVR.cuttingTable(P, c.cuts).wasteCost; t = INVR.categoryProfit(P, c.sales, aggregateProducts, dl, wl); name='ক্যাটাগরি-ওয়াইজ বিক্রয় ও লাভ'; note='<b>Damage Loss ও Waste Loss বিক্রয়ের লাভ থেকে আলাদা লাইনে</b> দেখানো হয়েছে; শেষ লাইনটি শুধু তথ্যের জন্য।'; }
      else { t = INVR.tileSalesByUnit(P, c.sales); name='টাইলস বিক্রয় (বক্স / পিস / SFT ভিত্তিক)'; note='"এন্ট্রির একক" মানে বিক্রয়ের সময় যে এককে লেখা হয়েছে; সমতুল্য পিস/SFT সব এককের জন্য মিলিয়ে দেখানো।'; }
      exportSet(name, t);
      host().innerHTML = warnHtml(c) + subTabs('catp',[['cat','🏷️ ক্যাটাগরি ও লাভ'],['tile','🧱 টাইলস বিক্রয়']], v) + tableHtml(t, {note, lastTotal:false, textCols: v==='tile'?[1]:[]});
    }
  }
  root.invRepDraw = invRepDraw;
  function drawInv(){
    const f = st.inv, P = DB.products||[];
    const cats = Array.from(new Set(P.map(catOf))).sort(), brands = Array.from(new Set(P.map(brandOf))).sort();
    const rows = INVR.stockRows(P, DB.lots, f), t = INVR.stockTable(rows, f.groupBy);
    exportSet('স্টক ও মূল্যায়ন রিপোর্ট', t);
    const opt = (arr, cur, all) => `<option value="">${all}</option>` + arr.map(x=>`<option ${x===cur?'selected':''}>${esc(x)}</option>`).join('');
    host().innerHTML = `<div class="toolbar">
      <input type="text" data-keep="inv-q" placeholder="🔍 পণ্য খুঁজুন..." value="${esc(f.q)}" oninput="invRepSet('inv','q',this.value)">
      <select onchange="invRepSet('inv','category',this.value)">${opt(cats,f.category,'সব ক্যাটাগরি')}</select>
      <select onchange="invRepSet('inv','brand',this.value)">${opt(brands,f.brand,'সব ব্র্যান্ড')}</select>
      <select onchange="invRepSet('inv','status',this.value)">${[['all','সব'],['in','স্টকে আছে'],['low','কম স্টক'],['out','স্টক শেষ']].map(([k,l])=>`<option value="${k}" ${f.status===k?'selected':''}>${l}</option>`).join('')}</select>
      <select onchange="invRepSet('inv','groupBy',this.value)">${[['','গুচ্ছ ছাড়া'],['category','ক্যাটাগরি অনুযায়ী'],['brand','ব্র্যান্ড অনুযায়ী']].map(([k,l])=>`<option value="${k}" ${f.groupBy===k?'selected':''}>${l}</option>`).join('')}</select>
      <span style="color:var(--muted);font-size:12.5px;">${rows.length}টি পণ্য</span></div>` + tableHtml(t, {textCols:[1,2,3], note:'স্টকের মূল্য = স্টক × গড় ক্রয়মূল্য (WAC)। টাইলসে লট থাকলে লট-কস্ট ধরা হয়, লট-ছাড়া অংশ গড় কস্টে। রিপোর্টের তারিখ-ফিল্টার এখানে প্রযোজ্য নয় — এটি বর্তমান স্টকের চিত্র।'});
    const q = host().querySelector('input[type=text]'); if(q && document.activeElement===document.body){ /* ফোকাস ধরে রাখা */ }
  }
  function drawTiles(){
    const f = st.tiles, P = DB.products||[]; let t, name, note='';
    if(f.view==='sum'){ t = INVR.tileSummaryTable(INVR.tileSummary(P, DB.lots, DB.remnants, f.q)); name='টাইলস স্টক (বক্স / লুজ / SFT)'; note='মূল স্টক পিসে। বক্স = পূর্ণ বক্স, লুজ = খোলা বক্সের পিস। রেমন্যান্ট আলাদা স্টক — পূর্ণ টাইলসের সাথে যোগ হয় না।'; }
    else if(f.view==='shade'){ t = INVR.lotGroupTable(INVR.lotGroup(P, DB.lots, 'shade', f.q), 'shade'); name='শেড-ওয়াইজ স্টক'; }
    else if(f.view==='batch'){ t = INVR.lotGroupTable(INVR.lotGroup(P, DB.lots, 'batch', f.q), 'batch'); name='ব্যাচ-ওয়াইজ স্টক'; }
    else { t = INVR.remnantTable(P, DB.remnants); name='রেমন্যান্ট স্টক'; }
    exportSet(name, t);
    host().innerHTML = `<div class="toolbar"><input type="text" data-keep="tiles-q" placeholder="🔍 টাইলস খুঁজুন..." value="${esc(f.q)}" oninput="invRepSet('tiles','q',this.value)">` +
      [['sum','সারসংক্ষেপ'],['shade','শেড-ওয়াইজ'],['batch','ব্যাচ-ওয়াইজ'],['rem','✂️ রেমন্যান্ট']].map(([k,l])=>`<button class="btn ${k===f.view?'btn-gold':'btn-outline'} small-btn" onclick="invRepSub('tiles','${k}')">${l}</button>`).join('') + `</div>` + tableHtml(t, {note, textCols: f.view==='rem'?[1,2,5]:(f.view==='sum'?[]:[1,3])});
  }
})(typeof window!=='undefined' ? window : globalThis);

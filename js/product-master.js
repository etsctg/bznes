/* product-master.js — পণ্য মাস্টারের সম্প্রসারণ (৩.১৯, ধাপ ১)
   বিদ্যমান "পণ্য এডিট" মডালে একটি ভাঁজ-করা অংশ যোগ করে: ক্যাটাগরি/মডেল/ডিজাইন, একাধিক একক-রূপান্তর, টাইলস স্পেসিফিকেশন।
   সবই ঐচ্ছিক — না ভরলে পণ্য আগের মতোই (conv ফিল্ড তৈরি হয় না)। */
(function(){
  const val = id => (document.getElementById(id)||{}).value;
  const num = id => { const v = parseFloat(String(val(id)||'').replace(/,/g,'')); return isFinite(v) ? v : 0; };
  const txt = id => String(val(id)||'').trim();

  window.pmCategoryList = function(){
    const set = {}; (DB.products||[]).forEach(p=>{ if(p.category) set[p.category]=1; });
    ['টাইলস','স্যানিটারি','কমোড','বেসিন','বাথরুম এক্সেসরিজ','ফিটিংস','পাইপ ও এক্সেসরিজ','টাইল অ্যাডহেসিভ','গ্রাউট','সিমেন্ট','অন্যান্য নির্মাণসামগ্রী'].forEach(c=>set[c]=1);
    return Object.keys(set);
  };

  window.pmFormHtml = function(p){
    const c = (p && p.conv) || {}, t = c.tile || {}, u = c.units || [];
    const isTile = c.type==='tile';
    const extra = u.filter(x=>x.name!=='SFT' && !(isTile && x.name==='বক্স'));
    const ex = i => extra[i] || {};
    const v = x => (x==null||x===0)?'':esc(x);
    return `<details id="pm_box" style="margin:10px 0;border:1px solid var(--border,#3a4d49);border-radius:8px;padding:8px 10px;" ${(!p||p.desc||p.category||p.conv)?'open':''}>
      <summary style="cursor:pointer;font-weight:700;">📐 ক্যাটাগরি, একক-রূপান্তর ও টাইলস (ঐচ্ছিক)</summary>
      <div class="form-row" style="margin-top:8px;">
        <div><label>ক্যাটাগরি</label><input id="pm_cat" list="pmCatList" autocomplete="off" value="${p?esc(p.category||''):''}" placeholder="যেমন: টাইলস"><datalist id="pmCatList">${pmCategoryList().map(x=>`<option value="${esc(x)}">`).join('')}</datalist></div>
        <div><label>সাব-ক্যাটাগরি</label><input id="pm_sub" value="${p?esc(p.subcategory||''):''}" placeholder="যেমন: ফ্লোর টাইলস"></div>
      </div>
      <div class="form-row">
        <div><label>মডেল</label><input id="pm_model" value="${p?esc(p.model||''):''}"></div>
        <div><label>ডিজাইন</label><input id="pm_design" value="${p?esc(p.design||''):''}"></div>
      </div>
      <div class="form-row">
        <div><label>স্ট্যাটাস</label><select id="pm_status"><option value="active" ${(!p||p.status!=='inactive')?'selected':''}>সক্রিয়</option><option value="inactive" ${p&&p.status==='inactive'?'selected':''}>নিষ্ক্রিয়</option></select></div>
        <div><label>বিবরণ</label><input id="pm_desc" value="${p?esc(p.desc||''):''}"></div>
      </div>
      <div class="form-row">
        <div><label>পাইকারি দাম / প্রধান একক (ঐচ্ছিক)</label><input id="pm_wh" type="number" step="any" min="0" value="${p&&p.wholesaleSell>0?esc(p.wholesaleSell):''}"></div>
        <div><label>সর্বনিম্ন বিক্রয়মূল্য / প্রধান একক (ঐচ্ছিক)</label><input id="pm_min" type="number" step="any" min="0" value="${p&&p.minSell>0?esc(p.minSell):''}"></div>
      </div>
      <div class="form-row full"><label>পণ্যের ধরন ${hintIc('টাইলস বেছে নিলে মাপ (ইঞ্চি) থেকে SFT নিজে গণনা হবে এবং পিস ↔ বক্স ↔ SFT রূপান্তর কাজ করবে। প্রধান একক অবশ্যই "পিস" হতে হবে।')}</label>
        <select id="pm_type" onchange="pmToggle()"><option value="general">সাধারণ (যেকোনো একক)</option><option value="tile" ${isTile?'selected':''}>টাইলস</option></select></div>
      <div id="pm_general">
        <div style="font-size:12px;color:var(--muted);margin:6px 0 2px;">আরও একক (ঐচ্ছিক) — "১ [একক] = কত [প্রধান একক]"। যেমন প্রধান একক কেজি হলে: ব্যাগ = ২০।</div>
        <div class="form-row"><div><label>একক ১</label><input id="pm_u1n" list="dlUnits" value="${esc(ex(0).name||'')}" placeholder="ব্যাগ"></div><div><label>১ একক = কত প্রধান?</label><input id="pm_u1r" type="number" step="any" min="0" value="${v(ex(0).ratio)}"></div></div>
        <div class="form-row full"><label>একক ১-এর বিক্রয়মূল্য (ঐচ্ছিক — ফাঁকা থাকলে প্রধান এককের দাম থেকে রূপান্তর)</label><input id="pm_u1s" type="number" step="any" min="0" value="${v(ex(0).sell)}"></div>
        <div class="form-row"><div><label>একক ২</label><input id="pm_u2n" list="dlUnits" value="${esc(ex(1).name||'')}" placeholder="কার্টন"></div><div><label>১ একক = কত প্রধান?</label><input id="pm_u2r" type="number" step="any" min="0" value="${v(ex(1).ratio)}"></div></div>
        <div class="form-row full"><label>একক ২-এর বিক্রয়মূল্য (ঐচ্ছিক)</label><input id="pm_u2s" type="number" step="any" min="0" value="${v(ex(1).sell)}"></div>
      </div>
      <div id="pm_tile" style="display:none;">
        <div class="form-row"><div><label>দৈর্ঘ্য (ইঞ্চি)</label><input id="pm_len" type="number" step="any" min="0" value="${v(t.lengthIn)}" oninput="pmCalc()"></div><div><label>প্রস্থ (ইঞ্চি)</label><input id="pm_wid" type="number" step="any" min="0" value="${v(t.widthIn)}" oninput="pmCalc()"></div></div>
        <div class="form-row"><div><label>প্রতি বক্সে পিস</label><input id="pm_ppb" type="number" step="1" min="0" value="${v(t.pcsPerBox)}" oninput="pmCalc()"></div><div><label>বক্সের SFT (কোম্পানির প্যাকেজিং, ঐচ্ছিক)</label><input id="pm_sbm" type="number" step="any" min="0" value="${v(t.sftPerBoxManual)}" oninput="pmCalc()"></div></div>
        <div id="pm_calc" style="font-size:12.5px;margin:4px 0 8px;padding:6px 8px;border-radius:6px;background:rgba(127,127,127,.12);"></div>
        <div class="form-row"><div><label>ফিনিশ</label><input id="pm_fin" value="${esc(t.finish||'')}" placeholder="ম্যাট / গ্লসি"></div><div><label>সিরিজ</label><input id="pm_ser" value="${esc(t.series||'')}"></div></div>
        <div class="form-row"><div><label>বক্সের বিক্রয়মূল্য (ঐচ্ছিক)</label><input id="pm_sellBox" type="number" step="any" min="0" value="${v(((u.find(x=>x.name==='বক্স'))||{}).sell)}"></div><div><label>SFT-এর বিক্রয়মূল্য (ঐচ্ছিক)</label><input id="pm_sellSft" type="number" step="any" min="0" value="${v(t.sellSft)}"></div></div>
        <div style="font-size:11.5px;color:var(--muted);margin:-4px 0 6px;">ফাঁকা রাখলে পিসের দাম থেকে নিজে রূপান্তর হবে (যেমন ১২০/SFT → ৪৮০/পিস → ১৯২০/বক্স)। আলাদা দাম দিলে বিক্রয়ে সেটাই ডিফল্ট হবে।</div>
        <div class="form-row full"><label>পুরুত্ব (মিমি, ঐচ্ছিক)</label><input id="pm_thk" type="number" step="any" min="0" value="${v(t.thicknessMm)}"></div>
        <div style="font-size:11.5px;color:var(--muted);">শেড/ব্যাচ নম্বর প্রতি ক্রয়ে আলাদা লট হিসেবে ধরা হবে (পরবর্তী ধাপে)।</div>
      </div>
    </details>`;
  };
  window.pmToggle = function(){
    const tile = val('pm_type')==='tile';
    const g = document.getElementById('pm_general'), t = document.getElementById('pm_tile');
    if(g) g.style.display = tile ? 'none' : ''; if(t) t.style.display = tile ? '' : 'none';
    if(tile) pmCalc();
  };
  window.pmCalc = function(){
    const el = document.getElementById('pm_calc'); if(!el) return;
    const c = UE.tileCalc({lengthIn:num('pm_len'), widthIn:num('pm_wid'), pcsPerBox:num('pm_ppb'), sftPerBoxManual:num('pm_sbm')});
    let h = `SFT/পিস: <b>${c.sftPerPiece||'—'}</b> • SFT/বক্স: <b>${c.sftPerBox||'—'}</b>`;
    if(c.warning) h += `<div style="color:var(--warn-text,#c77700);margin-top:3px;">⚠️ আপনার দেওয়া বক্স-SFT (${c.warning.manual}) আর গণনা (${c.warning.calc}) মেলে না — পার্থক্য ${c.warning.diff}। কোম্পানির প্যাকেজিং ঠিক থাকলে চালিয়ে যান।</div>`;
    el.innerHTML = h;
  };
  window.pmBind = function(){ pmToggle(); };

  /* সংরক্ষণের সময় ডেটায় যোগ করার ফিল্ড। যাচাই ব্যর্থ হলে false ফেরত দেয়। isEdit=true হলে ফাঁকা ফিল্ড মুছে ফেলা হয়। */
  window.pmCollect = function(data, isEdit){
    const del = () => firebase.firestore.FieldValue.delete();
    const ex = {};
    const put = (k, v) => { if(v!=='' && v!=null) ex[k] = v; else if(isEdit) ex[k] = del(); };
    put('wholesaleSell', num('pm_wh')>0 ? num('pm_wh') : ''); put('minSell', num('pm_min')>0 ? num('pm_min') : '');
    put('category', txt('pm_cat')); put('subcategory', txt('pm_sub')); put('model', txt('pm_model')); put('design', txt('pm_design')); put('desc', txt('pm_desc'));
    const st = val('pm_status')==='inactive' ? 'inactive' : '';
    put('status', st);
    const type = val('pm_type');
    let conv = null;
    if(type==='tile'){
      if(data.unit!=='পিস' && data.unit!=='Piece' && data.unit!=='piece'){ alert('টাইলসের প্রধান একক "পিস" হতে হবে (স্টক পিসে রাখা হয়)।'); document.getElementById('pf_unit').focus(); return false; }
      const tile = {lengthIn:num('pm_len'), widthIn:num('pm_wid'), pcsPerBox:Math.round(num('pm_ppb'))};
      const calc = UE.tileCalc({...tile, sftPerBoxManual:num('pm_sbm')});
      tile.sftPerPiece = calc.sftPerPiece;
      if(num('pm_sbm')>0) tile.sftPerBoxManual = num('pm_sbm');
      ['pm_fin:finish','pm_ser:series'].forEach(s=>{ const [id,k]=s.split(':'); if(txt(id)) tile[k]=txt(id); });
      if(num('pm_thk')>0) tile.thicknessMm = num('pm_thk');
      if(num('pm_sellSft')>0) tile.sellSft = num('pm_sellSft');
      const boxU = {name:'বক্স', ratio:tile.pcsPerBox}; if(num('pm_sellBox')>0) boxU.sell = num('pm_sellBox');
      conv = {v:1, type:'tile', dp:0, units:[boxU], tile};
      const errs = UE.validateConv({unit:data.unit, conv});
      if(errs.length){ alert(errs.join('\n')); return false; }
      ex.altUnit = 'বক্স'; ex.factor = tile.pcsPerBox;          // পুরনো স্ক্রিন (ক্রয়/বিক্রয়) যেন বক্স দেখাতে পারে
      if(calc.warning && !confirm(`বক্সের SFT (${calc.warning.manual}) গণনার (${calc.warning.calc}) সাথে মেলে না। তবুও সংরক্ষণ করবেন?`)) return false;
    } else {
      const units = [];
      [['pm_u1n','pm_u1r','pm_u1s'],['pm_u2n','pm_u2r','pm_u2s']].forEach(([n,r,sl])=>{ if(txt(n) || num(r)>0){ const u = {name:txt(n), ratio:num(r)}; if(num(sl)>0) u.sell = num(sl); units.push(u); } });
      if(data.altUnit && data.factor>0 && !units.some(u=>u.name===data.altUnit)) { /* পুরনো বিকল্প একক আলাদা থাকে, conv-এ নকল করা হয় না */ }
      if(units.length){
        conv = {v:1, type:'general', units};
        const errs = UE.validateConv({unit:data.unit, altUnit:data.altUnit, factor:data.factor, conv});
        if(errs.length){ alert(errs.join('\n')); return false; }
        if(data.altUnit && units.some(u=>u.name===data.altUnit)){ alert(`"${data.altUnit}" বিকল্প একক এবং আরও-এককে দুবার আছে।`); return false; }
      }
    }
    if(conv){ ex.conv = conv; ex.productType = type==='tile'?'tile':'general'; }
    else if(isEdit){ ex.conv = del(); ex.productType = del(); }
    return ex;
  };
})();

const {JSDOM} = require('jsdom'); const fs = require('fs');
const html = ['sale:saleEnt','purchase:purchEnt'].map(x=>{ const [k,pre]=x.split(':'); return `<input id="${pre}Prod"><div id="${pre}Sugg" class="hidden"></div><input id="${pre}Qty"><select id="${pre}Unit" class="hidden"></select><input id="${pre}Extra" class="hidden"><input id="${pre}Price"><input id="${pre}Sub"><div id="${pre}Info"></div><div id="${pre}Msg"></div>`; }).join('')
  + '<input id="purchEntColor"><input id="purchEntShelf"><input id="purchEntSell">';
const dom = new JSDOM('<body>'+html+'</body>', {runScripts:'outside-only'}); const w = dom.window;
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
w.eval(`
 globalThis.esc=s=>String(s==null?'':s); globalThis.money=x=>String(Math.round(x*100)/100); globalThis.r2=x=>Math.round(x*100)/100;
 globalThis.can=()=>true; globalThis.hasAccess=()=>globalThis.__mgr!==false; globalThis.__c=true; globalThis.confirm=()=>globalThis.__c; globalThis.toast=()=>{}; globalThis.hintIc=()=>'';
 globalThis.saleCart=[]; globalThis.purchaseCart=[]; globalThis.editingSaleId=null; globalThis.currentSalesRows=()=>[];
 globalThis.renderSaleLines=()=>{}; globalThis.calcSaleTotal=()=>{}; globalThis.renderPurchaseLines=()=>{}; globalThis.calcPurchaseTotal=()=>{};
 globalThis.DB={products:[
  {id:1,name:'Tile 24x24',unit:'পিস',stock:82,lowStock:5,buyPrice:400,sellPrice:480,altUnit:'বক্স',factor:4,conv:{v:1,type:'tile',dp:0,units:[{name:'বক্স',ratio:4}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4}}},
  {id:2,name:'Fitting',unit:'পিস',stock:100,lowStock:5,buyPrice:100,sellPrice:150,conv:{v:1,type:'general',units:[{name:'বক্স',ratio:10}]}},
  {id:3,name:'Adhesive',unit:'কেজি',stock:200,lowStock:5,buyPrice:30,sellPrice:40,conv:{v:1,type:'general',units:[{name:'ব্যাগ',ratio:20}]}},
  {id:4,name:'Old Cement',unit:'কেজি',stock:500,lowStock:5,buyPrice:10,sellPrice:12,altUnit:'বস্তা',factor:50},
  {id:6,name:'Priced',unit:'পিস',stock:100,lowStock:5,buyPrice:300,sellPrice:480,minSell:450,wholesaleSell:440},
  {id:5,name:'Tile priced',unit:'পিস',stock:82,lowStock:5,buyPrice:400,sellPrice:480,altUnit:'বক্স',factor:4,conv:{v:1,type:'tile',dp:0,units:[{name:'বক্স',ratio:4,sell:1900}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4,sellSft:118}}}
 ]};`);
w.eval(require('fs').readFileSync('js/units-engine.js','utf8'));
w.eval(fs.readFileSync('js/entry-bar.js','utf8'));
const $=id=>w.document.getElementById(id);
function enter(kind, pid, unit, qty, extra, price){
  const pre = kind==='sale'?'saleEnt':'purchEnt';
  w.entryPick(kind, pid);
  if(unit!=null){ $(pre+'Unit').value = unit; w.entryUnitChanged(kind); }
  $(pre+'Qty').value = qty;
  if(extra!=null) $(pre+'Extra').value = extra;
  if(price!=null) $(pre+'Price').value = price;
  w.entryUpdateSub(kind);
  return w.entryAdd(kind);
}
const cart = k => JSON.parse(JSON.stringify(k==='sale'?w.saleCart:w.purchaseCart));
const reset = ()=>{ w.saleCart.length=0; w.purchaseCart.length=0; };

// ১) টাইলস বিক্রয়: ২ বক্স + ১ পিস
let ok = enter('sale',1,'বক্স',2,1);
let c = cart('sale');
eq('টাইলস ২ বক্স+১ পিস: যোগ হয়েছে', ok, true);
eq('লাইন ১: ৮ পিস, ২ বক্স @১৯২০', [c[0].qty, c[0].dispQty, c[0].dispUnit, c[0].dispPrice], [8,2,'বক্স',1920]);
eq('লাইন ২: ১ পিস (ডিফল্ট দর ৪৮০)', [c[1].qty, c[1].dispUnit], [1,undefined]);
eq('মোট ৯ পিস', c.reduce((s,l)=>s+l.qty,0), 9);
eq('মোট টাকা ৪৩২০', w.r2(c.reduce((s,l)=>s+l.qty*(l.price||480),0)), 4320);
// সাবটোটাল প্রদর্শনও ৪৩২০ ছিল কিনা (আগের এন্ট্রির জন্য আলাদা)
reset(); w.entryPick('sale',1); $('saleEntUnit').value='বক্স'; w.entryUnitChanged('sale'); $('saleEntQty').value=2; $('saleEntExtra').value=1; w.entryUpdateSub('sale');
eq('সাবটোটাল ঘরে ৪৩২০', $('saleEntSub').value, '4320');
eq('তথ্য-লাইনে ৯ পিস ও ৩৬ SFT', /9 পিস/.test($('saleEntInfo').textContent) && /36 SFT/.test($('saleEntInfo').textContent), true);
eq('স্টক ভাঙা: ২০ বক্স + ২ পিস ও ৩২৮ SFT', /20 বক্স \+ 2 পিস/.test($('saleEntInfo').textContent) && /328 SFT/.test($('saleEntInfo').textContent), true);
w.entryReset('sale');
// ২) SFT এককে ৩৬ SFT @১২০
reset(); ok = enter('sale',1,'SFT',36,null);
c = cart('sale');
eq('৩৬ SFT = ৯ পিস, @১২০/SFT', [ok, c[0].qty, c[0].dispUnit, c[0].dispPrice], [true,9,'SFT',120]);
// ৩) ভগ্নাংশ-পিস (২ SFT) আটকায় কাটিংয়ের বার্তা দিয়ে
reset(); ok = enter('sale',1,'SFT',2,null);
eq('২ SFT আটকায় (কাটিং পরের ধাপে)', [ok, /কেটে অংশ/.test($('saleEntMsg').textContent), cart('sale').length], [false,true,0]);
// ৪) স্টকের বেশি
reset(); ok = enter('sale',1,'বক্স',21,null);
eq('২১ বক্স (৮৪ পিস > ৮২) আটকায়', [ok, /স্টক অপর্যাপ্ত/.test($('saleEntMsg').textContent)], [false,true]);
reset(); ok = enter('sale',1,'বক্স',20,2);
eq('২০ বক্স + ২ পিস = ৮২ (পুরো স্টক) চলে', ok, true);
reset(); enter('sale',1,'বক্স',20,null); ok = enter('sale',1,'পিস',3,null);
eq('কার্টে আগের ৮০ + নতুন ৩ > ৮২ আটকায়', ok, false);
// ৫) ফিটিংস ক্রয়: ১০ বক্স @১০০০/বক্স + ৩ খুচরা পিস
reset(); ok = enter('purchase',2,'বক্স',10,3);
c = cart('purchase');
eq('ফিটিংস ক্রয়: ১০০ + ৩ পিস, দর ১০০/পিস', [c[0].qty, c[0].price, c[1].qty, c[1].price], [100,100,3,100]);
// ৬) অ্যাডহেসিভ বিক্রয় ২ ব্যাগ + ৫ কেজি
reset(); enter('sale',3,'ব্যাগ',2,5);
c = cart('sale'); eq('অ্যাডহেসিভ ২ ব্যাগ + ৫ কেজি = ৪৫ কেজি', c.reduce((s,l)=>s+l.qty,0), 45);
eq('ব্যাগের ডিফল্ট দর ৮০০ (৪০×২০)', c[0].dispPrice, 800);
// ৭) পুরনো পণ্য (altUnit/factor) আগের মতোই
reset(); w.entryPick('purchase',4); eq('পুরনো পণ্য: ক্রয়ে ডিফল্ট একক বস্তা', $('purchEntUnit').value, 'বস্তা'); w.entryReset('purchase');
reset(); ok = enter('purchase',4,null,3,null,520);
c = cart('purchase'); eq('পুরনো পণ্য: ৩ বস্তা @৫২০ = ১৫০ কেজি @১০.৪', [c[0].qty, c[0].price, c[0].dispQty, c[0].dispUnit], [150,10.4,3,'বস্তা']);
// ৮) আলাদা একক-দাম: বক্স ১৯০০, SFT ১১৮
reset(); w.entryPick('sale',5); $('saleEntUnit').value='বক্স'; w.entryUnitChanged('sale'); eq('বক্সের আলাদা দাম ১৯০০ ডিফল্ট', $('saleEntPrice').value, '1900');
$('saleEntUnit').value='SFT'; w.entryUnitChanged('sale'); eq('SFT-এর আলাদা দাম ১১৮ ডিফল্ট', $('saleEntPrice').value, '118'); w.entryReset('sale');
reset(); ok = enter('sale',5,'বক্স',1,null); c=cart('sale'); eq('আলাদা দামে প্রকৃত দর: ১ বক্স = ৪ পিস @৪৭৫', [c[0].qty, c[0].price, c[0].dispPrice], [4,475,1900]);
// ৯) ক্রয়ে একক বদলালে দাম রূপান্তর
reset(); w.entryPick('purchase',1); eq('ক্রয়: টাইলসে ডিফল্ট একক বক্স', $('purchEntUnit').value, 'বক্স');
$('purchEntPrice').value = 1600; $('purchEntUnit').value='main'; w.entryUnitChanged('purchase'); eq('বক্স ১৬০০ → পিস ৪০০', $('purchEntPrice').value, '400');
$('purchEntUnit').value='SFT'; w.entryUnitChanged('purchase'); eq('পিস ৪০০ → SFT ১০০', $('purchEntPrice').value, '100'); w.entryReset('purchase');
// ১০) এডিট-লাইন একক ফিরিয়ে আনে
reset(); enter('sale',1,'বক্স',2,null); w.entryEditLine('sale',0);
eq('এডিট: একক বক্স, পরিমাণ ২, দর ১৯২০', [$('saleEntUnit').value, $('saleEntQty').value, $('saleEntPrice').value], ['বক্স','2','1920']);

// ১১) সর্বনিম্ন মূল্য ও পাইকারি
reset(); w.entryPick('sale',6); $('saleEntQty').value=1; $('saleEntPrice').value=470; ok=w.entryAdd('sale');
eq('সর্বনিম্ন ৪৫০-এর উপরে ৪৭০ চলে', ok, true);
reset(); w.eval('globalThis.__c=false'); ok = enter('sale',6,null,1,null,400);
eq('৪০০ < ৪৫০: ম্যানেজার confirm-এ "না" → যোগ হয়নি', [ok, cart('sale').length], [false,0]);
w.eval('globalThis.__c=true'); ok = enter('sale',6,null,1,null,400); 
eq('"হ্যাঁ" বললে যোগ হয়', [ok, cart('sale').length], [true,1]);
reset(); w.eval('globalThis.__mgr=false'); ok = enter('sale',6,null,1,null,400);
eq('সাধারণ ইউজারের ক্ষেত্রে সর্বনিম্নের নিচে আটকায় (ম্যানেজারের অনুমতি লাগবে)', [ok, /ম্যানেজারের অনুমতি/.test($('saleEntMsg').textContent)], [false,true]); w.eval('globalThis.__mgr=true');
reset(); w.entryPick('sale',6); eq('তথ্যে পাইকারি দাম ৪৪০ দেখায়', /পাইকারি: <b>440/.test($('saleEntInfo').innerHTML), true);
w.entryUseWholesale('sale'); eq('"ব্যবহার করুন" দাম ৪৪০ বসায়', $('saleEntPrice').value, '440'); w.entryReset('sale');
console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);

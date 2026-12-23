const {JSDOM} = require('jsdom'); const fs = require('fs');
const html = ['saleEnt','purchEnt'].map(pre=>`<input id="${pre}Prod"><div id="${pre}Sugg" class="hidden"></div><input id="${pre}Qty"><select id="${pre}Unit" class="hidden"></select><input id="${pre}Extra" class="hidden"><input id="${pre}Price"><input id="${pre}Sub"><div id="${pre}Info"></div><div id="${pre}Msg"></div>`).join('')
 + '<input id="purchEntColor"><input id="purchEntShelf"><input id="purchEntSell"><input id="purchEntShade" class="hidden"><input id="purchEntBatch" class="hidden"><datalist id="dlShades"></datalist><datalist id="dlBatches"></datalist>'
 + '<div id="saleEntLotWrap" class="hidden"><select id="saleEntLot"></select></div><div id="saleEntCut" class="hidden"><div id="saleEntCutTxt"></div><input id="saleEntCutWaste"><input id="saleEntCutLoc"><input id="saleEntCutSize"></div>';
const dom = new JSDOM('<body>'+html+'</body>', {runScripts:'outside-only'}); const w = dom.window;
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
w.eval(`
 globalThis.esc=s=>String(s==null?'':s); globalThis.money=x=>String(Math.round(x*100)/100); globalThis.r2=x=>Math.round(x*100)/100;
 globalThis.can=()=>true; globalThis.hasAccess=()=>true; globalThis.toast=()=>{}; globalThis.hintIc=()=>'';
 globalThis.__confirmAns=true; globalThis.__confirmCalls=0; globalThis.confirm=()=>{ __confirmCalls++; return __confirmAns; };
 globalThis.saleCart=[]; globalThis.purchaseCart=[]; globalThis.editingSaleId=null; globalThis.currentSalesRows=()=>[];
 globalThis.renderSaleLines=()=>{}; globalThis.calcSaleTotal=()=>{}; globalThis.renderPurchaseLines=()=>{}; globalThis.calcPurchaseTotal=()=>{};
 const tile={id:1,name:'Tile 24x24',unit:'পিস',stock:60,lowStock:5,buyPrice:420,sellPrice:480,altUnit:'বক্স',factor:4,conv:{v:1,type:'tile',dp:0,units:[{name:'বক্স',ratio:4}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4}}};
 globalThis.DB={settings:{},products:[tile,{id:2,name:'Basin',unit:'পিস',stock:10,lowStock:1,buyPrice:100,sellPrice:150}],
  lots:[{id:'L:1:01:a',productId:'1',shade:'01',batch:'A',qty:40,value:16000,receivedAt:'2026-01-01'},{id:'L:1:02:b',productId:'1',shade:'02',batch:'B',qty:20,value:9000,receivedAt:'2026-02-01'}],
  remnants:[{id:'R-X',productId:1,shade:'01',batch:'A',sft:2,remainingSft:2,costPerSft:100,status:'available',location:'র‍্যাক ৩'}], cuttings:[]};`);
w.eval(fs.readFileSync('js/units-engine.js','utf8')); w.eval(fs.readFileSync('js/tiles.js','utf8')); w.eval(fs.readFileSync('js/entry-bar.js','utf8'));
const $=id=>w.document.getElementById(id);
const cart=k=>JSON.parse(JSON.stringify(k==='sale'?w.saleCart:w.purchaseCart)); const reset=()=>{ w.saleCart.length=0; w.purchaseCart.length=0; };
function enter(kind,pid,{unit,qty,extra,lot,price,waste,loc}={}){
  const pre = kind==='sale'?'saleEnt':'purchEnt'; w.entryPick(kind,pid);
  if(lot){ $('saleEntLot').value = lot; w.entryLotChanged('sale'); }
  if(unit){ $(pre+'Unit').value = unit; w.entryUnitChanged(kind); }
  if(qty!=null) $(pre+'Qty').value = qty; if(extra!=null) $(pre+'Extra').value = extra; if(price!=null) $(pre+'Price').value = price;
  if(waste!=null) $('saleEntCutWaste').value = waste; if(loc!=null) $('saleEntCutLoc').value = loc;
  w.entryUpdateSub(kind); return w.entryAdd(kind);
}
// ১) ডিফল্ট লট = পুরনো (A); ২ বক্স + ১ পিস
w.entryPick('sale',1);
eq('লট-বাছাই দেখা যায়, ডিফল্ট A (FIFO)', [!$('saleEntLotWrap').classList.contains('hidden'), $('saleEntLot').value], [true,'lot:L:1:01:a']);
eq('অপশনে লট A, B, রেমন্যান্ট', Array.from($('saleEntLot').options).map(o=>o.value), ['lot:L:1:01:a','lot:L:1:02:b','rem:R-X']);
w.entryReset('sale');
let ok = enter('sale',1,{unit:'বক্স',qty:2,extra:1}); let c=cart('sale');
eq('২ বক্স+১ পিস লট A, কস্ট ৪০০', [ok, c.map(l=>[l.qty,l.lotId,l.shade,l.buyPrice])], [true,[[8,'L:1:01:a','01',400],[1,'L:1:01:a','01',400]]]);
// ২) ভিন্ন শেড সতর্কতা — অস্বীকার করলে যোগ হয় না
w.__confirmAns=false; w.__confirmCalls=0; ok = enter('sale',1,{lot:'lot:L:1:02:b',qty:1});
eq('ভিন্ন শেডে confirm এসেছে, "না" বললে যোগ হয়নি', [w.__confirmCalls, ok, cart('sale').length], [1,false,2]);
w.__confirmAns=true; ok = enter('sale',1,{lot:'lot:L:1:02:b',qty:1});
eq('"হ্যাঁ" বললে শেড ০২ লাইন যোগ, কস্ট ৪৫০', [ok, cart('sale').pop().buyPrice, cart('sale').pop().shade], [true,450,'02']);
// ৩) লটের বেশি: লট B-তে বাকি ১৯ পিস, ৫ বক্স (২০) চাইলে আটকায়
ok = enter('sale',1,{lot:'lot:L:1:02:b',unit:'বক্স',qty:5});
eq('লট B-র বেশি আটকায়, অন্য লট দেখায়', [ok, /আর 19 পিস/.test($('saleEntMsg').textContent), /শেড 01/.test($('saleEntMsg').textContent)], [false,true,true]);
// ৪) ২ SFT কেটে
reset(); ok = enter('sale',1,{unit:'SFT',qty:2});
c = cart('sale');
eq('T3: ২ SFT → একটিই কাটা লাইন (qty ০.৫, ১ পিস ব্যবহৃত)', [ok, c.length, c[0].qty, c[0].cut.pieces, c[0].cut.soldSft, c[0].cut.remnantSft, c[0].cut.wasteSft, c[0].dispQty, c[0].dispUnit, c[0].dispPrice], [true,1,0.5,1,2,2,0,2,'SFT',120]);
eq('কাটা লাইনে লট A ও কস্ট ৪০০', [c[0].lotId, c[0].buyPrice], ['L:1:01:a',400]);
// প্যানেল দেখা যায় ও অপচয় সহ
reset(); w.entryPick('sale',1); $('saleEntUnit').value='SFT'; w.entryUnitChanged('sale'); $('saleEntQty').value=1.5; $('saleEntCutWaste').value=0.2; w.entryUpdateSub('sale');
eq('কাট-প্যানেল দৃশ্যমান: রেমন্যান্ট ২.৩, অপচয় ০.২', [!$('saleEntCut').classList.contains('hidden'), /2\.3 SFT রেমন্যান্ট/.test($('saleEntCutTxt').textContent), /0\.2 SFT/.test($('saleEntCutTxt').textContent)], [true,true,true]);
w.entryAdd('sale'); c=cart('sale');
eq('অপচয় ০.২ সহ কাটা লাইন', [c[0].cut.remnantSft, c[0].cut.wasteSft], [2.3,0.2]);
// ৫) ৬ SFT = ১ পূর্ণ পিস + কাটা ২
reset(); ok = enter('sale',1,{unit:'SFT',qty:6}); c=cart('sale');
eq('৬ SFT: পূর্ণ ১ পিস লাইন + কাটা লাইন', [c.length, c[0].qty, !!c[0].cut, c[1].qty, c[1].cut.soldSft], [2,1,false,0.5,2]);
// ৬) ৩.৫ SFT → অবশিষ্ট ০.৫ < ১ → রেমন্যান্ট নেই
reset(); enter('sale',1,{unit:'SFT',qty:3.5}); c=cart('sale'); eq('৩.৫ SFT: রেমন্যান্ট ০, অপচয় ০.৫', [c[0].cut.remnantSft, c[0].cut.wasteSft], [0,0.5]);
// ৭) অপচয় অবশিষ্টের বেশি আটকায়
reset(); ok = enter('sale',1,{unit:'SFT',qty:3,waste:5}); eq('অতিরিক্ত অপচয় আটকায়', [ok, cart('sale').length], [false,0]);
// ৮) রেমন্যান্ট বিক্রি
reset(); w.entryPick('sale',1); $('saleEntLot').value='rem:R-X'; w.entryLotChanged('sale');
eq('রেমন্যান্ট বাছলে একক SFT, পরিমাণ ২ (অবশিষ্ট)', [$('saleEntUnit').value, $('saleEntQty').value], ['SFT','2']);
$('saleEntQty').value = 1.5; w.entryUpdateSub('sale'); ok = w.entryAdd('sale'); c=cart('sale');
eq('রেমন্যান্ট ১.৫ SFT: remnantId, qty ০.৩৭৫, কস্ট ১০০/SFT×৪', [ok, c[0].remnantId, c[0].qty, c[0].buyPrice, c[0].dispQty, c[0].dispPrice], [true,'R-X',0.375,400,1.5,120]);
w.entryPick('sale',1); $('saleEntLot').value='rem:R-X'; $('saleEntUnit').value='SFT'; w.entryUnitChanged('sale'); $('saleEntQty').value=1; ok = w.entryAdd('sale');
eq('কার্টে ১.৫ আছে, আরও ১ চাইলে (অবশিষ্ট ০.৫) আটকায়', [ok, /0\.5 SFT/.test($('saleEntMsg').textContent)], [false,true]);
// ৯) নন-টাইলসে লট বাছাই নেই
reset(); w.entryPick('sale',2); eq('বেসিনে লট-বাছাই লুকানো', $('saleEntLotWrap').classList.contains('hidden'), true); w.entryReset('sale');
// ১০) ক্রয়: শেড/ব্যাচ ইনপুট
reset(); w.entryPick('purchase',1); eq('ক্রয়ে টাইলসে শেড/ব্যাচ দেখা যায়', [!$('purchEntShade').classList.contains('hidden'), !$('purchEntBatch').classList.contains('hidden'), $('dlShades').innerHTML.includes('01')], [true,true,true]); w.entryReset('purchase');
$('purchEntShade').value=''; 
reset(); w.entryPick('purchase',1); $('purchEntShade').value='03'; $('purchEntBatch').value='C'; $('purchEntQty').value=10; $('purchEntPrice').value=1600; w.entryUpdateSub('purchase'); w.entryAdd('purchase');
w.entryPick('purchase',1); $('purchEntShade').value='03'; $('purchEntBatch').value='C'; $('purchEntQty').value=5; $('purchEntPrice').value=1600; w.entryAdd('purchase');
w.entryPick('purchase',1); $('purchEntShade').value='04'; $('purchEntBatch').value='C'; $('purchEntQty').value=2; $('purchEntPrice').value=1600; w.entryAdd('purchase'); c=cart('purchase');
eq('ক্রয়: একই শেড/ব্যাচ মার্জ (১৫ বক্স=৬০ পিস), ভিন্ন শেড আলাদা', c.map(l=>[l.qty,l.shade,l.batch,l.price]), [[60,'03','C',400],[8,'04','C',400]]);
// ১১) ক্রয়ে ভগ্নাংশ-পিস আটকায় (কাটিং শুধু বিক্রয়ে)
reset(); w.entryPick('purchase',1); $('purchEntUnit').value='SFT'; w.entryUnitChanged('purchase'); $('purchEntQty').value=2; $('purchEntPrice').value=100; ok = w.entryAdd('purchase');
eq('ক্রয়ে ২ SFT (ভগ্নাংশ-পিস) আটকায়', ok, false);
console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);

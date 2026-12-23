globalThis.window = globalThis; globalThis.UE = require('../js/units-engine.js'); globalThis.money = x=>String(Math.round(x*100)/100);
const R = require('../js/inv-reports.js');
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
const tile = {id:1,name:'Tile 24x24',category:'টাইলস',brand:'RAK',unit:'পিস',stock:43,lowStock:5,buyPrice:420,conv:{type:'tile',units:[{name:'বক্স',ratio:4}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4}}};
const tile2 = {id:2,name:'Tile 12x12',category:'টাইলস',brand:'Akij',unit:'পিস',stock:0,lowStock:5,buyPrice:100,conv:{type:'tile',units:[{name:'বক্স',ratio:10}],tile:{lengthIn:12,widthIn:12,pcsPerBox:10,sftPerPiece:1}}};
const com = {id:3,name:'Commode',category:'কমোড',brand:'RAK',unit:'পিস',stock:3,lowStock:5,buyPrice:5000};
const adh = {id:4,name:'Adhesive',category:'অ্যাডহেসিভ',brand:'Sika',unit:'কেজি',stock:155,lowStock:20,buyPrice:30,conv:{type:'general',units:[{name:'ব্যাগ',ratio:20}]}};
const P = [tile,tile2,com,adh];
const lots = [{id:'L1',productId:'1',shade:'01',batch:'A',qty:30,value:12000},{id:'L2',productId:'1',shade:'02',batch:'B',qty:10,value:4500}];
const rem = [{productId:1,shade:'01',batch:'A',remainingSft:2,sft:2,costPerSft:100,status:'available',location:'র‍্যাক ৩'},{productId:1,remainingSft:1,status:'void'}];

// স্টক ও মূল্যায়ন
let rows = R.stockRows(P, lots, {});
let t = R.stockTable(rows, '');
eq('স্টক-মূল্য: টাইলস১ লট (১২০০০+৪৫০০) + লট-ছাড়া ৩ পিস×৪২০ = ১৭৭৬০', rows.find(r=>r.id===1).value, 17760);
eq('কমোড ৩×৫০০০ = ১৫০০০, অ্যাডহেসিভ ১৫৫×৩০ = ৪৬৫০', [rows.find(r=>r.id===3).value, rows.find(r=>r.id===4).value], [15000,4650]);
eq('সর্বমোট স্টক-মূল্য', t.total, 17760+0+15000+4650);
eq('টাইলস টেক্সটে বক্স+লুজ ও SFT (43 = 10 বক্স + 3, 172 SFT)', /10 বক্স \+ 3 পিস/.test(rows.find(r=>r.id===1).text) && /172 SFT/.test(rows.find(r=>r.id===1).text), true);
eq('অ্যাডহেসিভ ১৫৫ কেজি = ৭ ব্যাগ + ১৫ কেজি', /7 ব্যাগ \+ 15 কেজি/.test(rows.find(r=>r.id===4).text), true);
eq('ফিল্টার: কম স্টক (কমোড ৩≤৫)', R.stockRows(P, lots, {status:'low'}).map(r=>r.name), ['Commode']);
eq('ফিল্টার: স্টক শেষ', R.stockRows(P, lots, {status:'out'}).map(r=>r.name), ['Tile 12x12']);
eq('ফিল্টার: ক্যাটাগরি কমোড', R.stockRows(P, lots, {category:'কমোড'}).length, 1);
eq('ফিল্টার: ব্র্যান্ড RAK', R.stockRows(P, lots, {brand:'RAK'}).length, 2);
eq('ফিল্টার: সার্চ', R.stockRows(P, lots, {q:'adhes'}).length, 1);
const g = R.stockTable(R.stockRows(P, lots, {groupBy:'category'}), 'category');
eq('ক্যাটাগরি গুচ্ছে সাবটোটাল সারি', g.raw.filter(r=>String(r[0]).startsWith('মোট — ')).length, 3);

// টাইলস
const ts = R.tileSummary(P, lots, rem, '');
eq('টাইলস১: ৪৩ পিস = ১০ বক্স + ৩, ১৭২ SFT, রেমন্যান্ট ২ (void বাদ), লট ২', (r=>[r.pieces,r.boxes,r.loose,r.sft,r.remnantSft,r.lots])(ts[0]), [43,10,3,172,2,2]);
eq('টাইলস সারসংক্ষেপে শুধু টাইলস পণ্য', ts.length, 2);
const sh = R.lotGroup(P, lots, 'shade', '');
eq('শেড-ওয়াইজ: 01=30 পিস, 02=10 পিস', sh.map(r=>[r.label,r.pieces]), [['01',30],['02',10]]);
const sht = R.lotGroupTable(sh,'shade');
eq('শেড-ওয়াইজ SFT: ১২০ ও ৪০, মূল্য ১২০০০/৪৫০০', [sht.raw[0][4], sht.raw[1][4], sht.raw[0][5], sht.raw[1][5]], [120,40,12000,4500]);
eq('ব্যাচ-ওয়াইজ আছে', R.lotGroup(P, lots,'batch','').map(r=>r.label), ['A','B']);
eq('রেমন্যান্ট রিপোর্ট: শুধু available, মূল্য ২০০', (t=>[t.raw.length, t.raw[0][3], t.raw[t.raw.length-1][6]])(R.remnantTable(P, rem)), [2,2,200]);

// কাটিং ও ড্যামেজ
const cuts = [{date:'2026-12-01',productId:1,shade:'01',batch:'A',pieces:1,soldSft:2,remnantSft:2,wasteSft:0,wasteCost:0,status:'active'},{date:'2026-12-02',productId:1,shade:'01',batch:'A',pieces:1,soldSft:3.5,remnantSft:0,wasteSft:0.5,wasteCost:52.5,status:'active'},{date:'2026-12-03',productId:1,pieces:1,soldSft:1,remnantSft:3,wasteSft:0,wasteCost:0,status:'void'}];
const ct = R.cuttingTable(P, cuts);
eq('কাটিং রিপোর্ট: void বাদ, মোট কাটা ২ পিস, অপচয় ০.৫ SFT/৫২.৫', [ct.raw.length, ct.raw[2][4], ct.raw[2][7], ct.wasteCost], [3,2,0.5,52.5]);
const dms = [{date:'2026-12-04',type:'ভাঙা',productId:1,shade:'01',batch:'A',baseQty:2,unit:'পিস',sft:8,loss:800,reason:'ভেঙেছে',person:'রহিম',status:'active'},{date:'2026-12-05',type:'নষ্ট',productId:4,baseQty:25,unit:'কেজি',sft:null,loss:750,reason:'ভিজে',status:'active'}];
const dt = R.damageTable(P, dms);
eq('ড্যামেজ রিপোর্ট: টাইলসে পিস ও SFT, মোট ক্ষতি ১৫৫০', [dt.raw[0][4], dt.raw[0][5], dt.loss], ['2 পিস', 8, 1550]);
// অ্যাডজাস্টমেন্ট
const at = R.adjustTable(P, [{date:'2026-12-06',kind:'count',productId:1,direction:'out',baseQty:2,unit:'পিস',value:840,reason:'গণনা',by:'U'},{date:'2026-12-06',kind:'assign',productId:1,shade:'02',batch:'B',lotOnly:true,baseQty:12,unit:'পিস',value:5040,reason:'x',by:'U'}]);
eq('অ্যাডজাস্টমেন্ট লগ: দিক −/বরাদ্দ', [at.raw[0][4], at.raw[1][4]], ['−','বরাদ্দ']);

// মুভমেন্ট
const led = [
 {productId:'1',type:'purchase',stockIn:82,stockOut:0,date:'2026-12-01',refId:'P1',runningBalance:82,createdAt:'1'},
 {productId:'1',type:'sale',stockIn:0,stockOut:9,date:'2026-12-02',refId:'S1',runningBalance:73,createdAt:'2'},
 {productId:'1',type:'damage',stockIn:0,stockOut:2,date:'2026-12-03',refId:'D1',runningBalance:71,createdAt:'3'},
 {productId:'1',type:'remnant_creation',stockIn:0.5,stockOut:0,date:'2026-12-03',refId:'S2',affectsStock:false,createdAt:'4'},
 {productId:'3',type:'purchase',stockIn:10,stockOut:0,date:'2026-12-01',refId:'P2',runningBalance:10,createdAt:'1'}];
const ms = R.moveSummary(P, led, '');
const tr = ms.raw.find(r=>r[0]==='Tile 24x24');
eq('মুভমেন্ট সারসংক্ষেপ: ইন ৮২, আউট ১১, নেট ৭১ (রেমন্যান্ট noStock বাদ)', [tr[2],tr[3],tr[4]], [82,11,71]);
eq('শুধু একটি পণ্য ফিল্টার', R.moveSummary(P, led, '3').raw.length, 1);
const md = R.moveDetail(P, led, '1');
eq('বিস্তারিত: ৪ এন্ট্রি, noStock চিহ্ন *', [md.raw.length, /\*/.test(md.raw[3][1])], [4,true]);

// ক্যাটাগরি ও লাভ (Damage/Waste Loss আলাদা)
const agg = sales => [{id:1,rev:4320,cogs:3600},{id:3,rev:6000,cogs:5000}];
const cp = R.categoryProfit(P, [], agg, 1550, 52.5);
eq('ক্যাটাগরি: টাইলস লাভ ৭২০, কমোড ১০০০; মোট ১৭২০', [cp.raw[0][4], cp.raw[1][4], cp.totals.profit], [1000,720,1720]);
eq('Damage Loss ও Waste Loss আলাদা লাইনে ঋণাত্মক, লাভ অপরিবর্তিত', [cp.raw[cp.raw.length-3][4], cp.raw[cp.raw.length-2][4], cp.raw[cp.raw.length-4][4]], [-1550,-52.5,1720]);
eq('ক্ষতি-পরবর্তী (শুধু তথ্য) = ১৭২০−১৫৫০−৫২.৫', cp.raw[cp.raw.length-1][4], 117.5);
// টাইলস বিক্রয় এককভিত্তিক
const sales = [{items:[{productId:1,qty:8,price:480,dispQty:2,dispUnit:'বক্স'},{productId:1,qty:1,price:480},{productId:1,qty:9,price:480,dispQty:36,dispUnit:'SFT'},{productId:1,qty:0.375,price:480,dispQty:1.5,dispUnit:'SFT',remnantId:'R'}]}];
const tsu = R.tileSalesByUnit(P, sales);
eq('টাইলস বিক্রয়: বক্স ২ (৮ পিস, ৩২ SFT), পিস ১, SFT ৩৭.৫', tsu.raw.slice(0,3).map(r=>[r[1],r[2],r[3],r[4]]).sort(), [['বক্স',2,8,32],['পিস',1,1,4],['SFT',37.5,9.375,37.5]].sort());
eq('এর মধ্যে রেমন্যান্ট SFT ১.৫', tsu.raw[tsu.raw.length-1][6], 1.5);
console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);

const UE = require('../js/units-engine.js');
let pass=0, fail=0;
function eq(name, got, exp){ const ok = JSON.stringify(got)===JSON.stringify(exp); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+name+(ok?'':`\n   got ${JSON.stringify(got)}\n   exp ${JSON.stringify(exp)}`)); }

const tile = {unit:'পিস', stock:0, conv:{type:'tile', units:[{name:'বক্স', ratio:4}], tile:{lengthIn:24,widthIn:24,pcsPerBox:4}}};
tile.conv.tile.sftPerPiece = UE.tileCalc(tile.conv.tile).sftPerPiece;

// Test 1: Tiles purchase 20 Box + 2 Piece
const pur = UE.partsToBase(tile, [{unit:'বক্স',qty:20},{unit:'পিস',qty:2}]);
eq('T1 পিস = 82', pur, 82);
eq('T1 SFT/পিস = 4', tile.conv.tile.sftPerPiece, 4);
eq('T1 মোট SFT = 328', UE.convert(tile, pur, 'পিস', 'SFT', 4), 328);
eq('T1 ক্রয়মূল্য 120/SFT = 39360', UE.lineTotal([{qty:328, price:120}]), 39360);

// Test 2: Sales 2 Box + 1 Piece
const sold = UE.partsToBase(tile, [{unit:'বক্স',qty:2},{unit:'পিস',qty:1}]);
eq('T2 বিক্রি = 9 পিস', sold, 9);
const rem = UE.sub(82, sold, 0);
eq('T2 বাকি = 73', rem, 73);
eq('T2 ভাঙা (বক্স+লুজ)', UE.breakdown(tile, rem, ['বক্স']), [{unit:'বক্স',qty:18},{unit:'পিস',qty:1}]);
eq('T2 বাকি SFT = 292', UE.convert(tile, rem, 'পিস','SFT',4), 292);
eq('বিক্রি SFT = 36', UE.convert(tile, sold, 'পিস','SFT',4), 36);
eq('বিক্রয় 36 SFT × 120 = 4320', UE.lineTotal([{qty:36, price:120}]), 4320);

// স্টক উদাহরণ 43 পিস
eq('43 পিস → 10 বক্স + 3', UE.breakdown(tile, 43, ['বক্স']), [{unit:'বক্স',qty:10},{unit:'পিস',qty:3}]);
eq('43 পিস = 172 SFT', UE.convert(tile, 43, 'পিস','SFT',4), 172);

// মূল্য রূপান্তর
eq('120/SFT → 480/পিস', UE.priceFor(tile, 120, 'SFT','পিস'), 480);
eq('120/SFT → 1920/বক্স', UE.priceFor(tile, 120, 'SFT','বক্স'), 1920);
eq('1920/বক্স → 120/SFT', UE.priceFor(tile, 1920, 'বক্স','SFT'), 120);

// SFT ↔ পিস লিঙ্কড
eq('tileLinked 2 SFT', (({pieces,sft,partialSft,wholePieces})=>({pieces,sft,partialSft,wholePieces}))(UE.tileLinked(tile,{sft:2})), {pieces:0.5,sft:2,partialSft:2,wholePieces:0});
eq('tileLinked 9 piece', UE.tileLinked(tile,{pieces:9}).fullBoxes, 2);
eq('tileLinked box+loose', UE.tileLinked(tile,{boxes:2, loose:1}).sft, 36);
eq('tileLinked 10 SFT = 2 পিস + 2 SFT কাটা', (({wholePieces,partialSft})=>({wholePieces,partialSft}))(UE.tileLinked(tile,{sft:10})), {wholePieces:2,partialSft:2});

// 12x18 ও অ-টার্মিনেটিং মাপ
eq('12×18 = 1.5 SFT', UE.sftPerPiece(12,18), 1.5);
const odd = {unit:'পিস', conv:{type:'tile', units:[{name:'বক্স',ratio:6}], tile:{lengthIn:11.81, widthIn:23.62, pcsPerBox:6}}};
odd.conv.tile.sftPerPiece = UE.tileCalc(odd.conv.tile).sftPerPiece;
eq('11.81×23.62 SFT/পিস (৪ দশমিক)', odd.conv.tile.sftPerPiece, 1.9372);
eq('odd: 6 পিস → SFT', UE.convert(odd, 6, 'পিস','SFT',4), 11.6232);
eq('odd: ১০০ SFT → পিস (≈৫১.৬২)', UE.convert(odd, 100, 'SFT','পিস',2), 51.62);
// ম্যানুয়াল SFT সতর্কতা
const warnT = UE.tileCalc({lengthIn:24,widthIn:24,pcsPerBox:4,sftPerBoxManual:15.5});
eq('ম্যানুয়াল ≠ গণনা সতর্কতা', warnT.warning && warnT.warning.diff, -0.5);
eq('ম্যানুয়াল না থাকলে সতর্কতা নেই', UE.tileCalc({lengthIn:24,widthIn:24,pcsPerBox:4}).warning, null);

// Test 4: ফিটিংস
const fit = {unit:'পিস', conv:{units:[{name:'বক্স', ratio:10}]}};
const fb = UE.partsToBase(fit,[{unit:'বক্স',qty:10}]);
eq('T4 ক্রয় 10 বক্স = 100', fb, 100);
eq('T4 বিক্রি 2 বক্স + 3 পিস = 23', UE.partsToBase(fit,[{unit:'বক্স',qty:2},{unit:'পিস',qty:3}]), 23);
eq('T4 বাকি = 77', UE.sub(fb, 23), 77);

// Test 5: অ্যাডহেসিভ
const adh = {unit:'কেজি', conv:{units:[{name:'ব্যাগ', ratio:20}]}};
eq('T5 ক্রয় 10 ব্যাগ = 200', UE.partsToBase(adh,[{unit:'ব্যাগ',qty:10}]), 200);
eq('T5 বিক্রি 2 ব্যাগ + 5 কেজি = 45', UE.partsToBase(adh,[{unit:'ব্যাগ',qty:2},{unit:'কেজি',qty:5}]), 45);
eq('T5 বাকি = 155', UE.sub(200, 45), 155);
eq('10 ব্যাগ + 5 কেজি = 205', UE.partsToBase(adh,[{unit:'ব্যাগ',qty:10},{unit:'কেজি',qty:5}]), 205);

// পাইপ (মিটার/বান্ডিল) ও ফ্লোটিং-পয়েন্ট
const pipe = {unit:'মিটার', conv:{units:[{name:'বান্ডিল', ratio:10}]}};
eq('0.1+0.2 নিরাপদ', UE.add(0.1,0.2), 0.3);
eq('1.1×3 নিরাপদ', UE.mul(1.1,3,2), 3.3);
eq('পাইপ 3 বান্ডিল + 2.5 মিটার', UE.partsToBase(pipe,[{unit:'বান্ডিল',qty:3},{unit:'মিটার',qty:2.5}]), 32.5);
eq('ছোট পরিমাণ 0.001', UE.convert(pipe, 0.001, 'বান্ডিল','মিটার',3), 0.01);

// পুরনো পণ্য (altUnit/factor) অপরিবর্তিত কাজ করে
const legacy = {unit:'কেজি', altUnit:'বস্তা', factor:50};
eq('লেগেসি: 2 বস্তা = 100 কেজি', UE.toBase(legacy, 2, 'বস্তা'), 100);
eq('লেগেসি: 100 কেজি = 2 বস্তা', UE.fromBase(legacy, 100, 'বস্তা'), 2);

// যাচাই
eq('অবৈধ রেশিও ধরা', UE.validateConv({unit:'পিস', conv:{units:[{name:'বক্স', ratio:0}]}}).length, 1);
eq('ডুপ্লিকেট একক ধরা', UE.validateConv({unit:'পিস', conv:{units:[{name:'পিস', ratio:2}]}}).length, 1);
eq('অজানা একক এরর', (()=>{ try{ UE.toBase(fit, 1, 'ড্রাম'); }catch(e){ return 'error'; } })(), 'error');
// মিশ্র দাম: আলাদা দাম হলে প্রকৃত দাম
eq('বক্স আলাদা দামে: 2×1900 + 1 পিস×480', UE.lineTotal([{qty:2,price:1900},{qty:1,price:480}]), 4280);
eq('stockDp টাইলস=0', UE.stockDp(tile), 0);
eq('stockDp কেজি=3', UE.stockDp(adh), 3);
console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);

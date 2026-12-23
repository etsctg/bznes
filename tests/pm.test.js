const {JSDOM} = require('jsdom'); const fs = require('fs');
const dom = new JSDOM('<body><input id="pf_unit" value="পিস"><div id="host"></div></body>', {runScripts:'outside-only'});
const w = dom.window; let pass=0, fail=0;
function eq(n,g,e){ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n got ${JSON.stringify(g)}\n exp ${JSON.stringify(e)}`)); }
w.eval(`globalThis.DB={products:[{category:'টাইলস'}]}; globalThis.esc=s=>String(s); globalThis.hintIc=()=>'';
 globalThis.firebase={firestore:{FieldValue:{delete:()=>'__DEL__'}}}; globalThis.alert=m=>{globalThis.__alert=m}; globalThis.confirm=()=>true;`);
w.eval(fs.readFileSync('js/units-engine.js','utf8')); w.eval(fs.readFileSync('js/product-master.js','utf8'));
const set=(id,v)=>{ w.document.getElementById(id).value=v; };
w.document.getElementById('host').innerHTML = w.pmFormHtml(null); w.pmBind();
// টাইলস নতুন
set('pm_type','tile'); w.pmToggle(); set('pm_cat','টাইলস'); set('pm_len','24'); set('pm_wid','24'); set('pm_ppb','4'); w.pmCalc();
eq('গণনা প্রদর্শন', w.document.getElementById('pm_calc').textContent.replace(/\s+/g,' ').trim(), 'SFT/পিস: 4 • SFT/বক্স: 16');
let ex = w.pmCollect({unit:'পিস'}, false);
eq('টাইলস conv', [ex.conv.type, ex.conv.tile.sftPerPiece, ex.conv.units[0].ratio, ex.altUnit, ex.factor, ex.category, ex.productType], ['tile',4,4,'বক্স',4,'টাইলস','tile']);
eq('নতুন পণ্যে ফাঁকা ফিল্ড (sub/model) বাদ', 'subcategory' in ex, false);
// বেস একক পিস না হলে ব্লক
w.document.getElementById('pf_unit').value='কেজি';
eq('বেস≠পিস ব্লক', w.pmCollect({unit:'কেজি'}, false), false);
// ম্যানুয়াল SFT অমিল সতর্কতা (confirm=true এ চলে)
w.document.getElementById('pf_unit').value='পিস'; set('pm_sbm','15.5'); w.pmCalc();
eq('সতর্কবার্তা দেখায়', /মেলে না/.test(w.document.getElementById('pm_calc').textContent), true);
ex = w.pmCollect({unit:'পিস'}, false); eq('ম্যানুয়াল SFT সংরক্ষিত', ex.conv.tile.sftPerBoxManual, 15.5);
// সাধারণ পণ্য: অ্যাডহেসিভ
set('pm_type','general'); w.pmToggle(); set('pm_u1n','ব্যাগ'); set('pm_u1r','20');
ex = w.pmCollect({unit:'কেজি'}, false);
eq('অ্যাডহেসিভ conv', [ex.conv.type, ex.conv.units], ['general',[{name:'ব্যাগ',ratio:20}]]);
// অবৈধ রেশিও
set('pm_u1r','0'); ex = w.pmCollect({unit:'কেজি'}, false); eq('অবৈধ রেশিও ব্লক', ex, false);
// এডিটে সব মুছলে conv মুছে যায়, কিছু না দিলে নতুন পণ্যে conv তৈরিই হয় না
set('pm_u1n',''); set('pm_u1r','');
ex = w.pmCollect({unit:'কেজি'}, true); eq('এডিটে conv মোছার সেন্টিনেল', ex.conv, '__DEL__');
ex = w.pmCollect({unit:'কেজি'}, false); eq('নতুন পণ্য: conv নেই (পুরনো আচরণ)', 'conv' in ex, false);
// পুরনো পণ্যের ফর্ম খোলে
w.document.getElementById('host').innerHTML = w.pmFormHtml({name:'x', unit:'কেজি', altUnit:'বস্তা', factor:50});
eq('লেগেসি পণ্যে ফর্ম রেন্ডার', !!w.document.getElementById('pm_box'), true);
console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);

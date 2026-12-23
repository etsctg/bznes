/* রিগ্রেশন স্মোক: index.html-এ যে ক্রমে স্ক্রিপ্ট আছে ঠিক সেই ক্রমে সব লোকাল JS একসাথে লোড করে — কোনো ফাইল টপ-লেভেলে ভাঙছে কিনা,
   বিদ্যমান মূল ফাংশনগুলো আছে কিনা, এবং sw.js-এর ক্যাশ-তালিকায় সব স্ক্রিপ্ট আছে কিনা দেখে। (আসল Firebase/ব্রাউজার নয়) */
const {JSDOM} = require('jsdom'); const fs = require('fs');
const html = fs.readFileSync('index.html','utf8');
const scripts = Array.from(html.matchAll(/<script[^>]*src="(js\/[^"]+)"/g)).map(m=>m[1]);
const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g,''), {runScripts:'outside-only', url:'http://localhost/'}); const w = dom.window;
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
// ইউনিভার্সাল স্টাব (Firebase, Chart ইত্যাদি)
w.eval(`
 const mk = ()=> new Proxy(function(){}, {get:(t,k)=> k==='then'?undefined: (k===Symbol.toPrimitive? ()=>'' : mk()), apply:()=>mk(), construct:()=>mk()});
 globalThis.firebase = mk(); globalThis.Chart = mk(); globalThis.JsBarcode = mk(); globalThis.Html5Qrcode = mk();
 try{ Object.defineProperty(navigator,'serviceWorker',{value:undefined,configurable:true}); }catch(e){}
 window.matchMedia = window.matchMedia || (()=>({matches:false,addListener(){},addEventListener(){}}));
`);
const errors = [];
// ব্রাউজারে ক্লাসিক স্ক্রিপ্টগুলো একই গ্লোবাল লেক্সিক্যাল স্কোপ শেয়ার করে (const/let দৃশ্যমান) — তাই একসাথে জুড়ে একবারে eval; ডুপ্লিকেট const থাকলে ব্রাউজারের মতোই ব্যর্থ হবে
const all = scripts.map(src=>'\n/* '+src+' */\n'+fs.readFileSync(src,'utf8')).join('\n;\n');
try{ w.eval(all + '\n;globalThis.__chk = {tabs: REP_TABS.length, pages: PAGES.length, ver: APP_VERSION};'); }catch(e){ errors.push(e.message); }
eq('সব স্ক্রিপ্ট ('+scripts.length+'টি) টপ-লেভেলে লোড হয়েছে', errors, []);
const core = ['renderPage','renderSales','renderPurchase','renderStock','renderDues','renderExpenses','renderReports','renderSettings','renderCashbook','renderDashboard','saveSale','savePurchase','deleteSale','deletePurchase','saveProduct','openProductModal','logStockMove','applyStatsDelta','downloadBackup','restoreBackup','can','hasAccess','fireWrite','printInvoice','openStockLedger','saveReturn','savePurchaseReturn','genId','r2','money'];
const missing = core.filter(n=>w.eval('typeof '+n)!=='function');
eq('বিদ্যমান মূল ফাংশন সব আছে (লগইন-পরবর্তী পেজ, বিক্রয়/ক্রয়, ব্যাকআপ, প্রিন্ট ইত্যাদি)', missing, []);
const newer = ['erpBatch','stockBreakHtml','openDamageModal','openAdjustModal','showTileLots','migrate319Run','invRepRender','pmFormHtml'];
eq('নতুন ফাংশন সব আছে', newer.filter(n=>w.eval('typeof '+n)!=='function'), []);
eq('UE/Ledger/TL/INVR গ্লোবাল', ['UE','Ledger','TL','INVR'].filter(n=>w.eval('typeof '+n)==='undefined'), []);
eq('রিপোর্ট ট্যাব ৪+৫ = ৯টি', w.__chk.tabs, 9);
eq('PAGES তালিকা অপরিবর্তিত (৯টি পেজ)', w.__chk.pages, 9);
eq('APP_VERSION', w.__chk.ver, '3.19.1');
// sw.js ক্যাশ-তালিকা বনাম index.html স্ক্রিপ্ট
const sw = fs.readFileSync('sw.js','utf8'); const notCached = scripts.filter(s=>!sw.includes("'./"+s+"'"));
eq('index.html-এর সব JS sw.js-এর ক্যাশে (অফলাইন/PWA)', notCached, []);
// ঘোষিত স্ক্রিপ্টের ফাইল আছে
eq('সব স্ক্রিপ্ট ফাইল বিদ্যমান', scripts.filter(s=>!fs.existsSync(s)), []);
// যেসব ফাইল স্পর্শ করিনি সেগুলো মূল সংস্করণের সাথে বাইট-সমান
const crypto = require('crypto'); const sha = p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const untouched = ['js/license.js','js/cashbook.js','js/dues.js','js/expenses.js','js/barcode.js','js/dashboard.js','js/print-share.js','js/holds.js','js/paymeth.js','js/mobile.js','js/tips.js','style.css','mobile.css','theme-xp.css','manifest.json','config.js'];
if(fs.existsSync('../orig/index.html')) eq('অপরিবর্তিত মডিউল মূলের সাথে বাইট-সমান', untouched.filter(f=>sha(f)!==sha('../orig/'+f)), []);
console.log(`\n${pass} পাস, ${fail} ফেল`); if(errors.length) console.log(errors); process.exit(fail?1:0);

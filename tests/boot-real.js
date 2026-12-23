/* আসল index.html + আসল সব স্ক্রিপ্ট + আসল config.js দিয়ে বুট চালানো; শুধু Firebase-টা একটি ছোট নকল (অনুমতি-নিয়মসহ) */
const {JSDOM, VirtualConsole} = require('jsdom'); const path = require('path'); const {webcrypto} = require('crypto'); const fs = require('fs');
const ROOT = process.argv[2], MODE = process.argv[3] || 'ok';
const fbStub = fs.readFileSync(path.join(__dirname,'boot-fb-stub.js'),'utf8');
const http=require('http'); const mime={'.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.png':'image/png'};
const srv=http.createServer((req,res)=>{ const f=path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); fs.readFile(f,(e,b)=>{ if(e){res.statusCode=404;res.end();return;} res.setHeader('Content-Type',mime[path.extname(f)]||'text/plain'); res.end(b); }); });
(async()=>{
  await new Promise(r=>srv.listen(0,r)); const PORT=srv.address().port;
  const errs=[]; const vc = new VirtualConsole(); vc.on('jsdomError',e=>errs.push('JSDOMERR '+(e.detail&&e.detail.message||e.message))); vc.on('error',(...a)=>errs.push('console.error '+a.join(' ').slice(0,200))); vc.on('warn',()=>{});
  // কনফিগ: আসল config.js-এর projectId ইত্যাদি অপরিবর্তিত; শুধু পরীক্ষার জন্য পাবলিক-কী বসানো হবে mode অনুযায়ী (ব্রাউজারে সাইন-করা কী ও যাচাই আসল কোডেই হয়)
  let html = fs.readFileSync(path.join(ROOT,'index.html'),'utf8'); let first=true; html = html.replace(/<script[^>]*src="https:\/\/www\.gstatic\.com\/firebasejs[^"]*"[^>]*><\/script>/g, ()=>{ if(first){ first=false; return '<script>'+fbStub+'<\/script>'; } return ''; });
  const dom = new JSDOM(html, {runScripts:'dangerously', resources:'usable', pretendToBeVisual:true, virtualConsole:vc, url:'http://localhost:'+PORT+'/index.html',
    beforeParse(w){ Object.defineProperty(w,'crypto',{value:webcrypto}); w.TextEncoder=TextEncoder; w.TextDecoder=TextDecoder; w.__MODE=MODE; w.__BOOT_WATCHDOG_MS=1000; w.__PERSIST_TIMEOUT_MS=600; w.__seed=JSON.parse(process.argv[4]||'{}'); w.matchMedia=w.matchMedia||(()=>({matches:false,addListener(){},addEventListener(){}})); w.HTMLCanvasElement.prototype.getContext=()=>null; w.Element.prototype.scrollIntoView=function(){}; }});
  const w = dom.window; const st = ()=> (w.document.getElementById('bootStatus')||{}).textContent;
  await new Promise(r=>setTimeout(r, 5000));
  const vis = id=>{ const e=w.document.getElementById(id); return e? e.style.display : 'n/a'; };
  console.log('bootStatus =', JSON.stringify(st()).slice(0,700)); const dg=w.document.getElementById('bootDiag'); if(dg) console.log('bootDiag =', dg.textContent.replace(/\s+/g,' ').slice(0,420)); const rb=w.document.getElementById('rulesBanner'); if(rb) console.log('rulesBanner =', rb.textContent.replace(/\s+/g,' ').slice(0,200));
  console.log('bootScreen display =', vis('bootScreen'), '| loginScreen =', vis('loginScreen'), '| shopGate =', vis('shopGate'));
  console.log('Firestore ops log (last 12):'); (w.__oplog||[]).slice(-12).forEach(x=>console.log('  ',x));
  console.log('errors:', errs.slice(0,6));
  process.exit(0);
})();

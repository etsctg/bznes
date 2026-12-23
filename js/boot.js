/* ================= Firebase কনফিগ, দোকান-সংযোগ (গেট), ও বুট =================
   সবশেষে লোড হয় — কারণ শেষ লাইনে bootApp() চালু হয়, যার আগে বাকি সব
   মডিউলের ফাংশন (listenCollection, renderDashboard, ইত্যাদি) থাকা লাগে। */

/* Firebase কনফিগ এখন আলাদা ফাইলে — config.js (প্রতি ক্লায়েন্টের জন্য শুধু ওই ফাইলটা বদলান) */

/* =====================================================================
   নিরাপত্তা সেটিং
   SHOP_AUTH_REQUIRED = true  → ডেটাবেসে ঢুকতে "দোকান-সংযোগ" (Firebase Email/Password) লাগে।
     অ্যাপ GitHub Pages/Netlify-তে সার্বজনীনভাবে হোস্ট করলে অবশ্যই true রাখুন, নাহলে
     যে কেউ আপনার ডেটাবেস পড়তে/বদলাতে পারবে। (সেটআপ: SECURITY_SETUP.txt)
   APP_CHECK_SITE_KEY → ঐচ্ছিক বাড়তি সুরক্ষা (Firebase App Check, reCAPTCHA v3 সাইট-কী)।
   ===================================================================== */
const SHOP_AUTH_REQUIRED = true;
const APP_CHECK_SITE_KEY = '';

/* ---------- দোকান-সংযোগ (গেট) ---------- */
let shopGateResolve = null;
/* ডিবাগ মোড: বিক্রেতা সাইট-ঠিকানার শেষে #debug দিয়ে খুললে (বা localStorage erp_debug=1) বিস্তারিত কারিগরি বার্তা দেখায়। সাধারণ ব্যবহারকারী কখনো সার্ভার/ডেটাবেসের নাম দেখে না। */
const DEBUG_UI = /[#&?]debug\b/.test((location.hash||'')+(location.search||'')) || (function(){ try{ return localStorage.getItem('erp_debug')==='1'; }catch(e){ return false; } })();
let firstRunInfo = null;
/* "Missing or insufficient permissions" এলে কারণ ও সমাধান পরিষ্কার দেখায় — কোন ইমেইলে ঢুকেছে সেটাও */
function permissionHelpHtml(){
  if(!DEBUG_UI) return `<div style="text-align:center;max-width:380px;margin:0 auto;line-height:1.9;">
    <b style="font-size:16px;">⚠️ সংযোগ সম্পন্ন করা যায়নি</b><br>
    ইন্টারনেট ঠিক আছে কিনা দেখে আবার চেষ্টা করুন। সমস্যা থাকলে বিক্রেতাকে জানান।<br>
    <span style="font-size:12px;color:var(--muted);">ত্রুটি কোড: E-PERM</span><br><br>
    <button class="btn btn-gold" onclick="location.reload()">🔄 আবার চেষ্টা করুন</button></div>`;
  const em = ((fbAuth && fbAuth.currentUser && fbAuth.currentUser.email) || '(অজানা)').toLowerCase();
  return `<div style="text-align:left;max-width:440px;margin:0 auto;font-size:13px;line-height:1.8;">
    <b style="font-size:15px;">❌ Firestore ডেটাবেস অনুমতি দিচ্ছে না</b><br>
    এই ডিভাইস Firebase-এ ঢুকেছে এই ইমেইলে: <b style="user-select:all;">${esc(em)}</b><br>
    প্রজেক্ট: <b>${esc(firebaseConfig.projectId||'-')}</b><br><br>
    <b>যা দেখবেন (এই ক্রমে):</b><br>
    ১) Firestore Rules Publish হয়েছে কিনা — লাইসেন্স-ম্যানেজার থেকে "Rules কপি" করে Firebase Console → Firestore Database → Rules-এ সব মুছে পেস্ট করে <b>Publish</b> করুন।<br>
    ২) Rules-এর <code>shopEmails()</code> তালিকায় ওপরের ইমেইলটি আছে কিনা (বানান ঠিক, ছোট হাতের অক্ষরে)।<br>
    ৩) config.js-এর projectId ওপরের প্রজেক্টের সাথে মেলে কিনা (অন্য ক্লায়েন্টের config.js বসে যায়নি তো?)।<br>
    ৪) Rules Publish-এর পর ১-২ মিনিট অপেক্ষা করে পেজ রিলোড দিন।<br><br>
    <button class="btn btn-gold" onclick="location.reload()">🔄 আবার চেষ্টা করুন</button></div>`;
}
function authErrMsg(e){
  const c = (e && e.code) || '';
  if(['auth/invalid-credential','auth/wrong-password','auth/user-not-found','auth/invalid-login-credentials'].includes(c)) return 'ইমেইল বা পাসওয়ার্ড ভুল!';
  if(c==='auth/invalid-email') return 'ইমেইলের ফরম্যাট ঠিক নেই';
  if(c==='auth/too-many-requests') return 'অনেকবার ভুল চেষ্টা — কিছুক্ষণ পর আবার চেষ্টা করুন';
  if(c==='auth/operation-not-allowed') return DEBUG_UI ? 'Firebase-এ Email/Password সাইন-ইন চালু করা নেই (Authentication → Sign-in method)' : 'এখন সংযোগ করা সম্ভব হচ্ছে না — বিক্রেতার সাথে যোগাযোগ করুন (কোড: E-AUTH)';
  if(c==='auth/network-request-failed') return 'ইন্টারনেট সংযোগ নেই — সংযোগ দিয়ে আবার চেষ্টা করুন';
  if(c==='auth/user-disabled') return 'এই সংযোগ-অ্যাকাউন্টটি বন্ধ করা আছে';
  return DEBUG_UI ? ('সংযোগ ব্যর্থ: ' + ((e && e.message) || c || 'অজানা সমস্যা')) : ('সংযোগ ব্যর্থ — আবার চেষ্টা করুন (কোড: '+(c?c.replace('auth/','').slice(0,24):'E-CONN')+')');
}
function waitForShopLogin(){
  return new Promise(resolve=>{
    shopGateResolve = resolve;
    document.getElementById('bootScreen').style.display = 'none';
    document.getElementById('shopGate').style.display = 'flex';
    setTimeout(()=>{ const e = document.getElementById('gateEmail'); if(e) e.focus(); }, 50);
  });
}
async function shopGateLogin(){
  const email = document.getElementById('gateEmail').value.trim();
  const pass = document.getElementById('gatePass').value;
  const err = document.getElementById('gateErr'), btn = document.getElementById('gateBtn');
  err.textContent = '';
  if(!email || !pass){ err.textContent = 'ইমেইল ও পাসওয়ার্ড দিন'; return; }
  btn.disabled = true; btn.textContent = 'সংযুক্ত হচ্ছে...';
  try{
    await fbAuth.signInWithEmailAndPassword(email, pass);
    document.getElementById('gatePass').value = '';
    document.getElementById('shopGate').style.display = 'none';
    document.getElementById('bootScreen').style.display = 'flex';
    if(shopGateResolve){ const r = shopGateResolve; shopGateResolve = null; r(); }
  }catch(e){
    err.textContent = authErrMsg(e);
  }finally{
    btn.disabled = false; btn.textContent = 'সংযুক্ত করুন';
  }
}
(function(){ const g = document.getElementById('gatePass'); if(g) g.addEventListener('keydown', e=>{ if(e.key==='Enter') shopGateLogin(); }); })();
async function disconnectShopDevice(){
  if(!confirm('এই ডিভাইসের সংযোগ বিচ্ছিন্ন করবেন? (আবার সংযোগ-ইমেইল ও পাসওয়ার্ড লাগবে। শেয়ার্ড/পাবলিক কম্পিউটারে কাজ শেষে এটা করা ভালো।)')) return;
  try{ await fbAuth.signOut(); }catch(e){}
  try{ sessionStorage.clear(); }catch(e){}
  location.reload();
}
function loadScriptOnce(src){
  return new Promise((resolve,reject)=>{ const el = document.createElement('script'); el.src = src; el.onload = resolve; el.onerror = ()=>reject(new Error('স্ক্রিপ্ট লোড হয়নি: '+src)); document.head.appendChild(el); });
}
/* ঐচ্ছিক: Firebase App Check — ডেটাবেসের অনুরোধ শুধু আপনার সাইট থেকে এসেছে কিনা যাচাই করে */
async function initAppCheck(){
  if(!APP_CHECK_SITE_KEY) return;
  try{
    await loadScriptOnce('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-check-compat.js');
    firebase.appCheck().activate(APP_CHECK_SITE_KEY, true);
  }catch(e){ console.warn('App Check চালু করা যায়নি:', e); }
}
/* লগইন স্ক্রিনে ডিফল্ট ইউজার/পাসওয়ার্ড আর দেখানো হয় না (তথ্য ফাঁস এড়াতে) */
function renderLoginHint(){
  return;
  const el = document.getElementById('loginHint'); if(!el || !firstRunInfo) return;
  el.style.borderColor = 'var(--gold-2)';
  el.innerHTML = `🆕 <b>প্রথমবার সেটআপ সম্পন্ন।</b> এডমিন: <b>${esc(firstRunInfo.user)}</b> • পাসওয়ার্ড: <b style="user-select:all;">${esc(firstRunInfo.pass)}</b> — প্রথম লগইনে বদলে নিতে বলা হবে।`;
}

/* ================= INIT / BOOT ================= */
/* ---- ৩.১৯.১: বুট-ধাপ ট্র্যাকিং ও "আটকে গেলে কারণ দেখাও" ---- */
let __bootStep = 'শুরু', __bootStepAt = Date.now(), __bootFinal = false;
const BOOT_WATCHDOG_MS = window.__BOOT_WATCHDOG_MS || 15000, PERSIST_TIMEOUT_MS = window.__PERSIST_TIMEOUT_MS || 7000;
function bootStep(t){ __bootStep = t; __bootStepAt = Date.now(); }
function clearAppCaches(){
  (async()=>{
    try{ const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r=>r.unregister())); }catch(e){}
    try{ const ks = await caches.keys(); await Promise.all(ks.map(k=>caches.delete(k))); }catch(e){}
    location.reload();
  })();
}
function bootDiagHtml(){
  const sdk = typeof firebase!=='undefined', cfg = (()=>{ try{ return typeof firebaseConfig!=='undefined' && !!firebaseConfig; }catch(e){ return false; } })();
  const errs = (window.__bootErrs||[]).slice(-5).map(x=>'<li>'+esc(x)+'</li>').join('');
  return `<div style="text-align:left;max-width:440px;margin:14px auto 0;font-size:12.5px;line-height:1.8;border:1px solid var(--border,#888);border-radius:10px;padding:10px 12px;">
    <b>⏳ অ্যাপ শুরু হতে স্বাভাবিকের চেয়ে বেশি সময় লাগছে</b><br>
    ধাপ: <b>${esc(__bootStep)}</b> • ইন্টারনেট: <b>${navigator.onLine?'আছে':'নেই'}</b><br>
    Firebase SDK: <b>${sdk?'✅':'❌ লোড হয়নি (ইন্টারনেট/ব্লকার/CDN)'}</b> • config.js: <b>${cfg?'✅':'❌ লোড হয়নি বা ভুল'}</b>
    ${errs?`<div style="margin-top:4px;color:var(--danger-text);">সংগৃহীত ত্রুটি:<ul style="margin:2px 0 0 18px;padding:0;">${errs}</ul></div>`:''}
    <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-gold" onclick="location.reload()">🔄 আবার চেষ্টা</button><button class="btn btn-outline" onclick="clearAppCaches()">🧹 ক্যাশ পরিষ্কার করে চালু</button></div>
    <div style="margin-top:6px;color:var(--muted);">সমস্যা থাকলে এই লেখাটির স্ক্রিনশট বিক্রেতাকে পাঠান।</div></div>`;
}
function bootFail(title, hint){
  __bootFinal = true;
  const el = document.getElementById('bootStatus'); if(!el) return;
  el.innerHTML = `<div style="text-align:center;max-width:420px;margin:0 auto;line-height:1.9;"><b style="font-size:16px;">❌ ${esc(title)}</b><br><span style="font-size:13px;">${esc(hint||'')}</span></div>` + bootDiagHtml();
}
setInterval(()=>{
  try{
    if(__bootFinal) return;
    const bs = document.getElementById('bootScreen'); if(!bs || bs.style.display==='none') return;
    if(Date.now() - __bootStepAt < BOOT_WATCHDOG_MS) return;
    const el = document.getElementById('bootStatus'); if(!el) return;
    let d = document.getElementById('bootDiag');
    if(!d){ d = document.createElement('div'); d.id = 'bootDiag'; el.parentNode.insertBefore(d, el.nextSibling); }
    d.innerHTML = bootDiagHtml();
  }catch(e){}
}, 3000);
/* বুটের পর: Firestore Rules ৩.১৯-এর নতুন কালেকশনের অনুমতি দিচ্ছে কিনা (পুরনো Rules থাকলে বিক্রয়/ক্রয় সেভ ব্যর্থ হবে) */
async function checkRulesFreshness(){
  try{
    const colls = ['erp_stock_ledger','erp_product_lots','erp_remnants','erp_cutting','erp_damage','erp_stock_adjustments'], bad = [];
    await Promise.all(colls.map(c=>fsDB.collection(c).limit(1).get().catch(e=>{ if(e && e.code==='permission-denied') bad.push(c); })));
    if(!bad.length) return;
    window.__rulesOutdated = bad;
    if(document.getElementById('rulesBanner')) return;
    const d = document.createElement('div'); d.id = 'rulesBanner';
    d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#7f1d1d;color:#fff;padding:9px 14px;font-size:13px;line-height:1.7;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.4);';
    d.innerHTML = `⚠️ <b>Firestore Rules পুরনো</b> — নতুন ৩.১৯ অংশের অনুমতি নেই (${esc(bad.join(', '))})। <b>বিক্রয়/ক্রয় সেভ হবে না।</b> বিক্রেতার লাইসেন্স ম্যানেজার থেকে "Rules কপি" করে Firebase Console → Firestore → Rules-এ Publish করুন। <button style="margin-left:8px;padding:2px 10px;border-radius:6px;border:1px solid #fff;background:transparent;color:#fff;cursor:pointer;" onclick="document.getElementById('rulesBanner').remove()">বন্ধ</button>`;
    document.body.appendChild(d);
  }catch(e){ console.warn('Rules যাচাই ব্যর্থ:', e); }
}

async function bootApp(){
  const statusEl = document.getElementById('bootStatus');
  const setupEl = document.getElementById('bootSetup');
  bootStep('শুরু'); statusEl.textContent = '⚙️ অ্যাপ চালু হচ্ছে...';

  /* config.js বা Firebase SDK লোড না হলে আগে এখানেই আটকে নীরবে বসে থাকত — এখন কারণসহ দেখায় */
  let cfgOk = false; try{ cfgOk = typeof firebaseConfig!=='undefined' && !!firebaseConfig; }catch(e){}
  if(!cfgOk){ bootFail('config.js লোড হয়নি', 'config.js ফাইলটি অ্যাপের ফোল্ডারে (index.html-এর পাশে) আছে কিনা এবং ফাইলটি ভাঙা নয় কিনা দেখুন। লাইসেন্স ম্যানেজার থেকে নামানো ফাইলটির নাম অবশ্যই config.js হতে হবে।'); return; }
  if(typeof firebase==='undefined'){ bootFail('Firebase লোড হয়নি', 'ইন্টারনেট সংযোগ/ফায়ারওয়াল/অ্যাডব্লকার দেখুন; এই ডিভাইসে প্রথমবার চালাতে ইন্টারনেট লাগে।'); return; }

  if(!firebaseConfig.apiKey || firebaseConfig.apiKey === 'YOUR_API_KEY'){
    __bootFinal = true;
    statusEl.textContent = '';
    setupEl.classList.remove('hidden');
    return;
  }

  try{
    bootStep('Firebase শুরু'); fbApp = firebase.initializeApp(firebaseConfig);
    await initAppCheck();
    fbAuth = firebase.auth();
    fsDB = firebase.firestore();
    /* কিছু নেটওয়ার্ক/প্রক্সিতে স্ট্রিমিং সংযোগ ('Listen' transport errored) বারবার ভেঙে যায় — সেক্ষেত্রে স্বয়ংক্রিয়ভাবে long-polling এ নেমে আসে */
    try{ fsDB.settings({experimentalAutoDetectLongPolling:true, merge:true}); }catch(e){ console.warn('Firestore settings:', e); }

    bootStep('অফলাইন-ক্যাশ চালু');
    try{
      /* কখনো (অন্য ট্যাবে/পুরনো সংস্করণ খোলা থাকলে) এটি ঝুলে থাকতে পারে — তাই সময়সীমা দিয়ে ক্যাশ ছাড়াই এগোনো হয় */
      await Promise.race([fsDB.enablePersistence({synchronizeTabs:true}), new Promise((_,rej)=>setTimeout(()=>rej({code:'timeout'}), PERSIST_TIMEOUT_MS))]);
    }catch(persErr){
      console.warn('Offline persistence চালু করা যায়নি:', persErr && persErr.code);
    }

    bootStep('প্রমাণীকরণ'); statusEl.textContent = '🔐 প্রমাণীকরণ করা হচ্ছে...';
    await new Promise(resolve=>{
      const unsub = fbAuth.onAuthStateChanged(user=>{ unsub(); resolve(user); });
    });
    if(SHOP_AUTH_REQUIRED){
      if(fbAuth.currentUser && fbAuth.currentUser.isAnonymous){ await fbAuth.signOut(); }   // পুরনো বেনামী সেশন আর চলবে না
      if(!fbAuth.currentUser){ bootStep('দোকান-সংযোগ লগইন'); __bootFinal = true; await waitForShopLogin(); __bootFinal = false; bootStep('সংযোগ সম্পন্ন'); statusEl.textContent = '🔐 সংযোগ সম্পন্ন...'; }
    } else if(!fbAuth.currentUser){
      await fbAuth.signInAnonymously();
    }

    /* ---- লাইসেন্স/ডিভাইস গেট (ঐচ্ছিক — শুধু erp_license/current ডকুমেন্ট থাকলেই সক্রিয় হয়) ---- */
    bootStep('লাইসেন্স যাচাই'); statusEl.textContent = '🔑 লাইসেন্স যাচাই করা হচ্ছে...';
    const licCheck = await checkLicenseGate();
    if(!licCheck.ok){
      __bootFinal = true;
      showLicenseBlockScreen(licCheck.reason, licCheck.lic);
      return;
    }
    bootStep('ডিভাইস নিবন্ধন');
    const devCheck = await ensureDeviceRegistered(licCheck.lic);
    if(!devCheck.ok){
      __bootFinal = true;
      showDeviceLimitBlockScreen(devCheck.count, devCheck.max);
      return;
    }

    bootStep('প্রথমবার সেটআপ পরীক্ষা'); statusEl.textContent = '📦 প্রথমবার সেটআপ পরীক্ষা করা হচ্ছে...';
    const usersSnap = await fsDB.collection('erp_users').limit(1).get();
    if(usersSnap.empty){
      statusEl.textContent = '🌱 প্রাথমিক ডেটা তৈরি করা হচ্ছে...';
      firstRunInfo = await seedDefaults();
    } else { await removeLegacySuperDoc(); }

    bootStep('ডেটা লোড'); statusEl.textContent = '📦 ডেটা লোড করা হচ্ছে...';
    /* বিক্রয়/ক্রয় এখন সম্পূর্ণ কালেকশন চিরকাল লোড করে রাখা হয় না (লাখ লাখ এন্ট্রি হলে
       অ্যাপ ভারী/স্লো হয়ে যেত) — বরং শুধু "আজকের" এন্ট্রি রিয়েল-টাইম শোনা হয়;
       পুরনো তারিখ দেখতে চাইলে সেই মুহূর্তেই সেই রেঞ্জটুকু আলাদাভাবে লোড হয়
       (দেখুন loadSalesRange/loadPurchaseRange)। */
    await Promise.all([
      listenCollection('erp_products','products'),
      listenCollection('erp_customers','customers'),
      listenCollection('erp_suppliers','suppliers'),
      listenCollection('erp_expenses','expenses'),
      listenCollection('erp_users','users'),
      listenCollection('erp_product_lots','lots'),
      listenCollection('erp_remnants','remnants'),
      listenCollection('erp_cutting','cuttings'),
      listenDoc('erp_settings','business','settings'),
      listenDoc('erp_stats','alltime','statsAlltime'),
      listenTodaySales(),
      listenTodayPurchases(),
    ]);

    __bootFinal = true;
    document.getElementById('bootScreen').style.display = 'none';
    document.getElementById('loginScreen').style.display = 'flex';
    checkRulesFreshness();
    renderLoginHint();
    tryAutoLogin();
    document.getElementById('loginPass').addEventListener('keydown', e=>{ if(e.key==='Enter') doLogin(); });
  }catch(err){
    console.error(err);
    __bootFinal = true;
    if(!navigator.onLine){
      statusEl.innerHTML = '📴 ইন্টারনেট সংযোগ নেই।<br><br>এই ডিভাইসে প্রথমবার চালু করতে অন্তত একবার ইন্টারনেট সংযোগ প্রয়োজন (এরপর থেকে অফলাইনেও কাজ করবে)।';
    } else if(err && (err.code==='permission-denied' || /insufficient permissions/i.test(err.message||''))){
      statusEl.innerHTML = permissionHelpHtml();
    } else {
      if(!DEBUG_UI) statusEl.innerHTML = '❌ সংযোগ ব্যর্থ হয়েছে।<br><br>ইন্টারনেট দেখে আবার চেষ্টা করুন; সমস্যা থাকলে বিক্রেতাকে জানান।<br><span style="font-size:12px;color:var(--muted);">ত্রুটি কোড: E-BOOT</span><br><br><button class="btn btn-gold" onclick="location.reload()">🔄 আবার চেষ্টা করুন</button>';
      else statusEl.innerHTML = '❌ সংযোগ ব্যর্থ হয়েছে: ' + esc(err.message) +
        '<br><br>' + (SHOP_AUTH_REQUIRED ? 'Firebase Authentication-এ "Email/Password" পদ্ধতি চালু আছে কিনা এবং Firestore rules ঠিক আছে কিনা যাচাই করুন।' : 'Firebase Authentication-এ "Anonymous" পদ্ধতি চালু আছে কিনা এবং Firestore rules ঠিক আছে কিনা যাচাই করুন।');
    }
  }
}

document.getElementById('loginScreen').style.display = 'none';
bootApp();

/* ================= PWA: INSTALLABLE APP ================= */
if('serviceWorker' in navigator){
  window.addEventListener('load', ()=>{
    navigator.serviceWorker.register('sw.js').catch(err=>console.log('SW registration failed (হয়তো manifest/sw.js ফাইল একই ফোল্ডারে নেই):', err));
  });
}
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e=>{
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById('installBtn');
  if(btn) btn.classList.remove('hidden');
});
function triggerInstall(){
  if(!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  deferredInstallPrompt.userChoice.finally(()=>{
    deferredInstallPrompt = null;
    document.getElementById('installBtn')?.classList.add('hidden');
  });
}
window.addEventListener('appinstalled', ()=>{
  document.getElementById('installBtn')?.classList.add('hidden');
});


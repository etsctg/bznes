/* =================================================================
   লাইসেন্স গেট (৩য় পক্ষের কাছে বিক্রি/লাইসেন্স দেওয়ার জন্য — ঐচ্ছিক)
   -----------------------------------------------------------------
   erp_license/current ডকুমেন্টে মেয়াদ, সর্বোচ্চ ইউজার ও ডিভাইস সংখ্যা
   রাখা থাকে। এই ডকুমেন্ট না থাকলে (ডিফল্ট) কোনো সীমা প্রযোজ্য হয় না —
   একে বিক্রেতা (আপনি) Firebase Console থেকে সরাসরি তৈরি/এডিট করবেন;
   চলমান অ্যাপ শুধু পড়তে পারে এবং activeUserCount/activeDeviceCount
   (শুধু এই দুই ফিল্ড) আপডেট করতে পারে — বাকি সব ফিল্ড (মেয়াদ, সর্বোচ্চ
   সংখ্যা, status) ক্লায়েন্টের পক্ষ থেকে বদলানো Firestore Rules-এ
   বন্ধ করা আছে (firestore.rules.txt), শুধু কোডে নয় — তাই অ্যাপের
   ফাইল কপি করে অন্য কোথাও বসালেও (আপনার backend-এর সাথে যুক্ত থাকলে)
   মেয়াদ/সীমা নিজে থেকে পাল্টানো যায় না।
   বিস্তারিত ব্যবহারবিধি ও নতুন লাইসেন্স ইস্যু করার ধাপ: LICENSING_SETUP.txt
   ================================================================= */
let licenseInfo = null;

function daysUntil(dateStr){
  if(!dateStr) return null;
  const a = new Date(todayStr()+'T00:00:00'), b = new Date(dateStr+'T00:00:00');
  return Math.round((b-a)/86400000);
}

/* =============== ৩.৯: সাইন-করা "লাইসেন্স কী" (সবচেয়ে সহজ পদ্ধতি) ===============
   বিক্রেতা license-manager থেকে একটা লম্বা কী-লেখা তৈরি করে (WhatsApp/ইমেইলে পাঠায়)। ক্লায়েন্টের এডমিন সেটা
   অ্যাপে বসায় (প্রথমবার বা নবায়নে)। কী-তে ডিজিটাল সিগনেচার থাকে — তাই বিক্রেতার প্রাইভেট-কী ছাড়া মেয়াদ/সীমা
   বানানো বা বদলানো যায় না। Firebase Console, Rules বা config.js বারবার এডিট করা লাগে না।
   পাবলিক কী ও LICENSE_REQUIRED config.js-এ থাকে (license-manager থেকে config.js ডাউনলোড করলে নিজে বসে যায়)। */
function b64uToBytes(s){ s = String(s).replace(/-/g,'+').replace(/_/g,'/'); while(s.length%4) s += '='; return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); }
async function verifyLicenseKey(key){
  try{
    if(typeof LICENSE_PUBLIC_KEY==='undefined' || !LICENSE_PUBLIC_KEY || !crypto || !crypto.subtle) return null;
    const parts = String(key||'').trim().replace(/\s+/g,'').split('.');
    if(parts.length!==2) return null;
    const pub = await crypto.subtle.importKey('jwk', LICENSE_PUBLIC_KEY, {name:'ECDSA', namedCurve:'P-256'}, false, ['verify']);
    const ok = await crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, pub, b64uToBytes(parts[1]), b64uToBytes(parts[0]));
    if(!ok) return null;
    return JSON.parse(new TextDecoder().decode(b64uToBytes(parts[0])));
  }catch(e){ console.warn('লাইসেন্স কী যাচাই ব্যর্থ:', e); return null; }
}
async function readStoredLicenseKey(){
  try{ const sn = await fsDB.collection('erp_settings').doc('license').get(); if(sn.exists && sn.data().key) return sn.data().key; }catch(e){}
  try{ return localStorage.getItem('erp_license_key')||''; }catch(e){ return ''; }
}
async function activateLicenseKey(){
  const ta = document.getElementById('licKeyInput'), msg = document.getElementById('licKeyMsg');
  const say = (t, ok)=>{ if(msg){ msg.textContent = t; msg.style.color = ok ? 'var(--success)' : 'var(--danger-text)'; } };
  const key = (ta ? ta.value : '').trim().replace(/\s+/g,'');
  if(!key){ say('কী-টা পেস্ট করুন'); return; }
  const lic = await verifyLicenseKey(key);
  if(!lic){ say('❌ কী সঠিক নয় — পুরোটা কপি হয়েছে কিনা দেখুন, অথবা বিক্রেতার কাছ থেকে নতুন কী নিন।'); return; }
  if(typeof LICENSE_NO!=='undefined' && LICENSE_NO && lic.licenseNo!==LICENSE_NO){ say('❌ এই কী অন্য ক্লায়েন্টের জন্য তৈরি।'); return; }
  const left = daysUntil(lic.expiryDateStr);
  if(left!=null && left<0){ say('❌ এই কী-এর মেয়াদ শেষ ('+lic.expiryDateStr+') — নতুন কী নিন।'); return; }
  if(!deviceAllowed(lic)){ say('❌ এই কী-তে এই ডিভাইসের আইডি নেই — আইডিটা বিক্রেতাকে পাঠিয়ে নতুন কী নিন।'); return; }
  try{ await fsDB.collection('erp_settings').doc('license').set({key, at:new Date().toISOString()}); }
  catch(e){
    try{ localStorage.setItem('erp_license_key', key); }catch(_){}
    if(e && e.code==='permission-denied'){ say('⚠️ কী ঠিক আছে, তবে সব ডিভাইসে সংরক্ষণ হয়নি — কী শুধু এই ডিভাইসে রাখা হলো; বিক্রেতাকে জানান।'); setTimeout(()=>location.reload(), 2500); return; }
  }
  say('✅ সক্রিয় হয়েছে — অ্যাপ রিলোড হচ্ছে...', true);
  setTimeout(()=>location.reload(), 700);
}
/* কী-তে devices তালিকা থাকলে শুধু সেই ডিভাইস আইডিগুলোতেই চলবে; না থাকলে আগের মতো সংখ্যা-সীমা */
function deviceAllowed(lic){ return !(lic && Array.isArray(lic.devices) && lic.devices.length) || lic.devices.includes(getDeviceId()); }
function deviceIdBoxHtml(){
  return `<div style="margin:8px 0;text-align:left;"><label style="font-size:12px;">এই ডিভাইসের আইডি (লাইসেন্সের জন্য বিক্রেতাকে পাঠান)</label>
    <div style="display:flex;gap:6px;"><input readonly value="${esc(getDeviceId())}" onfocus="this.select()" style="flex:1;min-width:0;font-size:12px;"><button class="btn btn-outline small-btn" onclick="copyDeviceId(this)">📋 কপি</button></div></div>`;
}
function copyDeviceId(btn){
  const inp = btn.parentNode.querySelector('input'); inp.select();
  const done = ()=>{ btn.textContent = '✅ কপি হয়েছে'; };
  if(navigator.clipboard) navigator.clipboard.writeText(inp.value).then(done, ()=>{ try{ document.execCommand('copy'); done(); }catch(e){} });
  else { try{ document.execCommand('copy'); done(); }catch(e){} }
}
function licenseKeyBoxHtml(){
  return `<div style="margin-top:6px;text-align:left;">
    <label style="font-size:12px;">লাইসেন্স কী পেস্ট করুন</label>
    <textarea id="licKeyInput" rows="4" placeholder="বিক্রেতার পাঠানো লম্বা কী-টা এখানে পেস্ট করুন" style="width:100%;font-size:12px;word-break:break-all;"></textarea>
    <div id="licKeyMsg" style="font-size:12.5px;min-height:18px;margin:4px 0;"></div>
    <button class="btn btn-gold" onclick="activateLicenseKey()">🔑 সক্রিয় করুন</button>
  </div>`;
}

/* ===== অটো ১৫ দিনের ট্রায়াল =====
   প্রথম চালুর সময় Firestore-এ erp_settings/trial তৈরি হয় (সার্ভারের সময় সহ; Rules-এ শুধু create — বদলানো/মোছা যায় না)।
   ১৫ দিন পর বৈধ লাইসেন্স কী ছাড়া অ্যাপ কোনোভাবেই চলে না। (ডিভাইসের তারিখ পিছিয়ে দিয়ে ফাঁকি এড়াতে
   সর্বশেষ দেখা সময় মনে রাখা হয়।) */
const TRIAL_DAYS = 15;
async function getTrialStartMs(){
  const ref = fsDB.collection('erp_settings').doc('trial');
  let snap = await ref.get();
  if(!snap.exists){
    await ref.set({startedAt: firebase.firestore.FieldValue.serverTimestamp(), days: TRIAL_DAYS});
    snap = await ref.get();
  }
  const d = snap.data() || {};
  return d.startedAt && d.startedAt.toDate ? d.startedAt.toDate().getTime() : Date.now();
}
function trustedNowMs(){
  let last = 0; try{ last = Number(localStorage.getItem('erp_clock_hwm')||0); }catch(e){}
  const now = Math.max(Date.now(), last);
  try{ localStorage.setItem('erp_clock_hwm', String(now)); }catch(e){}
  return now;
}

/* লাইসেন্স যাচাই (ক্রম): ১) সাইন-করা কী ২) বিক্রেতার বসানো পুরনো erp_license/current ডকুমেন্ট ৩) অটো ১৫ দিনের ট্রায়াল — এর পর কী ছাড়া বন্ধ */
async function checkLicenseGate(){
  const hasPub = typeof LICENSE_PUBLIC_KEY!=='undefined' && LICENSE_PUBLIC_KEY;
  if(hasPub){
    const key = await readStoredLicenseKey();
    const lic = key ? await verifyLicenseKey(key) : null;
    if(lic){
      if(typeof LICENSE_NO!=='undefined' && LICENSE_NO && lic.licenseNo!==LICENSE_NO) return {ok:false, reason:'mismatch', lic};
      licenseInfo = {...lic, status:'active', viaKey:true};
      const left = daysUntil(lic.expiryDateStr);
      if(left!=null && left<0) return {ok:false, reason:'expired', lic};
      if(!deviceAllowed(lic)) return {ok:false, reason:'device', lic};
      return {ok:true, lic:licenseInfo, daysLeft:left};
    }
  }
  try{
    const snap = await fsDB.collection('erp_license').doc('current').get();
    if(snap.exists){
      const lic = snap.data(); licenseInfo = lic;
      const left = daysUntil(lic.expiryDateStr);
      if(lic.status !== 'active') return {ok:false, reason:'suspended', lic};
      if(left!=null && left < 0) return {ok:false, reason:'expired', lic};
      return {ok:true, lic, daysLeft:left};
    }
  }catch(err){ console.warn('erp_license পড়া যায়নি:', err); }
  // ট্রায়াল
  const startMs = await getTrialStartMs();
  const endMs = startMs + TRIAL_DAYS*864e5, now = trustedNowMs();
  const left = Math.ceil((endMs-now)/864e5);
  const endStr = localDateStr(new Date(endMs));
  if(left<=0){ licenseInfo = null; return {ok:false, reason:'trial_expired', lic:{clientName:'ট্রায়াল সংস্করণ', expiryDateStr:endStr}}; }
  licenseInfo = {trial:true, status:'active', clientName:'ট্রায়াল সংস্করণ', expiryDateStr:endStr, maxUsers:0, maxDevices:0};
  return {ok:true, lic:licenseInfo, daysLeft:left};
}
function openLicenseTab(){ if(typeof can==='function' && can('license')){ settingsTab='license'; renderPage('settings'); } }
function updateLicenseChip(){
  const el = document.getElementById('licChip'); if(!el) return;
  const lic = licenseInfo; if(!lic){ el.style.display='none'; return; }
  const left = daysUntil(lic.expiryDateStr);
  if(lic.trial || (left!=null && left<=14)){
    el.style.display=''; el.textContent = (lic.trial?'⏳ ট্রায়াল: ':'⏳ লাইসেন্স: ')+(left<=0?'আজ শেষ':left+' দিন বাকি');
    el.style.color = left<=3 ? 'var(--danger-text)' : 'var(--warn-text)';
  } else el.style.display='none';
}

/* মেয়াদ শেষ/বন্ধ/কী-নেই হলে বুট-স্ক্রিনেই আটকে দেওয়া হয় — এখানেই নতুন কী বসানো যায় */
function showLicenseBlockScreen(reason, lic){
  const statusEl = document.getElementById('bootStatus');
  const T = {
    expired:['⏳','লাইসেন্সের মেয়াদ শেষ হয়ে গেছে'], suspended:['⛔','লাইসেন্স বন্ধ আছে'],
    trial_expired:['⏳','১৫ দিনের ট্রায়াল শেষ হয়েছে'], missing:['🔑','লাইসেন্স কী দিন'], invalid:['⚠️','লাইসেন্স কী সঠিক নয়'], mismatch:['⚠️','এই লাইসেন্স কী অন্য ক্লায়েন্টের'], device:['📵','এই ডিভাইস অনুমোদিত নয়']
  }[reason] || ['⛔','লাইসেন্স সমস্যা'];
  const canKey = typeof LICENSE_PUBLIC_KEY!=='undefined' && LICENSE_PUBLIC_KEY && reason!=='suspended';
  statusEl.innerHTML = `
    <div style="text-align:center;max-width:400px;margin:0 auto;">
      <div style="font-size:34px;margin-bottom:8px;">${T[0]}</div>
      <div style="font-weight:800;font-size:16px;margin-bottom:10px;">${T[1]}</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.9;margin-bottom:12px;">
        ${lic?`প্রতিষ্ঠান: <b style="color:var(--ink);">${esc(lic.clientName||'-')}</b><br>${reason==='device'?'মেয়াদ':'মেয়াদ ছিল'}: <b style="color:var(--ink);">${lic.expiryDateStr?fmtDate(lic.expiryDateStr):'-'}</b><br>`:''}
        ${reason==='trial_expired'?'ট্রায়ালের ডেটা সুরক্ষিত আছে — লাইসেন্স সক্রিয় করলেই আবার সব পাবেন।<br>':''}
        ${canKey?'বিক্রেতার কাছ থেকে লাইসেন্স কী নিয়ে নিচে পেস্ট করুন।':'অ্যাপ ব্যবহার করতে লাইসেন্স সক্রিয় করা প্রয়োজন — নিচের ঠিকানায় যোগাযোগ করুন।'}
      </div>
      ${canKey?deviceIdBoxHtml()+licenseKeyBoxHtml():''}
      <div class="about-links" style="max-width:320px;margin:12px auto 0;">
        <a class="about-link" href="tel:${VENDOR.phone}">📞 ${VENDOR.phone}</a>
        <a class="about-link" href="mailto:${VENDOR.email}">✉️ ইমেইল</a>
      </div>
    </div>`;
}

/* ---- ডিভাইস রেজিস্ট্রেশন/সীমা ---- */
function getDeviceId(){
  let id = null;
  try{ id = localStorage.getItem('erp_device_id'); }catch(e){}
  if(!id){
    id = (crypto.randomUUID ? crypto.randomUUID() : 'dev-'+Math.random().toString(36).slice(2)+Date.now().toString(36));
    try{ localStorage.setItem('erp_device_id', id); }catch(e){}
  }
  return id;
}
function deviceLabel(){
  const ua = navigator.userAgent||'';
  let os = 'অজানা ডিভাইস';
  if(/android/i.test(ua)) os='অ্যান্ড্রয়েড';
  else if(/iphone|ipad|ipod/i.test(ua)) os='আইফোন/আইপ্যাড';
  else if(/windows/i.test(ua)) os='উইন্ডোজ';
  else if(/mac os/i.test(ua)) os='ম্যাক';
  else if(/linux/i.test(ua)) os='লিনাক্স';
  let browser = '';
  if(/edg\//i.test(ua)) browser='এজ';
  else if(/chrome/i.test(ua)) browser='ক্রোম';
  else if(/firefox/i.test(ua)) browser='ফায়ারফক্স';
  else if(/safari/i.test(ua)) browser='সাফারি';
  return `${os}${browser?' • '+browser:''}`;
}
/* এই ব্রাউজার/ডিভাইসটা আগে থেকে নিবন্ধিত কিনা দেখে; না থাকলে এবং সীমার মধ্যে থাকলে নতুন করে নিবন্ধন করে।
   সীমা পূর্ণ হলে ok:false — তখন বুট-স্ক্রিনেই আটকে যাবে (অ্যাপ লোড হবে না), নতুন স্লট খালি করতে
   ইতিমধ্যে-নিবন্ধিত অন্য কোনো ডিভাইস থেকে ঢুকে "সেটিংস → লাইসেন্স" থেকে একটা ডিভাইস সরাতে হবে। */
let blockedDeviceRows = [];
async function ensureDeviceRegistered(lic){
  const byId = !!(lic && Array.isArray(lic.devices) && lic.devices.length);   // আইডি-বাঁধা কী: তালিকাই সীমা
  if(!lic || (!lic.maxDevices && !byId)){ return {ok:true}; }
  const deviceId = getDeviceId();
  const docRef = fsDB.collection('erp_devices').doc(deviceId);
  let snap;
  try{ snap = await docRef.get(); }catch(err){ console.warn('ডিভাইস-তালিকা পড়া যায়নি:', err); return {ok:true}; }
  if(snap.exists){
    docRef.update({lastSeenAt:new Date().toISOString(), label:deviceLabel()}).catch(()=>{});
    return {ok:true};
  }
  let allSnap;
  try{ allSnap = await fsDB.collection('erp_devices').get(); }catch(err){ console.warn('ডিভাইস-তালিকা পড়া যায়নি:', err); return {ok:true}; }
  blockedDeviceRows = allSnap.docs.map(d=>d.data());
  if(!byId && allSnap.size >= lic.maxDevices) return {ok:false, count:allSnap.size, max:lic.maxDevices};
  try{
    await docRef.set({id:deviceId, label:deviceLabel(), firstSeenAt:new Date().toISOString(), lastSeenAt:new Date().toISOString()});
    const inc = firebase.firestore.FieldValue.increment(1);
    fsDB.collection('erp_license').doc('current').set({activeDeviceCount:inc}, {merge:true}).catch(()=>{});
  }catch(err){ console.warn('ডিভাইস নিবন্ধন ব্যর্থ:', err); }
  return {ok:true};
}
function showDeviceLimitBlockScreen(count, max){
  const statusEl = document.getElementById('bootStatus');
  statusEl.innerHTML = `
    <div style="text-align:center;max-width:400px;margin:0 auto;">
      <div style="font-size:34px;margin-bottom:8px;">📵</div>
      <div style="font-weight:800;font-size:16px;margin-bottom:10px;">এই লাইসেন্সে ডিভাইসের সীমা শেষ</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.9;margin-bottom:16px;">
        সর্বোচ্চ <b style="color:var(--ink);">${max}</b> টি ডিভাইসের অনুমতি আছে, বর্তমানে <b style="color:var(--ink);">${count}</b> টি ব্যবহৃত হচ্ছে।<br>
        এই ডিভাইসে চালাতে — ইতিমধ্যে-নিবন্ধিত অন্য কোনো ডিভাইসে গিয়ে <b>সেটিংস → লাইসেন্স</b> থেকে একটা পুরনো/অব্যবহৃত ডিভাইস সরান, অথবা বিক্রেতার সাথে যোগাযোগ করে সীমা বাড়ান।
      </div>
      <div style="font-size:12px;text-align:left;margin-bottom:12px;">${blockedDeviceRows.map(d=>`• ${esc(d.label||'অজানা')} — সর্বশেষ: ${esc(String(d.lastSeenAt||d.firstSeenAt||'').slice(0,10))}`).join('<br>')}</div>
      ${(typeof LICENSE_PUBLIC_KEY!=='undefined' && LICENSE_PUBLIC_KEY)?`<div style="font-size:12.5px;margin:6px 0;">বিক্রেতা বেশি ডিভাইসের নতুন লাইসেন্স কী দিলে এখানেই পেস্ট করুন:</div>${licenseKeyBoxHtml()}`:''}
      <div class="about-links" style="max-width:320px;margin:12px auto 0;">
        <a class="about-link" href="tel:${VENDOR.phone}">📞 ${VENDOR.phone}</a>
        <a class="about-link" href="mailto:${VENDOR.email}">✉️ ইমেইল</a>
      </div>
    </div>`;
}

/* ---- ইউজার-সংখ্যা সীমা (সেটিংস → ইউজার ম্যানেজমেন্টে নতুন ইউজার তৈরির সময় চেক হয়) ---- */
function activeUserCountNow(){ return DB.users.filter(u=>!u.disabled).length; }
function userCapExceeded(){
  if(!licenseInfo || !licenseInfo.maxUsers) return false;
  return activeUserCountNow() >= licenseInfo.maxUsers;
}
function bumpUserCounter(delta){
  if(!licenseInfo) return;
  const inc = firebase.firestore.FieldValue.increment(delta);
  fsDB.collection('erp_license').doc('current').set({activeUserCount:inc}, {merge:true}).catch(()=>{});
}

/* ---- সেটিংসে লাইসেন্স ট্যাব ---- */
function settingsLicenseHtml(){
  const lic = licenseInfo;
  if(!lic){
    return `<div class="card set-card"><h3>🔑 লাইসেন্স</h3>${deviceIdBoxHtml()}
      <div class="set-note">লাইসেন্সের তথ্য পাওয়া যায়নি — পেজ রিলোড করুন।</div></div>`;
  }
  if(lic.trial){
    const tl = daysUntil(lic.expiryDateStr);
    return `<div class="card set-card"><h3>🔑 লাইসেন্স</h3>
      <div class="sum-compact">
        <div class="sum-line"><span>অবস্থা</span><span class="pill warn">ট্রায়াল (${TRIAL_DAYS} দিন)</span></div>
        <div class="sum-line"><span>ট্রায়াল শেষ</span><b>${fmtDate(lic.expiryDateStr)}</b></div>
        <div class="sum-line"><span>বাকি দিন</span><b style="color:${tl<=3?'var(--danger-text)':'var(--warn-text)'};">${tl<=0?'আজ শেষ':tl+' দিন'}</b></div>
      </div>
      <div class="set-note">ট্রায়াল শেষ হলে বৈধ লাইসেন্স কী ছাড়া অ্যাপ চলবে না। লাইসেন্স কিনতে যোগাযোগ করুন: <b>${esc(VENDOR.phone)}</b> / <b>${esc(VENDOR.email)}</b></div>
      ${can('licenseManage')?`<details style="margin-top:10px;" open><summary style="cursor:pointer;font-weight:700;">🔑 লাইসেন্স কী বসান</summary>${deviceIdBoxHtml()}${licenseKeyBoxHtml()}</details>`:''}
    </div>`;
  }
  const left = daysUntil(lic.expiryDateStr);
  const leftColor = left==null ? 'var(--muted)' : (left<0 ? 'var(--danger-text)' : (left<=14 ? 'var(--warn-text)' : 'var(--success)'));
  return `
  <div class="card set-card">
    <h3>🔑 লাইসেন্স</h3>
    <div class="sum-compact">
      <div class="sum-line"><span>প্রতিষ্ঠান</span><b>${esc(lic.clientName||'-')}</b></div>
      <div class="sum-line"><span>লাইসেন্স নম্বর</span><b style="user-select:all;">${esc(lic.licenseNo||LICENSE_NO||'-')}</b></div>
      ${(lic.licenseNo && LICENSE_NO && lic.licenseNo!==LICENSE_NO)?'<div class="help-warn" style="font-size:12px;">⚠️ এই ইনস্টলেশনের লাইসেন্স নম্বর (config.js) ডেটাবেসের নম্বরের সাথে মেলে না — সম্ভবত অন্য ক্লায়েন্টের কপি।</div>':''}
      <div class="sum-line"><span>অবস্থা</span>${lic.status==='active'?'<span class="pill ok">সক্রিয়</span>':'<span class="pill bad">বন্ধ</span>'}</div>
      <div class="sum-line"><span>মেয়াদ</span><b>${lic.expiryDateStr?fmtDate(lic.expiryDateStr):'-'}</b></div>
      <div class="sum-line"><span>বাকি দিন</span><b style="color:${leftColor};">${left==null?'-':(left<0?'মেয়াদ শেষ':left+' দিন')}</b></div>
      <div class="sum-line"><span>ইউজার</span><b>${activeUserCountNow()} / ${lic.maxUsers||'∞'}</b></div>
      <div class="sum-line"><span>ডিভাইস</span><b><span id="licDevCount">…</span> / ${lic.maxDevices||'∞'}</b></div>
    </div>
    ${deviceIdBoxHtml()}
    <div class="set-note">মেয়াদ, সর্বোচ্চ ইউজার/ডিভাইস সংখ্যা শুধু বিক্রেতা বদলাতে পারেন। নবায়ন বা সীমা বাড়াতে যোগাযোগ করুন:
      <b>${esc(VENDOR.phone)}</b> / <b>${esc(VENDOR.email)}</b></div>
    ${(lic.viaKey && can('licenseManage'))?`<details style="margin-top:10px;"><summary style="cursor:pointer;font-weight:700;">🔄 নবায়ন — নতুন লাইসেন্স কী বসান</summary>${licenseKeyBoxHtml()}</details>`:''}
  </div>
  <div class="card set-card" style="margin-top:16px;" id="licDevicesCard"><h3>💻 নিবন্ধিত ডিভাইস</h3><div style="color:var(--muted);padding:12px;text-align:center;">লোড হচ্ছে...</div></div>`;
}
async function loadLicenseDevices(){
  const host = document.getElementById('licDevicesCard'); if(!host) return;
  let rows = [];
  try{ const snap = await fsDB.collection('erp_devices').orderBy('lastSeenAt','desc').get(); rows = snap.docs.map(d=>d.data()); }
  catch(err){ host.innerHTML = `<h3>💻 নিবন্ধিত ডিভাইস</h3><div class="help-warn">লোড করা যায়নি (${esc(userErr(err))})</div>`; return; }
  const myId = getDeviceId();
  const cnt = document.getElementById('licDevCount'); if(cnt) cnt.textContent = rows.length;
  host.innerHTML = `<h3>💻 নিবন্ধিত ডিভাইস</h3><div class="tbl-wrap"><table>
    <tr><th>ডিভাইস</th><th>প্রথম ব্যবহার</th><th>সর্বশেষ ব্যবহার</th><th></th></tr>
    ${rows.map(d=>`<tr><td>${esc(d.label||'অজানা')}${d.id===myId?' <span class="pill ok">এই ডিভাইস</span>':''}</td>
      <td>${fmtDate(d.firstSeenAt.slice(0,10))}</td><td>${fmtDate((d.lastSeenAt||d.firstSeenAt).slice(0,10))}</td>
      <td>${can('licenseManage')?`<button class="icon-btn" onclick="removeLicenseDevice('${d.id}')" title="এই ডিভাইস সরান">🗑️</button>`:''}</td></tr>`).join('')
      || `<tr><td colspan="4" style="text-align:center;color:var(--muted);">কোনো ডিভাইস নিবন্ধিত নেই</td></tr>`}
  </table></div>`;
}
function removeLicenseDevice(deviceId){
  if(!confirm('এই ডিভাইসটা তালিকা থেকে সরাবেন? ওই ডিভাইসে আবার ব্যবহার করতে চাইলে নতুন করে স্লট লাগবে।')) return;
  /* কাউন্টার আলাদা রাখা হলো: সাইন-করা কী-তে erp_license/current থাকে না, তাই একই batch-এ থাকলে মোছাটাও বাতিল হয়ে যেত */
  fireWrite(fsDB.collection('erp_devices').doc(deviceId).delete(), 'ডিভাইস সরানো');
  fsDB.collection('erp_license').doc('current').update({activeDeviceCount: firebase.firestore.FieldValue.increment(-1)}).catch(()=>{});
  logAudit('লাইসেন্স ডিভাইস সরানো', deviceId);
  setTimeout(loadLicenseDevices, 400);
}

/* ---- প্রতিদিন লগআউটের সময় ব্যাকআপ মনে করিয়ে দেওয়া (সফট-বাধ্যতামূলক) ----
   ⚠️ সততার সাথে বলা জরুরি: এটা ব্রাউজার বন্ধ করে দেওয়া/অ্যাপ ক্র্যাশ হওয়া ঠেকাতে পারে না,
   শুধু স্বাভাবিকভাবে "লগআউট" বাটনে চাপলে কার্যকর হয়। ১০০% নিশ্চিত দৈনিক ব্যাকআপের জন্য
   সার্ভার-সাইড Cloud Function লাগবে — দেখুন cloud-functions/scheduled-backup.js ও
   LICENSING_SETUP.txt। */
function todaysBackupDone(){
  const last = DB.settings && DB.settings.lastBackupAt;
  return !!(last && last.slice(0,10) === todayStr());
}
function logoutWithBackupCheck(){
  if(currentUser && hasAccess('director') && can('backup') && !todaysBackupDone()){
    openModal(`
      <h3>⬇️ আজকের ব্যাকআপ এখনো নেওয়া হয়নি</h3>
      <div style="font-size:13px;color:var(--muted);line-height:1.8;margin-bottom:12px;">
        নিরাপত্তার স্বার্থে প্রতিদিন অন্তত একটা ব্যাকআপ রাখা জরুরি। এখন ডাউনলোড করে লগআউট করুন —
        ফাইলটা পেনড্রাইভ/ক্লাউডে (গুগল ড্রাইভ ইত্যাদি) সরিয়ে রাখুন।
      </div>
      <div class="modal-actions">
        ${hasAccess('admin')?`<button class="btn btn-outline" onclick="closeModal();logout();">এড়িয়ে লগআউট (শুধু সুপার এডমিন)</button>`:''}
        <button class="btn btn-gold" onclick="backupThenLogout()">⬇️ ব্যাকআপ নিয়ে লগআউট করুন</button>
      </div>`);
  } else {
    logout();
  }
}
async function backupThenLogout(){
  closeModal();
  await downloadBackup();
  fsDB.collection('erp_settings').doc('business').set({lastBackupAt:new Date().toISOString()}, {merge:true}).catch(()=>{});
  if(DB.settings) DB.settings.lastBackupAt = new Date().toISOString();
  logout('দৈনিক ব্যাকআপ নিয়ে');
}

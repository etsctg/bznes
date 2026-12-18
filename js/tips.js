/* ================= ক্লিন স্ক্রিন: বড় নোট-লাইন লুকিয়ে "?" আইকন (মাউস-ওভারে হেল্প টিপস) + লেবেলহীন আইকনে টুলটিপ =================
   • ৬০+ অক্ষরের নোট/সাবটাইটেল → ছোট "?" আইকন; মাউস নিলে (মোবাইলে ট্যাপ করলে) পুরো লেখা দেখায়।
   • ⚠️/❌-দিয়ে-শুরু সতর্কবার্তা ও বাটন/লিংক/ইনপুটসহ অংশ লুকানো হয় না।
   • শুধু আইকনওয়ালা বাটনে (✏️ 🗑️ 👁️ …) নাম টুলটিপ হিসেবে বসে। */
const ICON_TITLES = {'✏️':'এডিট','🗑️':'মুছুন','👁️':'বিস্তারিত দেখুন','🖨️':'প্রিন্ট','📤':'শেয়ার','↩️':'ফেরত','🕓':'হিস্টোরি','🏷️':'বারকোড লেবেল','⚙️':'সেটিংস','🔄':'রিফ্রেশ','✖':'বন্ধ','✕':'বন্ধ','＋':'যোগ করুন','+':'যোগ করুন','☰':'মেনু','📷':'ক্যামেরা স্ক্যান','💾':'সংরক্ষণ','🔍':'খুঁজুন','⬇️':'ডাউনলোড','⬆️':'আপলোড','📋':'কপি','🔑':'লাইসেন্স','🔒':'পাসওয়ার্ড','🌙':'থিম বদলান','☀️':'থিম বদলান','🪟':'থিম বদলান','❓':'সাহায্য','ℹ️':'পরিচিতি','💰':'আদায়/পরিশোধ','📞':'কল','✉️':'ইমেইল','↺':'ডিফল্টে ফেরা','⏸️':'হোল্ড'};
function autoTitles(root){
  (root||document).querySelectorAll('button:not([title]):not([aria-label]), .icon-btn:not([title]), .tb-btn:not([title])').forEach(b=>{
    const t = b.textContent.trim(); if(!t || t.length>4) return;
    const name = ICON_TITLES[t] || ICON_TITLES[t.replace(/\uFE0F/g,'')]; if(name){ b.title = name; b.setAttribute('aria-label', name); }
  });
}
const NOTE_MIN = 60;
function compactNotes(root){
  (root||document).querySelectorAll('.set-note:not(.cn), .topbar .sub:not(.cn), #mainArea div[style*="color:var(--muted)"]:not(.cn), #mainArea p[style*="color:var(--muted)"]:not(.cn)').forEach(el=>{
    if(el.closest('li,td,th,.hint,details,.tbl-wrap,#bottomNav,.keep-note')) return;
    if(el.querySelector('a,button,input,select,textarea,details,.hint,table,img')) return;
    if(el.children.length>3) return;
    const txt = el.textContent.replace(/\s+/g,' ').trim();
    const isSub = el.classList.contains('sub');
    if(!txt || (!isSub && txt.length<NOTE_MIN)) return;
    if(/^[⚠❌🚫⛔]/.test(txt)) return;                       // সতর্কবার্তা সবসময় দেখা যাবে
    if(!el.classList.contains('set-note') && !isSub){          // ইনলাইন-মিউটেড টেক্সট শুধু ছোট ফন্টের হলে
      const fs = parseFloat(getComputedStyle(el).fontSize); if(fs>13.6) return;
    }
    el.classList.add('cn');
    el.innerHTML = hintIc(txt, false).replace('class="hint','class="hint cn-hint');
    el.style.cssText += ';margin:2px 0;min-height:0;padding:0;background:none;border:none;';
  });
}
(function(){
  let t = null;
  const run = ()=>{ t = null; try{ ['mainArea','modalBox'].forEach(id=>{ const e = document.getElementById(id); if(e){ compactNotes(e); autoTitles(e); } }); autoTitles(document.querySelector('.app-topbar')||document); }catch(e){ console.warn('tips:', e); } };
  document.addEventListener('DOMContentLoaded', ()=>{
    const obs = new MutationObserver(()=>{ if(!t) t = requestAnimationFrame(run); });
    ['mainArea','modalBox'].forEach(id=>{ const e = document.getElementById(id); if(e) obs.observe(e, {childList:true, subtree:true}); });
    run();
  });
})();

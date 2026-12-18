/* ================= মোবাইল-অ্যাপের মতো: নিচের ট্যাব-বার + কম-লেখার বাটন ================= */
const BN_ITEMS = [
  {key:'dashboard', ic:'🏠', label:'হোম'},
  {key:'sales',     ic:'🧾', label:'বিক্রয়'},
  {key:'__add',     ic:'＋', label:'নতুন'},
  {key:'stock',     ic:'📦', label:'স্টক'},
  {key:'__more',    ic:'☰',  label:'আরও'}
];
function buildBottomNav(){
  let nav = document.getElementById('bottomNav');
  if(!nav){ nav = document.createElement('nav'); nav.id = 'bottomNav'; document.body.appendChild(nav); }
  nav.innerHTML = BN_ITEMS.map(i=>{
    if(i.key==='__add') return `<button class="bn bn-add" onclick="openQuickSheet()" aria-label="নতুন এন্ট্রি"><span class="bi">＋</span></button>`;
    if(i.key==='__more') return `<button class="bn" id="bn-more" onclick="toggleSidebarMobile()"><span class="bi">☰</span><span>আরও</span></button>`;
    return `<button class="bn" id="bn-${i.key}" onclick="renderPage('${i.key}')"><span class="bi">${i.ic}</span><span>${i.label}</span></button>`;
  }).join('');
  let qs = document.getElementById('quickSheet');
  if(!qs){ qs = document.createElement('div'); qs.id = 'quickSheet'; qs.onclick = e=>{ if(e.target===qs) closeQuickSheet(); }; document.body.appendChild(qs); }
  syncBottomNav(typeof currentPage!=='undefined' ? currentPage : 'dashboard');
}
function syncBottomNav(key){
  document.querySelectorAll('#bottomNav .bn').forEach(b=>b.classList.remove('active'));
  const b = document.getElementById('bn-'+key); if(b) b.classList.add('active');
}
function openQuickSheet(){
  const qs = document.getElementById('quickSheet'); if(!qs) return;
  qs.innerHTML = `<div class="qs">
    <button onclick="closeQuickSheet();openSaleModal()"><span class="qi">🧾</span>নতুন বিক্রয়</button>
    ${hasAccess('manager')?`<button onclick="closeQuickSheet();openPurchaseModal()"><span class="qi">🛒</span>নতুন ক্রয়</button>
    <button onclick="closeQuickSheet();renderPage('expenses');setTimeout(openExpenseModal,60)"><span class="qi">💵</span>খরচ যোগ</button>`:''}
    <button class="qs-cancel" onclick="closeQuickSheet()">বাতিল</button></div>`;
  qs.classList.add('show');
}
function closeQuickSheet(){ const qs = document.getElementById('quickSheet'); if(qs) qs.classList.remove('show'); }

/* ইমোজি দিয়ে শুরু হওয়া ছোট বাটন → মোবাইলে শুধু আইকন (CSS .dc-tx লুকায়); নাম থাকে title/aria-label-এ */
const DC_RE = /^((?:\p{Extended_Pictographic}[\uFE0F\u200D]*)+)\s+(.{1,18})$/u;
function declutterButtons(root){
  (root||document).querySelectorAll('.small-btn:not(.dc)').forEach(b=>{
    if(b.children.length) return;
    const m = DC_RE.exec(b.textContent.trim()); if(!m) return;
    b.classList.add('dc'); b.title = m[2]; b.setAttribute('aria-label', m[2]);
    b.innerHTML = `<span class="dc-ic">${m[1]}</span><span class="dc-tx">${m[2]}</span>`;
  });
}
(function(){
  let t = null;
  const run = ()=>{ t = null; try{ declutterButtons(document.getElementById('mainArea')); }catch(e){} };
  document.addEventListener('DOMContentLoaded', ()=>{
    const m = document.getElementById('mainArea'); if(!m) return;
    new MutationObserver(()=>{ if(!t) t = requestAnimationFrame(run); }).observe(m, {childList:true, subtree:true});
  });
})();

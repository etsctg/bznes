/* ================= পেমেন্ট মাধ্যম: নগদ / ব্যাংক / কার্ড / মোবাইল ব্যাংকিং (বিকাশ, নগদ, রকেট…) =================
   প্রতিটি লেনদেনে (বিক্রয়, ক্রয়, বাকি জমা/পরিশোধ, খরচ) মাধ্যম রাখা হয়। ক্যাশবুকে "নগদ" একদিকে, বাকি সব (ব্যাংক/কার্ড/মোবাইল ব্যাংকিং)
   "ব্যাংক" হিসেবে আলাদা হিসাবে যায়; মোট = নগদ + ব্যাংক। আগের এন্ট্রিতে মাধ্যম না থাকলে "নগদ" ধরা হয়। */
const PAY_METHODS = [['cash','💵 নগদ'],['bank','🏦 ব্যাংক'],['card','💳 কার্ড'],['mfs','📱 মোবাইল ব্যাংকিং']];
const MFS_CHANNELS = ['বিকাশ','নগদ','রকেট','উপায়','অন্যান্য'];
function payMethodHtml(prefix, method, channel){
  method = method || 'cash';
  return `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:8px;">
    <div style="flex:1 1 150px;"><label>পেমেন্ট মাধ্যম</label><select id="${prefix}_pm" onchange="payMethodChange('${prefix}')">${PAY_METHODS.map(([k,l])=>`<option value="${k}" ${k===method?'selected':''}>${l}</option>`).join('')}</select></div>
    <div id="${prefix}_pcWrap" style="flex:1 1 150px;${method==='mfs'?'':'display:none;'}"><label>কোন সেবা</label><select id="${prefix}_pc">${MFS_CHANNELS.map(c=>`<option ${c===channel?'selected':''}>${c}</option>`).join('')}</select></div>
  </div>`;
}
function payMethodChange(prefix){ const m = document.getElementById(prefix+'_pm').value, w = document.getElementById(prefix+'_pcWrap'); if(w) w.style.display = m==='mfs' ? '' : 'none'; }
function readPayMethod(prefix){
  const el = document.getElementById(prefix+'_pm'); if(!el) return {payMethod:'cash'};
  return el.value==='mfs' ? {payMethod:'mfs', payChannel:document.getElementById(prefix+'_pc').value} : {payMethod:el.value};
}
function setPayMethod(prefix, method, channel){
  const el = document.getElementById(prefix+'_pm'); if(!el) return;
  el.value = method || 'cash'; payMethodChange(prefix);
  const c = document.getElementById(prefix+'_pc'); if(c && channel) c.value = channel;
}
function payModeOf(rec){ return rec && rec.payMethod && rec.payMethod!=='cash' ? 'bank' : 'cash'; }
function payLabel(rec){
  const m = (rec && rec.payMethod) || 'cash';
  if(m==='cash') return 'নগদ'; if(m==='bank') return 'ব্যাংক'; if(m==='card') return 'কার্ড';
  return (rec.payChannel||'মোবাইল ব্যাংকিং')+' (মোবাইল ব্যাংকিং)';
}
/* তালিকায় দেখানোর ছোট লেখা: নগদ, অথবা ব্যাংক (কার্ড/বিকাশ…) */
function payTag(rec){
  if(payModeOf(rec)==='cash') return '💵 ক্যাশ';
  const m = rec.payMethod;
  return '🏦 ব্যাংক' + (m==='card' ? ' · কার্ড' : (m==='mfs' ? ' · '+(rec.payChannel||'মোবাইল') : ''));
}

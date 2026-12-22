/* migrate-319.js — ৩.১৮ → ৩.১৯ ডেটা মাইগ্রেশন (ধাপ ১)
   কী করে: প্রতিটি পণ্যের বর্তমান স্টকের জন্য erp_stock_ledger-এ একটি "ওপেনিং" এন্ট্রি বসায় (ID নির্ধারিত: opening:MIG319:<পণ্য>:-:0)।
   যা করে না: পণ্যের stock, দাম, বিক্রয়/ক্রয় ইতিহাস, কাস্টমার/সাপ্লায়ার কিছুই বদলায় না — শুধু নতুন ডকুমেন্ট যোগ হয়।
   নিরাপত্তা: (১) আগে পূর্ণ ব্যাকআপ ডাউনলোড বাধ্যতামূলক (২) আবার চালালে ডুপ্লিকেট হয় না (৩) রোলব্যাক = refId 'MIG319' এন্ট্রিগুলো মোছা। */
(function(){
  const REF = 'MIG319', MARK = 'migration_3_19';
  /* লেজারের বর্তমান নেট (মাইগ্রেশন-এন্ট্রি বাদে) ও ইতিমধ্যে হওয়া মাইগ্রেশন-এন্ট্রি — পণ্য-ভিত্তিক */
  async function ledgerState(){
    const snap = await fsDB.collection(Ledger.COLL).get();
    const net = {}, done = {};
    snap.forEach(d=>{ const x = d.data(); if(x.affectsStock===false) return; const pid = String(x.productId);
      if(x.refId===REF) done[pid] = 1;
      else net[pid] = UE.add(net[pid]||0, UE.sub(x.stockIn||0, x.stockOut||0, 6), 6); });
    return {net, done};
  }
  /* প্রতি পণ্যে প্রয়োজনীয় ব্যালান্সিং এন্ট্রি = বর্তমান স্টক − লেজার-নেট
     (ধাপ ২ ডিপ্লয়ের পর কিছু লেনদেন আগেই হয়ে গেলেও লেজার-নেট = স্টক মিলে যায়) */
  async function plan(){
    const st = await ledgerState(); const prods = DB.products || [];
    const toCreate = [], already = [], zero = [], tileMissing = [];
    prods.forEach(p=>{
      const stock = Number(p.stock)||0, net = st.net[String(p.id)]||0, need = UE.sub(stock, net, 6);
      if(st.done[String(p.id)]) already.push(p.id);
      else if(Math.abs(need) < 1e-9) zero.push(p.id);
      else toCreate.push({p, need});
      if(p.conv && p.conv.type==='tile' && !(p.conv.tile && p.conv.tile.sftPerPiece>0)) tileMissing.push(p.id);
    });
    const negative = toCreate.filter(x=>x.need<0);
    return {total:prods.length, toCreate, already, zero, negative, tileMissing};
  }
  window.migrate319Plan = plan;

  window.migrate319Run = async function(){
    if(!currentUser || currentUser.role!=='admin'){ alert('মাইগ্রেশন শুধু সুপার এডমিন চালাতে পারেন।'); return; }
    if(!navigator.onLine){ alert('ইন্টারনেট সংযোগ লাগবে।'); return; }
    const pl = await plan();
    const msg = `মাইগ্রেশনের হিসাব:\n• মোট পণ্য: ${pl.total}\n• নতুন ওপেনিং এন্ট্রি হবে: ${pl.toCreate.length}\n• আগেই হয়েছে: ${pl.already.length}\n• ইতিমধ্যে লেজারে মিলে আছে/শূন্য (বাদ): ${pl.zero.length}\n• এর মধ্যে সংশোধনী (স্টকের চেয়ে লেজার বেশি, আউট-এন্ট্রি): ${pl.negative.length}\n\nএটি কোনো পণ্য, স্টক বা লেনদেন বদলায় না। আগে পূর্ণ ব্যাকআপ ডাউনলোড হবে। চালিয়ে যাবেন?`;
    if(!pl.toCreate.length){ alert(msg + '\n\nনতুন কিছু তৈরি করার নেই।'); return; }
    if(!confirm(msg)) return;
    toast('⏳ আগে ব্যাকআপ নেওয়া হচ্ছে...');
    try{ await downloadBackup(); }catch(e){ alert('ব্যাকআপ ব্যর্থ — মাইগ্রেশন বন্ধ।'); return; }
    if(!confirm('ব্যাকআপ ফাইলটি ডাউনলোড হয়েছে কিনা দেখে নিন। এবার মাইগ্রেশন শুরু করবেন?')) return;
    let created = 0;
    try{
      const date = todayStr();
      for(let i=0;i<pl.toCreate.length;i+=400){
        const batch = fsDB.batch();
        pl.toCreate.slice(i,i+400).forEach(({p, need})=>{
          const e = Ledger.buildEntry({type: need>0?'opening':'adjustment', direction: need>0?'in':'out', id: Ledger.ledgerId('opening', REF, p.id, '-', 0), refId:REF, refType:'migration', productId:p.id, baseQty:Math.abs(need), unit:p.unit||'', unitCost:p.buyPrice||0, date, dp:6, note:'৩.১৯ মাইগ্রেশন — বিদ্যমান স্টকের সাথে লেজার মেলানো'}, currentUser.username||currentUser.name);
          batch.set(fsDB.collection(Ledger.COLL).doc(e.id), {...e, runningBalance: Number(p.stock)||0, balanceApprox:false});
          created++;
        });
        await batch.commit();
      }
      await fsDB.collection('erp_settings').doc(MARK).set({done:true, at:new Date().toISOString(), by:currentUser.name||'', created, negativeSkipped:pl.negative.length});
      logAudit('৩.১৯ মাইগ্রেশন', `${created}টি ওপেনিং লেজার এন্ট্রি`);
      alert(`✅ সম্পন্ন — ${created}টি এন্ট্রি তৈরি হয়েছে। আগের কোনো ডেটা বদলায়নি।`);
    }catch(err){
      alert('মাইগ্রেশন মাঝপথে থেমেছে ('+userErr(err)+'). আবার চালালে যা বাকি তা-ই তৈরি হবে, ডুপ্লিকেট হবে না।');
    }
  };
  window.migrate319Rollback = async function(){
    if(!currentUser || currentUser.role!=='admin'){ alert('শুধু সুপার এডমিন।'); return; }
    if(!confirm('৩.১৯ মাইগ্রেশনের ওপেনিং লেজার এন্ট্রিগুলো মুছে ফেলা হবে (পণ্য/লেনদেন বদলাবে না)। চালিয়ে যাবেন?')) return;
    const snap = await fsDB.collection(Ledger.COLL).where('refId','==',REF).get();
    const docs = snap.docs;
    for(let i=0;i<docs.length;i+=400){ const b = fsDB.batch(); docs.slice(i,i+400).forEach(d=>b.delete(d.ref)); await b.commit(); }
    try{ await fsDB.collection('erp_settings').doc(MARK).delete(); }catch(e){}
    logAudit('৩.১৯ মাইগ্রেশন রোলব্যাক', `${docs.length}টি এন্ট্রি`);
    alert(`${docs.length}টি এন্ট্রি মোছা হয়েছে।`);
  };
})();

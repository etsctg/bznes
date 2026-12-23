(function(){
  const seed = window.__seed || {}; const MODE = window.__MODE;
  const data = Object.assign({}, seed.docs||{}); window.__oplog=[]; const log = s=>window.__oplog.push(s);
  const deniedPrefix = (seed.denied||[]);
  const isDenied = c => deniedPrefix.some(p=>c===p);
  const permErr = c => { const e=new Error('Missing or insufficient permissions.'); e.code='permission-denied'; return e; };
  const key=(c,i)=>c+'/'+i;
  const mkSnap=(c,i)=>({id:i, exists:key(c,i) in data, data:()=>data[key(c,i)], ref:{id:i}});
  const docsOf=c=>Object.keys(data).filter(k=>k.startsWith(c+'/')).map(k=>mkSnap(c,k.slice(c.length+1)));
  const qSnap=(c,filter)=>{ let ds=docsOf(c); if(filter) ds=ds.filter(filter); return {empty:!ds.length,size:ds.length,docs:ds,forEach:f=>ds.forEach(f)}; };
  function query(c, filters){ const q={
    limit:()=>q, orderBy:()=>q, where:(f,op,v)=>query(c, filters.concat([(d)=>{const x=d.data()[f]; return op==='=='?x===v: op==='>='?x>=v: op==='<='?x<=v: true;}])),
    get:async()=>{ log('get '+c); if((seed.hangGets||[]).includes(c)) return new Promise(()=>{}); if(isDenied(c)) throw permErr(c); return qSnap(c,d=>filters.every(f=>f(d))); },
    onSnapshot:(cb,err)=>{ log('listen '+c); setTimeout(()=>{ if(isDenied(c)){ err&&err(permErr(c)); } else cb(qSnap(c,d=>filters.every(f=>f(d)))); },5); return ()=>{}; } }; return q; }
  const FV={serverTimestamp:()=>({toDate:()=>new Date(), __ts:1}), increment:n=>({__inc:n}), delete:()=>({__del:1}), arrayUnion:(...a)=>({__au:a})};
  const apply=(c,i,v,merge)=>{ const cur=data[key(c,i)]||{}; const base=merge?{...cur}:{}; Object.keys(v).forEach(k=>{ const x=v[k]; base[k]= x&&x.__inc!=null ? (cur[k]||0)+x.__inc : (x&&x.__ts ? {toDate:()=>new Date()} : x); }); data[key(c,i)]=base; };
  function docRef(c,i){ i=String(i==null?('auto'+Math.random().toString(36).slice(2,8)):i); return { id:i, path:c+'/'+i,
    get:async()=>{ log('getdoc '+c+'/'+i); if((seed.hangGets||[]).includes(c)) return new Promise(()=>{}); if(isDenied(c)) throw permErr(c); return mkSnap(c,i); },
    set:async(v,o)=>{ log('set '+c+'/'+i); if(isDenied(c)) throw permErr(c); apply(c,i,v,o&&o.merge); }, update:async v=>{ if(isDenied(c)) throw permErr(c); apply(c,i,v,true); }, delete:async()=>{ delete data[key(c,i)]; },
    onSnapshot:(cb,err)=>{ log('listendoc '+c+'/'+i); setTimeout(()=>{ if(isDenied(c)) err&&err(permErr(c)); else cb(mkSnap(c,i)); },5); return ()=>{}; } }; }
  const db={ settings(){}, enablePersistence:()=>{ log('enablePersistence'); return seed.persistHang ? new Promise(()=>{}) : Promise.resolve(); }, collection:c=>({ doc:i=>docRef(c,i), ...query(c,[]) }),
    batch:()=>{ const w=[]; return {set:(r,v,o)=>w.push(()=>apply(r.path.split('/')[0],r.id,v,o&&o.merge)), update:(r,v)=>w.push(()=>apply(r.path.split('/')[0],r.id,v,true)), delete:r=>w.push(()=>delete data[r.path]), commit:async()=>w.forEach(f=>f())}; },
    runTransaction:async fn=>{ const w=[]; const tx={get:async r=>mkSnap(r.path.split('/')[0],r.id), set:(r,v,o)=>w.push(()=>apply(r.path.split('/')[0],r.id,v,o&&o.merge)), update:(r,v)=>w.push(()=>apply(r.path.split('/')[0],r.id,v,true)), delete:r=>w.push(()=>delete data[r.path])}; const res=await fn(tx); w.forEach(f=>f()); return res; } };
  const user = seed.signedIn===false ? null : {email:seed.email||'shop@x.com', isAnonymous:false, uid:'u1'};
  const auth={ currentUser:user, onAuthStateChanged:cb=>{ setTimeout(()=>cb(auth.currentUser),5); return ()=>{}; }, signInWithEmailAndPassword:async(e)=>{ auth.currentUser={email:e,isAnonymous:false}; }, signOut:async()=>{ auth.currentUser=null; }, signInAnonymously:async()=>{} };
  const fs=()=>db; fs.FieldValue=FV; fs.Timestamp={fromDate:d=>({toDate:()=>d})};
  window.firebase={ initializeApp:c=>{ log('initializeApp '+c.projectId); return {}; }, auth:()=>auth, firestore:fs, appCheck:()=>({activate(){}}) };
  window.__fbdata = data;
})();

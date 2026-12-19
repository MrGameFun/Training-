const C="trk-v114",F=["./","index.html","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon.png","js/share.js"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:"reload"})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
 if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;
 e.respondWith((async()=>{
  const cache=await caches.open(C);
  const net=fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok)cache.put(e.request,r.clone());return r});
  const wait=new Promise(res=>setTimeout(()=>res(null),3000));
  let r=null;
  try{r=await Promise.race([net,wait])}catch(err){}
  if(r&&r.ok)return r;
  const m=await cache.match(e.request,{ignoreSearch:true});
  if(m)return m;
  if(r)return r;
  try{return await net}catch(err){return Response.error()}
 })());
});

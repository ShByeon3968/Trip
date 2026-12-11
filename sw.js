/* 오프라인 캐시. 파일을 바꿔 올리면 build가 버전을 새로 매겨요(수동이면 V 값만 바꿔도 됩니다). */
const V="fk27-bdc444cf2c",FILES=["./", "index.html", "app.js", "trip-data.js", "photos.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "img/artm.webp", "img/canal.webp", "img/castle.webp", "img/donut.webp", "img/ezo.webp", "img/ferry.webp", "img/grill.webp", "img/gyukatsu.webp", "img/gyutan.webp", "img/hamb.webp", "img/hitsu.webp", "img/hstn.webp", "img/kihin.webp", "img/kushida.webp", "img/maguro.webp", "img/mina.webp", "img/momochi.webp", "img/motsu.webp", "img/ohori.webp", "img/okono.webp", "img/port.webp", "img/sando.webp", "img/seiryu.webp", "img/sumi.webp", "img/sushi.webp", "img/tocho.webp", "img/tonteki.webp", "img/tower.webp", "img/udon.webp", "img/unadon.webp", "img/yatai.webp"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const put=(r,res)=>{if(res&&res.ok){const c=res.clone();caches.open(V).then(k=>k.put(r,c))}return res};
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==location.origin)return;
 if(r.mode==="navigate"){e.respondWith(fetch(r).then(res=>put("./",res)).catch(()=>caches.match("./",{ignoreSearch:true}).then(x=>x||caches.match("index.html"))));return}
 if(/\.(js|json|webmanifest)$/.test(u.pathname)){e.respondWith(fetch(r).then(res=>put(r,res)).catch(()=>caches.match(r,{ignoreSearch:true})));return}
 e.respondWith(caches.match(r).then(x=>x||fetch(r).then(res=>put(r,res))))});

const version='tg-local-1'
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(version)
 const page=await fetch('/')
 
 await c.put('/',page)
 await c.addAll([/*build-assets*/'/manifest.webmanifest','/icon192.png','/icon512.png'])
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('tg-')&&k!==version)await caches.delete(k);await self.clients.claim()})()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(u.origin!==location.origin||e.request.method!=='GET'||u.pathname.startsWith('/v1')||u.pathname.endsWith('.apk'))return
 e.respondWith((async()=>{
 const cache=await caches.open(version)
 const cached=await cache.match(e.request)
 if(cached&&u.pathname.startsWith('/assets/'))return cached
 try{const r=await fetch(e.request);if(r.ok)await cache.put(e.request,r.clone());return r}catch{return cached||Response.error()}
 })())
})


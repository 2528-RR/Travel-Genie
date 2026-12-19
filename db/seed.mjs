import fs from 'node:fs'
const route=JSON.parse(fs.readFileSync('db/route.json','utf8')).routes[0].geometry.coordinates
const points=route.filter((_,i)=>i%55===0||i===route.length-1).flatMap(([x,y])=>[y,x]).join(',')
const area='(around:1800,'+points+')'
const query='[out:json][timeout:75];(nwr["name"]["amenity"~"^(restaurant|cafe|fuel|hospital|police|pharmacy)$"]'+area+';nwr["name"]["tourism"~"^(hotel|attraction|viewpoint|museum|guest_house)$"]'+area+';);out center;'
for(let host of ['overpass-api.de','overpass.kumi.systems','overpass.private.coffee'])try{
let r=await fetch('https://'+host+'/api/interpreter?data='+encodeURIComponent(query),{headers:{'user-agent':'TravelGenie/0.1 local development'},signal:AbortSignal.timeout(95000)})
console.log(host,r.status);let j=await r.json();if(j.elements.length){console.log(j.elements.length);fs.writeFileSync('db/places.json',JSON.stringify(j));break}
}catch(e){console.log(e.message)}

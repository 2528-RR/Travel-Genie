// Bounded, non-persistent spatial index for the public, guest-only service.
export class Preview {
 places=new Map<string,any>()
 cells=new Map<string,Set<string>>()
 cache=new Map<string,{body:any,expires:number,bytes:number}>()
 bytes=0
 get(id:string){const v=this.cache.get(id);return v&&v.expires>Date.now()?v:undefined}
 store(id:string,body:any,expires:number){
 const bytes=Buffer.byteLength(JSON.stringify(body))
 if(bytes>8_000_000)return
 const old=this.cache.get(id);if(old)this.bytes-=old.bytes
 this.cache.set(id,{body,expires,bytes});this.bytes+=bytes
 while(this.bytes>15_000_000||this.cache.size>1200){
 const [key,v]=this.cache.entries().next().value!
 this.cache.delete(key);this.bytes-=v.bytes
 }
 }
 ingest(rows:any[]){
 for(const p of rows){
 const key=Math.floor(p.lon*20)+':'+Math.floor(p.lat*20)
 if(!this.cells.has(key))this.cells.set(key,new Set())
 this.cells.get(key)!.add(p.id)
 this.places.set(p.id,{...p,key,days:0,stars:null,n:0})
 if(this.places.size>20000){
 const [id,v]=this.places.entries().next().value!
 this.places.delete(id);this.cells.get(v.key)?.delete(id)
 if(!this.cells.get(v.key)?.size)this.cells.delete(v.key)
 }
 }}
 search(q:string){
 const hits:any[]=[]
 for(const p of this.places.values()){
 if(p.name.toLowerCase().includes(q)||Object.keys(p.tags).some(k=>k.startsWith('name:')&&p.tags[k].toLowerCase().includes(q)))hits.push(p)
 if(hits.length>=30)break
 }
 return hits
 }
 around(geometry:any,radius:number){
 const line:number[][]=geometry.type==='Point'?[geometry.coordinates,geometry.coordinates]:geometry.coordinates
 const best=new Map<string,any>()
 let total=0
 for(let i=1;i<line.length;i++){
 const [x,y]=line[i-1],[u,v]=line[i],mx=111320*Math.cos((y+v)*Math.PI/360),my=111195
 const dx=(u-x)*mx,dy=(v-y)*my,len=Math.hypot(dx,dy)
 const pad=radius/80000
 const minX=Math.floor(20*(Math.min(x,u)-pad)),maxX=Math.floor(20*(Math.max(x,u)+pad))
 const minY=Math.floor(20*(Math.min(y,v)-pad)),maxY=Math.floor(20*(Math.max(y,v)+pad))
 for(let col=minX;col<=maxX;col++)for(let row=minY;row<=maxY;row++){
 const bucket=this.cells.get(col+':'+row)
 if(!bucket)continue
 for(const id of bucket){
 const p=this.places.get(id)
 if(!p)continue
 const px=(p.lon-x)*mx,py=(p.lat-y)*my
 const ratio=len?Math.min(1,Math.max(0,(px*dx+py*dy)/(len*len))):0
 const distance=Math.hypot(px-dx*ratio,py-dy*ratio)
 if(distance<=radius&&(!best.has(id)||best.get(id).distance>distance))best.set(id,{distance,position:total+ratio*len})
 }}
 total+=len
 }
 return [...best].map(([id,b])=>({...this.places.get(id),distance:b.distance,position:b.position/(total||1)})).sort((a,b)=>a.distance-b.distance).slice(0,3000)
 }
}

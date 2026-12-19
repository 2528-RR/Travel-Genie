// Optional built-in browser inference. Never trigger a model download implicitly.
const api=(globalThis as any).LanguageModel
export async function canUseBrowserAI(){
 try{return !!api&&(await api.availability())==='available'}catch{return false}
}
export async function browserIntent(message:string,history:unknown,points:string[]){
 if(!await canUseBrowserAI())return
 let session
 try{
 session=await api.create()
 const text=await session.prompt('Interpret the newest travel request. Output only JSON with action (route,area,nearby,recommend,waypoint,reverse,more,answer,clarify,add), origin, destination, via (array), area, types (array of cafe,hotel,restaurant,museum,attraction,viewpoint,fuel,park,place_of_worship), segment (start,middle,end), diet (vegetarian,vegan), mode (car,bike,walk,transit), accessible (boolean), open (boolean), index (1-based) and reply. Use original place names. Never assume endpoints. If the user asks for a route, choose route even when an endpoint is absent. For stops on the path use recommend. Use area for discovery around a named location. For follow ups keep relevant filters. For general conversation use answer with a brief reply in their own language. Do not invent places, distances, times, prices or reviews. Omit unused fields. Data: '+JSON.stringify({points,history,message}),{signal:AbortSignal.timeout(12000)})
 const plan=JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1))
 if(['area','route','recommend','waypoint','nearby','reverse','answer','clarify','more','add'].includes(plan.action))return plan
 }catch{return undefined}finally{session?.destroy()}
}

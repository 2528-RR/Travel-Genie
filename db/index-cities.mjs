// Pass the extracted cities500.txt and admin1CodesASCII.txt from GeoNames.
import fs from 'node:fs'
const [cityFile,stateFile]=process.argv.slice(2)
const states=new Map(fs.readFileSync(stateFile,'utf8').split(/\r?\n/).map(line=>line.split('\t').slice(0,2)))
const list=[]
for(const row of fs.readFileSync(cityFile,'utf8').split(/\r?\n/)){
 const [id,n,ascii,alt,y,x,,kind,country,,state,,,,pop]=row.split('\t')
 if(country!=='IN'||!kind.startsWith('PPL'))continue
 const names=[...new Set([n,ascii,...alt.split(',')].filter(a=>a.length>=2&&a.length<70&&/^[\p{Script=Latin}\p{Mark}\p{Number}\s.()'-\u0900-\u0dff\u0600-\u06ff]+$/u.test(a)))]
 list.push([+id,ascii,states.get('IN.'+state)||'India',+y,+x,+pop,names])
}
if(list.length<1000)throw Error('Incomplete India data')
fs.writeFileSync('db/india.json',JSON.stringify(list.sort((a,b)=>b[5]-a[5])))
console.log(list.length,'populated places')

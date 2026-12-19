import {execFileSync} from 'node:child_process'
if(process.env.RENDER==='true'&&process.env.GUEST_ONLY==='1'&&!process.env.DATABASE_URL){
 execFileSync(process.execPath,['--import','tsx','server/db.ts'],{stdio:'inherit',env:{...process.env,GENIE_PREPARE:'1'}})
 console.log('Prepared guest PostGIS dataset')
}

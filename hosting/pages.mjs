// Generate a read-only Pages site. Keep the SQLite cache outside the upload directory.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'

import {cubeReader} from './cube.mjs'

const read = name => readFileSync(name,'utf8')
mkdirSync('.cache',{recursive:true})
const sql = new DatabaseSync('.cache/encore.sqlite')
sql.exec(read('hosting/drizzle/0000_calendar.sql'))
const db = {prepare(query){
  const s=sql.prepare(query)
  return {all:()=>({results:s.all()}),bind:(...params)=>({run:()=>s.run(...params)})}
}}
const seed=JSON.parse(read('web/data.js').slice(12,-1))
const source='const assets={},seed='+JSON.stringify(seed)+';\n'+read('hosting/worker.mjs')+'\nexport {update,payload}'
const {update,payload}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
const snapshot=process.argv.includes('--snapshot')
let data=seed
if (!snapshot){
  const builtin=globalThis.fetch
  let cube
  globalThis.fetch=async (url,options)=>{
    try{return await builtin(url,options)}
    catch(e){
      if(new URL(url).origin!=='https://www.cubeent.co.kr'||e.cause?.code!=='UNABLE_TO_VERIFY_LEAF_SIGNATURE')throw e
      cube??=cubeReader()
      return (await cube)(url,{...options,signal:AbortSignal.timeout(9500)})
    }
  }
  const rows=await update(db,'2h')
  globalThis.fetch=builtin
  const ok=rows.filter(r=>!r.error&&r.entries>0)
  console.log('Columns read:',ok.length,'/',rows.length)
  console.log('Missing columns:',rows.filter(r=>!ok.includes(r)).map(r=>r.source))
  assert.ok(ok.length,'No successful sources. Keep previous deployment.')
  data=await payload(db)
  console.log('Photos:',data.PhotoSummary)
}
sql.close()
data.Pages=true
assert.equal(new Set(data.Events.map(e=>e.ID)).size,data.Events.length)
for(const e of data.Events){
  for(const row of [e,...(e.Tickets||[])]){
    assert.ok(row.Refs?.length,'Missing evidence')
    for(const ref of row.Refs){
      const n=data.Notices[ref],s=data.Sources.find(s=>s.ID===n?.Source)
      assert.ok(n&&s&&n.URL.startsWith(s.Prefix)&&n.URL.startsWith('https://'),'Invalid notice '+ref)
    }
  }
}
assert.ok(!existsSync('public') || !process.env.GITHUB_ACTIONS,'Clean output directory required')
mkdirSync('public/api',{recursive:true})
for (const file of ['index.html','app.js','style.css','icon.png','manifest.webmanifest'])
  copyFileSync('web/'+file,'public/'+file)
const json=JSON.stringify(data)
writeFileSync('public/api/v1.json',json)
writeFileSync('public/data.js','window.SEED='+json+';')
console.log(data.Groups.length,'artists,',data.Events.length,'unique events verified')

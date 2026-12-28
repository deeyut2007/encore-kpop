// Integration test with a controlled clock. All upstream data is synthetic.
// No real keys, account, public URL serving test content or network are required.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const read = f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')
const sql = new DatabaseSync(':memory:')
sql.exec(read('hosting/drizzle/0000_calendar.sql'))
const DB = {prepare(q){
 const s=sql.prepare(q)
 return {all:()=>({results:s.all()}),bind:(...args)=>({run:()=>s.run(...args)})}
}}
const seed=JSON.parse(read('web/data.js').slice(12,-1))
const code='const assets={},seed='+JSON.stringify(seed)+';\n'+read('hosting/worker.mjs')
const backend=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
const google=read('deploy/google-timer/Encore.gs')
assert(google.includes('.everyHours(2).create()'))
const start=Date.UTC(2027,5,1,0,30)
const OriginalDate=Date
let now=start, calls=0
globalThis.Date=class extends OriginalDate{
 constructor(...args){super(...(args.length?args:[now]))}
 static now(){return now}
}
const hit=(r)=>backend.fetch(r,{DB},{waitUntil:()=>{throw Error('The read should not need a background fetch')}})
const get=async()=>await(await hit(new Request('https://example.invalid/api/v1'))).json()
const url='https://encore.example.invalid/api/sync'
globalThis.fetch=async (u,init)=>{
 if(u===url){
  assert.equal(init.headers['OAI-Sites-Authorization'],'Bearer test-only')
  calls++
  return hit(new Request(u,init))
 }
 assert(!init.headers['OAI-Sites-Authorization'])
 if(u==='https://www.jype.com/en/Artist'&&calls!==3)
  return new Response('<div class="artist_item"><strong>ITZY</strong><img src="https://d1meds70430yck.cloudfront.net/'+(calls===1?'first':'second')+'.jpg"></div>')
 if(u==='https://www.tbs.co.jp/cdtv_livelive/'&&calls!==3){
  const rows=[{'@type':'TVSeries',name:'QA synthetic'},{'@type':'BroadcastEvent',startDate:'2027-06-08T'+(calls===1?'10':'11')+':00:00+09:00'},{'@type':'ItemList','@id':'#performerList',itemListElement:[{item:{name:'NiziU'}}]}]
  return new Response('<script type="application/ld+json">'+JSON.stringify({'@graph':rows})+'</script>')
 }
 return new Response('Unavailable',{status:503})
}
// Capture the real Apps Script request and pass it to the asynchronous
// Worker, then feed the response back into the synchronous Google parser.
async function tick(){
 const pending=new Error('pending')
 let params,result
 const sender=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'test-only'})},
 UrlFetchApp:{fetch(u,o){params={u,o};if(!result)throw pending;return result}}})
 vm.runInContext(google,sender)
 assert.throws(()=>sender.pullEncore_('2h'),e=>e===pending)
 const {u,o}=params
 assert.equal(u,url)
 assert.equal(o.headers['X-Encore-Refresh'],'2h')
 const response=await fetch(u,{method:o.method,headers:o.headers}),body=await response.text()
 result={getResponseCode:()=>response.status,getContentText:()=>body}
 return sender.pullEncore_('2h')
}
for(let i=0;i<12;i++){
 now=start+i*7200000
 if(i===2)await assert.rejects(tick(),/未能读取官方栏目/)
 else await tick()
 const data=await get()
 assert.equal(Date.parse(data.BackgroundAt),i===2?now-7200000:now)
 assert.equal(Date.parse(data.PhotosChecked),now)
 assert.equal(data.Events.length,seed.Events.length+1)
 const event=data.Events.find(e=>e.Title==='QA synthetic')
 assert(event.At.endsWith(i===0?'10:00':'11:00'))
 assert.equal(data.History[event.ID].length,i===0?0:1)
 const g=data.Groups.find(g=>g.ID==='itzy')
 assert(g.Photo.endsWith(i===0?'first.jpg':'second.jpg'))
 assert.equal(Boolean(g.PhotoError),i===2)
 assert.equal(data.PhotoSummary.changed,i<2?1:0)
}
assert.equal(calls,12)
console.log('PASS simulated day, 12 scheduled calls, time change, new photo, outage and recovery, no duplicates')

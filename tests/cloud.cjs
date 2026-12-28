const fs=require('node:fs'),{DatabaseSync}=require('node:sqlite'),assert=require('node:assert/strict');
(async()=>{
const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync('hosting/drizzle/0000_calendar.sql','utf8'))
const DB={prepare(q){let x=sql.prepare(q);return {all:()=>({results:x.all()}),bind:(...args)=>({run:()=>x.run(...args)})}}}
let prefix='const assets={"/index.html":["text/html","Encore"]},seed='+fs.readFileSync('web/data.js','utf8').slice(12,-1)+';'
const mod=await import('data:text/javascript;base64,'+Buffer.from(prefix+fs.readFileSync('hosting/worker.mjs')).toString('base64'));
const run=(path,method='GET')=>mod.default.fetch(new Request('https://test.invalid'+path,{method}),{DB},{waitUntil:()=>{}})
const seed=JSON.parse(fs.readFileSync('web/data.js','utf8').slice(12,-1))
global.fetch=async u=>{let s=seed.Sources.find(s=>s.Feed===u);if(u.endsWith('/new123'))return new Response('2027.08.01 Encore TEST 放送日時：21:00～');if(s?.Mode!=='jp')return new Response('no',{status:404});return new Response('<a href="/schedule/new123">2027.08 01 [ TV ] Encore TEST</a>')}
const list=await(await run('/api/sync','POST')).json();assert.equal(list.filter(a=>a.entries>0).length,8)
let p=await(await run('/api/v1')).json();assert.equal(p.Events.length,seed.Events.length+8);assert.equal(p.Events.at(-1).At,"2027-08-01 21:00");assert.deepEqual(await(await run('/api/sync','POST')).json(),[])
assert((await(await run('/')).text()).includes('Encore'));console.log('PASS Workers + SQLite migrations, 8 isolated calendar additions, readback and frequency limit')
const force=()=>mod.default.fetch(new Request('https://test.invalid/api/sync',{method:'POST',headers:{'X-Encore-Refresh':'2h'}}),{DB},{})
const manual=()=>mod.default.fetch(new Request('https://test.invalid/api/sync',{method:'POST',headers:{'X-Encore-Refresh':'verify'}}),{DB},{})
const orig=global.fetch
global.fetch=async u=>u==='https://www.jype.com/en/Artist'?new Response('<div class="artist_item"><strong>DAY6</strong></div><div class="artist_item"><strong>ITZY</strong><img src="https://d1meds70430yck.cloudfront.net/new-qa-photo.jpg"></div>'):orig(u)
await manual()
p=await(await run('/api/v1')).json()
assert(!p.BackgroundAt&&p.ManualRun.success===8&&p.PhotoSummary.changed===1)
assert(p.Groups.find(g=>g.ID==='itzy').Photo.endsWith('new-qa-photo.jpg'))
assert.equal(p.Groups.find(g=>g.ID==='day6').Photo,seed.Groups.find(g=>g.ID==='day6').Photo)
global.fetch=orig
console.log('PASS manual sync distinct from timer, changed portrait, missing image isolation')
await mod.default.fetch(new Request('https://test.invalid/api/sync',{method:'POST',headers:{'X-Encore-Refresh':'initial'}}),{DB},{})
p=await(await run('/api/v1')).json()
assert(!p.BackgroundAt&&p.FirstCheck.mode==='initial'&&p.ManualRun.mode==='verify')
console.log('PASS first background check does not claim a recurring tick')
const prev=global.fetch
let num=0
global.fetch=async u=>{
 if(!u.includes('tbs.co.jp'))return prev(u)
 num++
 return new Response('<script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':'TVSeries',name:'QA'},{'@type':'BroadcastEvent',startDate:'2027-02-07T12:34:00+09:00'},{'@type':'ItemList','@id':'#performerList',itemListElement:[{item:{name:'NiziU'}}]}]})+'</script>')
}
await force();await force()
p=await(await run('/api/v1')).json()
assert.equal(num,2);assert(p.BackgroundAt&&p.PhotosChecked)
assert.equal(p.Events.length,seed.Events.length+9)
assert.equal(p.Events.filter(e=>e.Title==='QA').length,1)
assert.equal(p.Notices['link-cdtv-20270207'].URL,'https://www.tbs.co.jp/cdtv_livelive/')
global.fetch=prev;await force();p=await(await run('/api/v1')).json()
assert.equal(p.Events.length,seed.Events.length+9)
assert(p.Health['tbs-cdtv'].Problem)
assert(p.Groups.find(g=>g.ID==='itzy').Photo.endsWith('new-qa-photo.jpg'))
assert(p.TimerRun.total===20&&p.TimerRun.photos.total===41)
console.log('PASS repeated cron, photos, broadcaster, retained prior data on failure')
})().catch(e=>{console.error(e.message.slice(0,180));process.exit(1)})

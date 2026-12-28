// Generated prefix supplies seed, assets. No account credentials or arbitrary remote URLs.
const plain=s=>s.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(Number(n.replace(/^x/i,'0x')))).replaceAll('&amp;','&').replaceAll('&nbsp;',' ').replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replace(/\s+/g,' ').trim()
async function readPage(url,hops=0){
 let r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(9500),headers:{'user-agent':'EncoreSchedule/1.0 (public schedule reader)'}})
 if(r.status>=300&&r.status<400&&hops<2&&r.headers.has('Location')){
   const to=new URL(r.headers.get('Location'),url),base=new URL(url)
   if(to.protocol==='https:'&&!to.username&&!to.password&&to.port===base.port&&to.hostname.replace(/^www[.]/,'')===base.hostname.replace(/^www[.]/,''))return readPage(to.href,hops+1)
 }
 if(!r.ok)throw Error('HTTP '+r.status)
 return await r.text()
}
function parse(src,html){
 const found=new Map
 for(let m of html.matchAll(/<a\b[^>]*?href=["'](\/schedule\/[a-z0-9_-]+)(?:\?[^"']*)?["'][^>]*>([\s\S]*?)<\/a>/ig)){
  let text=plain(m[2]),meta=plain(html.slice(Math.max(0,m.index-650),m.index)).match(/20\d\d\.\d\d\.\d\d \| (?:TV|MAGAZINE|EVENT & LIVE|RADIO)$/)
  let fields=((meta?meta[0]+' ':'')+text).match(/^(20\d\d)\.(\d\d)[. ](\d\d) (?:\[ |\| )(TV|MAGAZINE|EVENT＆LIVE|EVENT & LIVE|LIVE\/EVENT|RADIO) (?:\] )?(?:NEW )?(.+)$/)
  if(!fields)continue
  let u=new URL(m[1],src.Feed).href
  if(u.startsWith(src.Prefix))found.set(u,{url:u,date:fields.slice(1,4).join('-'),kind:fields[4],title:fields[5]})
 }
 return [...found.values()]
}
function anchors(html){
 return [...html.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/ig)].map(m=>[m[1].replaceAll('&amp;','&').replace(/&ima=\d+/g,''),plain(m[2])])
}
function catalogue(src,html){
 let rows=[]
 for(let [href,title] of anchors(html)){
  let url;try{url=new URL(href,src.Feed).href}catch{continue}
  if(!url.startsWith(src.Prefix)||!title)continue
  if(src.Mode==='ive'){
   let m=title.match(/^(TV|RADIO) (20\d\d\.\d\d\.\d\d) ([^「]{1,32})「([^」]+)」/)
   if(m)rows.push({url,kind:m[1],date:m[2].replaceAll('.','-'),venue:m[3],title:m[4]})
  }else rows.push({url,title})
 }
 return rows
}
async function news(src,old,list){
 let data={events:{},revisions:{},...old},now=new Date().toISOString()
 let pending=list.filter(a=>!known.has(a.url)&&!data.events[a.url]&&/出演|公演|開催|CONCERT|LIVE TOUR|中止|変更|延期/.test(a.title))
 data.pending=pending.slice(0,25)
 for(let a of pending.filter(x=>!/(延期|変更|中止|キャンセル|チケット|先行|予約|抽選|グッズ|物販|配信|販売|追加)/.test(x.title)&&/CONCERT|LIVE TOUR|単独公演/.test(x.title)).slice(0,2)){
  let body=plain(await readPage(a.url))
  if(/開催延期|公演中止|出演辞退/.test(body))continue
  let groups=seed.Groups.filter(g=>g.ID===src.Group)
  if(src.ID==='smt')groups=seed.Groups.filter(g=>g.Agency==='SM'&&g.Name.length>=3&&a.title.toUpperCase().includes(g.Name.toUpperCase()))
  if(groups.length!==1)continue
  let dates=[...body.matchAll(/(20\d\d)年(\d{1,2})月(\d{1,2})日[（(][^）)]{1,5}[）)]\s*([^※■]{0,55}?)\s*(?:開場\s*\d\d:\d\d\s*[／/]\s*開演\s*|OPEN\s*\d\d:\d\d\s*\/\s*START\s*)(\d\d:\d\d)/g)]
  if(dates.length!==1)continue
  let [,y,m,d,v,t]=dates[0],date=[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-')
  if(date<seed.Updated.slice(0,10)||!v||!/(東京|大阪|福岡|横浜|神戸|札幌|名古屋|千葉|仙台|新潟|広島)/.test(v))continue
  let g=groups[0].ID,stamp=Date.parse(date+'T'+t+':00+09:00')
  if(!stamp||[...seed.Events,...Object.values(data.events)].some(e=>e.Groups.includes(g)&&e.At.startsWith(date)))continue
  let id='news-'+src.ID+'-'+stamp
  data.events[a.url]={ID:id,Groups:[g],Members:[],Title:a.title,Kind:'演唱会',Zone:'Asia/Tokyo',At:date+' '+t,Stamp:stamp,Status:'已公布',City:'日本',Venue:v,Refs:[id],Tickets:[],Until:'',Note:''}
 }
 return {...data,success:now,count:list.length,accepted:0,error:''}
}
async function updatePhotos(db,all,force){
 let old=all.photos||{pictures:{}}
 if(!force&&old.checked&&Date.now()-Date.parse(old.checked)<7200000)return
 let links=[...new Set(seed.Groups.filter(g=>g.PhotoPattern).map(g=>g.PhotoPage))]
 let stamp=new Date().toISOString()
 async function worker(){
  while(links.length){
   let link=links.shift(),html='',fault=''
   try{html=await readPage(link)}catch(e){fault=String(e.message).slice(0,50)}
   const jyp=link==='https://www.jype.com/en/Artist'
   const cards=jyp?html.split(/class=["']artist_item["']/i).slice(1):[]
   for(let g of seed.Groups.filter(g=>g.PhotoPage===link&&g.PhotoPattern)){
    let p=old.pictures[g.ID]||{Photo:g.Photo};p.PhotoChecked=stamp;p.PhotoError=fault?'保留旧图 · '+fault:'未匹配图片，沿用上次结果'
    try{
     // A missing image must never leak the next group's portrait.
     const card=cards.find(c=>plain(c.match(/<strong[^>]*>(.*?)<\/strong>/is)?.[1]||'').toLowerCase()===g.Name.toLowerCase())
     const src=jyp?card?.match(/<img\b[^>]*?\bsrc=["'](https:\/\/d1meds70430yck\.cloudfront\.net\/[^"']+)["']/i)?.[1]:html.match(new RegExp(g.PhotoPattern.replace('(?s)',''),'s'))?.[1]
     if(src){const url=new URL(src,link);if(url.protocol==='https:'&&!url.username&&!url.password&&url.host===new URL(g.Photo).host){
       if(p.Photo!==url.href){p.PhotoChanged=stamp;p.Release='官网更新图'}
       p.Photo=url.href;p.PhotoError='';p.PhotoSuccess=stamp
     }}
    }catch{}
    old.pictures[g.ID]=p
   }
  }
 }
 await Promise.all([worker(),worker(),worker()])
 const rows=seed.Groups.filter(g=>g.PhotoPattern).map(g=>old.pictures[g.ID])
 old.summary={checked:stamp,total:rows.length,matched:rows.filter(p=>p&&!p.PhotoError).length,changed:rows.filter(p=>p?.PhotoChanged===stamp).length}
 await db.prepare('INSERT INTO calendar_cache(id,checked,content) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,content=excluded.content WHERE excluded.checked > calendar_cache.checked').bind('photos',stamp,JSON.stringify(old)).run()
 return old.summary
}
const feeds=seed.Sources.filter(s=>s.Feed&&(['jp','ive','ls','cdtv','agency'].includes(s.Mode)||['twjp','smt','bmjp','cube'].includes(s.ID)))
const known=new Set(Object.values(seed.Notices).map(n=>n.URL))
function broadcast(src,old,html,now){
 const data={events:{},revisions:{},...old}
 for(const block of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/ig)){
   let nodes
   try{nodes=JSON.parse(block[1])['@graph']}catch{continue}
   if(!Array.isArray(nodes))continue
   const show=nodes.find(n=>n['@type']==='BroadcastEvent')
   const title=nodes.find(n=>n['@type']==='TVSeries')?.name
   const items=nodes.find(n=>n['@type']==='ItemList'&&n['@id']?.endsWith('#performerList'))?.itemListElement
   const good=v=>/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/.test(v)&&Number.isFinite(Date.parse(v))
   if(!good(show?.startDate)||!title||!items?.length)continue
   const names=new Set(items.map(x=>x.item?.name?.trim().toLowerCase()).filter(Boolean))
   const groups=seed.Groups.filter(g=>names.has(g.Name.toLowerCase())).map(g=>g.ID)
   const time=v=>v.slice(0,16).replace('T',' ')
   const at=time(show.startDate),stamp=Date.parse(show.startDate)
   const ref='link-cdtv-'+at.slice(0,10).replaceAll('-',''),id='auto-'+ref
   const prev=data.events[ref]||seed.Events.find(e=>e.ID===id)
   if(prev&&!groups.length)throw Error('原阵容未列出，待复核')
   const until=good(show.endDate)&&Date.parse(show.endDate)>stamp?time(show.endDate):''
   const changed=groups.length&&(!prev||prev.At!==at||prev.Until!==until||prev.Title!==title||prev.Groups.join()!==groups.join())
   if(changed){
     if(prev)(data.revisions[id]||=[]).push({When:now,Old:prev})
     data.events[ref]={ID:id,Title:title,Kind:'电视节目',City:'日本',Venue:'TBS',At:at,Until:until,Zone:'Asia/Tokyo',Status:'已公布',Note:'节目直播窗口，出演顺序及实际登台时间以电视台公布为准。',Groups:groups,Members:null,Refs:[ref],Tickets:null,Stamp:stamp}
   }
   return {...data,accepted:changed?1:0,success:now,count:names.size,error:''}
 }
 throw Error('未取得节目时段与阵容')
}
async function refreshOne(src,old){
 let now=new Date().toISOString(),html=await readPage(src.ID==='smt'?'https://smtown-official.jp/news/':src.Feed)
 if(src.Mode==='cdtv')return broadcast(src,old,html,now)
 let list=['jp','ls'].includes(src.Mode)?parse(src,html):catalogue(src,html)
 if(!list.length)throw Error('未识别日历')
 if(src.Mode==='agency'){
   const re=new RegExp(src.Links.replace('(?i)',''),'i')
   const pending=list.filter(a=>!known.has(a.url)&&re.test(a.title)).slice(0,25)
   return {pending,count:list.length,accepted:0,success:now,error:''}
 }
 if(!src.Mode)return news(src,old,list)
 let data={events:{},revisions:{},...old}
 let candidates=list.filter(a=>!known.has(a.url)&&a.date>=seed.Updated.slice(0,10)&&!seed.Events.some(e=>e.Groups.includes(src.Group)&&e.At.startsWith(a.date)&&(e.Kind==='演唱会'&&/TOUR|CONCERT/.test(a.title)||e.Title===a.title))&&!/(中止|変更|延期|休演|欠席|キャンセル|年越し)/.test(a.title))
 let accepted=0
 for(let a of candidates.filter(a=>data.events[a.url]?.At?.slice(0,10)!==a.date||data.events[a.url]?.Title!==a.title).slice(0,3)){
  let body=plain(await readPage(a.url))
  if(!body.includes(a.date.replaceAll('-','.'))||!body.includes(a.title)||/(公演中止|開催延期|出演中止|出演辞退)/.test(body))continue
  const tv=['TV','RADIO'].includes(a.kind),times=[...body.matchAll(tv?/(?:放送日時|放送日|放送時間)[：: ]+[^～~〜]{0,40}?(\d{1,2}:\d\d)/g:/(?:開演[ :：]*(\d\d:\d\d)|(\d\d:\d\d)開演)/g)]
  if(times.length>1)continue
  const clock=times.length?(times[0][1]||times[0][2]).padStart(5,'0'):'',id='cloud-'+src.Group+'-'+a.url.split('/').pop().replace(/[^a-zA-Z0-9_-]/g,'-')
  const song=seed.Groups.find(g=>g.ID===src.Group)
  let local=a.date+(clock?' '+clock:'')
  const stamp=clock?Date.parse(local.replace(' ','T')+':00+09:00'):0
  if(clock&&!Number.isFinite(stamp))continue
  let kind=({TV:'电视节目',RADIO:'电台',MAGAZINE:'杂志'})[a.kind]||(/TOUR|CONCERT/i.test(a.title)?'演唱会':'公开活动')
  if(seed.Events.some(e=>e.Groups.includes(src.Group)&&e.At.startsWith(a.date)&&(e.Kind===kind||e.Kind==='演唱会'||e.Title===a.title)))continue
  let event={ID:id,Groups:[src.Group],Members:song.Members.filter(m=>m[1].length>1&&a.title.split(/[^A-Za-z0-9.-]+/).includes(m[1])).map(m=>m[0]),Title:a.title,Kind:kind,Zone:'Asia/Tokyo',At:local,Stamp:stamp,Status:'已公布',City:'日本',Venue:a.venue||'',Refs:[id],Tickets:[],Until:'',Note:tv?'节目播出时间，具体登台时刻待公布。':''}
  if(data.events[a.url]&&JSON.stringify(event)!==JSON.stringify(data.events[a.url]))(data.revisions[id]||=[]).push({When:now,Old:data.events[a.url]})
  data.events[a.url]=event;accepted++
 }
 return {...data,success:now,count:list.length,accepted,error:''}
}
async function read(db){return Object.fromEntries((await db.prepare('SELECT * FROM calendar_cache').all()).results.map(r=>[r.id,{...JSON.parse(r.content),checked:r.checked}]))}
async function update(db,mode=''){
 const force=['2h','verify','initial'].includes(mode)
 let all=await read(db),stamp=new Date().toISOString()
 let results=[]
 let todo=feeds.slice();async function part(){while(todo.length){let s=todo.shift();
  let old=all[s.ID]
  if(!force&&old&&Date.now()-Date.parse(old.checked)<s.Minutes*60000)continue
  let data
  try{data=await refreshOne(s,old)}catch(e){data={...old,error:String(e.message).slice(0,100)}}
  results.push({source:s.ID,entries:data.count||0,added:data.error?0:data.accepted||0,error:data.error})
  await db.prepare('INSERT INTO calendar_cache(id,checked,content) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,content=excluded.content WHERE excluded.checked > calendar_cache.checked').bind(s.ID,stamp,JSON.stringify(data)).run()
 }
 } await Promise.all([part(),part(),part()])
 const photos=await updatePhotos(db,all,force)
 if(force){
  const success=results.filter(r=>!r.error&&r.entries>0).length
  const report={mode,success,total:results.length,photos,finished:new Date().toISOString()}
  const key=mode==='verify'?'lastManual':mode==='initial'?'firstTimer':'lastTimer'
  if(success)await db.prepare('INSERT INTO calendar_cache(id,checked,content) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,content=excluded.content WHERE excluded.checked > calendar_cache.checked').bind(key,stamp,JSON.stringify(report)).run()
 }
 return results
}
async function payload(db){
 let p=structuredClone(seed),cache=await read(db)
 p.Cloud=true
 p.TimerRun=cache.lastTimer||null
 p.FirstCheck=cache.firstTimer||null
 p.ManualRun=cache.lastManual||null
 p.PhotoSummary=cache.photos?.summary||null
 p.BackgroundAt=cache.lastTimer?.checked||''
 p.PhotosChecked=cache.photos?.checked||''
 for(let g of p.Groups)Object.assign(g,cache.photos?.pictures?.[g.ID]||{})
 for(let s of p.Sources){
  let h=p.Health[s.ID]||{},r=cache[s.ID];s.CloudFeed=feeds.some(a=>a.ID===s.ID)
  if(!r)continue
  h.Last=r.checked;h.Success=r.success||h.Success;h.Problem=r.error;p.Health[s.ID]=h;s.Pending=r.pending?.length||0
  if(r.success>p.Updated)p.Updated=r.success
  for(let [url,e] of Object.entries(r.events||{})){
   if(s.Mode==='cdtv'){
    const i=p.Events.findIndex(v=>v.ID===e.ID)
    if(i>=0)p.Events[i]=e;else p.Events.push(e)
    p.Notices[url]={ID:url,Source:s.ID,URL:s.Feed,Published:'',Reviewed:r.success,Reviewer:'TBS 节目阵容'}
    p.History[e.ID]=[...(seed.History[e.ID]||[]),...r.revisions[e.ID]||[]]
    continue
   }
   if(known.has(url)||p.Notices[e.ID])continue
   p.Notices[e.ID]={ID:e.ID,Source:s.ID,URL:url,Published:'',Reviewed:r.success,Reviewer:'官方日历自动提取'}
   p.Events.push(e);p.History[e.ID]=r.revisions?.[e.ID]||[]
  }
 }
 return p
}
export default {async fetch(request,env,ctx){
 let path=new URL(request.url).pathname
 if(path==='/api/sync'&&request.method==='POST')return Response.json(await update(env.DB,request.headers.get('X-Encore-Refresh')))
 if(path==='/api/v1'){
  let p=await payload(env.DB)
  if(!p.PhotosChecked||Date.now()-Date.parse(p.PhotosChecked)>=7200000||feeds.some(s=>!p.Health[s.ID]?.Last||Date.now()-Date.parse(p.Health[s.ID].Last)>=s.Minutes*60000))ctx.waitUntil(update(env.DB))
  return Response.json(p,{headers:{'Cache-Control':'no-store'}})
 }
 if(path==='/')path='/index.html'
 if(!Object.hasOwn(assets,path))return new Response('Not found',{status:404})
 let [type,body]=assets[path];return new Response(type==='image/png'?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body,{headers:{'content-type':type,'cache-control':'no-cache'}})
}}

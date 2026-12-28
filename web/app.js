'use strict';
const $=s=>document.querySelector(s),modal=$('#modal'),search=$('#search input');
const shapes={
 search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
 bell:'M6 9a6 6 0 0 1 12 0c0 6 3 6 3 8H3c0-2 3-2 3-8M10 20q2 3 4 0',
 settings:'M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.6M3 12h.6M3 18h.6',
 cal:'M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1M7 3v4m10-4v4M3 10h18M8 14h1m5 0h1M8 17h1',
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 link:'M14 3h7v7M21 3L11 13M10 5H4v15h15v-6',
 plus:'M12 5v14M5 12h14', check:'M4 12l5 5L20 6',close:'M6 6l12 12M6 18L18 6',
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
 heart:'M12 21S2 15 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 7-10 13-10 13Z'
};
const ic=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+shapes[k]+'"/></svg>';
for(const n of ['settings','bell'])$('#'+n).innerHTML=ic(n);
$('#search span').innerHTML=ic('search');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=u=>/^https:\/\//i.test(u)?esc(u):'';
const link=(u,t,cls='')=>safe(u)?'<a class="'+cls+'" target="_blank" rel="noopener noreferrer" href="'+safe(u)+'">'+t+' '+ic('link')+'</a>':'';
const btn=(a,t,v='',cls='',label='')=>'<button class="'+cls+'" data-a="'+a+'" data-v="'+esc(v)+'" '+(label?'aria-label="'+esc(label)+'"':'')+'>'+t+'</button>';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem('enc.'+k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem('enc.'+k,JSON.stringify(v))}catch{}};
const tz='Asia/Shanghai',pad=n=>String(n).padStart(2,'0');
const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});function bj(ms){if(!ms)return '';let obj={};for(let p of formatter.formatToParts(new Date(ms)))obj[p.type]=p.value;return obj.year+'-'+obj.month+'-'+obj.day+' '+obj.hour+':'+obj.minute}
const today=()=>bj(Date.now()).slice(0,10), timeOf=e=>bj(e.Stamp)||e.At||'', dayOf=e=>timeOf(e).slice(0,10), short=d=>d?d.slice(5,10).replace('-','/'):'日期待公布';
const brief=e=>e.Stamp?timeOf(e).slice(11):e.Until?'活动期间':'时间待公布';
const expired=e=>e.EndStamp?e.EndStamp<Date.now():(e.Until||dayOf(e))<today()&&!!e.At;
const active=e=>!['延期','取消'].includes(e.Status);
const storageKey='backend',pack=window.SEED;
let backend=read(storageKey,''),D=read('snapshot',null)||pack,net='读取中',follows=read('follows',[]),alerts=read('alerts',{}),seen=read('seen',{}),inbox=read('inbox',[]),changes=read('changes',false),notify=read('notify',false);
let page='home',id='',tab='全部行程',view='list',date='',month=today().slice(0,7),qu='',past=false,selected='',filters={},current=[],timer,noticeTimer;
const group=g=>D.Groups.find(x=>x.ID===g),member=m=>owner(m)?.Members.find(x=>x[0]===m);
const owner=m=>D.Groups.find(x=>x.Members.some(a=>a[0]===m)),source=s=>D.Sources.find(z=>z.ID===s);
const who=e=>e.Groups.length>3?e.Groups.slice(0,2).map(g=>group(g)?.Name).join(" × ")+" 等 "+e.Groups.length+" 组":e.Groups.map(g=>group(g)?.Name).join(' × ')+(e.Members?.length&&e.Members.length<(group(e.Groups[0])?.Members.length||99)?' · '+e.Members.map(m=>member(m)?.[1]).join(' & '):'');
const followsEvent=e=>[...e.Groups,...(e.Members||[])].some(g=>follows.includes(g));
const normalized=x=>String(x).toLowerCase().replace(/[\s.·_-]/g,'');
const match=(x,q=qu)=>normalized(x).includes(normalized(q));
const belongs=(e,g)=>e.Groups.includes(g)||e.Members?.includes(g);
function verified(e){return e.Refs?.length&&e.Refs.every(r=>D.Notices[r]&&source(D.Notices[r].Source)&&safe(D.Notices[r].URL))}
let cacheD,cacheEvents;function events(){if(D!==cacheD){cacheD=D;cacheEvents=D.Events.filter(verified)}return cacheEvents}
function query(e){return !qu||match([e.Title,e.Venue,e.City,e.Kind,...e.Groups.map(k=>group(k)?.Name+' '+group(k)?.Aliases),...(e.Members||[]).map(m=>member(m)?.join(' '))].join(' '))}
function tell(t){let x=$('#toast');if(modal.open)modal.appendChild(x);else document.body.appendChild(x);x.textContent=t;x.style.display='block';clearTimeout(timer);timer=setTimeout(()=>x.style.display='none',3400)}
function follow(g,compact=false){
 const on=follows.includes(g);
 return btn('follow',ic(on?'check':'plus')+(compact?'':on?'已关注':'关注'),g,'follow '+(on?'on chip':'primary'),(on?'取消关注':'关注')+(group(g)?.Name||member(g)?.[1]))
}
function available(g){return events().filter(e=>belongs(e,g)&&!expired(e)&&active(e)).sort(byTime)}
const byTime=(a,b)=>(timeOf(a)||'9999').localeCompare(timeOf(b)||'9999');
function photo(g){if(!safe(g.Photo))return '';return '<img loading="lazy"  src="'+safe(g.Photo)+'" alt="'+esc(g.Name)+' 官方照片" referrerpolicy="no-referrer">'}
document.addEventListener('error',ev=>{if(ev.target.tagName==='IMG')ev.target.style.visibility='hidden'},true);
const agencies=()=>[...new Set(D.Groups.map(g=>g.Agency))];
const inAgency=g=>!filters.company||g.Agency===filters.company;
const artistMatches=g=>!qu||match([g.Name,g.Aliases,g.Agency].join(' '))||g.Members.some(m=>match(m.join(' ')));
function sourcesOf(g){
 let ids=new Set(events().filter(e=>belongs(e,g.ID)).flatMap(e=>e.Refs.map(k=>D.Notices[k].Source)));
 return D.Sources.filter(s=>s.Group===g.ID||ids.has(s.ID)||s.Agency===g.Agency&&s.Agency)
}
function syncLabel(g){
 let a=sourcesOf(g), m=a.filter(s=>s.Minutes&&D.Health[s.ID]?.Success);
 let status=m.some(s=>(!D.Cloud||s.CloudFeed)&&s.Feed&&s.Group===g.ID&&['jp','ls','ive'].includes(s.Mode))?'自动发现日历':m.some(s=>(!D.Cloud||s.CloudFeed)&&s.Feed&&s.Group===g.ID)?'自动检查公告栏':m.some(s=>(!D.Cloud||s.CloudFeed)&&s.Mode==='agency')?'公司公告待核验':m.length?(D.Cloud?'已导入快照':'复查已收录公告'):a.some(s=>!s.Minutes&&D.Health[s.ID]?.Success)?'人工复核':'暂无已同步行程源';
 let last=m.map(s=>D.Health[s.ID].Success).sort().pop();
 return status+(last?' · '+bj(Date.parse(last)).slice(5):'')+(a.some(s=>D.Health[s.ID]?.Problem)?' · 部分异常':'')
}
function library(){
 let gs=D.Groups.filter(g=>inAgency(g)&&artistMatches(g)),up=new Map;
 for(let e of events().filter(e=>!expired(e)&&active(e)).sort(byTime))for(let k of e.Groups)if(!up.has(k))up.set(k,e);
 gs.sort((a,b)=>Number(up.has(b.ID))-Number(up.has(a.ID))||a.Name.localeCompare(b.Name));
 const tiles=gs.map(g=>{let e=up.get(g.ID);
 return '<article class="tile">'+btn('profile','<span class="face">'+esc(g.Name.slice(0,2).toUpperCase())+photo(g)+'</span><span><small>'+esc(g.Agency)+(g.Solo?' · 个人':g.Members.length?' · '+g.Members.length+' 位成员档案':'')+'</small><strong>'+esc(g.Name)+'</strong><span class="'+(e?'accent':'quiet')+'">'+(e?short(dayOf(e))+' · '+esc(e.City||e.Kind):'暂无已核验的近期行程')+'</span></span>',g.ID,'tilehit')+follow(g.ID,true)+'<small class="state">'+esc(syncLabel(g))+'</small></article>'}).join('');
 return '<div class="between"><h2>艺人库</h2>'+btn('home','返回行程','','chip')+'</div><div class="row wrap agencies">'+['',...agencies()].map(k=>btn('company',(k||'全部')+' '+D.Groups.filter(g=>!k||g.Agency===k).length,k,'chip '+((filters.company||'')===k?'on':''))).join('')+'</div><p class="note">'+gs.length+' 个艺人及组合档案 · '+gs.filter(g=>up.has(g.ID)).length+' 个有近期行程。包含小分队与历史档案，点入查看成员和过往场次。</p><div class="tiles">'+tiles+'</div>'
}
function recommendations(){
 let groups=D.Groups.filter(g=>inAgency(g)&&(artistMatches(g)||events().some(e=>belongs(e,g.ID)&&query(e))));
 const up=new Map,hot=['bts','tw','en','iv','nctwish','hh','illit','txt','bigbang','bnd','at','aespa'];
 for(let e of events().filter(e=>!expired(e)&&active(e)).sort(byTime))for(let k of e.Groups)if(!up.has(k))up.set(k,e);
 const order=g=>up.get(g.ID),priority=g=>hot.includes(g.ID)?hot.indexOf(g.ID):g.Photo?20:30;
 groups.sort((a,b)=>!!order(b)-!!order(a)||priority(a)-priority(b)||byTime(order(a)||{},order(b)||{}));
 if(!qu)groups=groups.slice(0,16);let people=qu?D.Groups.filter(inAgency).flatMap(g=>g.Members).filter(m=>match(m.join(' '))):[];
 return '<div class="between"><h2>'+(qu?'搜索结果':'热门艺人')+'</h2><div class="row">'+btn('library','艺人库 '+D.Groups.length+ic('next'),'','small accent')+btn('move',ic('prev'),'-1','circle','上一组')+btn('move',ic('next'),'1','circle','下一组')+'</div></div>'+
 '<div class="rail">'+groups.map(g=>{let e=order(g);return '<article class="artist">'+photo(g)+btn('profile','<span class="company">'+esc(g.Agency)+'</span><strong>'+esc(g.Name)+'</strong><small>'+(e?short(dayOf(e))+'　'+esc(e.City)+' · '+esc(e.Kind):'查看公开行程')+'</small>',g.ID,'hit')+follow(g.ID,true)+'</article>'}).join('')+'</div>'+
 (people.length?'<div class="row wrap members">'+people.map(m=>btn('profile',esc(m[1]+' · '+owner(m[0]).Name),m[0])).join('')+'</div>':'')
}
function profile(){
 let g=group(id)||owner(id);if(!g)return '';
 return '<div class="profile">'+photo(g)+ '<div class="between">'+btn('home',ic('prev')+'首页','','chip')+follow(id)+'</div><div><h1>'+esc(member(id)?.[1]||g.Name)+'</h1><div class="row wrap">'+(member(id)?btn('profile',esc(g.Name),g.ID,'chip'):'')+'<small>'+esc(g.Agency)+' · '+esc(g.Release||'官方艺人档案')+'</small>'+link(g.Photo?g.PhotoPage:g.ArtistURL,g.Photo?'照片出处':'官方档案','small accent')+'</div></div></div><p class="meta">'+esc(syncLabel(g))+'　'+btn('library','艺人库 ›','','small accent')+'</p><div class="row members wrap">'+g.Members.map(m=>btn('profile',esc(m[1]),m[0],m[0]===id?'on':'')).join('')+'</div>'+(member(id)?'<p class="note">仅展示公告明确确认参与的场次。'+esc(member(id)[2])+'</p>':'')
}
function coverage(){
 return '<div class="between"><h2>官方来源</h2>'+btn('refresh','刷新','','chip')+'</div><p class="note">'+esc(net)+' · 以下为北京时间。官网同步仅覆盖已接入栏目，社交账号需平台访问权限。</p><br><div class="coverlist">'+D.Groups.map(g=>{
 let ss=sourcesOf(g), live=ss.filter(s=>s.Minutes&&D.Health[s.ID]?.Success),last=live.map(s=>D.Health[s.ID].Success).sort().pop();
 return '<div class="cover"><div class="between"><h3>'+esc(g.Name)+'</h3>'+follow(g.ID)+'</div><p class="note">'+live.filter(s=>!D.Cloud||s.CloudFeed).length+' 个自动来源 · '+ss.filter(s=>!s.Minutes).length+' 个人工来源<br>最近成功同步 '+(last?bj(Date.parse(last)):'暂无')+'</p><p class="meta">'+link(g.ArtistURL||g.PhotoPage,'艺人档案')+' · '+esc(g.PhotoError||(g.PhotoChecked?'最近检查 '+bj(Date.parse(g.PhotoChecked)):g.Photo?'人工选图':'暂无可用照片'))+'</p>'+
 ss.map(s=>{let h=D.Health[s.ID]||{},bad=h.Problem||'',status=bad||(D.Cloud&&!s.CloudFeed&&s.Minutes?'快照':!s.Minutes?'人工复核':h.Success?'自动 · 每 '+s.Minutes+' 分钟':'尚未同步');
 return '<details class="source"><summary>'+esc(s.Platform+' · '+s.Account)+(s.Pending?' · '+s.Pending+' 条待核验':'')+' <span class="'+(bad?'warn':'accent')+'">'+esc(status)+'</span></summary>'+esc(s.Publisher)+'<br>'+esc(s.Reason)+' '+link(s.Evidence,'核验依据')+' '+link(s.Feed||s.Prefix,'来源')+'<br><small>最近尝试 '+(h.Last?bj(Date.parse(h.Last)):'—')+' · 成功 '+(h.Success?bj(Date.parse(h.Success)):'—')+'</small></details>'}).join('')+'</div>'}).join('')+'</div>'
}
const kinds=['演唱会','拼盘演出','音乐节','打歌节目','综艺','品牌活动','官方直播','签售会','见面会'];
function dropdown(k,title,values){
 return '<select aria-label="'+title+'" data-filter="'+k+'" class="'+(filters[k]?'chosen':'')+'"><option value="">'+title+'</option>'+values.map(v=>{let [id,t]=Array.isArray(v)?v:[v,v];return '<option '+(filters[k]===id?'selected':'')+' value="'+esc(id)+'">'+esc(t)+'</option>'}).join('')+'</select>'
}
function rows(){
 let base=events().filter(e=>(!filters.company||e.Groups.some(k=>inAgency(group(k))))&&(!id||belongs(e,id))&&query(e)&&(tab!=='我关注的'||followsEvent(e))&&(!filters.g||belongs(e,filters.g))&&(!filters.m||e.Members?.includes(filters.m))&&(!filters.k||e.Kind===filters.k)&&(!filters.c||e.City===filters.c));
 if(tab==='即将开票'){
 const out=new Map; for(let e of base.filter(active))for(let s of e.Tickets||[]){
 if(!verified(s)||!s.At||(s.Stamp?s.Stamp<Date.now():s.At<today()))continue;
 if(!out.has(s.ID))out.set(s.ID,{...e,At:s.At,Stamp:s.Stamp,Until:'',stage:s,shows:[]});out.get(s.ID).shows.push(e.ID)
 }return [...out.values()].sort(byTime)}
 let sorted=base.sort(byTime);return past?sorted.filter(expired).reverse():sorted.filter(e=>!expired(e))
}
const tag=t=>'<span class="tag '+(['演唱会','见面会'].includes(t)?'pink':t==='音乐节'?'green':t==='签售会'||t==='开票'?'blue':'')+'">'+esc(t)+'</span>';
function row(e){
 let d=dayOf(e),week=d?'周'+'日一二三四五六'[new Date(d+'T00:00:00Z').getUTCDay()]:'';
 return btn('detail','<span class="date"><small>'+(d?Number(d.slice(5,7))+' 月':'待定')+'</small><b>'+(d?d.slice(8):'—')+'</b><small>'+week+'</small></span><span><span class="row wrap"><span class="who">'+esc(who(e))+'</span>'+tag(e.stage?'开票':e.Kind)+(!active(e)||e.Status==='改期'?'<span class="warn">'+esc(e.Status)+'</span>':'')+'</span><span class="title">'+esc((e.stage?e.stage.Name+' · ':'')+e.Title)+'</span><small class="pin">'+ic('pin')+esc(e.stage?e.stage.Scope:[e.City,e.Venue].filter(Boolean).join(' · ')||'待公布')+'</small></span><span class="hour"><b>'+brief(e)+'</b><small>'+(e.Stamp?'北京时间':d?'当地日期':'')+'</small></span>',e.ID,'event '+(selected===e.ID?'selected':''))
}
function refs(ids){return [...new Set(ids)].map(id=>{let n=D.Notices[id];if(!n)return '';let s=source(n.Source);
 return link(n.URL,esc(s.Publisher)+' · '+esc(s.Platform)+'<br><small>'+esc(s.Account)+' · '+esc(n.Published||'发布时间未提供')+'</small>','ref')}).join('')}
function when(e){return e.Stamp?'<b>'+timeOf(e)+' 北京时间</b><br><small>当地 '+esc(e.At)+' · '+esc(e.Zone)+'</small>':e.At?'<b>'+esc(e.At)+(e.Until?' 至 '+esc(e.Until):'')+'</b><br><small>'+esc(e.Zone)+' · 当地日期，时间待公布</small>':'待公布'}
function details(e){
 if(!e)return '';
 let shows=events().filter(x=>x.Title===e.Title&&x.Groups.join()===e.Groups.join()).sort(byTime);
 let tickets=(e.Tickets||[]).filter(verified),pastEvent=expired(e),multi=shows.length>1;
 let live=['演唱会','拼盘演出','音乐节','见面会'].includes(e.Kind)||tickets.length;
 let history=D.History[e.ID]||[];
 return '<div class="info"><div class="between"><div class="row wrap">'+tag(e.Kind)+'<small class="'+(active(e)?'':'warn')+'">'+esc(!active(e)?e.Status:pastEvent?'日期已过':esc(e.Status))+'</small></div>'+btn('alarm',ic('bell')+' 提醒','','small')+'</div><h2>'+esc(e.Title)+'</h2><div class="row wrap who">'+e.Groups.map(g=>btn('profile',esc(group(g).Name),g)).join('')+(e.Members?.length?e.Members.map(m=>btn('profile',esc(member(m)[1]),m)).join(''):e.Groups.every(k=>group(k).Solo)?'':'<small>参加成员待确认</small>')+'</div>'+
 '<div class="block"><h3>'+(live?'演出日程':'活动日程')+'</h3>'+(multi?'<div class="row wrap">'+shows.map(s=>btn('show',short(dayOf(s))+' '+esc(s.City)+(shows.some(x=>x.ID!==s.ID&&dayOf(x)===dayOf(s))?' '+brief(s):''),s.ID,e.ID===s.ID?'primary':'chip')).join('')+'</div>':'')+
 '<div class="line">'+ic('time')+'<div>'+(!active(e)?'原定 ':'')+when(e)+'</div></div><div class="line">'+ic('pin')+esc((e.City?e.City+' · ':'')+(e.Venue||'场地待公布'))+'</div>'+(e.Note?'<p class="note">'+esc(e.Note)+'</p>':'')+'</div>'+
 (live?'<div class="block"><h3>购票日程</h3>'+(tickets.length?tickets.sort((a,b)=>Number(expired(a))-Number(expired(b))||byTime(a,b)).map(t=>{
 const able=t.Stamp>Date.now()&&active(e)&&!pastEvent;
 return '<div class="ticket"><div class="between"><b>'+esc(t.Name)+'</b><small>'+(!active(e)?'暂停提醒':pastEvent||expired(t)?'已过期':able?'即将开始':t.At?'请核对原文':'待公布')+'</small></div><small>'+esc(t.Scope)+'</small><div>'+when(t)+'</div>'+(t.Until?'<small>截至 '+(t.EndStamp?bj(t.EndStamp)+' 北京时间 · 当地 ':'')+esc(t.Until)+'</small><br>':'')+'<small>平台 · '+esc(t.Platform||'待公布')+'</small>'+
 (t.URL&&active(e)?link(t.URL,pastEvent||expired(t)?'原购票入口':(t.Platform.includes('特设')||t.URL.includes('/live/'))?'官方购票页':'官方购票入口','btn'):'<div class="meta">购票入口 · '+(active(e)?'待公布':'暂停')+'</div>')+
 (able?btn('remind',ic('bell')+(alerts[t.ID]?'已设开票提醒':'开票前 15 分钟提醒'),t.ID,'small accent'):'')+refs(t.Refs)+'</div>'
 }).join(''):'<small>待公布</small>')+'</div>':'')+
 '<div class="block"><h3>公告原文</h3>'+refs(e.Refs)+'</div>'+
 (history.length?'<div class="block"><h3>变更记录</h3>'+history.slice().reverse().map(h=>'<p class="note">'+bj(Date.parse(h.When))+' 更新前 · '+esc(h.Old.Status+' '+h.Old.At+(h.Old.Until?' 至 '+h.Old.Until:'')+' '+h.Old.Venue+' '+who(h.Old))+'<br>'+esc(h.Old.Tickets?.map(t=>t.Name+' '+t.At).join(' · '))+'</p>').join('')+'</div>':'')+'</div>'
}
function calendar(){
 const [y,m]=month.split('-').map(Number);let start=(new Date(y,m-1,1).getDay()+6)%7,n=new Date(y,m,0).getDate();
 return '<div class="calendar"><div class="between">'+btn('month',ic('prev'),'-1','circle','上个月')+'<b>'+y+' 年 '+m+' 月</b>'+btn('month',ic('next'),'1','circle','下个月')+'</div><div class="days">'+[...'一二三四五六日'].map(d=>'<small>'+d+'</small>').join('')+'<span></span>'.repeat(start)+Array.from({length:n},(_,i)=>{let d=month+'-'+pad(i+1),a=current.filter(e=>dayOf(e)===d);return btn('date',i+1+'<i>'+(a.length?a.length+' 场':'')+'</i>',d,d===date?'active':a.length?'has':'')}).join('')+'</div></div>'
}
function render(){
 $('#nav').innerHTML=btn('home','行程','',page==='home'?'active':'')+btn('library','艺人库','',page==='library'?'active':'')+btn('coverage','来源','',page==='coverage'?'active':'');
 $('#bell').classList.toggle('unread',!!inbox.find(m=>!m.read));
 let top=$('#top'),old=top.querySelector('.rail')?.scrollLeft||0;
 top.innerHTML=page==='library'?library():page==='coverage'?coverage():page==='profile'?profile():recommendations();
 if(top.querySelector('.rail'))top.querySelector('.rail').scrollLeft=old;
 const root=$('#board');if(['coverage','library'].includes(page)){root.innerHTML='';return}
 current=rows();
 const visible=view==='cal'?current.filter(e=>date?dayOf(e)===date:dayOf(e).startsWith(month)):current;
 if(!visible.some(e=>e.ID===selected))selected=visible[0]?.ID||'';
 const first=events().find(e=>e.ID===selected);
 const list=['全部行程','我关注的','即将开票'],gs=D.Groups.filter(inAgency).map(g=>[g.ID,g.Name]).sort((a,b)=>a[1].localeCompare(b[1])),ms=D.Groups.filter(inAgency).filter(g=>!filters.g||g.ID===filters.g).flatMap(g=>g.Members.map(m=>[m[0],m[1]+' · '+g.Name]));
 const cities=[...new Set(events().map(e=>e.City).filter(Boolean))];
 const empty=tab==='我关注的'&&!follows.length?'点击团体照上的 ＋ 开始关注':tab==='即将开票'?'暂无已公布的后续开票时间':past?'暂无匹配的过往行程':'暂无匹配的后续行程';
 const failures=D.Sources.filter(s=>s.Feed&&(!D.Cloud||s.CloudFeed)&&D.Health[s.ID]?.Problem);
 root.innerHTML='<div class="layout"><div><div class="between tool"><div class="tabs">'+list.map(t=>btn('tab',t,t,t===tab?'active':'')).join('')+'</div><div class="toggle">'+btn('view',ic('list')+'列表','list',view==='list'?'active':'','列表')+btn('view',ic('cal')+'日历','cal',view==='cal'?'active':'','日历')+'</div></div><div class="filters row scroll">'+dropdown('company','公司',agencies())+dropdown('g','艺人',gs)+dropdown('m','成员',ms)+dropdown('k','类型',[...new Set([...kinds,...events().map(e=>e.Kind)])])+dropdown('c','地区',cities)+(Object.values(filters).some(Boolean)?btn('clear','清除','','small accent'):'')+'</div>'+
 (view==='cal'?calendar():'')+'<div class="between when"><span>'+(!past?'近期':'过往')+' · '+visible.length+(tab==='即将开票'?' 个阶段':' 场')+'　北京时间</span>'+(tab==='即将开票'?'':btn('past',past?'回到近期':'查看过往','','small'))+'</div>'+
 (net.startsWith('连接失败')||failures.length?btn('coverage','部分来源未更新 · 查看状态','','small warn'):'')+
 '<div class="timeline">'+(visible.length?visible.map(row).join(''):'<div class="empty">'+empty+'<br>'+btn('clear','重置筛选','','chip')+'</div>')+'</div><p class="meta">'+esc(net)+' · '+bj(Date.parse(D.Updated))+'<br>时间不详的活动保留当地日期。'+btn('coverage','来源覆盖','','small accent')+'</p></div>'+
 (first?'<aside class="aside">'+details(first)+'</aside>':'')+'</div>';
}
function openBox(title,body){
 if(modal.querySelector('#toast'))document.body.appendChild($('#toast'));modal.innerHTML='<div class="between"><h3>'+title+'</h3>'+btn('close',ic('close'),'','close','关闭')+'</div><br>'+body;
 if(!modal.open)modal.showModal();modal.scrollTop=0
}
function settings(){
 openBox('同步与设置','<h2>Encore</h2><p>'+esc(net)+'<br>数据时间 '+bj(Date.parse(D.Updated))+' 北京时间</p><p class="meta">'+(D.Cloud?(D.BackgroundAt?'云端最近一次成功检查开始于 '+bj(Date.parse(D.BackgroundAt))+'。':D.FirstCheck?'后台首次检查已于 '+bj(Date.parse(D.FirstCheck.checked))+' 完成，等待两小时周期记录。':'本次未读到云端定时记录。')+(D.TimerRun?.total?'该轮读取 '+D.TimerRun.success+'/'+D.TimerRun.total+' 个栏目。':'')+(D.PhotoSummary?'最近检查 '+D.PhotoSummary.total+' 个图位，匹配 '+D.PhotoSummary.matched+' 个，更新 '+D.PhotoSummary.changed+' 张。':'')+'打开或返回时刷新，前台每 2 分钟读取一次。':'打开或返回时刷新，前台每 2 分钟读取一次。内置服务退出后停止采集。')+'官方图片约每两小时检查一次。未匹配时保留原图。</p>'+btn('refresh','立即刷新','','chip')+btn('coverage','查看覆盖与同步记录','','small accent')+'<div class="block"><h3>跨设备查看</h3><p class="meta">使用公开网页版可查看同一份数据。客户端退出后，本机服务停止更新。</p>'+link('https://deeyut2007.github.io/encore-kpop/','打开公开网页版')+'</div>'+'<div class="block"><h3>共享后端</h3><p class="meta">填入可信的 Encore 服务根地址。留空使用当前站点，离线时使用已核验快照。关注和提醒仅保存在此设备。</p><input aria-label="后端地址" placeholder="https://example.org" value="'+esc(backend)+'" id="endpoint">'+btn('connect','保存并连接','','primary')+'</div><p id="message" class="warn"></p>')
}
const supported=()=>('Notification' in window)&&isSecureContext;
function alarms(){
 for(const n of inbox)n.read=true;save('inbox',inbox);$('#bell').classList.remove('unread');
 const scheduled=events().flatMap(e=>e.Tickets||[]).filter(t=>alerts[t.ID]);
 openBox('提醒中心','<div class="between">关注对象的新行程和变更'+btn('changes',changes?'已开启':'开启','','chip '+(changes?'on':''))+'</div><p class="meta">开票提醒请在购票日程单独开启，提前 15 分钟。前台每 30 秒检查，关闭或后台挂起时无法保证送达。多端独立保存。</p><div class="between">系统通知'+(supported()?btn('notify',notify&&Notification.permission==='granted'?'已开启':Notification.permission==='denied'?'系统已拒绝':'申请开启','','chip'):'<span class="warn">此端仅限应用内</span>')+'</div><div class="block"><h3>开票提醒</h3>'+
 ([...new Map(scheduled.map(t=>[t.ID,t])).values()].map(t=>'<p class="between">'+esc(t.Name+' · '+timeOf(t))+btn('remind','取消',t.ID,'chip')+'</p>').join('')||'<p class="quiet">还没有设置提醒</p>')+'</div><div class="block"><h3>最近通知</h3>'+ (inbox.map(n=>'<p>'+esc(n.text)+'<br><small>'+bj(n.at)+'</small></p>').join('')||'<p class="quiet">暂无消息</p>')+'</div>')
}
function emit(key,text,e){
 if(seen[key])return;
 seen[key]=true;save('seen',seen);inbox.unshift({text,at:Date.now()});inbox=inbox.slice(0,50);save('inbox',inbox);tell(text);$('#bell').classList.add('unread');
 if(notify&&supported()&&Notification.permission==='granted'){try{new Notification('Encore',{body:text,tag:key,icon:group(e.Groups[0])?.Photo||'icon.png'})}catch{notify=false;save('notify',false)}}
}
function check(){
 for(let e of events())if(active(e)&&!expired(e))for(let t of e.Tickets||[]){
 if(alerts[t.ID]&&verified(t)&&t.Stamp>Date.now()&&t.Stamp-Date.now()<=900000)emit('ticket'+t.ID+t.Stamp,who(e)+' · '+t.Name+' 将于 '+timeOf(t)+' 开始',e)
 }}
function reset(){past=false;filters={};tab='全部行程';date='';month=today().slice(0,7);selected='';view='list';qu='';search.value=''}
function pick(v){selected=v;const e=events().find(e=>e.ID===v);if(!e)return;
 if(innerWidth<=880||modal.open)openBox('行程详情',details(e));else{
 document.querySelectorAll('.event').forEach(x=>x.classList.toggle('selected',x.dataset.v===v));
 $('.aside').innerHTML=details(e);
 if($('.aside').getBoundingClientRect().top<0)$('.aside').scrollIntoView({block:'start'})
 }}
document.addEventListener('click',async ev=>{
 const z=ev.target.closest('[data-a]');if(!z)return;
 const {a,v}=z.dataset;
 switch(a){
 case 'close':modal.close();return;
 case 'company':filters.company=v;break;case 'library':case 'home':case 'profile':case 'coverage':modal.close();reset();page=a;id=v;window.scrollTo(0,0);break;
 case 'alarm':alarms();return;
 case 'settings':settings();return;
 case 'follow':{
 let old=follows.includes(v);follows=old?follows.filter(x=>x!==v):[...follows,v];save('follows',follows);tell(old?'已取消关注':'已关注 '+(group(v)?.Name||member(v)?.[1]));break}
 case 'remind':alerts[v]=!alerts[v];save('alerts',alerts);if(modal.open&&modal.querySelector('.info'))pick(selected);else if(modal.open)alarms();tell(alerts[v]?'已设为开票前 15 分钟提醒':'提醒已取消');check();break;
 case 'changes':changes=!changes;save('changes',changes);alarms();return;
 case 'notify':try{notify=!notify&&await Notification.requestPermission()==='granted'}catch{notify=false}save('notify',notify);alarms();return;
 case 'move':{let x=$('.rail');x.scrollBy({left:Number(v)*(x.firstElementChild?.offsetWidth+16||260),behavior:'smooth'});return}
 case 'tab':tab=v;past=false;date='';month=dayOf(rows()[0]||{}).slice(0,7)||today().slice(0,7);break;
 case 'view':view=v;date='';month=dayOf(rows()[0]||{}).slice(0,7)||today().slice(0,7);break;
 case 'clear':reset();break;
 case 'past':past=!past;date='';month=dayOf(rows()[0]||{}).slice(0,7)||today().slice(0,7);break;
 case 'month':{let [y,m]=month.split('-').map(Number);month=new Date(Date.UTC(y,m-1+Number(v),1)).toISOString().slice(0,7);date='';break}
 case 'date':date=date===v?'':v;break;
 case 'detail':case 'show':pick(v);return;
 case 'refresh':modal.close();await refresh(true);return;
 case 'connect':{
 let addr=$('#endpoint').value.trim().replace(/\/+$/,'');if(addr&&!/^https:\/\/[^/\s?#]+(\/[^?#]*)?$/i.test(addr)&&!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(addr)){$('#message').textContent='请输入 HTTPS 服务地址';return}
 backend=addr;save('backend',backend);save('snapshot',null);D=pack;modal.close();await refresh(true);return}
 }
 render()
});
document.addEventListener('change',ev=>{let k=ev.target.dataset.filter;if(k){filters[k]=ev.target.value;if(k==='g')filters.m='';if(k==='company'){filters.g='';filters.m='';if($('.rail'))$('.rail').scrollLeft=0}date='';if(view==='cal')month=dayOf(rows()[0]||{}).slice(0,7)||month;render()}});
search.addEventListener('input',()=>{qu=search.value.trim();id='';if(page!=='library')page='home';date='';if($('.rail'))$('.rail').scrollLeft=0;render()});
modal.addEventListener('close',()=>{if(modal.querySelector('#toast'))document.body.appendChild($('#toast'))});modal.addEventListener('click',e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left)modal.close()});
let busy=false;
async function refresh(manual=false){
 if(busy)return;busy=true;
 try{
 if(!backend&&(location.protocol==='file:'||window.PRIVATE_PREVIEW)){D=pack;net='已核验快照 · 未连接后台';return}
 const pages=backend ? new URL(backend).hostname.endsWith('.github.io') : location.hostname.endsWith('.github.io');
 const api=pages?(backend?backend+'/api/v1.json':'./api/v1.json'):(backend||'')+'/api/v1';
 let res=await fetch(api,{cache:'no-store',signal:AbortSignal.timeout(9000),credentials:backend?'omit':'same-origin'});
 if(!res.ok)throw Error();let data=await res.json();
 if(!data.Groups?.length||!Array.isArray(data.Events)||!data.Notices||!data.Sources||!data.Health||!data.History||!Date.parse(data.Updated))throw Error();
 let before=D;D=data;net=D.Pages?'GitHub Pages · 公开数据':D.Cloud?'云端同步 · 仅检查已接入的栏目':'已连接同步服务';
 if(changes)for(let e of events().filter(followsEvent)){
 let old=before.Events.find(a=>a.ID===e.ID);
 if(!old&&expired(e))continue;
 if(!old||JSON.stringify(old)!==JSON.stringify(e))emit('change'+e.ID+JSON.stringify(e),who(e)+' · '+(old?'行程更新':'新行程')+' · '+e.Title+' '+e.Status,e)
 }
 save('snapshot',D);
 }catch{net=backend||read('snapshot',null)?'连接失败 · 保留上次数据':'内置快照'}
 finally{busy=false;check();if(manual||!document.querySelector('select:focus')&&!modal.open)render();if(manual)tell(net)}
}
if(Date.parse(pack.Updated)>Date.parse(D.Updated)&&!backend)D=pack;
render();refresh();window.addEventListener('online',()=>refresh());window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});setInterval(check,30000);setInterval(refresh,120000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){check();refresh()}});

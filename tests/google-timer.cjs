const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
let triggers=[],counter=0,now=Date.now(),fail=false
const db=new Map(),calls=[]
const app={
 getProjectTriggers:()=>triggers.slice(),
 newTrigger(fn){return {timeBased(){return this},everyHours(h){this.hours=h;return this},after(ms){this.afterMs=ms;return this},create(){const id=String(++counter),t={getHandlerFunction:()=>fn,getUniqueId:()=>id,hours:this.hours,ms:this.afterMs};triggers.push(t);return t}}},
 deleteTrigger(t){triggers=triggers.filter(v=>v!==t)}
}
const p={getProperty:k=>db.get(k),setProperty:(k,v)=>db.set(k,v),deleteProperty:k=>db.delete(k)}
const ctx=vm.createContext({ScriptApp:app,PropertiesService:{getScriptProperties:()=>p},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){},waitLock(){}})},Date:class extends Date{static now(){return now}},UrlFetchApp:{fetch(u,o){
 assert.equal(u,'https://encore.example.invalid/api/sync')
 assert.equal(o.headers['OAI-Sites-Authorization'],'Bearer test-only')
 assert.equal(o.followRedirects,false);assert.equal(o.validateHttpsCertificates,true)
 calls.push(o.headers['X-Encore-Refresh'])
 return {getResponseCode:()=>fail?403:200,getContentText:()=>'[{"entries":8,"error":""}]'}
}}})
vm.runInContext(fs.readFileSync('deploy/google-timer/Encore.gs','utf8'),ctx)
assert.throws(()=>ctx.installEncore(),/SITE_KEY/)
p.setProperty('SITE_KEY','test-only')
fail=true;assert.throws(()=>ctx.installEncore(),/403/);assert.equal(triggers.length,0)
fail=false;ctx.installEncore();ctx.installEncore();assert.equal(triggers.length,2)
assert.equal(triggers[0].hours,2);assert.equal(triggers[1].ms,60000)
const tick=t=>ctx[t.getHandlerFunction()]({triggerUid:t.getUniqueId()})
assert.throws(()=>ctx.scheduledEncore(),/installEncore/)
now+=60000;tick(triggers[1]);assert.equal(triggers.length,1);assert.equal(calls.at(-1),'initial')
for(let i=0;i<12;i++){now+=7200000;tick(triggers[0]);tick(triggers[0])}
assert.equal(calls.filter(c=>c==='2h').length,12)
ctx.stopEncore();assert.equal(triggers.length,0);assert.equal(db.size,0)
console.log('PASS Apps Script installation, authorization failure, deduplication, initial check, 12 scheduled ticks and removal')

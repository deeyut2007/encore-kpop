// Private standalone project. Store SITE_KEY in Project Settings > Script properties.
function installEncore() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1500)) throw new Error('已有同步任务执行中，请稍后再试')
  try {
    const p = PropertiesService.getScriptProperties()
    const result = pullEncore_('verify')
    const existing = ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='scheduledEncore')
    const current = existing.find(t=>t.getUniqueId()===p.getProperty('ENCORE_TIMER_ID'))
    const timer = current || ScriptApp.newTrigger('scheduledEncore').timeBased().everyHours(2).create()
    p.setProperty('ENCORE_TIMER_ID',timer.getUniqueId())
    existing.filter(t=>t.getUniqueId()!==timer.getUniqueId()).forEach(t=>ScriptApp.deleteTrigger(t))
    // The one-time check is independent of the permanent two-hour schedule.
    if(!current && !ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='firstEncore')){
      const check=ScriptApp.newTrigger('firstEncore').timeBased().after(60000).create()
      p.setProperty('ENCORE_FIRST_ID',check.getUniqueId())
    }
    console.log('已安装两小时同步。手动检查成功 '+result.success+'/'+result.total+' 个栏目。')
  } finally { lock.releaseLock() }
}

function scheduledEncore(e) { return triggeredEncore_(e,'ENCORE_TIMER_ID') }
function firstEncore(e) { return triggeredEncore_(e,'ENCORE_FIRST_ID') }
function triggeredEncore_(e,prop) {
  const p=PropertiesService.getScriptProperties()
  if (!e || !e.triggerUid || String(e.triggerUid)!==p.getProperty(prop)) throw new Error('请运行 installEncore 安装定时器')
  const lock=LockService.getScriptLock()
  if(!lock.tryLock(1000))return
  try {
    const now=Date.now()
    if(now-Number(p.getProperty('ENCORE_LAST_MS')||0)<600000)return
    const summary=pullEncore_(prop==='ENCORE_FIRST_ID'?'initial':'2h')
    p.setProperty('ENCORE_LAST_MS',String(now))
    console.log(JSON.stringify(summary))
  } finally {
    if(prop==='ENCORE_FIRST_ID'){
      ScriptApp.getProjectTriggers().filter(t=>t.getUniqueId()===String(e.triggerUid)).forEach(t=>ScriptApp.deleteTrigger(t))
      p.deleteProperty(prop)
    }
    lock.releaseLock()
  }
}
function pullEncore_(mode) {
  const p=PropertiesService.getScriptProperties()
  const value=String(p.getProperty('SITE_KEY')||'').trim()
  if(!value)throw new Error('请在项目设置的脚本属性中添加 SITE_KEY')
  const url='https://encore.example.invalid/api/sync'
  const res=UrlFetchApp.fetch(url,{
    method:'post',followRedirects:false,muteHttpExceptions:true,validateHttpsCertificates:true,
    headers:{'OAI-Sites-Authorization':'Bearer '+value,'X-Encore-Refresh':mode}
  })
  if(res.getResponseCode()!==200)throw new Error('私有站返回 HTTP '+res.getResponseCode())
  let rows
  try{rows=JSON.parse(res.getContentText())}catch(_){throw new Error('请检查 SITE_KEY 和站点访问权限')}
  const ok=Array.isArray(rows)&&rows.filter(s=>!s.error&&s.entries>0).length
  if(!ok)throw new Error('未能读取官方栏目，保留已有结果')
  return {type:mode,success:ok,total:rows.length,finished:new Date().toISOString()}
}

function stopEncore() {
  const lock=LockService.getScriptLock()
  lock.waitLock(30000)
  try {
    ScriptApp.getProjectTriggers().filter(t=>['scheduledEncore','firstEncore'].includes(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t))
    const p=PropertiesService.getScriptProperties()
    ;['SITE_KEY','ENCORE_TIMER_ID','ENCORE_FIRST_ID','ENCORE_LAST_MS'].forEach(k=>p.deleteProperty(k))
    console.log('已停用 Encore 并清除脚本内访问凭据')
  } finally {lock.releaseLock()}
}

// Browser-rendered official calendars. Run from the service data directory.
const {chromium}=require('playwright'),fs=require('node:fs');
(async()=>{
 const targets=JSON.parse(fs.readFileSync('config.json')).Sources.filter(s=>s.Mode==='jyp');
 const browser=await chromium.launch({channel:process.env.ENCORE_BROWSER||'chrome'});
 // STARSHIP publishes portraits in its JS-rendered company roster.
 async function starship(){
  let page=await browser.newPage()
  try{
   await page.route('**/*',r=>['image','media','font'].includes(r.request().resourceType())?r.abort():r.continue())
   await page.goto('https://starship-ent.com/musician',{waitUntil:'domcontentloaded',timeout:24000})
   await page.locator('a[href*="/musician/"] img').first().waitFor({state:'attached',timeout:14000})
   const images=await page.evaluate(()=>[...document.querySelectorAll('a[href*="/musician/"]')].map(a=>[a.href,a.querySelector('img')?.src]))
   const photos={}
   for(const [link,src] of images)if(src?.startsWith('https://cdn.starship-ent.com/uploads/profile/'))photos[link]=src
   if(!Object.keys(photos).length)throw Error('roster missing')
   fs.writeFileSync('portraits.json.tmp',JSON.stringify({Checked:new Date().toISOString(),Photos:photos}))
   fs.renameSync('portraits.json.tmp','portraits.json')
   console.log('STARSHIP',Object.keys(photos).length)
  }catch(e){console.log('STARSHIP',e.message.slice(0,70))}finally{await page.close()}
 }
 async function collect(){
  while(targets.length){
   const s=targets.shift(), page=await browser.newPage({viewport:{width:1440,height:1040}});
   try{
    if(!/^https:\/\/[a-z0-9]+\.jype\.com\/schedule$/.test(s.Feed))throw Error('not an official JYP calendar');
    await page.route('**/*',r=>['image','media','font'].includes(r.request().resourceType())?r.abort():r.continue());
    await page.goto(s.Feed,{waitUntil:'domcontentloaded',timeout:25000});
    await page.locator('.rp-pv--pc .sch_cont .dt_date').first().waitFor({timeout:11000});
    if(page.url()!==s.Feed)throw Error('Unexpected redirect');
    let [year,month]=await page.evaluate(()=>[document.querySelector('.rp-pv--pc #ex_select').value,1+Array.from(document.querySelectorAll('.rp-pv--pc .cd_month p')).findIndex(x=>x.classList.contains('month_ck'))]);
    if(!/^20\d\d$/.test(year)||month<1)throw Error('Unknown month');
    let rows=[];
    for(let n=1;n<=40;n++){
     let batch=await page.locator('.rp-pv--pc .sch_cont .sch_detail').evaluateAll(xs=>xs.filter(x=>x.querySelector('.dt_date')).map(x=>{
      let li=x.querySelector('.dt_date'),t=li.nextElementSibling;
      return [parseInt(li.textContent),t.querySelector('span').textContent,t.textContent.trim().slice(1).trim()]
     }));
     for(let [day,type,title] of batch)rows.push({At:[year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-'),Type:type,Title:title});
     const next=page.locator('.rp-pv--pc .next-btn:enabled').first();if(!await next.count())break;
     await next.click({timeout:3000});await page.waitForFunction(k=>document.querySelector('.rp-pv--pc .page-number strong')?.innerText==String(k),n+1,{timeout:5000});
    }
    const file='calendar-'+s.Group+'.json';
    fs.writeFileSync(file+'.new',JSON.stringify({URL:s.Feed,Checked:new Date().toISOString(),Rows:rows}));fs.renameSync(file+'.new',file);console.log(s.Group,rows.length)
   }catch(e){console.log(s.Group,e.message.slice(0,72))}finally{await page.close()}
  }
 }
 try{await Promise.all([collect(),collect(),collect(),starship()])}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})

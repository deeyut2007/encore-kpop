const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 let b=await chromium.launch({channel:'chrome'});try{
 let p=await b.newPage({viewport:{width:1360,height:950}});p.setDefaultTimeout(8000);
 await p.clock.setFixedTime(new Date('2026-12-23T03:15:00Z')); const errs=[];p.on('pageerror',e=>errs.push(e.message));
 let click=async q=>p.locator(q+':visible').first().click(), act=(a,v)=>click('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')),rows=()=>p.locator('.event').count(),text=()=>p.locator('#board').innerText();
 const url=process.env.URL||'http://127.0.0.1:17626/';
 await p.goto(url,{waitUntil:'domcontentloaded'});await p.waitForSelector('.event');await p.waitForTimeout(1400);
 assert.equal(await p.locator('.artist').count(),16);const recent=await rows();assert(recent>90);
 await act('library');assert.equal(await p.locator('.tile').count(),113);await act('company','SM');assert(await p.locator('.tile').count()>50);
 await p.fill('input[type=search]','金泰妍');await act('profile','girlsgeneration');await act('profile','girlsgeneration-taeyeon');assert.equal(await rows(),3);
 await act('home');await p.selectOption('[data-filter="company"]','HYBE');await p.selectOption('[data-filter="g"]','bts');assert.equal(await rows(),9);assert.equal(await p.locator('.aside .ticket').count(),3);await act('home');
 await p.selectOption('[data-filter="g"]','straykids');assert((await rows())>=4);await act('home');
 await p.selectOption('[data-filter="m"]','day6-youngk');assert.equal(await rows(),2);await act('home');
 console.log('PASS 113 艺人档案 / SM 公司 / 泰妍 / BTS 九场三票期 / Stray Kids / Young K')
 console.log('PASS 近期行程',recent);
 await act('tab','即将开票');assert.equal(await rows(),6);
 assert.match(await text(),/17:00/);assert.match(await text(),/手机会员预售/);assert((await p.locator('.aside .ticket').count())>=4)
 await act('remind','bmm');await act('alarm');assert.match(await p.locator('#modal').innerText(),/会员预售/);await act('close');
 await p.evaluate(()=>{let ms=events().find(e=>e.ID==='bm24').Tickets.find(t=>t.ID==='bmm').Stamp;let real=Date.now;Date.now=()=>ms-5*60000;check();check();Date.now=real});
 assert.equal(await p.evaluate(()=>inbox.length),1);console.log('PASS 双场合并 / 多票期 / 模拟提前 5 分钟重复检查只发一条')
 await act('home');await p.selectOption('[data-filter="g"]','tw');assert.equal(await rows(),2)
 await p.selectOption('[data-filter="m"]','tw-sana');assert.equal(await rows(),0)
 await p.selectOption('[data-filter="m"]','tw-dahyun');assert.equal(await rows(),2)
 for(let query of ['多贤','DAHYUN','다현']){await p.fill('input[type=search]',query);assert.equal(await rows(),2)}
 console.log('PASS 团体 / 成员 / 中英韩搜索')
 let a=p.locator('.aside a[href*="news/detail/2087"]').last();let [popup]=await Promise.all([p.waitForEvent('popup'),a.click()]);await popup.waitForLoadState('domcontentloaded',{timeout:22000});assert.match(await popup.locator('body').innerText(),/DAHYUN/);console.log('PASS 实际打开原文',popup.url());await popup.close()
 await act('home');await act('profile','hh');await act('profile','hh-stella');assert.equal(await rows(),1);assert.match(await text(),/09:00/)
 await act('follow','hh-stella');await act('home');await act('tab','我关注的');assert.equal(await rows(),1)
 await act('view','cal');await act('date','2026-12-30');assert.equal(await rows(),1);await act('date','2026-12-28');assert.equal(await rows(),0)
 console.log('PASS 成员页排除未确认阵容 / 单独关注 / 日历按日筛选')
 await act('home');await act('detail','ive-lck16');assert.match(await p.locator('.aside').innerText(),/时间待公布/)
 await act('detail','ps27');assert.match(await p.locator('.aside').innerText(),/变更记录/);assert.equal(await p.locator('.aside .ref').count(),2)
 await act('coverage');assert.equal(await p.locator('.cover').count(),113);await act('home')
 await act('past');assert((await rows())>100);await act('home')
 console.log('PASS 日期精度 / 更新与双出处 / 覆盖 / 过往存档')
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForTimeout(750);await act('tab','我关注的');assert.equal(await rows(),1);await act('home')
 await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(1000);console.log('图片宽度',await p.evaluate(()=>[...document.images].map(x=>x.naturalWidth)))
 await p.screenshot({path:'desktop.png'});await p.setViewportSize({width:393,height:852});await p.screenshot({path:'mobile.png'})
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await act('detail','wet30');assert.match(await p.locator('#modal').innerText(),/北京时间/);await act('show','wet31');assert.match(await p.locator('#modal').innerText(),/2027-01-31 16:00/);await act('close')
 await act('tab','即将开票');await act('detail','bm24');await act('remind','bmm');await act('close')
 await act('home');await act('alarm');await act('changes');await act('close')
 let fixture=await p.evaluate(()=>structuredClone(D));let e=fixture.Events.find(v=>v.ID==='mbc30');e.Status='延期'
 await p.route('**/api/v1',route=>route.fulfill({json:fixture}));await p.evaluate(async()=>{await refresh(true);await refresh(true)})
 assert.equal(await p.evaluate(()=>inbox.length),2)
 e.Status='取消';await p.evaluate(async()=>{await refresh(true);await refresh(true)})
 assert.equal(await p.evaluate(()=>inbox.length),3);console.log('PASS 隔离测试中延期及取消各通知一次')
 await p.unroute('**/api/v1');await p.route('**/api/v1',route=>route.abort());await p.evaluate(()=>refresh(true));assert.match(await text(),/保留上次数据/);assert.equal(await rows(),recent);console.log('PASS 连接失败保留上次结果')
 assert.deepEqual(errs,[]);console.log('PASS 持久化 / 393px 移动布局 / 详情切场 / 取消提醒 / 无 JS 异常')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})

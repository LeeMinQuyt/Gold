async (page) => {

 const pages = ["cart.html","checkout.html","contact.html","customer-account.html","forgot-password.html","index.html","login.html","policies.html","products.html","promotions.html","register.html","reset-password.html","ring-size-guide.html","services.html","story.html"];
 const errors=[], badResponses=[], brokenLinks=[], summaries=[];
 page.on('pageerror', e=>errors.push({url:page.url(),message:e.message}));
 page.on('response', r=>{if(r.url().startsWith('http://localhost:4173') && r.status()>=400)badResponses.push({url:r.url(),status:r.status()});});
 for(const name of pages){
  await page.goto('http://localhost:4173/'+name);
  await page.waitForTimeout(300);
  const state=await page.evaluate(()=>({title:document.title,bodyFont:getComputedStyle(document.body).fontFamily,css:[...document.styleSheets].filter(s=>s.href?.includes('/src/')).length,links:[...document.querySelectorAll('a[href]')].map(a=>a.href)}));
  summaries.push({page:name,actual:page.url(),title:state.title,css:state.css,font:state.bodyFont});
  for(const href of new Set(state.links.filter(h=>h.startsWith('http://localhost:4173/')))){
   const r=await page.request.get(href);if(!r.ok())brokenLinks.push({from:name,href,status:r.status()});
  }
 }
 await page.goto('http://localhost:4173/');await page.evaluate(()=>document.fonts.ready);const fonts=await page.evaluate(()=>({manrope:document.fonts.check('16px Manrope'),serif:document.fonts.check('16px "Cormorant Garamond"')}));
 await page.screenshot({path:'output/playwright/home.png',fullPage:true});
 const report={summaries,errors,badResponses,brokenLinks,fonts};return report;
}

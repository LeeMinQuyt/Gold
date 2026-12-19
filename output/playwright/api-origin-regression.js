async page => {
 const results=[]; const apiRequests=[],wrongOrigin=[],failures=[];
 page.on("request", r => {const u=new URL(r.url());if(u.pathname.startsWith("/api/")){apiRequests.push(r.method()+" "+r.url());if(u.origin!==new URL(page.url()).origin)wrongOrigin.push(r.url());}});
 page.on("response", r=>{if(new URL(r.url()).pathname.startsWith("/api/") && r.status()>=400)failures.push({url:r.url(),status:r.status()});});
 for(const host of ['127.0.0.1','localhost']){
  await page.context().clearCookies();
  const base='http://'+host+':4173/';
  const email='ym-session-'+Date.now()+'@example.com';
  await page.goto(base+'products.html');await page.waitForFunction(()=>document.querySelectorAll('[data-catalog-add]').length>4);await page.locator('[data-catalog-add]:enabled').first().click();await page.waitForFunction(()=>document.querySelector('[data-catalog-add]')?.textContent.includes('ĐÃ THÊM'));
  await page.getByRole('link',{name:'Giỏ hàng',exact:true}).first().click();await page.locator('.cart-page-row').first().waitFor();await page.reload();await page.locator('.cart-page-row').first().waitFor();
  await page.goto(base+'register.html');for(const [name,value] of Object.entries({name:'Session Test FE',email,phone:'0901234567',password:'YMTest123!',confirmPassword:'YMTest123!'}))await page.locator('[name="'+name+'"]').fill(value);await page.locator('[name="terms"]').check();await page.locator('#register-form button[type="submit"]').click();await page.waitForURL('**/customer-account.html*');await page.locator('#summary-email').filter({hasText:email}).waitFor({state:'attached'});
  await page.goto(base+'cart.html');await page.locator('.cart-page-row').first().waitFor();
  await page.goto(base+'customer-account.html');await page.locator('#customer-signout').click();await page.waitForURL('**/login.html');await page.locator('[name="email"]').fill(email);await page.locator('[name="password"]').fill('YMTest123!');await page.locator('#login-form button[type="submit"]').click();await page.waitForURL('**/customer-account.html*');await page.reload();await page.locator('#summary-email').filter({hasText:email}).waitFor({state:'attached'});
  await page.goto(base+'index.html');await page.waitForFunction(()=>document.querySelectorAll('[data-add]').length>4);await page.locator('[data-add]:enabled').first().click();await page.waitForFunction(()=>document.querySelector('.cart-count')?.textContent==='2');await page.locator('.cart-button').click();await page.waitForFunction(()=>document.querySelector('.drawer-count')?.textContent==='(2)');await page.locator('.close-cart').click();await page.goto(base+'cart.html');await page.waitForFunction(()=>document.querySelector('#cart-page-count')?.textContent==='2');
  results.push({host,guestAddAndReload:'PASS',registerRedirect:'PASS',guestCartMerge:'PASS',loginAndReload:'PASS',homeAddDrawerCart:'PASS'});
 }
 if(wrongOrigin.length || failures.length) throw Error(JSON.stringify({wrongOrigin,failures}));
 return {results,wrongOrigin,failures,apiRequests:[...new Set(apiRequests)]};
}

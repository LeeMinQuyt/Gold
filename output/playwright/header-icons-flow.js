async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const base='http://localhost:4173/';
 await page.setViewportSize({width:1440,height:1000});await page.goto(base+'products.html');await page.waitForFunction(()=>document.querySelectorAll('[data-catalog-add]').length>4);
 const navigations=[];page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations.push(frame.url());});
 await page.locator('.header-actions .account-button').click();await page.waitForURL('**/customer-account.html*');await page.waitForFunction(()=>document.querySelector('#summary-email').textContent.includes('@'));
 if(navigations.some(u=>u.includes('/login.html')))throw Error('Signed in account passed through login');
 await page.goto(base+'products.html');await page.waitForFunction(()=>document.querySelectorAll('[data-catalog-add]').length>4);const initial=await page.evaluate(()=>window.YMCart.load().then(c=>c.itemCount));await page.locator('[data-catalog-add]:enabled').first().click();await page.waitForFunction(n=>document.querySelector('[data-header-cart-count]').textContent===String(n),initial+1);
 await page.locator('.header-actions .cart-button').click();await page.waitForURL('**/cart.html');await page.waitForFunction(n=>document.querySelector('#cart-page-count').textContent===String(n),initial+1);
 await page.goto(base+'services.html');await page.waitForFunction(n=>document.querySelector('[data-header-cart-count]').textContent===String(n),initial+1);await page.screenshot({path:'output/playwright/header-icons-desktop.png'});
 await page.setViewportSize({width:390,height:844});if(!(await page.locator('.header-actions .account-button').isVisible()))throw Error('Mobile account icon hidden');await page.screenshot({path:'output/playwright/header-icons-mobile.png'});
 const customerResult={directAccountNoLogin:'PASS',badgeAfterAdd:'PASS',badgeAfterPageChange:'PASS',cartQuantity:'PASS',mobileIcons:'PASS'};
 await page.context().clearCookies();await page.goto(base+'products.html');await page.locator('.header-actions .account-button').click();await page.waitForURL('**/login.html?next=customer-account.html');return {customerResult,guestAccountRedirect:'PASS',errors};
}

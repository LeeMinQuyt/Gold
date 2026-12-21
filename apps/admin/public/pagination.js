(() => {
  'use strict';
  const size=10, pages=new Map(), main=document.querySelector('#app');
  window.YMPageButtons=(current,total,attribute)=>{
    const numbers=[...new Set([1,current-1,current,current+1,total].filter(n=>n>=1&&n<=total))].sort((a,b)=>a-b);
    let previous=0;
    const links=numbers.map(n=>{const gap=previous&&n-previous>1?'<span class="page-gap">…</span>':'';previous=n;return gap+`<button type="button" ${attribute}="${n}" ${n===current?'aria-current="page"':''}>${n}</button>`;}).join('');
    return `<button type="button" ${attribute}="${current-1}" aria-label="Trang trước" ${current===1?'disabled':''}>‹</button>${links}<button type="button" ${attribute}="${current+1}" aria-label="Trang sau" ${current===total?'disabled':''}>›</button>`;
  };
  if(!main)return;
  let scheduled=false;
  function paginate(){
    scheduled=false;
    const route=location.hash.slice(1);
    if(route==='pos'){
      observer.disconnect();
      const list=main.querySelector('.product-list');
      if(list){
        const rows=Array.from(list.querySelectorAll('.product-row')), key='pos';
        const count=Math.max(1,Math.ceil(rows.length/size)), page=Math.min(pages.get(key)||1,count);
        pages.set(key,page); rows.forEach((row,i)=>{row.hidden=i<(page-1)*size||i>=page*size;});
        if(count>1){const nav=document.createElement('nav');nav.className='table-pagination';nav.setAttribute('aria-label','Phân trang bán tại quầy');
          nav.innerHTML=window.YMPageButtons(page,count,'data-page');
          nav.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{pages.set(key,Number(button.dataset.page));nav.remove();paginate();}));list.after(nav);}
      }
      observer.observe(main,{childList:true,subtree:true});return;
    }
    if(!['orders','inventory','customers','promotions','staff'].includes(route))return;
    observer.disconnect();
    main.querySelectorAll('table.data-table').forEach((table,index)=>{
      const body=table.tBodies[0]; if(!body)return;
      const rows=Array.from(body.rows), key=route+':'+index;
      const count=Math.max(1,Math.ceil(rows.length/size));
      const page=Math.min(pages.get(key)||1,count); pages.set(key,page);
      rows.forEach((row,i)=>{row.hidden=i<(page-1)*size||i>=page*size;});
      const container=table.closest('.table-wrap')||table;
      const old=container.nextElementSibling;
      if(old?.classList.contains('table-pagination'))old.remove();
      if(count<=1)return;
      const nav=document.createElement('nav');nav.className='table-pagination';nav.setAttribute('aria-label','Phân trang');
      nav.innerHTML=window.YMPageButtons(page,count,'data-page');
      const buttons=nav.querySelectorAll('button');
      buttons.forEach(button=>button.addEventListener('click',()=>{pages.set(key,Number(button.dataset.page));paginate();}));
      container.after(nav);
    });
    observer.observe(main,{childList:true,subtree:true});
  }
  const observer=new MutationObserver(()=>{if(!scheduled){scheduled=true;queueMicrotask(paginate);}});
  observer.observe(main,{childList:true,subtree:true});
  for(const event of ['input','change'])main.addEventListener(event,()=>pages.clear());
  window.addEventListener('hashchange',()=>pages.clear());
  paginate();
})();

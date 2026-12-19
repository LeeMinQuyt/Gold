const lightbox=document.querySelector(".product-lightbox");
function closeLightbox(){lightbox.classList.remove("open");lightbox.setAttribute("aria-hidden","true")}
document.addEventListener("click",event=>{
  const zoom=event.target.closest("[data-zoom-src]");
  if(zoom){const image=lightbox.querySelector("img");image.src=zoom.dataset.zoomSrc;image.alt=zoom.dataset.zoomTitle;lightbox.querySelector("figcaption").textContent=zoom.dataset.zoomTitle;lightbox.classList.add("open");lightbox.setAttribute("aria-hidden","false")}
  if(event.target===lightbox||event.target.closest(".lightbox-close"))closeLightbox();
});
document.addEventListener("keydown",event=>{if(event.key==="Escape")closeLightbox()});

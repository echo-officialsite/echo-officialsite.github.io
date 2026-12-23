const screens={
 dashboard:{title:"Состояние системы",description:"Четыре ключевых показателя нагрузки и график активности помогают быстро оценить текущую работу компьютера.",alt:"Главная страница приложения ECHO"},
 thermal:{title:"Температурные датчики",description:"Доступные датчики видеокарты, GPU Hot Spot и вентиляторов. В представленной сборке датчик процессора ещё недоступен.",alt:"Окно тепловой диагностики ECHO"},
 events:{title:"Системные события",description:"Журнал Windows помогает увидеть ошибки, предупреждения и источники событий. Это первый шаг в исследовании проблем системы.",alt:"Окно системных событий ECHO"}
};
const screen=document.querySelector("#screen"), tabs=[...document.querySelectorAll(".tab")];
function selectTab(tab){let key=tab.dataset.screen, data=screens[key];if(!data)return;tabs.forEach(t=>{t.classList.toggle("active",t===tab);t.setAttribute("aria-selected",String(t===tab));});screen.src="assets/"+key+".webp";screen.alt=data.alt;document.querySelector("#screen-title").textContent=data.title;document.querySelector("#screen-description").textContent=data.description;}
tabs.forEach((tab,i)=>{tab.addEventListener("click",()=>selectTab(tab));tab.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();let idx=e.key==="Home"?0:e.key==="End"?tabs.length-1:(i+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;tabs[idx].focus();selectTab(tabs[idx]);});});
let dialog=document.querySelector("#image-dialog");
document.querySelector("#expand").addEventListener("click",()=>{document.querySelector("#dialog-image").src=screen.src;document.querySelector("#dialog-image").alt=screen.alt;dialog.showModal();});
document.querySelector("#close-dialog").addEventListener("click",()=>dialog.close());dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
const menu=document.querySelector(".menu"), links=document.querySelector("#links");
menu.addEventListener("click",()=>{let open=links.classList.toggle("open");menu.setAttribute("aria-expanded",String(open));});links.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{links.classList.remove("open");menu.setAttribute("aria-expanded","false");}));
const hero=document.querySelector("#hero");
if(hero&&matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)").matches){hero.addEventListener("pointermove",e=>{let rect=hero.getBoundingClientRect();hero.style.setProperty("--mx",((e.clientX-rect.left)/rect.width*100)+"%");hero.style.setProperty("--my",((e.clientY-rect.top)/rect.height*100)+"%");});}
if("IntersectionObserver" in window&&matchMedia("(prefers-reduced-motion:no-preference)").matches){const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.remove("wait");e.target.classList.add("revealed");observer.unobserve(e.target);}}),{threshold:.08});document.querySelectorAll("main .section").forEach(el=>{if(el.getBoundingClientRect().top>innerHeight){el.classList.add("reveal","wait");observer.observe(el);}});}

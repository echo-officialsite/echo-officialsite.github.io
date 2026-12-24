"use strict";
(()=>{
 const choices=[...document.querySelectorAll("[data-auth-view]")];
 const panels={login:document.getElementById("auth-login-panel"),register:document.getElementById("auth-register-panel"),recovery:document.getElementById("auth-recovery-panel")};
 function show(view){
  for(const [key,panel] of Object.entries(panels))panel.hidden=key!==view;
  for(const choice of choices){const active=choice.dataset.authView===(view==="recovery"?"login":view);choice.classList.toggle("active",active);choice.setAttribute("aria-pressed",String(active));}
  if(view!=="login")document.getElementById("password").value="";
 }
 choices.forEach(choice=>choice.addEventListener("click",()=>show(choice.dataset.authView)));
 document.getElementById("auth-recovery-open").addEventListener("click",()=>show("recovery"));
 document.getElementById("auth-recovery-back").addEventListener("click",()=>show("login"));
})();
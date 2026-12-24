"use strict";
const q=id=>document.getElementById(id);
const mock=EchoBetaMock.createMock();
const opts={source:"local-test",captcha:true}; // fake-only; not a CAPTCHA bypass in production
const statusLabels={pending:"На рассмотрении",approved:"Одобрена",rejected:"Отклонена",issued:"Приглашение выдано",redeemed:"Приглашение использовано"};
const show=text=>{q("result").textContent=text;};
const clear=(...ids)=>ids.forEach(id=>{q(id).value="";});
function credentials(){return {id:q("id").value.trim().toLowerCase(),secret:q("secret").value.trim().toLowerCase()};}
function clearCreated(){clear("created-id","created-secret");q("credentials").hidden=true;}
function clearInvite(){clear("new-invite");q("invite-result").hidden=true;}
function report(r){if(r.ok)show(statusLabels[r.status]||"Готово.");else show(r.code==="rate_limited"?"Лимит тестовых запросов. Повтори через минуту.":"Операция недоступна: проверь тестовые коды, допуск или лимит.");}
let running=false;
async function run(work){if(running)return;running=true;try{await work();}catch{show("Операция не выполнена в локальном макете.");}finally{running=false;}}
q("create").addEventListener("click",()=>run(async()=>{
  clearCreated();
  const id=EchoBetaMock.randomHex(16),secret=EchoBetaMock.randomHex(32);
  const r=await mock.request("submit",{id,secret},opts);report(r);
  if(r.ok){q("created-id").value=id;q("created-secret").value=secret;q("credentials").hidden=false;}
}));
q("hide-credentials").addEventListener("click",clearCreated);
q("hide-invite").addEventListener("click",clearInvite);
q("lookup").addEventListener("submit",e=>{e.preventDefault();run(async()=>{
  let body=credentials();try{const r=await mock.request("status",body,opts);report(r);if(r.ok&&r.status==="approved")show("Одобрена. Приглашение: "+({none:"не выдано",issued:"выдано",used:"использовано"}[r.invitation]||"недоступно"));}
  finally{body.secret="";clear("secret");}
});});
q("issue").addEventListener("click",()=>run(async()=>{
  let body=credentials();body.invitation=EchoBetaMock.randomHex(32);clearInvite();
  try{const r=await mock.request("issue",body,opts);report(r);if(r.ok){q("new-invite").value=body.invitation;q("invite-result").hidden=false;}}
  finally{body.secret="";body.invitation="";clear("secret");}
}));
q("redeem").addEventListener("submit",e=>{e.preventDefault();run(async()=>{
  let body=credentials();body.invitation=q("invite").value.trim().toLowerCase();
  try{const r=await mock.request("redeem",body,opts);report(r);if(r.ok){clearInvite();show("Тест пройден: код погашен. Реальный файл не выдаётся.");}}
  finally{body.secret="";body.invitation="";clear("secret","invite");}
});});
async function renderAdmin(){const rows=await mock.adminList(),list=q("admin-list");list.replaceChildren();if(!rows.length){list.textContent="Тестовых заявок пока нет.";return;}
  for(const row of rows){const div=document.createElement("div"),name=document.createElement("span");div.className="row";name.textContent=row.id+" · "+statusLabels[row.status];div.append(name);
    if(row.status==="pending")for(const [decision,text] of [["approved","Одобрить"],["rejected","Отклонить"]]){const btn=document.createElement("button");btn.type="button";btn.textContent=text;btn.addEventListener("click",()=>run(async()=>{report(await mock.adminDecide(row.id,decision));await renderAdmin();}));div.append(btn);}list.append(div);}
}
q("admin-refresh").addEventListener("click",()=>run(renderAdmin));
window.addEventListener("pagehide",()=>{clearCreated();clearInvite();clear("id","secret","invite");q("admin-list").replaceChildren();});

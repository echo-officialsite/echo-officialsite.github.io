"use strict";
const q = id => document.getElementById(id);
const message = (value, error=false) => {q("status").textContent=value; q("status").classList.toggle("error",error);};
const cfg=window.ECHO_CONFIG || {};
let client, currentUser=null, isAdmin=false, generation=0, loadingUserId=null;
const betaLabels={pending:"На рассмотрении",approved:"Одобрена",rejected:"Отклонена"};
const betaDetails={pending:"Заявка получена. Дождись решения команды ECHO.",approved:"Твоя заявка одобрена! Следи за объявлениями о тестовой сборке.",rejected:"Заявка не одобрена. Следи за новостями следующих этапов тестирования."};
const betaStatus=value=>Object.hasOwn(betaLabels,value)?value:"pending";
let adminPage=0,adminRequest=0,adminBusy=false;
const PAGE_SIZE=20;
const betaFields="user_id,discord,created_at,status";
function showApplication(data) {
  ownAppStatus=data?.status??null; renderOwnLicense();
  q("beta-form").hidden=!!data;
  q("application").hidden=!data;
  if(data){const status=betaStatus(data.status);q("contact").textContent="Discord: "+data.discord;q("application-status").textContent=betaLabels[status];q("application-status").dataset.status=status;q("application-detail").textContent=betaDetails[status];}
  else {q("contact").textContent="";q("application-detail").textContent="";q("application-result").textContent="";q("beta-form").reset();}
}
const avatarThemes=new Set(["violet","lime","blue","gray"]);
function renderProfile(user){
  const meta=user?.user_metadata||{};
  const name=[meta.echo_display_name,meta.full_name,meta.name,meta.preferred_username].find(v=>typeof v==="string"&&v.trim())?.trim().slice(0,32)||"Участник ECHO";
  const theme=avatarThemes.has(meta.echo_avatar)?meta.echo_avatar:"violet";
  q("name").textContent=name;
  q("profile-name").value=name;
  q("avatar-theme").value=theme;
  q("profile-avatar").dataset.theme=theme;
  q("profile-avatar").textContent=Array.from(name).slice(0,1).join("").toUpperCase();
}
function profileMessage(text,error=false){q("profile-result").textContent=text;q("profile-result").classList.toggle("error",error);}
function clearPrivate() { resetStorageTest(); resetLicenses(); q("admin-panel").hidden=true; q("admin-rows").replaceChildren(); q("admin-result").textContent=""; q("admin-result").classList.toggle("error",false); adminPage=0;adminRequest++;adminBusy=false;q("admin-filter").value="all";q("admin-filter").disabled=false;q("refresh").disabled=false;q("admin-prev").disabled=true;q("admin-next").disabled=true; for(const key of Object.keys(betaLabels))q("count-"+key).textContent="—";q("admin-page").textContent="1"; showApplication(null); q("name").textContent=""; q("user-id").textContent=""; q("beta-card").hidden=true; q("profile-settings").open=false; q("profile-name").value=""; q("avatar-theme").value="violet"; q("profile-avatar").textContent="E"; q("profile-avatar").dataset.theme="violet"; profileMessage("");}
function check(result) {if(result.error) throw result.error; return result.data;}
function adminMessage(text,error=false){q("admin-result").textContent=text;q("admin-result").classList.toggle("error",error);}
function adminCard(item){
  const card=document.createElement("article");card.className="admin-application";
  const info=document.createElement("div"),name=document.createElement("strong"),date=document.createElement("time");
  name.textContent=item.discord;date.dateTime=item.created_at;date.textContent=new Date(item.created_at).toLocaleString("ru-RU");info.append(name,date);
  const badge=document.createElement("span");badge.className="beta-status";badge.dataset.status=betaStatus(item.status);badge.textContent=betaLabels[betaStatus(item.status)];
  const controls=document.createElement("div");controls.className="admin-controls";
  for(const [status,label] of [["approved","Принять"],["rejected","Отклонить"],["pending","Вернуть на рассмотрение"]]){
    if(status===item.status)continue;
    const btn=document.createElement("button");btn.type="button";btn.dataset.action=status;btn.textContent=label;btn.addEventListener("click",()=>changeStatus(item,status,card));controls.append(btn);
  }
  if(item.status==="approved"){const btn=document.createElement("button");btn.type="button";btn.textContent="Выдать лицензию";btn.addEventListener("click",()=>issueLicense(item,btn));controls.append(btn);}
  card.append(info,badge,controls);return card;
}
async function refreshAdmin(notice="") {
  if(!isAdmin || !currentUser || adminBusy)return;
  const g=generation,r=++adminRequest,filter=q("admin-filter").value;
  const active=()=>g===generation&&r===adminRequest&&isAdmin;
  q("refresh").disabled=true;q("admin-prev").disabled=true;q("admin-next").disabled=true;adminMessage("Загружаем заявки…");
  try{
    const membership=check(await client.from("echo_admins").select("user_id").eq("user_id",currentUser.id).maybeSingle());
    if(!active())return;
    if(!membership){isAdmin=false;q("admin-rows").replaceChildren();q("admin-panel").hidden=true;q("license-admin").hidden=true;return;}
    const keys=Object.keys(betaLabels);
    const countResults=await Promise.all(keys.map(status=>client.from("beta_applications").select("user_id",{count:"exact",head:true}).eq("status",status)));
    if(!active())return;
    const counts={};keys.forEach((key,i)=>{check(countResults[i]);if(!Number.isInteger(countResults[i].count))throw Error("Missing count");counts[key]=countResults[i].count;});
    for(const key of keys)q("count-"+key).textContent=String(counts[key]);
    const total=filter==="all"?Object.values(counts).reduce((a,b)=>a+b,0):counts[filter]??0;
    const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));adminPage=Math.min(adminPage,pages-1);
    let query=client.from("beta_applications").select(betaFields);
    if(filter!=="all")query=query.eq("status",filter);
    const rows=check(await query.order("created_at",{ascending:false}).order("user_id",{ascending:true}).range(adminPage*PAGE_SIZE,adminPage*PAGE_SIZE+PAGE_SIZE-1));
    if(!active())return;
    q("admin-rows").replaceChildren(...rows.map(adminCard));
    q("admin-page").textContent=(adminPage+1)+" / "+pages;
    q("admin-prev").disabled=adminPage===0;q("admin-next").disabled=adminPage>=pages-1;
    adminMessage((notice?notice+" ":"")+(total?"Заявок: "+total:"Заявок нет."));
  }catch{if(active()){q("admin-rows").replaceChildren();adminMessage("Не удалось загрузить список. Попробуйте обновить.",true);}}
  finally{if(active())q("refresh").disabled=false;}
}
async function changeStatus(item,status,card){
  if(!isAdmin||!currentUser||adminBusy||!Object.hasOwn(betaLabels,status)||status===item.status)return;
  const g=generation;
  adminBusy=true;++adminRequest;q("refresh").disabled=true;q("admin-filter").disabled=true;q("admin-prev").disabled=true;q("admin-next").disabled=true;
  const controls=Array.from(q("admin-rows").querySelectorAll("button"));controls.forEach(b=>b.disabled=true);
  let notice="";
  try{
    const data=check(await client.from("beta_applications").update({status}).eq("user_id",item.user_id).eq("status",item.status).select(betaFields).maybeSingle());
    if(!data||data.status!==status)throw Error("No matching update");
    if(g===generation&&isAdmin){if(data.user_id===currentUser.id)showApplication(data);notice="Статус сохранён.";}
  }catch{if(g===generation)notice="Не удалось изменить статус. Возможно, заявка уже изменилась или недоступна.";}
  finally{
    if(g===generation){adminBusy=false;q("admin-filter").disabled=false;q("refresh").disabled=false;controls.forEach(b=>b.disabled=false);await refreshAdmin(notice);}
  }
}
async function load(session) {
  const g=++generation; loadingUserId=session?.user?.id??null; currentUser=null; isAdmin=false; clearPrivate();
  q("member").hidden=true; q("guest").hidden=!!session; message("");
  if(!session)return;
  try {
    const {user}=check(await client.auth.getUser());
    if(g!==generation)return;
    currentUser=user;
    renderProfile(user);
    q("user-id").textContent=user.id;
    q("guest").hidden=true; q("member").hidden=false;
    const [application,admin]=await Promise.all([
      client.from("beta_applications").select(betaFields).eq("user_id",user.id).maybeSingle(),
      client.from("echo_admins").select("user_id").eq("user_id",user.id).maybeSingle()
    ]);
    if(g!==generation)return;
    const existing=check(application); isAdmin=!!check(admin);
    showApplication(existing); q("beta-card").hidden=false; q("admin-panel").hidden=!isAdmin;
    q("license-card").hidden=false; q("license-admin").hidden=!isAdmin;
    const tasks=[refreshOwnLicense()];if(isAdmin)tasks.push(refreshAdmin(),refreshLicenses());await Promise.all(tasks);
  } catch {if(g===generation){if(!currentUser){loadingUserId=null;q("guest").hidden=false;}message("Не удалось полностью открыть кабинет. Попробуйте обновить страницу.",true);}}
}
q("login-form").addEventListener("submit",async e=>{
  e.preventDefault(); if(!client)return;
  const btn=q("login-submit"), email=q("email").value.trim(), password=q("password").value;
  if(btn.disabled||!email||!password)return;
  btn.disabled=true; message("Входим в ECHO ID…");
  try{
    const {session}=check(await client.auth.signInWithPassword({email,password}));
    if(!session)throw new Error("Missing session");
    q("password").value="";
    await load(session);
  }catch{message("Не удалось войти. Проверьте почту и пароль или попробуйте позже.",true);}
  finally{q("password").value="";btn.disabled=false;}
});
q("profile-form").addEventListener("submit",async e=>{
  e.preventDefault(); if(!client||!currentUser)return;
  const btn=q("profile-save"),name=q("profile-name").value.trim(),theme=q("avatar-theme").value;
  if(btn.disabled)return;
  if(name.length<2||name.length>32||/[\u0000-\u001f\u007f]/.test(name)||!avatarThemes.has(theme)){profileMessage("Имя должно содержать от 2 до 32 символов. Выберите стиль аватара.",true);return;}
  const g=generation,userId=currentUser.id;
  btn.disabled=true;profileMessage("Сохраняем профиль…");
  try{
    const {user}=check(await client.auth.updateUser({data:{echo_display_name:name,echo_avatar:theme}}));
    if(g===generation&&user?.id===userId&&currentUser?.id===userId){
      currentUser=user;renderProfile(user);profileMessage("Профиль сохранён.");
    }
  }catch{if(g===generation)profileMessage("Не удалось сохранить профиль. Попробуйте позже.",true);}
  finally{btn.disabled=false;}
});
q("logout").addEventListener("click",async()=>{if(!client)return;try{check(await client.auth.signOut());await load(null);}catch{message("Не удалось выйти. Попробуйте позже.",true);}});
q("beta-form").addEventListener("submit",async e=>{
  e.preventDefault(); if(!client||!currentUser)return;
  const discord=q("discord").value.trim();
  if(!/^[a-zA-Z0-9_.]{2,32}$/.test(discord)||!q("consent").checked){message("Укажите Discord и подтвердите согласие.",true);return;}
  const g=generation,btn=e.currentTarget.querySelector("button");btn.disabled=true;
  try {
    const result=await client.from("beta_applications").insert({user_id:currentUser.id,discord,consent:true});
    if(result.error&&result.error.code!=="23505")throw result.error;
    const data=check(await client.from("beta_applications").select(betaFields).eq("user_id",currentUser.id).single());
    if(g===generation){showApplication(data);message("Заявка сохранена.");if(isAdmin)refreshAdmin();}
  }catch{if(g===generation)message("Не удалось сохранить заявку. Попробуйте позже.",true);}finally{btn.disabled=false;}
});
q("cancel").addEventListener("click",async()=>{
  if(!client||!currentUser)return;
  const g=generation,btn=q("cancel");btn.disabled=true;
  try{check(await client.from("beta_applications").delete().eq("user_id",currentUser.id));if(g===generation){showApplication(null);message("Заявка отменена.");if(isAdmin)refreshAdmin();}}
  catch{if(g===generation)message("Не удалось отменить заявку.",true);}finally{btn.disabled=false;}
});
q("refresh").addEventListener("click",()=>refreshAdmin());
q("admin-filter").addEventListener("change",()=>{adminPage=0;refreshAdmin();});
q("admin-prev").addEventListener("click",()=>{if(adminPage>0){adminPage--;refreshAdmin();}});
q("admin-next").addEventListener("click",()=>{adminPage++;refreshAdmin();});
q("status-refresh").addEventListener("click",async()=>{
  if(!client||!currentUser)return;const g=generation,btn=q("status-refresh");btn.disabled=true;
  try{const data=check(await client.from("beta_applications").select(betaFields).eq("user_id",currentUser.id).maybeSingle());if(g===generation){showApplication(data);q("application-result").textContent="Статус обновлён.";}}
  catch{if(g===generation)q("application-result").textContent="Не удалось обновить статус.";}finally{btn.disabled=false;}
});
let ownAppStatus=null,ownLicense=null,ownLoaded=false,ownRequest=0;
let licensePage=0,licenseRequest=0,licenseBusy=false;
const licenseFields="user_id,license_id,blocked,issued_at,device_key_fingerprint,activated_at";
function resetLicenses(){
  ownRequest++;licenseRequest++;ownAppStatus=null;ownLicense=null;ownLoaded=false;licensePage=0;licenseBusy=false;
  q("license-card").hidden=true;q("license-admin").hidden=true;q("license-admin-rows").replaceChildren();
  q("license-admin-result").textContent="";q("license-admin-result").classList.remove("error");
  q("license-admin-refresh").disabled=false;q("license-refresh").disabled=false;
  q("license-prev").disabled=true;q("license-next").disabled=true;q("license-page").textContent="1";renderOwnLicense();
}
function renderOwnLicense(){
  const state=q("license-state"),id=q("license-id"),detail=q("license-detail");
  id.hidden=!ownLicense;id.textContent=ownLicense?"Лицензия: "+ownLicense.license_id:"";
  let label="Проверяем…",kind="pending",message="Загружаем состояние лицензии.";
  if(ownLoaded){
    if(ownLicense?.blocked){label="Заблокирована";kind="rejected";message="Обратитесь в команду ECHO.";}
    else if(ownAppStatus!=="approved"){label="Нет допуска";message="Для доступа сначала нужна одобренная заявка на бета-тест.";}
    else if(!ownLicense){label="Ожидает выдачи";message="Заявка одобрена. Лицензию выдаёт администратор.";}
    else if(!ownLicense.activated_at){label="Ожидает активации";kind="approved";message="Лицензия выдана. Первую привязку можно будет выполнить в закрытой сборке ECHO после её выпуска.";}
    else{label="Устройство зарегистрировано";kind="approved";message="Дата активации: "+new Date(ownLicense.activated_at).toLocaleString("ru-RU")+". Для смены компьютера обратись к администратору.";}
  }
  state.textContent=label;state.dataset.status=kind;detail.textContent=message;
}
async function refreshOwnLicense(){
  if(!client||!currentUser)return;
  const g=generation,r=++ownRequest,uid=currentUser.id,active=()=>g===generation&&r===ownRequest;
  q("license-refresh").disabled=true;ownLoaded=false;ownLicense=null;renderOwnLicense();
  try{
    const [license,application]=await Promise.all([client.from("echo_beta_licenses").select(licenseFields).eq("user_id",uid).maybeSingle(),client.from("beta_applications").select(betaFields).eq("user_id",uid).maybeSingle()]);
    if(!active())return;
    ownAppStatus=check(application)?.status??null;ownLicense=check(license);ownLoaded=true;renderOwnLicense();
  }catch{if(active()){q("license-state").textContent="Не удалось проверить";q("license-detail").textContent="Повтори запрос позже.";}}
  finally{if(active())q("license-refresh").disabled=false;}
}
function licenseAdminMessage(value,error=false){q("license-admin-result").textContent=value;q("license-admin-result").classList.toggle("error",error);}
function licenseRow(item,application){
  const card=document.createElement("article");card.className="admin-application";
  const info=document.createElement("div");info.className="license-info";
  const title=document.createElement("strong");title.textContent=application?.discord||"Участник ECHO";
  const uid=document.createElement("small");uid.textContent="ECHO ID: "+item.user_id;
  const lid=document.createElement("small");lid.textContent="Лицензия: "+item.license_id;
  const desc=document.createElement("small");desc.textContent="Заявка: "+(application?betaLabels[betaStatus(application.status)]:"нет")+" · ПК: "+(item.activated_at?"зарегистрирован":"не активирован");
  info.append(title,uid,lid,desc);
  if(item.activated_at){const activated=document.createElement("small");activated.textContent="Активация: "+new Date(item.activated_at).toLocaleString("ru-RU");info.append(activated);}
  const badge=document.createElement("span");badge.className="beta-status";badge.dataset.status=item.blocked?"rejected":application?.status==="approved"?"approved":"pending";badge.textContent=item.blocked?"Заблокирована":application?.status==="approved"?"Выдана":"Нет допуска";
  const controls=document.createElement("div");controls.className="admin-controls";
  const btn=document.createElement("button");btn.type="button";btn.textContent=item.blocked?"Разблокировать":"Заблокировать";btn.dataset.action=item.blocked?"approved":"rejected";
  btn.addEventListener("click",()=>setLicenseBlocked(item,btn));
  const reset=document.createElement("button");reset.type="button";reset.textContent="Сбросить привязку ПК";reset.disabled=!item.activated_at&&!item.device_key_fingerprint;reset.title=reset.disabled?"Устройство ещё не активировано":"Удалить зарегистрированный ключ устройства";reset.addEventListener("click",()=>resetLicenseDevice(item,application,reset));
  controls.append(btn,reset);card.append(info,badge,controls);return card;
}
async function refreshLicenses(notice=""){
  if(!isAdmin||!currentUser||licenseBusy)return;
  const g=generation,r=++licenseRequest,active=()=>g===generation&&r===licenseRequest&&isAdmin;
  q("license-admin-refresh").disabled=true;q("license-prev").disabled=true;q("license-next").disabled=true;licenseAdminMessage("Загружаем лицензии…");
  try{
    const member=check(await client.from("echo_admins").select("user_id").eq("user_id",currentUser.id).maybeSingle());
    if(!active())return;
    if(!member){isAdmin=false;q("license-admin-rows").replaceChildren();q("license-admin").hidden=true;q("admin-panel").hidden=true;return;}
    const result=await client.from("echo_beta_licenses").select("user_id",{count:"exact",head:true});check(result);
    if(!active())return;
    if(!Number.isInteger(result.count))throw Error("Missing count");
    const pages=Math.max(1,Math.ceil(result.count/PAGE_SIZE));licensePage=Math.min(licensePage,pages-1);
    const rows=check(await client.from("echo_beta_licenses").select(licenseFields).order("issued_at",{ascending:false}).order("user_id",{ascending:true}).range(licensePage*PAGE_SIZE,licensePage*PAGE_SIZE+PAGE_SIZE-1));
    if(!active())return;
    const applications=rows.length?check(await client.from("beta_applications").select("user_id,discord,status").in("user_id",rows.map(row=>row.user_id))):[];
    if(!active())return;
    const byId=new Map(applications.map(a=>[a.user_id,a]));
    q("license-admin-rows").replaceChildren(...rows.map(item=>licenseRow(item,byId.get(item.user_id))));
    q("license-page").textContent=(licensePage+1)+" / "+pages;
    q("license-prev").disabled=licensePage===0;q("license-next").disabled=licensePage>=pages-1;
    licenseAdminMessage((notice?notice+" ":"")+(result.count?"Лицензий: "+result.count:"Лицензии пока не выданы."));
  }catch{if(active()){q("license-admin-rows").replaceChildren();licenseAdminMessage("Не удалось загрузить лицензии. Проверьте подключение.",true);}}
  finally{if(active())q("license-admin-refresh").disabled=false;}
}
async function issueLicense(item,btn){
  if(!isAdmin||!currentUser||licenseBusy||item.status!=="approved")return;
  const g=generation;licenseBusy=true;licenseRequest++;btn.disabled=true;let notice="";
  try{
    const result=await client.from("echo_beta_licenses").insert({user_id:item.user_id}).select(licenseFields).single();
    if(result.error?.code==="23505")notice="Лицензия уже выдана.";
    else{const data=check(result);if(data?.user_id!==item.user_id)throw Error("Missing license");notice="Лицензия выдана.";}
  }catch{notice="Не удалось выдать лицензию. Проверьте статус заявки и права.";}
  finally{if(g===generation){licenseBusy=false;btn.disabled=false;adminMessage(notice);await Promise.all([refreshLicenses(notice),item.user_id===currentUser?.id?refreshOwnLicense():Promise.resolve()]);}}
}
async function setLicenseBlocked(item,btn){
  if(!isAdmin||!currentUser||licenseBusy)return;
  if(!item.blocked&&!confirm("Заблокировать эту лицензию?"))return;
  const g=generation;licenseBusy=true;licenseRequest++;btn.disabled=true;let notice="";
  try{
    const data=check(await client.from("echo_beta_licenses").update({blocked:!item.blocked}).eq("user_id",item.user_id).eq("blocked",item.blocked).select(licenseFields).maybeSingle());
    if(!data||data.blocked===item.blocked)throw Error("No matching update");
    notice=data.blocked?"Лицензия заблокирована.":"Лицензия разблокирована.";
  }catch{notice="Не удалось изменить лицензию. Обновите список.";}
  finally{if(g===generation){licenseBusy=false;btn.disabled=false;await Promise.all([refreshLicenses(notice),item.user_id===currentUser?.id?refreshOwnLicense():Promise.resolve()]);}}
}
async function resetLicenseDevice(item,application,btn){
  if(!isAdmin||!currentUser||licenseBusy||(!item.activated_at&&!item.device_key_fingerprint))return;
  const name=application?.discord||item.user_id;
  if(!confirm("Сбросить привязку ПК для "+name+"? Зарегистрированный ключ будет удалён. Лицензия и её блокировка сохранятся."))return;
  const g=generation;licenseBusy=true;licenseRequest++;btn.disabled=true;let notice="";let failed=false;
  try{
    const data=check(await client.rpc("echo_admin_reset_device",{p_user_id:item.user_id}));
    if(data!==true)throw Error("Reset not authorized");
    notice="Привязка ПК сброшена. Ожидается новая активация.";
  }catch{failed=true;notice="Не удалось сбросить привязку. Проверьте права и подключение.";}
  finally{
    if(g===generation){
      licenseBusy=false;btn.disabled=false;
      await Promise.all([refreshLicenses(notice),item.user_id===currentUser?.id?refreshOwnLicense():Promise.resolve()]);
      if(failed&&g===generation&&isAdmin)licenseAdminMessage(notice,true);
    }
  }
}
q("license-refresh").addEventListener("click",refreshOwnLicense);
q("license-admin-refresh").addEventListener("click",()=>refreshLicenses());
q("license-prev").addEventListener("click",()=>{if(!licenseBusy&&licensePage>0){licensePage--;refreshLicenses();}});
q("license-next").addEventListener("click",()=>{if(!licenseBusy){licensePage++;refreshLicenses();}});

const testMode=new URLSearchParams(location.search).get("storage-test")==="1";
function resetStorageTest(){
  q("storage-test-run").disabled=false;
  q("storage-test-context").textContent="";
  q("storage-test-results").replaceChildren();
}
function storageError(error){
  const code=String(error?.statusCode??error?.status??"");
  return /^\d{3}$/.test(code)?" (HTTP "+code+")":"";
}
function addStorageResult(label,value){
  const li=document.createElement("li");li.textContent=label+": "+value;q("storage-test-results").append(li);
}
if(testMode)q("storage-test").hidden=false;
q("storage-test-run").addEventListener("click",async()=>{
  if(!testMode||!client)return;
  const btn=q("storage-test-run"),g=generation;
  if(btn.disabled)return;
  resetStorageTest();btn.disabled=true;q("storage-test-context").textContent="Проверяем…";
  const active=()=>g===generation;
  try{
    const {session}=check(await client.auth.getSession());
    if(!active())return;
    if(session){
      const {user}=check(await client.auth.getUser(session.access_token));
      if(!active())return;
      if(!user||user.id!==session.user.id)throw Error("Session mismatch");
      const application=await client.from("beta_applications").select("status").eq("user_id",user.id).maybeSingle();
      if(!active())return;
      q("storage-test-context").textContent="Аккаунт • "+user.id.slice(-8)+": "+(application.error?"статус не определён":application.data?betaLabels[betaStatus(application.data.status)]:"нет заявки");
    }else q("storage-test-context").textContent="Гость — без авторизации";
    const bucket=client.storage.from("echo-beta"), file="echo-test.txt";
    const nonce=Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16)).join("-");
    const base=cfg.url.replace(/\/$/,"")+"/storage/v1/object/";
    const fresh="?cacheNonce="+encodeURIComponent(nonce);
    try{
      const headers={apikey:cfg.publishableKey};
      if(session?.access_token)headers.Authorization="Bearer "+session.access_token;
      const response=await fetch(base+"authenticated/echo-beta/"+file+fresh,{headers,credentials:"omit",cache:"no-store",redirect:"error"});
      if(!active())return;
      if(!response.ok)addStorageResult("Скачивание без кэша","не получено (HTTP "+response.status+")");
      else {
        const contents=await response.text();
        if(!active())return;
        addStorageResult("Скачивание без кэша",contents.startsWith("ECHO Beta: storage access test.")?"РАЗРЕШЕНО — тестовый файл получен":"получен другой файл — проверьте содержимое");
      }
    }catch{if(active())addStorageResult("Скачивание","ошибка соединения — результат не подтверждён");}
    try{
      const {data,error}=await bucket.createSignedUrl(file,5);
      if(!active())return;
      addStorageResult("Временная ссылка",data?.signedUrl?"ОПАСНО — создание разрешено":error?"не создана"+storageError(error):"результат не определён");
    }catch{if(active())addStorageResult("Временная ссылка","ошибка соединения — результат не подтверждён");}
    try{
      const res=await fetch(base+"public/echo-beta/"+file+fresh,{credentials:"omit",cache:"no-store",redirect:"error"});
      if(!active())return;
      addStorageResult("Публичная ссылка",res.ok?"ОПАСНО — доступна без входа":"не получена (HTTP "+res.status+")");
    }catch{if(active())addStorageResult("Публичная ссылка","ошибка соединения — результат не подтверждён");}
  }catch{if(active())q("storage-test-context").textContent="Не удалось проверить сессию. Повторите попытку.";}
  finally{if(active())btn.disabled=false;}
});
async function start(){
  if(!cfg.url||!cfg.publishableKey||!window.supabase){
    q("guest").hidden=false;q("login-submit").disabled=true;
    message("Новый кабинет ещё подключается. Авторизация пока недоступна.");return;
  }
  try{
    client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{flowType:"pkce"}});
    const {session}=check(await client.auth.getSession()); await load(session);
    client.auth.onAuthStateChange((event,session)=>{
      if(["SIGNED_IN","SIGNED_OUT","USER_UPDATED"].includes(event))setTimeout(()=>{
        if(event==="USER_UPDATED"&&currentUser&&session?.user?.id===currentUser.id){currentUser=session.user;renderProfile(currentUser);return;}
        if(event==="USER_UPDATED" || (session?.user?.id??null)!==loadingUserId)load(session);
      },0);
    });
  }catch{q("guest").hidden=false;q("login-submit").disabled=!client;message("Не удалось подключиться к ECHO. Попробуйте позже.",true);}
}
start();

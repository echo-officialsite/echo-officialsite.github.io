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
  const previousStatus=ownAppStatus;ownAppStatus=data?.status??null;renderOwnLicense();
  if(previousStatus!==ownAppStatus){resetBetaRelease();if(ownLoaded&&currentUser)void refreshOwnLicense();if(currentUser)void refreshNotices();}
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
function clearPrivate() { resetNotices(); resetStorageTest(); resetLicenses(); resetReport(); resetBetaRelease(); resetReleaseAdmin(); q("admin-panel").hidden=true; q("admin-rows").replaceChildren(); q("admin-result").textContent=""; q("admin-result").classList.toggle("error",false); adminPage=0;adminRequest++;adminBusy=false;q("admin-filter").value="all";q("admin-filter").disabled=false;q("refresh").disabled=false;q("admin-prev").disabled=true;q("admin-next").disabled=true; for(const key of Object.keys(betaLabels))q("count-"+key).textContent="—";q("admin-page").textContent="1"; showApplication(null); q("name").textContent=""; q("user-id").textContent=""; q("beta-card").hidden=true; q("profile-settings").open=false; q("profile-name").value=""; q("avatar-theme").value="violet"; q("profile-avatar").textContent="E"; q("profile-avatar").dataset.theme="violet"; profileMessage("");}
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
    if(!membership){isAdmin=false;q("admin-rows").replaceChildren();q("admin-panel").hidden=true;q("license-admin").hidden=true;q("release-admin").hidden=true;return;}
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
    q("license-card").hidden=false; q("license-admin").hidden=!isAdmin;q("release-admin").hidden=!isAdmin;
    const tasks=[refreshOwnLicense(),refreshNotices()];if(isAdmin)tasks.push(refreshAdmin(),refreshLicenses(),refreshReleaseAdmin());await Promise.all(tasks);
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
  try{
    const uid=currentUser.id;
    const deleted=check(await client.from("beta_applications").delete().eq("user_id",uid).select("user_id").maybeSingle());
    if(g!==generation)return;
    if(deleted?.user_id===uid){
      showApplication(null);message("Заявка отменена.");if(isAdmin)refreshAdmin();
    }else{
      const data=check(await client.from("beta_applications").select(betaFields).eq("user_id",uid).maybeSingle());
      if(g===generation){showApplication(data);message(data?"Не удалось отменить заявку. Проверьте её статус.":"Заявка уже отсутствует.",!!data);if(isAdmin)refreshAdmin();}
    }
  }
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
  renderReportAccess();
}
async function refreshOwnLicense(){
  if(!client||!currentUser)return;
  const g=generation,r=++ownRequest,uid=currentUser.id,active=()=>g===generation&&r===ownRequest;
  q("license-refresh").disabled=true;ownLoaded=false;ownLicense=null;renderOwnLicense();resetBetaRelease();
  try{
    const [license,application]=await Promise.all([client.from("echo_beta_licenses").select(licenseFields).eq("user_id",uid).maybeSingle(),client.from("beta_applications").select(betaFields).eq("user_id",uid).maybeSingle()]);
    if(!active())return;
    ownAppStatus=check(application)?.status??null;ownLicense=check(license);ownLoaded=true;renderOwnLicense();
  }catch{if(active()){q("license-state").textContent="Не удалось проверить";q("license-detail").textContent="Повтори запрос позже.";q("beta-report-access").textContent="Не удалось проверить допуск. Обнови статус лицензии.";}}
  finally{if(active()){q("license-refresh").disabled=false;await refreshBetaRelease();}}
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
    if(!member){isAdmin=false;q("license-admin-rows").replaceChildren();q("license-admin").hidden=true;q("admin-panel").hidden=true;q("release-admin").hidden=true;return;}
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

let releaseRequest=0,releaseMeta=null,releaseAbort=null,releaseBusy=false;
const releaseFields="version,object_path,sha256,size_bytes,published_at";
function releaseStatus(label,kind,detail){
  q("release-status").textContent=label;q("release-status").dataset.status=kind;
  q("release-detail").textContent=detail;
}
function resetBetaRelease(){
  releaseRequest++;releaseAbort?.abort();releaseAbort=null;releaseBusy=false;releaseMeta=null;
  q("release-download").hidden=true;q("release-download").disabled=true;
  q("release-refresh").disabled=false;q("release-sha").textContent="";q("release-info").hidden=true;
  q("release-result").textContent="";q("release-result").classList.remove("error");
  releaseStatus("Проверяем…","pending","Проверяем допуск и текущую сборку.");
}
function releaseAllowed(){return ownLoaded&&ownAppStatus==="approved"&&ownLicense&&ownLicense.blocked===false;}
function validRelease(r){
  return !!r&&typeof r.version==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(r.version)&&
    typeof r.object_path==="string"&&/^releases\/[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*\.(exe|msi|zip)$/.test(r.object_path)&&
    r.object_path.split("/")[1]===r.version&&/^[a-f0-9]{64}$/.test(r.sha256)&&
    Number.isSafeInteger(Number(r.size_bytes))&&Number(r.size_bytes)>0&&Number.isFinite(Date.parse(r.published_at));
}
function releaseMessage(value,error=false){q("release-result").textContent=value;q("release-result").classList.toggle("error",error);}
async function refreshBetaRelease(){
  resetBetaRelease();if(!currentUser||!client)return;
  if(!ownLoaded){releaseStatus("Не удалось проверить","pending","Обнови статус лицензии и повтори запрос.");return;}
  if(!releaseAllowed()){
    releaseStatus("Нет доступа","rejected",ownLicense?.blocked?"Лицензия заблокирована.":ownAppStatus!=="approved"?"Для загрузки нужна одобренная заявка.":"Дождись выдачи лицензии администратором.");return;
  }
  const g=generation,r=releaseRequest,active=()=>g===generation&&r===releaseRequest;
  q("release-refresh").disabled=true;
  try{
    const data=check(await client.from("echo_beta_releases").select(releaseFields).eq("published",true).maybeSingle());
    if(!active())return;
    if(!data){releaseStatus("Готовим сборку","pending","Официальный установщик ещё не опубликован. Следи за новостями ECHO.");return;}
    if(!validRelease(data))throw Error("Invalid release metadata");
    releaseMeta=data;releaseStatus("Доступна бета-версия","approved","ECHO "+data.version+" · Windows");
    const bytes=Number(data.size_bytes);
    q("release-size").textContent=(bytes/1048576).toLocaleString("ru-RU",{maximumFractionDigits:2})+" МиБ · "+new Date(data.published_at).toLocaleDateString("ru-RU");
    q("release-sha").textContent=data.sha256;q("release-info").hidden=false;
    q("release-download").hidden=false;q("release-download").disabled=false;
  }catch{if(active()){releaseStatus("Не удалось проверить","pending","Обнови список сборок немного позже.");}}
  finally{if(active())q("release-refresh").disabled=false;}
}
async function downloadBetaRelease(){
  if(!currentUser||!client||releaseBusy||!releaseAllowed()||!validRelease(releaseMeta))return;
  const r=releaseRequest,g=generation,uid=currentUser.id,meta=releaseMeta,active=()=>r===releaseRequest&&g===generation&&currentUser?.id===uid;
  const ctrl=new AbortController();releaseAbort=ctrl;releaseBusy=true;q("release-download").disabled=true;
  releaseMessage("Проверяем допуск…");
  try{
    const {session}=check(await client.auth.getSession());
    if(!active())return;
    if(!session?.access_token||session.user?.id!==uid)throw Error("Session missing");
    const {user}=check(await client.auth.getUser(session.access_token));if(!active())return;if(user?.id!==uid)throw Error("Session mismatch");
    const freshRelease=async()=>{
      const [lic,app,rel]=await Promise.all([
        client.from("echo_beta_licenses").select("blocked").eq("user_id",uid).maybeSingle(),
        client.from("beta_applications").select("status").eq("user_id",uid).maybeSingle(),
        client.from("echo_beta_releases").select(releaseFields).eq("published",true).eq("version",meta.version).maybeSingle()
      ]);
      const l=check(lic),a=check(app),v=check(rel);
      if(!l||l.blocked!==false||a?.status!=="approved"||!validRelease(v)||v.object_path!==meta.object_path||v.sha256!==meta.sha256||Number(v.size_bytes)!==Number(meta.size_bytes))throw Error("Access or release changed");
    };
    await freshRelease();if(!active())return;
    const url=cfg.url.replace(/\/$/,"")+"/storage/v1/object/authenticated/echo-beta/"+meta.object_path.split("/").map(encodeURIComponent).join("/")+"?cacheNonce="+encodeURIComponent(crypto.randomUUID());
    releaseMessage("Загружаем официальный установщик…");
    const res=await fetch(url,{headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+session.access_token},credentials:"omit",cache:"no-store",redirect:"error",signal:ctrl.signal});
    if(!active())return;if(!res.ok)throw Error("Download denied");
    const bytes=await res.arrayBuffer();if(!active())return;
    if(bytes.byteLength!==Number(meta.size_bytes))throw Error("Wrong file size");
    releaseMessage("Проверяем контрольную сумму SHA-256…");
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
    if(!active())return;
    if(digest!==meta.sha256)throw Error("Wrong SHA-256");
    await freshRelease();if(!active())return;
    const blob=new Blob([bytes],{type:"application/octet-stream"}),localUrl=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=localUrl;link.download=meta.object_path.split("/").pop();document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(localUrl),60000);
    releaseMessage("Контрольная сумма совпала. Браузеру передан проверенный файл.");
  }catch{if(active())releaseMessage("Загрузка не выполнена: доступ, размер или контрольная сумма не подтверждены. Обнови статус и попробуй снова.",true);}
  finally{if(active()){releaseBusy=false;releaseAbort=null;q("release-download").disabled=false;}}
}
q("release-refresh").addEventListener("click",refreshOwnLicense);
q("release-download").addEventListener("click",downloadBetaRelease);
let releaseAdminRequest=0,releaseAdminBusy=false;
function releaseAdminMessage(value,error=false){q("release-admin-result").textContent=value;q("release-admin-result").classList.toggle("error",error);}
function resetReleaseAdmin(){
  releaseAdminRequest++;releaseAdminBusy=false;q("release-admin").hidden=true;q("release-admin-rows").replaceChildren();
  q("release-admin-form").reset();q("release-admin-details").open=false;q("release-admin-refresh").disabled=false;q("release-admin-publish").disabled=false;releaseAdminMessage("");
}
function releaseAdminRow(item){
  const card=document.createElement("article");card.className="admin-application";
  const info=document.createElement("div");info.className="license-info";
  const title=document.createElement("strong");title.textContent="ECHO "+item.version;
  const path=document.createElement("small");path.textContent=item.object_path;
  const size=document.createElement("small");size.textContent=(Number(item.size_bytes)/1048576).toLocaleString("ru-RU",{maximumFractionDigits:2})+" МиБ"+(item.published_at?" · "+new Date(item.published_at).toLocaleString("ru-RU"):"");
  info.append(title,path,size);
  const badge=document.createElement("span");badge.className="beta-status";badge.dataset.status=item.published?"approved":"pending";badge.textContent=item.published?"Опубликована":"Скрыта";
  const controls=document.createElement("div");controls.className="admin-controls";
  const button=document.createElement("button");button.type="button";button.dataset.action=item.published?"rejected":"approved";button.textContent=item.published?"Снять с публикации":"Опубликовать снова";button.addEventListener("click",()=>manageBetaRelease(item,!item.published));
  controls.append(button);card.append(info,badge,controls);return card;
}
async function refreshReleaseAdmin(notice="",isError=false){
  if(!client||!isAdmin||!currentUser||releaseAdminBusy)return;
  const g=generation,r=++releaseAdminRequest,active=()=>g===generation&&r===releaseAdminRequest&&isAdmin;
  q("release-admin-refresh").disabled=true;releaseAdminMessage("Загружаем релизы…");
  try{
    const member=check(await client.from("echo_admins").select("user_id").eq("user_id",currentUser.id).maybeSingle());
    if(!active())return;
    if(!member){isAdmin=false;q("release-admin").hidden=true;q("license-admin").hidden=true;q("admin-panel").hidden=true;return;}
    const rows=check(await client.from("echo_beta_releases").select(releaseFields+",published").order("published",{ascending:false}).order("published_at",{ascending:false,nullsFirst:false}).limit(30));
    if(!active())return;
    q("release-admin-rows").replaceChildren(...rows.map(releaseAdminRow));
    releaseAdminMessage(notice||(rows.length?"Версий: "+rows.length:"Релизы ещё не добавлены."),isError);
  }catch{if(active()){q("release-admin-rows").replaceChildren();releaseAdminMessage("Не удалось загрузить список релизов.",true);}}
  finally{if(active())q("release-admin-refresh").disabled=false;}
}
async function manageBetaRelease(item,publish){
  if(!isAdmin||!currentUser||!client||releaseAdminBusy)return;
  if(publish&&!validRelease({...item,published_at:new Date().toISOString()})){releaseAdminMessage("Проверь номер версии, имя файла, размер и SHA-256.",true);return;}
  if(!confirm((publish?"Опубликовать ECHO "+item.version+"? Предыдущая активная сборка будет скрыта.":"Закрыть скачивание ECHO "+item.version+"? Файл не будет удалён.")))return;
  const g=generation;releaseAdminBusy=true;releaseAdminRequest++;
  const buttons=[q("release-admin-publish"),q("release-admin-refresh"),...q("release-admin-rows").querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);
  let notice="",failed=false;
  try{
    const result=check(await client.rpc("echo_admin_manage_release",{p_version:item.version,p_path:publish?item.object_path:null,p_sha256:publish?item.sha256:null,p_size_bytes:publish?Number(item.size_bytes):null,p_publish:publish}));
    if(result!==true)throw Error("Release rejected");
    notice=publish?"Сборка опубликована.":"Скачивание закрыто.";
    if(g===generation&&publish)q("release-admin-form").reset();
  }catch{failed=true;notice="Операция отклонена. Проверь существование файла, точный размер, неизменность версии и права администратора.";}
  finally{if(g===generation){releaseAdminBusy=false;buttons.forEach(b=>b.disabled=false);await Promise.all([refreshReleaseAdmin(notice,failed),refreshBetaRelease()]);}}
}
q("release-admin-refresh").addEventListener("click",()=>refreshReleaseAdmin());
q("release-admin-form").addEventListener("submit",e=>{
  e.preventDefault();if(!isAdmin)return;
  const version=q("release-admin-version").value.trim(),filename=q("release-admin-filename").value.trim();
  const sha=q("release-admin-sha").value.trim().toLowerCase(),size=Number(q("release-admin-size").value);
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(exe|msi|zip)$/.test(filename)){releaseAdminMessage("Укажи имя файла с расширением .exe, .msi или .zip.",true);return;}
  void manageBetaRelease({version,object_path:"releases/"+version+"/"+filename,sha256:sha,size_bytes:size},true);
});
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
// Current account notices: read-only, scoped to the signed-in user, never retained across accounts.
let noticeRequest=0,noticeBusy=false;
function resetNotices(){
  ++noticeRequest;noticeBusy=false;
  q("notices-card").hidden=true;q("notices-list").replaceChildren();
  q("notices-status").textContent="";q("notices-status").classList.remove("error");
  q("notices-refresh").disabled=false;
}
function noticeRows(app,license,release){
  const status=app?.status;
  const rows=[status==="approved"?["Заявка одобрена","Следи за доступностью лицензии и тестовой сборки.","approved"]:
    status==="rejected"?["Заявка не одобрена","Следи за следующими этапами проекта.","rejected"]:
    status==="pending"?["Заявка на рассмотрении","Решение появится в личном кабинете.","pending"]:
    ["Заявка не подана","Предварительная запись доступна в разделе бета-тестирования.","pending"]];
  if(license?.blocked===true)rows.push(["Лицензия заблокирована","При необходимости обратись в поддержку.","rejected"]);
  else if(status==="approved"&&!license)rows.push(["Лицензия ожидает выдачи","Дождись решения команды.","pending"]);
  else if(status==="approved"&&license?.blocked===false)rows.push(["Лицензия выдана",license.activated_at?"Устройство зарегистрировано.":"Привязка устройства ещё не выполнена.","approved"]);
  if(status==="approved"&&license?.blocked===false){
    if(release)rows.push(["Доступна бета-сборка","ECHO "+release.version+" — открой раздел загрузки.","approved"]);
    else rows.push(["Сборка готовится","Установщик ещё не опубликован.","pending"]);
  }
  return rows;
}
async function refreshNotices(){
  if(!client||!currentUser||noticeBusy)return;
  const g=generation,r=++noticeRequest,uid=currentUser.id,active=()=>g===generation&&r===noticeRequest&&currentUser?.id===uid;
  noticeBusy=true;q("notices-card").hidden=false;q("notices-refresh").disabled=true;
  const status=q("notices-status");
  status.textContent="Проверяем обновления…";status.classList.remove("error");
  try{
    const [appResult,licenseResult]=await Promise.all([
      client.from("beta_applications").select("status").eq("user_id",uid).maybeSingle(),
      client.from("echo_beta_licenses").select("blocked,activated_at").eq("user_id",uid).maybeSingle()
    ]);
    if(!active())return;
    const app=check(appResult),license=check(licenseResult);
    let release=null;
    if(app?.status==="approved"&&license?.blocked===false){
      release=check(await client.from("echo_beta_releases").select("version").eq("published",true).maybeSingle());
      if(!active())return;
    }
    const items=noticeRows(app,license,release).map(([title,detail,kind])=>{
      const row=document.createElement("div");row.className="notice-item";row.dataset.kind=kind;
      const label=document.createElement("strong"),description=document.createElement("p");
      label.textContent=title;description.textContent=detail;row.append(label,description);return row;
    });
    q("notices-list").replaceChildren(...items);status.textContent="Проверено: "+new Date().toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});
  }catch{if(active()){q("notices-list").replaceChildren();status.textContent="Не удалось проверить актуальные сведения. Повтори запрос позже.";status.classList.add("error");}}
  finally{if(active()){noticeBusy=false;q("notices-refresh").disabled=false;}}
}
q("notices-refresh").addEventListener("click",refreshNotices);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void refreshNotices();});
setInterval(()=>{if(!document.hidden)void refreshNotices();},90000);

let reportBusy=false;
function reportMessage(value,error=false){
  q("beta-report-result").textContent=value;
  q("beta-report-result").classList.toggle("error",error);
}
function reportAllowed(){
  return !!currentUser&&ownLoaded&&ownAppStatus==="approved"&&ownLicense?.blocked===false;
}
function renderReportAccess(){
  const allowed=reportAllowed();
  q("beta-report-form").hidden=!allowed;
  q("beta-report-fields").disabled=!allowed||reportBusy;
  q("beta-report-access").textContent=allowed?
    "Отправляй ошибки и предложения напрямую команде ECHO. Отчёт попадёт в очередь, доставка может занять несколько минут.":
    !ownLoaded?"Проверяем заявку и лицензию.": "Отправка доступна участникам с одобренной заявкой и незаблокированной лицензией.";
}
function resetReport(){
  reportBusy=false;q("beta-report-form").reset();reportMessage("");renderReportAccess();
}
q("beta-report-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(reportBusy||!client||!reportAllowed())return;
  const field=id=>q("beta-report-"+id).value.trim();
  const args={p_category:field("category"),p_summary:field("summary"),p_version:field("version"),p_description:field("description"),p_steps:field("steps")};
  if(args.p_summary.length<3||args.p_summary.length>120||args.p_description.length<10||args.p_description.length>2000||args.p_version.length>160||args.p_steps.length>1500||!q("beta-report-confirm").checked){
    reportMessage("Проверь поля и подтверждение. Заголовок — от 3 символов, описание — от 10.",true);return;
  }
  const g=generation,uid=currentUser.id,active=()=>g===generation&&currentUser?.id===uid;
  reportBusy=true;renderReportAccess();reportMessage("Передаём отчёт…");
  try{
    const {data,error}=await client.rpc("echo_submit_beta_report",args);
    if(!active())return;
    if(error){reportMessage("Не удалось подтвердить приём отчёта. Не отправляй его повторно сразу; при необходимости обратись в поддержку.",true);return;}
    if(data==="queued"){q("beta-report-form").reset();reportMessage("Отчёт принят в очередь. Спасибо за помощь проекту ECHO! Это ещё не подтверждение доставки письма.");}
    else if(data==="forbidden"){reportMessage("Доступ к отправке не подтверждён. Обнови статус лицензии.",true);}
    else if(data==="rate_limit"){reportMessage("Достигнут лимит: 3 отчёта за 24 часа. Попробуй позже.",true);}
    else if(data==="busy"){reportMessage("Очередь временно занята или исчерпан общий лимит. Попробуй позже.",true);}
    else if(data==="invalid"){reportMessage("Проверь содержание и длину полей.",true);}
    else{reportMessage("Не удалось подтвердить приём отчёта. Обратись в поддержку.",true);}
  }catch{if(active())reportMessage("Связь прервалась. Приём не подтверждён. Не отправляй отчёт повторно сразу.",true);}
  finally{if(active()){reportBusy=false;renderReportAccess();}}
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

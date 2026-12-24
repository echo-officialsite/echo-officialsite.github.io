"use strict";
const q = id => document.getElementById(id);
const message = (value, error=false) => {q("status").textContent=value; q("status").classList.toggle("error",error);};
const cfg=window.ECHO_CONFIG || {};
let client, currentUser=null, isAdmin=false, generation=0, loadingUserId=null;
function showApplication(data) {
  q("beta-form").hidden=!!data;
  q("application").hidden=!data;
  if(data) q("contact").textContent="Discord: "+data.discord;
  else {q("contact").textContent=""; q("beta-form").reset();}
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
function clearPrivate() {q("admin-panel").hidden=true; q("admin-rows").replaceChildren(); q("admin-result").textContent=""; showApplication(null); q("name").textContent=""; q("user-id").textContent=""; q("beta-card").hidden=true; q("profile-settings").open=false; q("profile-name").value=""; q("avatar-theme").value="violet"; q("profile-avatar").textContent="E"; q("profile-avatar").dataset.theme="violet"; profileMessage("");}
function check(result) {if(result.error) throw result.error; return result.data;}
async function refreshAdmin() {
  if(!isAdmin || !currentUser) return;
  const g=generation, btn=q("refresh"); btn.disabled=true;
  try {
    const rows=check(await client.from("beta_applications").select("discord,created_at").order("created_at",{ascending:false}).limit(500));
    if(g!==generation || !isAdmin) return;
    q("admin-rows").replaceChildren();
    for(const item of rows){const row=document.createElement("tr"), name=document.createElement("td"), date=document.createElement("td"); name.textContent=item.discord; date.textContent=new Date(item.created_at).toLocaleString("ru-RU"); row.append(name,date); q("admin-rows").append(row);}
    q("admin-result").textContent=rows.length?"Заявок в списке: "+rows.length:"Пока нет заявок.";
  }catch{if(g===generation)q("admin-result").textContent="Не удалось загрузить список.";}finally{btn.disabled=false;}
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
      client.from("beta_applications").select("discord,created_at").eq("user_id",user.id).maybeSingle(),
      client.from("echo_admins").select("user_id").eq("user_id",user.id).maybeSingle()
    ]);
    if(g!==generation)return;
    const existing=check(application); isAdmin=!!check(admin);
    showApplication(existing); q("beta-card").hidden=false; q("admin-panel").hidden=!isAdmin;
    if(isAdmin)await refreshAdmin();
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
    const data=check(await client.from("beta_applications").select("discord,created_at").eq("user_id",currentUser.id).single());
    if(g===generation){showApplication(data);message("Заявка сохранена.");if(isAdmin)refreshAdmin();}
  }catch{if(g===generation)message("Не удалось сохранить заявку. Попробуйте позже.",true);}finally{btn.disabled=false;}
});
q("cancel").addEventListener("click",async()=>{
  if(!client||!currentUser)return;
  const g=generation,btn=q("cancel");btn.disabled=true;
  try{check(await client.from("beta_applications").delete().eq("user_id",currentUser.id));if(g===generation){showApplication(null);message("Заявка отменена.");if(isAdmin)refreshAdmin();}}
  catch{if(g===generation)message("Не удалось отменить заявку.",true);}finally{btn.disabled=false;}
});
q("refresh").addEventListener("click",refreshAdmin);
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

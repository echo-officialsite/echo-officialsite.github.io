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
function clearPrivate() {q("admin-panel").hidden=true; q("admin-rows").replaceChildren(); q("admin-result").textContent=""; showApplication(null); q("name").textContent=""; q("user-id").textContent=""; q("beta-card").hidden=true;}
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
    const meta=user.user_metadata||{};
    q("name").textContent=String(meta.full_name||meta.name||meta.preferred_username||"Участник ECHO");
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
        if(event==="USER_UPDATED" || (session?.user?.id??null)!==loadingUserId)load(session);
      },0);
    });
  }catch{q("guest").hidden=false;q("login-submit").disabled=!client;message("Не удалось подключиться к ECHO. Попробуйте позже.",true);}
}
start();

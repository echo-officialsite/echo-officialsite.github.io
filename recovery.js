"use strict";
(()=>{
const q=id=>document.getElementById(id);
const status=(message,error=false)=>{q("recovery-status").textContent=message;q("recovery-status").classList.toggle("error",error);};
let {token,invalid}=window.takeEchoRecoveryLink();
let verified=false,busy=false;
const cfg=window.ECHO_CONFIG;
if(!cfg?.url||!cfg?.publishableKey||!window.supabase){status("Не удалось подключиться. Попробуй позже.",true);return;}
const client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"echo-recovery-ephemeral"}});
const showRequest=()=>{q("request-panel").hidden=false;q("password-panel").hidden=true;q("request-submit").disabled=false;};
if(token&&/^[a-zA-Z0-9_-]{32,256}$/.test(token)){q("password-panel").hidden=false;q("password-submit").disabled=false;status("");}
else{showRequest();status(token||invalid?"Ссылка недействительна. Запроси новую.":"",!!(token||invalid));token=null;}
q("request-form").addEventListener("submit",async event=>{
 event.preventDefault();if(busy)return;busy=true;q("request-submit").disabled=true;status("Отправляем запрос…");
 try{const result=await client.auth.resetPasswordForEmail(q("recovery-email").value.trim(),{redirectTo:new URL("recovery.html",location.href).href});
 if(result.error&&result.error.status===429){status("Слишком много запросов. Попробуй позже.",true);}
 else{status("Если аккаунт существует и подключён к почтовой отправке, письмо будет отправлено. Проверь входящие и спам.");}
 }catch{status("Не удалось выполнить запрос. Проверь подключение и повтори позже.",true);}
 finally{busy=false;q("request-submit").disabled=false;}
});
q("password-form").addEventListener("submit",async event=>{
 event.preventDefault();if(busy)return;
 const password=q("new-password").value;
 if(password.length<12||password.length>128||password!==q("repeat-password").value){status("Пароли должны совпадать и содержать от 12 до 128 символов.",true);return;}
 busy=true;q("password-submit").disabled=true;status("Проверяем ссылку…");
 try{
 if(!verified){
  if(!token){showRequest();status("Запроси новую ссылку.",true);return;}
  const result=await client.auth.verifyOtp({token_hash:token,type:"recovery"});
  if(result.error||!result.data?.session){token=null;showRequest();status("Не удалось подтвердить ссылку. Запроси новую.",true);return;}
  verified=true;token=null;
 }
 status("Сохраняем новый пароль…");
 const updated=await client.auth.updateUser({password});
 if(updated.error){status("Не удалось сохранить пароль. Попробуй другой пароль или запроси новую ссылку.",true);return;}
 q("password-form").reset();q("password-panel").hidden=true;status("Пароль изменён. Вернись ко входу и используй новый пароль.");
 verified=false;try{await client.auth.signOut({scope:"local"});}catch{}
 }catch{status("Не удалось завершить операцию. Проверь соединение и повтори попытку.",true);}
 finally{busy=false;q("password-submit").disabled=false;}
});
})();
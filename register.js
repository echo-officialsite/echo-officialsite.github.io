"use strict";
(()=>{
const q=id=>document.getElementById(id);
const status=(message,error=false)=>{q("recovery-status").textContent=message;q("recovery-status").classList.toggle("error",error);};
let {token,invalid}=window.takeEchoRecoveryLink();
let verified=false,busy=false,captchaToken=null,widgetId=null,loadingCaptcha=false;
const cfg=window.ECHO_CONFIG;
if(!cfg?.url||!cfg?.publishableKey||!window.supabase){status("Не удалось подключиться. Попробуй позже.",true);return;}
const client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"echo-signup-ephemeral"}});
const syncSubmit=()=>{q("request-submit").disabled=busy||!captchaToken;};
const showRequest=()=>{q("password-form").reset();q("request-panel").hidden=false;q("password-panel").hidden=true;syncSubmit();};
function resetCaptcha(){
 captchaToken=null;syncSubmit();
 try{if(widgetId!==null)window.smartCaptcha.reset(widgetId);}catch{}
}
function captchaError(){
 loadingCaptcha=false;captchaToken=null;syncSubmit();
 q("captcha-load").hidden=false;q("captcha-load").disabled=false;
 status("Не удалось загрузить проверку безопасности. Попробуй снова.",true);
}
q("captcha-load").addEventListener("click",()=>{
 if(loadingCaptcha||widgetId!==null)return;
 loadingCaptcha=true;q("captcha-load").disabled=true;
 window.echoRecoveryCaptchaReady=()=>{
  try{
   if(!window.smartCaptcha)throw new Error("Captcha unavailable");
   widgetId=window.smartCaptcha.render("recovery-captcha",{
    sitekey:"ysc1_laGS6rvJkuySEGSLPP97WlDQexeP860qyBeGdsBmd635ab84",
    hl:"ru",callback:value=>{captchaToken=typeof value==="string"?value:null;syncSubmit();}
   });
   window.smartCaptcha.subscribe(widgetId,"token-expired",()=>{captchaToken=null;syncSubmit();status("Проверка истекла. Пройди её снова.",true);});
   window.smartCaptcha.subscribe(widgetId,"network-error",()=>{captchaToken=null;syncSubmit();status("Ошибка проверки. Обнови страницу и попробуй снова.",true);});
   q("captcha-load").hidden=true;loadingCaptcha=false;status("");
  }catch{captchaError();}
 };
 const script=document.createElement("script");
 script.src="https://smartcaptcha.cloud.yandex.ru/captcha.js?render=onload&onload=echoRecoveryCaptchaReady";
 script.async=true;script.referrerPolicy="no-referrer";script.onerror=captchaError;
 document.head.append(script);
});
if(token&&/^[a-zA-Z0-9_-]{32,256}$/.test(token)){q("password-panel").hidden=false;q("password-submit").disabled=false;status("");}
else{showRequest();status(token||invalid?"Ссылка недействительна. Обратись в поддержку для нового приглашения.":"",!!(token||invalid));token=null;}
q("request-form").addEventListener("submit",async event=>{
 event.preventDefault();if(busy)return;
 if(!captchaToken){status("Пройди проверку безопасности.",true);return;}
 const proof=captchaToken;captchaToken=null;busy=true;syncSubmit();status("Передаём запрос…");
 try{
  const result=await fetch("https://d5d6bnjphllbokbgl119.pzzsjmlr.apigw.yandexcloud.net/auth",{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({email:q("recovery-email").value.trim(),kind:"signup",captcha_token:proof}),credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(25000)});
  if(result.status===429){status("Слишком много запросов. Попробуй немного позже.",true);return;}
  const data=await result.json();
  if(!result.ok||data.ok!==true){status("Не удалось принять запрос. Попробуй позже или обратись в поддержку.",true);}
  else{status("Если запрос принят, приглашение придёт в течение 5–10 минут. Проверь входящие и спам. Если аккаунт уже создан, перейди ко входу или обратись в поддержку.");}
 }catch{status("Сервис временно недоступен или достигнут лимит запросов. Подожди и попробуй снова.",true);}
 finally{busy=false;resetCaptcha();}
});
q("password-form").addEventListener("submit",async event=>{
 event.preventDefault();if(busy)return;
 const password=q("new-password").value;
 if(password.length<12||password.length>128||password!==q("repeat-password").value){status("Пароли должны совпадать и содержать от 12 до 128 символов.",true);return;}
 busy=true;q("password-submit").disabled=true;status("Проверяем ссылку…");
 try{
 if(!verified){
  if(!token){showRequest();status("Запроси новую ссылку.",true);return;}
  const result=await client.auth.verifyOtp({token_hash:token,type:"invite"});
  if(result.error||!result.data?.session){token=null;showRequest();status("Не удалось подтвердить приглашение. Обратись в поддержку.",true);return;}
  verified=true;token=null;
 }
 status("Сохраняем новый пароль…");
 const updated=await client.auth.updateUser({password});
 if(updated.error){status("Не удалось сохранить пароль. Попробуй другой пароль. Если потребуется новая ссылка, обратись в поддержку.",true);return;}
 q("password-form").reset();q("password-panel").hidden=true;status("ECHO ID создан. Вернись ко входу и используй новый пароль.");
 verified=false;try{await client.auth.signOut({scope:"local"});}catch{}
 }catch{status("Не удалось завершить операцию. Проверь соединение и повтори попытку.",true);}
 finally{busy=false;q("password-submit").disabled=false;}
});
})();
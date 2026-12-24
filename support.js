"use strict";
const form=document.getElementById("report-form");
const field=id=>document.getElementById(id);
const value=id=>field(id).value.trim();
function reportEmail(summary,body){
 const subject="[ECHO] "+summary.replace(/[\r\n]/g," ");
 const base="mailto:echo.project.team@ro.ru?subject="+encodeURIComponent(subject);
 const full=base+"&body="+encodeURIComponent(body.replace(/\r?\n/g,"\r\n"));
 return {href:full.length<=1800?full:base,full:full.length<=1800};
}
form.addEventListener("submit",event=>{
 event.preventDefault();
 for(const id of ["summary","description"]){
  const element=field(id);
  if(!value(id)){element.setCustomValidity("Заполни это поле.");element.reportValidity();return;}
 }
 const lines=["ECHO — "+value("kind"),"Заголовок: "+value("summary")];
 if(value("version"))lines.push("Версия / устройство: "+value("version"));
 lines.push("","Описание:",value("description"));
 if(value("steps"))lines.push("","Шаги для повторения:",value("steps"));
 const body=lines.join("\n");
 field("report-text").value=body;
 const email=reportEmail(value("summary"),body);
 field("email-report").href=email.href;
 field("email-note").textContent=email.full?"Откроется почтовое приложение с готовым письмом. Проверь текст и нажми «Отправить» в нём. Команда увидит адрес отправителя.":"Длинный отчёт: сначала скопируй сообщение, затем открой почту и вставь текст в письмо. Команда увидит адрес отправителя.";
 field("report-output").hidden=false;
 field("report-status").textContent="";
 field("report-text").focus();
});
for(const id of ["summary","description"])field(id).addEventListener("input",()=>field(id).setCustomValidity(""));
field("copy-report").addEventListener("click",async()=>{
 const output=field("report-text");
 try{await navigator.clipboard.writeText(output.value);field("report-status").textContent="Сообщение скопировано. Его можно вставить в письмо или отправить в Discord.";}
 catch{output.focus();output.select();output.setSelectionRange(0,output.value.length);field("report-status").textContent="Выделен готовый текст. Скопируй его через меню устройства.";}
});
"use strict";
const form=document.getElementById("report-form");
const field=id=>document.getElementById(id);
const value=id=>field(id).value.trim();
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
 field("report-text").value=lines.join("\n");
 field("report-output").hidden=false;
 field("report-status").textContent="";
 field("report-text").focus();
});
for(const id of ["summary","description"])field(id).addEventListener("input",()=>field(id).setCustomValidity(""));
field("copy-report").addEventListener("click",async()=>{
 const output=field("report-text");
 try{await navigator.clipboard.writeText(output.value);field("report-status").textContent="Сообщение скопировано. Отправь его вручную в Discord.";}
 catch{output.focus();output.select();output.setSelectionRange(0,output.value.length);field("report-status").textContent="Выделен готовый текст. Скопируй его через меню устройства.";}
});
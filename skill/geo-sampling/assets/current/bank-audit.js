"use strict";
{
  const bank=document.getElementById('question-banks'),tools=document.createElement('div');
  let source='';try{const url=new URL(D.links.bank);if(['https:','http:'].includes(url.protocol))source=url.href;}catch{}
  tools.className='bank-publication bank-source-tools';
  tools.innerHTML='<a href="'+esc(source||'#question-banks/library')+'" target="_blank" rel="noopener noreferrer">查看题库来源 ↗</a><button type="button" data-bank-export>导出正式题库</button><p role="alert" hidden></p>';
  if(!source)tools.querySelector('a').remove();
  bank.append(tools);
  tools.querySelector('[data-bank-export]').onclick=async event=>{
    const button=event.currentTarget,message=tools.querySelector('[role=alert]');button.disabled=true;message.hidden=true;
    try{const value=await geoShared.request('question-bank/export'),url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='GEO正式题库.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    catch(error){message.textContent='题库暂未导出：'+error.message;message.hidden=false;}
    finally{button.disabled=false;}
  };
}

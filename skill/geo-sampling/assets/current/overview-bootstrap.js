'use strict';
(async()=>{
  const read=id=>JSON.parse(document.getElementById(id).textContent),entries=new Map(),versions=new Map();
  const request=(path,options={})=>window.parent.geoPlatform.request(path,options);
  const state=await request('state');
  for(const item of state.items||[]){entries.set(item.key,item.value);versions.set(item.key,item.version);}
  window.geoAnswerReviews=new Map();
  for(const item of state.items||[]){if(!item.key.startsWith('kalodata-geo-action:answer-review-'))continue;
    const review=JSON.parse(item.value),identity=JSON.stringify([review.task,review.revision]);
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity)))].map(n=>n.toString(16).padStart(2,'0')).join('');
    if(item.key!=='kalodata-geo-action:answer-review-'+digest||!['keep','exclude','restore'].includes(review.decision))throw new Error('已有人工审核记录校验未通过，未擅自恢复被排除样本。');
    window.geoAnswerReviews.set(identity,review);
  }
  window.geoShared={request,ready:Promise.resolve(),canWrite:state.canWrite===true,canImport:state.canImport===true,privateOwner:state.privateOwner===true,countries:state.countries||[],
    storage:{get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,getItem:key=>entries.get(key)??null,
      async setItem(key,value){const result=await request('state/'+encodeURIComponent(key),{method:'PUT',headers:{'Content-Type':'application/json','If-Match':versions.get(key)||'0'},body:JSON.stringify({value})});entries.set(key,result.value??value);versions.set(key,result.version);}}};
  async function decode(value){
    if(value?.format!=='kalodata-geo-snapshot-gzip/1')return value;
    if(typeof value.data!=='string'||value.data.length>64*1024*1024||!Number.isInteger(value.bytes)||value.bytes<1||value.bytes>256*1024*1024||!/^[a-f0-9]{64}$/.test(value.sha256))throw new Error('批次校验信息无效。');
    const packed=Uint8Array.from(atob(value.data),char=>char.charCodeAt(0)),reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks=[];let size=0;for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>value.bytes){await reader.cancel();throw new Error('批次展开大小异常。');}chunks.push(part.value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
    if(size!==value.bytes||hash!==value.sha256)throw new Error('批次数量或校验值不符，已保留原数据。');
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  const view=JSON.parse(document.getElementById('geo-view-config')?.textContent||'{}'),codes=view.batch_codes||['W01','W02'];
  const metadata=(await request('batches')).items.filter(item=>codes.includes(item.task_batch_code));
  if(!metadata.length)throw new Error('未取得所选批次，原始历史未删除。');
  const requested=new URL(location.href).searchParams.get('batch'),cache=new Map();
  async function load(item){if(!cache.has(item.id)){const bundle=await decode(await request('batches/'+encodeURIComponent(item.id)+'?overview=1&packed=1'));cache.set(item.id,{...item,bundle});}return cache.get(item.id);}
  const current=await load(metadata.find(item=>item.id===requested)||metadata.find(item=>item.task_batch_code===(view.current_code||'W02'))||metadata[0]);
  document.getElementById('geo-data').textContent=JSON.stringify(current.bundle.data);
  window.geoBatches={current,previousCode:view.previous_code===undefined?'W01':view.previous_code,items:metadata,list:async()=>Promise.all(metadata.map(load)),load,
    open(id){const url=new URL(location.href);url.searchParams.set('batch',id);if(!window.parent.geoWorkbenchNavigation?.open(window,url))location.href=url.href;}};
  window.ensureGeoSpreadsheet=()=>{if(window.XLSX)return window.XLSX;const script=document.createElement('script');script.textContent=new TextDecoder().decode(Uint8Array.from(atob(document.getElementById('sheetjs-data').textContent),c=>c.charCodeAt(0)));document.body.append(script);if(!window.XLSX)throw new Error('表格组件未载入。');return window.XLSX;};
  for(const program of [...document.querySelectorAll('script[type="application/x-geo-program"]')]){
    if(program.hasAttribute('data-geo-owner')&&!geoShared.privateOwner){program.remove();continue;}
    const script=document.createElement('script');script.textContent=program.textContent;program.replaceWith(script);
  }
  window.dispatchEvent(new Event('geo-ready'));
  document.body.removeAttribute('data-starting');window.parent.geoWorkbenchNavigation?.settled(window);
})().catch(error=>{
  document.body.removeAttribute('data-starting');const panel=document.getElementById('startup-error');panel.hidden=false;panel.querySelector('p').textContent=error.message;
  panel.querySelector('button').onclick=()=>location.reload();window.parent.geoWorkbenchNavigation?.settled(window);
});

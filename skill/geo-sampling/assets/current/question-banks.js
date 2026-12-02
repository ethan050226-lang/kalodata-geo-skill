"use strict";
const questionBankCatalog=JSON.parse(document.getElementById('question-bank-data').textContent);
{
  const recordStorage=window.geoShared?.storage||localStorage;
  const issuedQuestions=new Set((geoPrivateWorkspace()?[]:JSON.parse(recordStorage.getItem('kalodata-geo-ledger')||'{"actions":[]}').actions).flatMap(action=>action.snapshots.flatMap(snapshot=>snapshot.evidence.map(answer=>answer.q))));
  const records=questionBankCatalog.records.filter(record=>geoPrivateWorkspace()||issuedQuestions.has(record.id));
  const byId=new Map(records.map(record=>[record.id,record]));
  const storagePrefix='kalodata-geo-followup:';
  const page=addPage('question-banks','题库与回查题库');
  moduleFor['question-banks']='data';
  const categories=[...new Set(records.map(record=>record.category))].sort();
  const state={search:'',market:'',category:'',tier:'',page:0};
  let editBase=null,editorQuestion='';
  const dateText=value=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value)).replaceAll('/','-'):'—';
  const timeText=value=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):'—';
  const route=()=>{
    const parts=location.hash.slice(1).split('/');
    return {tab:parts[1]==='followups'?'followups':'library',id:decodeURIComponent(parts[2]||'')};
  };
  const address=(tab,id='')=>'#question-banks/'+tab+(id?'/'+encodeURIComponent(id):'');
  function followups(){
    if(!geoPrivateWorkspace())return [];
    const items=[];
    try{
      for(let i=0;i<recordStorage.length;i++){
        const key=recordStorage.key(i);
        if(!key.startsWith(storagePrefix))continue;
        try{
          const item=JSON.parse(recordStorage.getItem(key));
          if(item?.source?.id&&item.prompt&&item.optimization&&/^\d{4}-\d{2}-\d{2}$/.test(item.optimized_on)&&Number.isFinite(Date.parse(item.updated_at))&&Array.isArray(item.keywords)&&item.keywords.length&&item.keywords.every(word=>typeof word==='string'))items.push({...item,source:byId.get(item.source.id)||item.source});
        }catch{}
      }
    }catch{}
    return items.sort((a,b)=>b.updated_at.localeCompare(a.updated_at));
  }
  page.innerHTML=`<article class="card qb-panel"><div class="qb-head"><div class="qb-tabs" role="group" aria-label="题库类型"><button type="button" data-qb-tab="library">题库</button>${geoPrivateWorkspace()?'<button type="button" data-qb-tab="followups">回查题库</button>':''}</div><span id="qb-count"></span></div>
    <form class="qb-toolbar" aria-label="题库筛选" autocomplete="off"><input type="search" name="geoQuestionQuery" data-qb-search autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="搜索编号、题目或关键词" aria-label="搜索题库"><select name="market" aria-label="题库国家"><option value="">全部国家</option>${Object.entries(D.markets).map(([code,name])=>`<option value="${code}">${esc(name)}</option>`).join('')}</select><select name="category" aria-label="题库分类"><option value="">全部分类</option>${categories.map(category=>`<option value="${esc(category)}">${esc(category)}</option>`).join('')}</select><select name="tier" aria-label="题库层级"><option value="">Core 与 Extension</option><option>Core</option><option>Extension</option></select><button type="button" data-qb-reset>重置</button></form>
    <div id="qb-results"></div><div class="qb-pagination" id="qb-pagination"></div></article>`;
  const detail=document.createElement('section');
  detail.id='qb-detail';detail.className='qb-sheet';detail.hidden=true;detail.setAttribute('role','dialog');detail.setAttribute('aria-modal','true');detail.setAttribute('aria-label','题目原文');
  const editor=document.createElement('section');
  editor.id='qb-editor';editor.className='qb-sheet qb-editor';editor.hidden=true;editor.setAttribute('role','dialog');editor.setAttribute('aria-modal','true');editor.setAttribute('aria-label','回查题目编辑');
  const backdrop=document.createElement('button');
  backdrop.type='button';backdrop.className='qb-scrim';backdrop.setAttribute('aria-label','关闭题目详情');
  document.body.append(backdrop,detail,editor);

  function renderTable(){
    const {tab}=route(),reviewed=followups(),reviewMap=new Map(reviewed.map(item=>[item.source.id,item]));
    const source=tab==='library'?records:reviewed.map(item=>({...item.source,prompt:item.prompt,updated_at:item.updated_at,followup:item}));
    const search=state.search.trim().toLocaleLowerCase();
    const filtered=source.filter(item=>(!state.market||item.market===state.market)&&(!state.category||item.category===state.category)&&(!state.tier||item.tier===state.tier)&&
      (!search||[item.id,item.prompt,...(item.followup?.keywords||[]),...(item.tags||[])].join(' ').toLocaleLowerCase().includes(search)));
    const size=15,pages=Math.max(1,Math.ceil(filtered.length/size));state.page=Math.min(state.page,pages-1);
    document.getElementById('qb-count').textContent=num(filtered.length)+' 道题';
    for(const button of page.querySelectorAll('[data-qb-tab]'))button.setAttribute('aria-pressed',String(button.dataset.qbTab===tab));
    const shown=filtered.slice(state.page*size,(state.page+1)*size);
    if(!shown.length){
      document.getElementById('qb-results').innerHTML=`<div class="qb-empty"><h3>${tab==='followups'&&!reviewed.length?'暂无回查题目':'没有匹配的题目'}</h3><button type="button" ${tab==='followups'&&!reviewed.length?'data-qb-library':'data-qb-reset'}>${tab==='followups'&&!reviewed.length?'选择题目':'清除筛选'}</button></div>`;
    }else{
      document.getElementById('qb-results').innerHTML=`<div class="table-wrap qb-table"><table><thead><tr><th>编号</th><th>题目原文</th><th>国家与分类</th>${tab==='followups'?'<th>口碑关键词</th>':''}<th title="站内记录的最近更新时间。首次收录按导入时间记录，源表未提供逐题修改时间。">更新日期</th><th>操作</th></tr></thead><tbody>${shown.map(item=>`<tr data-qb-row="${esc(item.id)}"><td><a class="qb-number" href="${address(tab,item.id)}">${esc(item.id)}</a><span class="qb-tier">${esc(item.tier)}</span></td><td class="qb-prompt"><a href="${address(tab,item.id)}">${esc(item.prompt)}</a></td><td class="qb-classification"><span>${esc(marketName(item.market))}</span><span>${esc(item.category)}</span></td>${tab==='followups'?`<td><div class="qb-keywords">${item.followup.keywords.map(word=>`<span>${esc(word)}</span>`).join('')}</div></td>`:''}<td class="qb-date" title="${esc(timeText(item.updated_at))}">${dateText(item.updated_at)}</td><td>${geoPrivateWorkspace()?`<button type="button" class="qb-row-action" data-qb-edit="${esc(item.id)}">${reviewMap.has(item.id)?'编辑回查':'加入回查'}</button>`:`<a class="qb-row-action" href="${address('library',item.id)}">查看题目</a>`}${reviewMap.has(item.id)&&tab==='library'?`<a class="qb-row-action" href="${address('followups',item.id)}">查看回查</a>`:''}${tab==='followups'?`<a class="qb-row-action" href="${address('library',item.id)}">查看原题</a>`:''}</td></tr>`).join('')}</tbody></table></div>`;
    }
    document.getElementById('qb-pagination').innerHTML=filtered.length?`<span>${state.page+1} / ${pages}</span><button type="button" data-qb-page="-1" ${state.page===0?'disabled':''}>上一页</button><button type="button" data-qb-page="1" ${state.page===pages-1?'disabled':''}>下一页</button>`:'';
  }

  function renderDetail(){
    const {tab,id}=route();
    if(activePage!=='question-banks'||!id||!editor.hidden){detail.hidden=true;return;}
    const followup=followups().find(item=>item.source.id===id),source=byId.get(id)||followup?.source;
    if(!source||(tab==='followups'&&!followup)){detail.hidden=true;return;}
    const prompt=tab==='followups'?followup.prompt:source.prompt;
    const opening=detail.hidden||detail.dataset.question!==tab+'/'+id;
    detail.dataset.question=tab+'/'+id;
    const updated=tab==='followups'?followup.updated_at:source.updated_at;
    const answers=metricPolicy.create(D).geoAnalysisRows(D.answer_details.records,D).filter(answer=>GeoOverviewData.questionNumbers(answer).includes(id));
    detail.innerHTML=`<div class="qb-sheet-head"><div><span class="qb-sheet-eyebrow">${tab==='followups'?'回查题库':'题库'}</span><h2>${esc(id)}</h2></div><a class="qb-close" href="${address(tab)}" aria-label="关闭题目详情">×</a></div>
      <div class="qb-detail-tags">${[...new Set([marketName(source.market),source.category,...source.tags])].map(tag=>`<span>${esc(tag)}</span>`).join('')}</div>
      <div class="qb-original" data-qb-original>${esc(prompt)}</div>
      <dl class="qb-metadata"><dt>更新日期</dt><dd>${esc(timeText(updated))}</dd><dt>源表修改日期</dt><dd>${timeText(source.source_updated_at)}</dd></dl>
      ${tab==='followups'?`<section class="qb-detail-section"><h3>口碑关键词</h3><div class="qb-keywords">${followup.keywords.map(word=>`<span>${esc(word)}</span>`).join('')}</div><h3>针对性优化</h3><p>${esc(followup.optimization)}</p><dl class="qb-metadata"><dt>优化完成日期</dt><dd>${esc(followup.optimized_on)}</dd></dl>${followup.url?`<a href="${esc(followup.url)}" target="_blank" rel="noopener noreferrer">查看优化页面</a>`:''}</section>`:source.previous_prompt||source.revision_note?`<details class="qb-revision"><summary>题文修订记录</summary>${source.previous_prompt?`<div class="qb-original">${esc(source.previous_prompt)}</div>`:''}<p>${esc(source.revision_note)}</p></details>`:''}
      <div class="qb-detail-actions">${geoPrivateWorkspace()?`<button type="button" data-qb-edit="${esc(id)}">${followup?'编辑回查记录':'加入回查题库'}</button>`:''}${tab==='followups'?`<a href="${address('library',id)}">查看题库原题</a>`:followup?`<a href="${address('followups',id)}">查看回查题目</a>`:''}</div>
      <section class="qb-detail-section"><h3>关联回答 <span>${answers.length}</span></h3>${answers.length?answers.map(answer=>`<div class="qb-answer-link"><span>${esc(engineName(answer.d[1]))}<small>${esc(answer.d[2])}</small></span>${recordLink(answer,'查看回答原文')}</div>`).join(''):'<div class="qb-unavailable">暂无关联回答</div>'}</section>`;
    detail.hidden=false;
    if(opening)requestAnimationFrame(()=>detail.querySelector('.qb-close').focus({preventScroll:true}));
  }

  function openEditor(id){
    if(!geoPrivateWorkspace()){showPage(false,'question-banks/followups');return;}
    const old=followups().find(item=>item.source.id===id),source=byId.get(id)||old?.source;
    if(!source)return;
    editorQuestion=id;editBase=old?.updated_at||null;detail.hidden=true;
    const today=dateText(new Date().toISOString());
    editor.innerHTML=`<form class="qb-edit-form"><div class="qb-sheet-head"><div><span class="qb-sheet-eyebrow">回查题库</span><h2>${old?'编辑回查记录':'加入回查题库'}</h2></div><button type="button" class="qb-close" data-qb-cancel aria-label="关闭回查编辑">×</button></div><div class="qb-detail-tags"><span>${esc(id)}</span><span>${esc(source.category)}</span></div>
      <label>题目原文<textarea name="prompt" rows="4" required>${esc(old?.prompt||source.prompt)}</textarea></label>
      <label>针对性优化内容<textarea name="optimization" rows="3" required>${esc(old?.optimization||'')}</textarea></label>
      <label>优化完成日期<input type="date" name="optimized_on" required max="${today}" value="${esc(old?.optimized_on||'')}"></label>
      <label>口碑关键词<input name="keywords" required placeholder="用逗号分隔" value="${esc(old?.keywords.join('，')||'')}"></label>
      <label>优化页面链接<input type="url" name="url" placeholder="https://" value="${esc(old?.url||'')}"></label>
      <p class="qb-form-error" role="alert" hidden></p><div class="qb-save-row"><button type="button" data-qb-cancel>取消</button><button type="submit">保存到回查题库</button></div></form>`;
    editor.hidden=false;
    requestAnimationFrame(()=>editor.querySelector('textarea').focus({preventScroll:true}));
  }
  function closeEditor(){editor.hidden=true;renderDetail();}
  editor.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!geoPrivateWorkspace()){showPage(false,'question-banks/followups');return;}
    const form=event.target,fields=new FormData(form),source=byId.get(editorQuestion)||followups().find(item=>item.source.id===editorQuestion)?.source;
    const keywords=[...new Set(String(fields.get('keywords')).split(/[,，、;；\n]+/).map(word=>word.trim()).filter(Boolean))];
    if(!keywords.length){form.elements.keywords.setCustomValidity('请填写至少一个口碑关键词');form.elements.keywords.reportValidity();return;}
    const url=String(fields.get('url')||'').trim();
    if(url&&!/^https?:\/\//i.test(url)){form.elements.url.setCustomValidity('请填写 HTTP 或 HTTPS 页面链接');form.elements.url.reportValidity();return;}
    try{
      const key=storagePrefix+editorQuestion,current=JSON.parse(recordStorage.getItem(key)||'null');
      if((current?.updated_at||null)!==editBase)throw new Error('此记录已在其他窗口更新，请重新打开后编辑。');
      const now=new Date().toISOString();
      const item={source:{...source},prompt:String(fields.get('prompt')),optimization:String(fields.get('optimization')).trim(),optimized_on:String(fields.get('optimized_on')),keywords,url,created_at:current?.created_at||now,updated_at:now};
      if(!item.prompt.trim()||!item.optimization)throw new Error('请填写完整的题目与优化内容。');
      await recordStorage.setItem(key,JSON.stringify(item));
      if(JSON.parse(recordStorage.getItem(key)).updated_at!==now)throw new Error('保存未完成，请重试。');
      editor.hidden=true;
      location.hash=address('followups',editorQuestion);
      renderTable();renderDetail();
    }catch(error){const message=form.querySelector('.qb-form-error');message.textContent=error.name==='SecurityError'?'浏览器存储不可用，当前记录未保存。':error.message;message.hidden=false;}
  });
  editor.addEventListener('input',event=>{event.target.setCustomValidity?.('');});
  page.querySelector('form').addEventListener('submit',event=>event.preventDefault());
  page.querySelector('form').addEventListener('input',event=>{
    state[event.target.matches("[data-qb-search]")?"search":event.target.name]=event.target.value;state.page=0;renderTable();
  });
  document.addEventListener('click',event=>{
    const edit=event.target.closest('[data-qb-edit]');if(edit){openEditor(edit.dataset.qbEdit);return;}
    if(event.target.closest('[data-qb-cancel]')){closeEditor();return;}
    const tab=event.target.closest('[data-qb-tab]');if(tab){state.page=0;location.hash=address(tab.dataset.qbTab);return;}
    if(event.target.closest('[data-qb-library]')){location.hash=address('library');return;}
    if(event.target.closest('[data-qb-reset]')){Object.assign(state,{search:'',market:'',category:'',tier:'',page:0});page.querySelector('form').reset();renderTable();return;}
    const pagination=event.target.closest('[data-qb-page]');if(pagination){state.page+=Number(pagination.dataset.qbPage);renderTable();page.scrollIntoView({block:'start'});}
  });
  backdrop.addEventListener('click',()=>{if(!editor.hidden)closeEditor();else location.hash=address(route().tab);});
  document.addEventListener('keydown',event=>{
    const open=!editor.hidden?editor:!detail.hidden?detail:null;if(!open)return;
    if(event.key==='Escape'){event.preventDefault();if(open===editor)closeEditor();else location.hash=address(route().tab);}
    if(event.key==='Tab'){
      const controls=[...open.querySelectorAll('a,button,input,select,textarea,summary')].filter(node=>node.getClientRects().length);
      const first=controls[0],last=controls.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });

  function linkQuestionNumbers(){
    for(const heading of document.querySelectorAll('#review-pending td>strong,#answer-record .section-head h3')){
      if(heading.querySelector('a'))continue;
      const id=heading.textContent.trim().replace(/^回答记录\s*·\s*/,''),source=byId.get(id);
      if(source)heading.innerHTML=(heading.tagName==='H3'?'回答记录 · ':'')+`<a class="qb-inline-link" href="${address('library',id)}">${esc(id)}</a>`;
    }
    for(const link of document.querySelectorAll('#review-pending strong>a[href^="#answers/"]')){
      const answer=answerRecordIndex.get(decodeURIComponent(link.getAttribute('href').split('/')[1]));
      if(answer&&byId.has(answer.q)&&!link.parentElement.querySelector('.qb-short-link'))link.insertAdjacentHTML('afterend',`<a class="qb-short-link" href="${address('library',answer.q)}">题库</a>`);
    }
  }
  function updateBank(){
    if(activePage==='question-banks'){
      document.getElementById('global-filters').hidden=true;document.getElementById('scope').hidden=true;document.querySelector('.site-mobile-filterbar').hidden=true;
      document.getElementById('data-reminder').hidden=true;
      renderTable();renderDetail();
    }else{detail.hidden=true;editor.hidden=true;}
    linkQuestionNumbers();
  }
  const previousRender=render;
  render=function(...args){previousRender(...args);updateBank();};
  const previousShowPage=showPage;
  showPage=function(...args){previousShowPage(...args);updateBank();};
  const previousRecordRender=renderAnswerRecord;
  renderAnswerRecord=function(...args){previousRecordRender(...args);linkQuestionNumbers();};
  window.addEventListener('hashchange',updateBank);
  window.addEventListener('storage',event=>{if(event.key?.startsWith(storagePrefix)){renderTable();renderDetail();}});
  if(location.hash.startsWith('#question-banks'))showPage(false,location.hash.slice(1));
  else linkQuestionNumbers();
}

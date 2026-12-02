'use strict';
const D=JSON.parse(document.getElementById('geo-data').textContent),$=id=>document.getElementById(id);
const moduleFor={},pages=[],pageNames={},N=new Intl.NumberFormat('zh-CN');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const num=n=>N.format(n),fmtDate=s=>new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
const empty=s=>'<p class="empty">'+esc(s)+'</p>',marketName=m=>D.markets?.[m]||m||'国家待确定';
const engineName=e=>({doubao:'豆包',qianwen:'千问',yiyan:'文心一言',yuanbao:'腾讯元宝',deepseek:'DeepSeek',kimi:'Kimi',chatgpt:'ChatGPT',gemini:'Gemini',google_ai_overviews:'Google AIO',google_ai_mode:'Google AI Mode'})[e]||e||'平台未知';
const catalog=JSON.parse($('question-bank-data').textContent),overview=GeoOverviewData,metricPolicy=GeoMetricPolicy;
const bankUpdatedDate=catalog.updated_date||D.bank_source?.updated_date||'',bankUpdatedLabel=/^\d{4}-\d{2}-\d{2}/.test(bankUpdatedDate)?bankUpdatedDate.slice(5,10).replace('-','.'):'未提供';
const answerRecordIndex=new Map((D.answer_details?.records||[]).map(r=>[String(r.task),r]));
const regionOrder=['中国','东南亚','欧美','日韩'];
const permitted=overview.countries(catalog,D.markets).sort((a,b)=>regionOrder.indexOf(overview.region(a))-regionOrder.indexOf(overview.region(b))),preferred=(D.presentation?.default_markets||permitted).filter(m=>permitted.includes(m)).sort((a,b)=>permitted.indexOf(a)-permitted.indexOf(b));
let citationView='sections',rankDetail=null;
let activePage='overview',previousData=null,issuePage=0,currentIssues=[],selectedIssues=new Set(),lastSummary=null,originalPage=0,currentOriginals=[],selectedOriginals=new Set();
const sameVersion=(a,b)=>!a||!b||a===b;
function geoPrivateWorkspace(){return window.geoShared?.privateOwner===true;}
function addPage(id,title){const page=document.createElement('section');page.id=id;page.className='page';page.hidden=true;$('pages').append(page);pages.push(page);pageNames[id]=title;return page;}
function filters(){
  const value=$('country-filter').value;
  const markets=value==='selected'?preferred:value.startsWith('region:')?permitted.filter(m=>overview.region(m)===value.slice(7)):[value];
  return {markets,platforms:$('platform-filter').value?[$('platform-filter').value]:[],groups:$('group-filter').value?[$('group-filter').value]:[],dateFrom:$('date-from').value,dateTo:$('date-to').value,tags:$('tag-filter').value?[$('tag-filter').value]:[]};
}
function showPage(resetScroll=false,route=location.hash.slice(1)){
  if(route.startsWith('answers/')){renderAnswerRecord(decodeURIComponent(route.slice(8)));return;}
  const allowed=route==='materials'&&geoPrivateWorkspace()||route==='data-metrics'||route.startsWith('data-metrics/')||route.startsWith('question-banks/library')||route.startsWith('question-banks/followups')&&geoPrivateWorkspace();
  activePage=allowed?route.split('/')[0]:'overview';
  if(route&&!allowed&&route!=='overview')history.replaceState(null,'','#overview');
  for(const page of pages)page.hidden=page.id!==activePage;
  $('global-filters').hidden=activePage!=='overview'&&!(activePage==='data-metrics'&&dataView()!=='definitions');$('title').textContent=activePage==='overview'?'首页总览':activePage==='data-metrics'?'数据与指标':activePage==='materials'?'素材库':route.includes('/followups')?'回查题库':'题库';
  for(const a of document.querySelectorAll('.sidebar nav a'))a.setAttribute('aria-current',a.getAttribute('href')==='#'+(activePage==='question-banks'?route.split('/').slice(0,2).join('/'):activePage)?'page':'false');
  document.body.dataset.activeView=activePage;render();if(resetScroll)window.scrollTo(0,0);
}
function percent(v){return v===null||!Number.isFinite(v)?'—':v.toFixed(2)+'%';}
function count(result){return num(result.hits)+' / '+num(result.n)+(result.unknown?' · 未知 '+num(result.unknown):'');}
function delta(key){const value=lastSummary?.changes[key];return value===null||value===undefined?'无可比较值':(value>0?'+':'')+value.toFixed(2)+' 个百分点';}
function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function modal(title,html){const dialog=$('detail');dialog.querySelector('h2').textContent=title;dialog.querySelector('.dialog-body').innerHTML=html;if(!dialog.open)dialog.showModal();}
async function geoReadOriginal(record){
  if(record.body&&!D.batch.overview_only||record.original_loaded)return record;
  const result=await geoShared.request('monitoring/answers/'+encodeURIComponent(record.task)+'?revision='+encodeURIComponent(record.revision||''));
  const original=result.answer;if(!original||!sameVersion(record.revision,original.revision))throw new Error('回答版本不一致，原文没有被替换。');
  if(typeof original.body!=='string')throw new Error('来源没有返回回答正文。');
  if(record.original_sha256){const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(original.body)))].map(n=>n.toString(16).padStart(2,'0')).join('');if(hash!==record.original_sha256)throw new Error('原文指纹与该回答版本不符，未替换原记录。');}
  Object.assign(record,{body:original.body,sources:original.sources,source_semantics:original.source_semantics,original_loaded:true});return record;
}
async function renderAnswerRecord(task){
  const record=answerRecordIndex.get(String(task))||currentIssues.find(i=>i.task===String(task))?.record;
  if(!record){modal('回答原文',empty('没有找到对应回答，原记录未被改写。'));return;}
  const fromRank=!!$('detail').querySelector('#rank-evidence');
  modal('回答原文','<p role="status">正在读取完整原文…</p>');
  try{await geoReadOriginal(record);modal(questionLabel(record),(fromRank?'<button id="return-rank">返回排行明细</button>':'')+'<p class="sub">'+esc([record.task,recordCountries(record),engineName(record.d?.[1]||record.platform),record.d?.[2]||record.date].join(' · '))+'</p>'+(questionLinks(record)?'<h3>关联题目</h3><p class="question-links">'+questionLinks(record)+'</p>':'')+'<h3>问题原文</h3><pre>'+esc(record.text||record.prompt||'来源未提供题文')+'</pre><h3>回答原文</h3><pre>'+esc(record.body||'来源返回空正文')+'</pre>');}
  catch(error){modal('原文读取未完成','<p role="alert">'+esc(error.message)+'</p>');}
}
const home=addPage('overview','首页总览');
home.innerHTML='<div class="cards" id="metric-cards"></div><section class="section card" data-metric="changes"><div class="section-head"><h2>较上批变化</h2><span class="sub" id="comparison-batches"></span></div><div id="changes"></div><details class="comparison-note" id="comparison-disclosure"><summary><span aria-hidden="true">ⓘ</span><span id="comparison-label">比较说明</span></summary><div class="comparison-detail"><p id="comparison-note"></p><p class="comparison-guidance" id="comparison-guidance"></p></div></details></section><section class="section card"><div class="section-head"><h2>批次趋势</h2><span class="sub">品牌提及率 · AI回答首位率 · AI声量份额</span></div><div class="trend-grid" id="trends"></div></section><div class="two-columns section"><section class="card" data-metric="sentiment"><div class="section-head"><h2>品牌口碑分布</h2><button data-help="3">说明</button></div><select id="sentiment-scope" aria-label="口碑题目范围"><option value="unnamed">未点名Kalodata</option><option value="named">已点名Kalodata</option><option value="unknown">原题待判断</option></select><div id="sentiment"></div></section><section class="card" data-metric="keywords"><div class="section-head"><h2>Answerbit口碑关键词排行</h2><button data-help="4">说明</button></div><div id="keywords"></div></section></div><div class="section"><section class="card" data-metric="sections"><div class="section-head"><h2 id="citation-title">官网栏目引用排行</h2><button data-help="6">说明</button></div><div class="site-view-tabs citation-tabs" role="group" aria-label="引用排行视图"><button type="button" data-citation-view="sections" aria-pressed="true">官网栏目</button><button type="button" data-citation-view="official" aria-pressed="false">官网文章</button><button type="button" data-citation-view="articles" aria-pressed="false">全部来源</button></div><div id="sections"></div></section></div><section class="section card"><div class="section-head"><h2>各国建议行动</h2></div><div id="actions"></div></section><section class="section card" id="original-anomalies-section"><div class="section-head"><h2>题库关联待补</h2><button id="export-originals">导出已选原文</button></div><p class="sub">仅列尚未找到可靠题库关联的回答。</p><div id="original-anomalies"></div></section><section class="section card" id="audit-section"><div class="section-head"><h2>疑似错误回答</h2><button id="export-issues">导出已选问题回答</button></div><p class="sub">标记保留在完整明细中，不因疑似问题自动排除。</p><div id="issues"></div></section>';
const dataPage=addPage('data-metrics','数据与指标');
dataPage.innerHTML='<nav class="data-module-tabs" aria-label="数据与指标">'+(geoPrivateWorkspace()?'<a href="#data-metrics/associations" data-data-view="associations">题库关联</a><a href="#data-metrics/checks" data-data-view="checks">错误核查</a>':'')+'<a href="#data-metrics/definitions/0" data-data-view="definitions">指标说明</a></nav><section id="metric-definitions" class="card metric-guide"><aside class="guide-directory"><input id="guide-search" type="search" placeholder="搜索指标" aria-label="搜索指标说明" autocomplete="off"><nav id="guide-directory" aria-label="指标目录"></nav></aside><article id="guide-content"></article></section>';
dataPage.insertBefore($('original-anomalies-section'),$('metric-definitions'));dataPage.insertBefore($('audit-section'),$('metric-definitions'));
const metricGuide=JSON.parse($('metric-guide-data').textContent);
function dataView(){const view=location.hash.slice(1).split('/')[1];return view==='definitions'?'definitions':geoPrivateWorkspace()&&['associations','checks'].includes(view)?view:geoPrivateWorkspace()?'associations':'definitions';}
function guideName(index){return metricGuide.sections[index].title.replace(/^\d+\s*/, '');}
function guideBlocks(section){return section.blocks.map(block=>block.type==='table'?table(block.rows[0],block.rows.slice(1).map(row=>row.map(cell=>esc(cell).replace(/\n/g,'<br>')))):block.type==='heading'?'<h3>'+esc(block.text)+'</h3>':'<p>'+(block.url&&/^https?:\/\//.test(block.url)?'<a href="'+esc(block.url)+'" target="_blank" rel="noopener noreferrer">'+esc(block.text)+'</a>':esc(block.text).replace(/^([^ ]+)  /,'<strong>$1</strong> '))+'</p>').join('');}
function drawMetricGuide(){
  const search=$('guide-search').value.trim().toLocaleLowerCase(),wanted=Number(location.hash.split('/')[2]||0),matches=metricGuide.sections.map((section,index)=>({section,index})).filter(({section,index})=>!search||JSON.stringify(section).toLocaleLowerCase().includes(search)||guideName(index).includes(search));
  const current=matches.find(item=>item.index===wanted)||matches[0];
  $('guide-directory').innerHTML=matches.map(({index})=>'<a href="#data-metrics/definitions/'+index+'" '+(current?.index===index?'aria-current="page"':'')+'>'+esc(guideName(index))+'</a>').join('');
  if(!current){$('guide-content').innerHTML=empty('没有匹配的指标');return;}
  const {section,index}=current,original=guideBlocks(section);
  $('guide-content').innerHTML='<h2>'+esc(guideName(index))+'</h2>'+original;
}
function renderDataMetrics(){
 const view=dataView(),owner=geoPrivateWorkspace();$('global-filters').hidden=view==='definitions';
 for(const link of dataPage.querySelectorAll('[data-data-view]'))link.setAttribute('aria-current',link.dataset.dataView===view?'page':'false');
 $('original-anomalies-section').hidden=!owner||view!=='associations';$('audit-section').hidden=!owner||view!=='checks';$('metric-definitions').hidden=view!=='definitions';
 if(view==='definitions')drawMetricGuide();else if(owner){lastSummary={now:{rows:overview.rowsFor(D,filters())}};drawIssues();}
}
$('guide-search').addEventListener('input',drawMetricGuide);

const cards=[['mention','品牌提及率',0],['first','AI回答首位率',1],['voice','AI声量份额',2],['formal','官网正式引用率',5]];
function recordLink(record,label){return '<button type="button" data-answer="'+esc(record.task)+'">'+esc(label||record.q||record.task)+'</button>';}
function questionLinks(record){return overview.questionNumbers(record).map(id=>'<a href="#question-banks/library/'+encodeURIComponent(id)+'">'+esc(id)+'</a>').join('、');}
function questionLabel(record){const ids=overview.questionNumbers(record);return ids.length===1?ids[0]:ids.length?ids.length+'个关联题号':'题号待关联';}
function recordCountries(record){return metricPolicy.create(D).geoStatisticalMarkets(record,D).map(marketName).join('、')||'国家待确定';}
function unknownReasons(summary){
  const reasons=new Map();
  for(const row of summary.rows){const record=answerRecordIndex.get(String(row.task))||row;for(const reason of Object.values(record.unknown_reasons||row.unknown_reasons||{}).flat())if(typeof reason==='string'&&reason)reasons.set(reason,(reasons.get(reason)||0)+1);}
  if(!reasons.size&&summary.coverage.some(x=>x.unknown))return '<p class="notice">存在未明确判断的记录；具体原因尚未随本批索引提供，保留“原因待查”，不推测故障。</p>';
  return [...reasons].slice(0,8).map(([reason,n])=>'<p class="sub">'+esc(reason)+'：'+num(n)+'</p>').join('');
}
function drawSentiment(){
  if(!lastSummary)return;const item=lastSummary.now.sentiment.find(x=>x.id===$('sentiment-scope').value);
  $('sentiment').innerHTML=table(['口碑','回答数','占已判断'],item.distribution.map(x=>[esc(x.label),num(x.hits),percent(x.value)]))+'<p class="sub">未知 '+num(item.unknown)+' · 未提及 '+num(item.absent)+'（两者均不计入上述四类占比）</p>';
}
function drawRank(id,items,unknown){
  const articles=id==='sections'&&citationView!=='sections';
  $(id).innerHTML=items.length?table([id==='keywords'?'原词':articles?'文章 / 页面':'官网栏目','独立回答数'],items.slice(0,10).map((x,i)=>{
    const button='<button type="button" data-rank="'+(articles?'articles':id)+'" data-rank-index="'+(articles?lastSummary.now.articles.indexOf(x):i)+'">';
    return articles?['<a class="citation-url" href="'+esc(x.term)+'" target="_blank" rel="noopener noreferrer">'+esc(x.term)+'</a>',button+num(x.count)+'</button>']:[button+esc(x.term)+'</button>',num(x.count)];
  })):empty(unknown?'相关结果尚未明确，不能当作0次。':'当前筛选没有已确认的结果。');
  if(items.length>10)$(id).insertAdjacentHTML('beforeend','<p class="sub">前10名 · 共 '+num(items.length)+' 项</p>');
  if(unknown)$(id).insertAdjacentHTML('beforeend','<p class="sub">'+num(unknown)+(articles?' 条回答的引用来源尚未完整确认。':id==='sections'?' 条回答的正式引用来源或引用关系尚未确认。':' 条回答尚未取得可用的原生口碑关键词。')+'</p>');
}
function drawCitations(){
  const x=lastSummary.now,items=citationView==='sections'?x.sections:citationView==='official'?x.articles.filter(item=>item.official):x.articles;
  $('citation-title').textContent=citationView==='sections'?'官网栏目引用排行':citationView==='official'?'官网文章引用排行':'引用文章排行（全部来源）';
  for(const button of document.querySelectorAll('[data-citation-view]'))button.setAttribute('aria-pressed',String(button.dataset.citationView===citationView));
  drawRank('sections',items,citationView==='sections'?x.citationUnknown:x.articleUnknown);
}
function showRank(key,index,page=0){
  if(!['keywords','sections','articles'].includes(key))return;const item=lastSummary.now[key]?.[index];if(!item)return;
  const pages=Math.max(1,Math.ceil(item.records.length/20));page=Math.max(0,Math.min(page,pages-1));rankDetail={key,index,page};
  modal(item.term,(item.urls||[]).map(url=>'<p><a class="citation-url" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a></p>').join('')+
    '<div id="rank-evidence">'+table(['题号 / 回答ID','适用国家 / 平台 / 日期'],item.records.slice(page*20,(page+1)*20).map(record=>[recordLink(record,questionLabel(record))+'<p class="sub">'+esc(record.task)+'</p>',esc([recordCountries(record),engineName(record.d?.[1]),record.d?.[2]].join(' / '))]))+'</div>'+
    '<div class="pager"><button data-rank-page="-1" '+(!page?'disabled':'')+'>上一页</button><span>'+num(item.records.length)+' 条 · '+(page+1)+' / '+pages+'</span><button data-rank-page="1" '+(page+1===pages?'disabled':'')+'>下一页</button></div>');
}
function drawTrends(){
  const now=lastSummary.now,before=lastSummary.before;
  $('trends').innerHTML=cards.slice(0,3).map(([key,label])=>{
    const points=[before?.[key]?.value??null,now[key].value];
    const known=points.map((value,i)=>value===null?'':'<circle cx="'+(40+i*170)+'" cy="'+(105-value*.8)+'" r="3"/><text x="'+(40+i*170)+'" y="'+(94-value*.8)+'" text-anchor="middle">'+value.toFixed(2)+'%</text>').join('');
    const line=points.every(x=>x!==null)?'<path d="M40 '+(105-points[0]*.8)+' L210 '+(105-points[1]*.8)+'"/>':'';
    return '<div><h3>'+esc(label)+'</h3><svg viewBox="0 0 250 135" role="img" aria-label="'+esc(label)+' '+((before&&previousData?.batch?.task_batch_code)||'无上批')+' '+percent(points[0])+' '+D.batch.task_batch_code+' '+percent(points[1])+'"><line x1="25" x2="230" y1="105" y2="105"/>'+line+known+'<text x="40" y="129" text-anchor="middle">'+esc((before&&previousData?.batch?.task_batch_code)||'无上批')+'</text><text x="210" y="129" text-anchor="middle">'+esc(D.batch.task_batch_code||'本批')+'</text></svg></div>';
  }).join('');
}
function drawActions(selection){
  const rowIds=new Set(lastSummary.now.rows.map(r=>String(r.task))),plans=(D.operator_plans||[]).filter(plan=>selection.markets.includes(plan.market)&&(plan.evidence||[]).some(e=>rowIds.has(String(e.task)))&&overview.actionEvidenceStatus(D,plan).usable);
  const blocks=selection.markets.map(m=>{const items=plans.filter(p=>p.market===m);return items.length?'<div class="country-block"><h3>'+esc(marketName(m))+'</h3>'+items.map((plan,index)=>'<button class="action-button" type="button" data-action="'+esc(m)+'" data-action-index="'+index+'"><strong>'+esc(plan.title||plan.problem)+'</strong><span>'+esc(plan.summary||plan.problem||'查看证据和具体做法')+'</span></button>').join('')+'</div>':'<div class="country-block empty-country"><strong>'+esc(marketName(m))+'</strong><span>'+((D.withheld_operator_plans||[]).some(p=>p.market===m&&(p.evidence||[]).some(e=>rowIds.has(String(e.task))))?'依据原文异常，原建议已暂停':'本批暂未形成有充分依据的行动')+'</span></div>';});
  $('actions').innerHTML=blocks.join('');window.geoVisiblePlans=plans;
}
function readableIssue(item){
  const r=item.record;if(!r?.sentiment_conflict)return item.reasons.join('；');
  const description=r.source_sentiment==='not_mentioned'?'Answerbit标为“未提及”，本站在正文中识别到Kalodata；该条口碑暂不分类。':'Answerbit标为“'+(overview.labels[r.source_sentiment]||r.source_sentiment)+'”，本站未识别到对应的正文品牌提及；需核对链接、代称或表格连写。';
  return [description,...item.reasons.filter(reason=>!reason.includes('平台口碑标签')&&!reason.includes('来源口碑标为未提及'))].join('；');
}
function drawOriginals(){
  if(!currentOriginals.length){$('original-anomalies').innerHTML=empty('当前范围没有待关联记录。');return;}const pages=Math.max(1,Math.ceil(currentOriginals.length/15));originalPage=Math.max(0,Math.min(originalPage,pages-1));
  $('original-anomalies').innerHTML=table(['选择','国家 / 平台 / 日期','问题原文','关联情况','完整问答'],currentOriginals.slice(originalPage*15,(originalPage+1)*15).map(item=>[
    '<input type="checkbox" data-select-original="'+esc(item.task+':'+item.revision)+'" '+(selectedOriginals.has(item.task+':'+item.revision)?'checked':'')+' aria-label="选择原文 '+esc(item.task)+'">',
    esc([metricPolicy.create(D).geoStatisticalMarkets(item.record,D).map(marketName).join('、')||'国家待确定',engineName(item.record.d?.[1]),item.record.d?.[2]].join(' / ')),
    '<div class="original-anomaly-question">'+esc(item.record.text||'题文未取得')+'</div>',
    esc(item.candidate_numbers.length?'同题有多个版本，缺少版本依据':'当前题库没有对应的完整题文')+(item.has_other_issue?'<details><summary>查看核查依据</summary><p>'+esc(readableIssue(item))+'</p></details>':''),
    recordLink(item.record,'查看完整问答')+'<p class="sub">'+esc(item.task)+'</p>'
  ]))+'<div class="pager"><button data-original-page="-1" '+(!originalPage?'disabled':'')+'>上一页</button><span>'+num(currentOriginals.length)+' 条 · '+(originalPage+1)+' / '+pages+'</span><button data-original-page="1" '+(originalPage+1===pages?'disabled':'')+'>下一页</button><button id="select-visible-originals">选择当前筛选全部</button><span>已选 '+selectedOriginals.size+'</span></div>';
}
async function showAction(plan){
  if(!plan)return;const title=marketName(plan.market)+' · '+(plan.title||'建议行动'),status=overview.actionEvidenceStatus(D,plan);
  if(!status.usable){modal(title,'<p>'+esc(status.reasons.join('；'))+'，暂停使用该依据。</p>');return;}
  modal(title,'<p role="status">正在读取完整回答依据…</p>');
  try{
    const evidence=[];
    for(const item of plan.evidence){const record=answerRecordIndex.get(String(item.task));if(!record||record.revision!==item.revision)throw new Error('依据版本未对应');if(geoPrivateWorkspace())await geoReadOriginal(record);evidence.push({item,record});}
    const after=overview.actionEvidenceStatus(D,plan);if(!after.usable)throw new Error(after.reasons.join('；')+'，暂停使用该依据');
    modal(title,'<h3>为什么要做</h3><p>'+esc(plan.necessity||plan.problem)+'</p><h3>'+(geoPrivateWorkspace()?'回答依据（完整原文）':'依据节选')+'</h3>'+evidence.map(({item,record})=>'<p>'+recordLink(record,item.q||item.task)+'</p>'+(geoPrivateWorkspace()?'<h4>问题原文</h4><pre>'+esc(record.text)+'</pre><h4>回答原文</h4><pre class="action-full-original">'+esc(record.body)+'</pre>':'<pre>'+esc(item.quote)+'</pre>')).join('')+'<h3>官网修改</h3>'+(plan.official||[]).map(p=>'<p><a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer">'+esc(p.url)+'</a></p><p>'+esc(p.change)+'</p>').join('')+'<h3>站外做法</h3><p>'+esc(plan.external||'先核实发布位置')+'</p><h3>步骤</h3><ol>'+(plan.steps||[]).map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol><h3>素材</h3><p>'+esc((plan.materials||[]).join('；'))+'</p>');
  }catch(error){modal(title,'<p role="alert">'+esc(error.message)+'</p>');}
}
function drawIssues(){
  const selected=new Set(lastSummary.now.rows.map(r=>String(r.task))),selection=filters(),audit=overview.review(D,catalog),ctx=metricPolicy.create(D),recordIndex=new Map(audit.records.map(r=>[String(r.task)+':'+(r.revision||''),r]));
  currentIssues=audit.issues.map(item=>({...item,record:recordIndex.get(item.task+':'+item.revision)})).filter(item=>{
    const record=item.record;if(!record)return false;
    return overview.questionNumbers(record).length>0&&selected.has(item.task);
  });
  currentOriginals=audit.originalAnomalies.map(item=>({...item,record:recordIndex.get(item.task+':'+item.revision)})).filter(item=>item.record&&selected.has(item.task));drawOriginals();
  const pages=Math.max(1,Math.ceil(currentIssues.length/15));issuePage=Math.min(issuePage,pages-1);
  $('issues').innerHTML=table(['选择','国家 / 题号','疑点','核查状态'],currentIssues.slice(issuePage*15,(issuePage+1)*15).map(item=>[
    '<input type="checkbox" data-select-issue="'+esc(item.task+':'+item.revision)+'" '+(selectedIssues.has(item.task+':'+item.revision)?'checked':'')+' aria-label="选择问题回答 '+esc(item.task)+'">',
    esc((metricPolicy.create(D).geoStatisticalMarkets(item.record,D)).map(marketName).join('、')||'国家待确定')+'<br>'+recordLink(item.record,questionLabel(item.record)),
    esc(readableIssue(item)),esc(item.state)]))+'<div class="pager"><button data-issue-page="-1" '+(!issuePage?'disabled':'')+'>上一页</button><span>'+num(currentIssues.length)+' 条 · '+(issuePage+1)+' / '+pages+'</span><button data-issue-page="1" '+(issuePage+1===pages?'disabled':'')+'>下一页</button><button id="select-visible-issues">选择当前筛选全部</button><span>已选 '+selectedIssues.size+'</span></div>';
}
function render(){
  if(activePage==='data-metrics'){renderDataMetrics();return;}if(activePage!=='overview')return;lastSummary=overview.comparison(D,previousData,filters());const x=lastSummary.now;
  $('metric-cards').innerHTML=cards.map(([key,title,index])=>'<article class="card" data-metric="'+key+'"><div class="metric-title"><span>'+title+'</span><button data-help="'+index+'" aria-label="'+title+'说明">ⓘ</button></div><div class="metric-value">'+percent(x[key].value)+'</div><div class="metric-count">'+count(x[key])+'</div><div class="metric-change">'+delta(key)+'</div></article>').join('');
  $('changes').innerHTML=table(['指标','之前 '+(previousData?.batch?.task_batch_code||'无上批'),'现在 '+(D.batch.task_batch_code||''),'观察差值'],cards.map(([key,label])=>[label,percent(lastSummary.before?.[key].value??null),percent(x[key].value),delta(key)]));
  $('comparison-label').textContent=!lastSummary.before?'暂无上批数据':lastSummary.comparable?'同范围对比说明':'比较范围有差异';
  $('comparison-note').textContent=lastSummary.note;
  $('comparison-guidance').textContent=!lastSummary.before?'取得上批数据后，可在这里查看前后变化。':lastSummary.comparable?'差值按本批减上批计算，结合具体回答变化和同期改动一起判断。':'先对齐国家、题目、平台和竞品范围，再结合具体回答变化判断。';drawTrends();drawSentiment();drawRank('keywords',x.keywords,x.keywordUnknown);drawCitations();
  drawActions(filters());
}
const help=[
  '未点名Kalodata的常规监测回答中，确认提到品牌的回答数／已明确提及状态的回答数。负面仍计提及；同一回答只计一次。',
  '同一未点名范围中，Kalodata在选定监测品牌中最先出现的回答数／已明确首位结果的回答数。确认未提及仍留在分母。',
  '同一未点名范围中，提到Kalodata的回答数／所有选定监测品牌各自被提到的回答数之和。一个品牌在一条回答中只计一次。',
  '某类口碑回答数／已提及Kalodata且口碑可判断的回答数。正面、负面、褒贬并存、中性分别展示；点名与未点名分开。',
  '只使用Answerbit返回的原词，按关联独立回答数排序。同词在同一回答出现多次仍计一次。',
  '已确认正式引用Kalodata官网的回答数／已明确引用状态的回答数。普通正文链接不直接算正式引用；缺来源不当作未引用。',
  '按官网网址路径分栏目，统计正式引用该栏目的独立回答数。文章视图按具体URL排列，可看官网或全部来源；同一回答版本对同一栏目或文章只计一次。同一回答可计入多个项目，各项不能相加当作回答总数。文章URL沿用引用解析规则，去掉片段和跟踪参数，保留业务参数；来源缺失不记作零次。',
  '当前批次值减上批次值。比例使用百分点；未知不当0，范围不同只显示观察差值。'
];
document.addEventListener('click',event=>{
  const target=event.target.closest('button,a');if(!target)return;
  if(target.matches('a[href^="#question-banks/"],a[href^="#data-metrics/"]')&&$('detail').open)$('detail').close();
  if(target.dataset.help!==undefined){modal(metricPolicy.names[Number(target.dataset.help)],'<p>'+esc(help[Number(target.dataset.help)])+'</p><p><a href="#data-metrics/definitions/'+Number(target.dataset.help)+'">详细说明</a></p>');return;}
  if(target.dataset.answer){event.preventDefault();renderAnswerRecord(target.dataset.answer);return;}
  if(target.dataset.issuePage){issuePage+=Number(target.dataset.issuePage);drawIssues();return;}
  if(target.id==='select-visible-issues'){for(const item of currentIssues)selectedIssues.add(item.task+':'+item.revision);drawIssues();return;}
  if(target.dataset.citationView){citationView=target.dataset.citationView;drawCitations();return;}
  if(target.dataset.rank){showRank(target.dataset.rank,Number(target.dataset.rankIndex));return;}
  if(target.dataset.rankPage){showRank(rankDetail.key,rankDetail.index,rankDetail.page+Number(target.dataset.rankPage));return;}
  if(target.id==='return-rank'){showRank(rankDetail.key,rankDetail.index,rankDetail.page);return;}
  if(target.dataset.action){const plan=window.geoVisiblePlans.filter(p=>p.market===target.dataset.action)[Number(target.dataset.actionIndex)];showAction(plan);return;}
  if(target.dataset.originalPage){originalPage+=Number(target.dataset.originalPage);drawOriginals();return;}
  if(target.id==='select-visible-originals'){for(const item of currentOriginals)selectedOriginals.add(item.task+':'+item.revision);drawOriginals();return;}
});
$('issues').addEventListener('change',event=>{if(event.target.dataset.selectIssue){const key=event.target.dataset.selectIssue;event.target.checked?selectedIssues.add(key):selectedIssues.delete(key);}});
async function exportAnswers(items,selected,filename){
  const chosen=items.filter(item=>selected.has(item.task+':'+item.revision));if(!chosen.length){modal('导出问题回答',empty('先选择需要导出的回答。'));return;}
  try{for(const issue of chosen)await geoReadOriginal(issue.record);const validationSets=overview.validation(D,filters()).map(v=>({label:v.label,records:new Map(v.records.map(r=>[r.task+':'+r.revision,r]))})),validationIndex=new Map((D.metric_validation?.records||[]).map(r=>[r.task+':'+r.revision,r]));const records=chosen.map(issue=>{
    const record=issue.record,row={'国家':metricPolicy.create(D).geoStatisticalMarkets(record,D).map(marketName).join('、'),'题号':record.q||'','关联题号':overview.questionNumbers(record).join('；'),'关联题号版本JSON':JSON.stringify(record.association?.linked_questions||[]),'回答ID':issue.task,'回答版本':issue.revision,'平台':engineName(record.d?.[1]),'时间':record.d?.[2]||'','完整问题':record.text||'','候选题号':(record.association?.candidate_numbers||[]).join('；'),'关联原因':record.association?.reason||record.match_reason||'','疑点':issue.reasons.join('；'),'依据':issue.basis.join('；'),'核查状态':issue.state};
    for(const v of validationSets){const check=v.records.get(issue.task+':'+issue.revision);row[v.label+'校验状态']=check?overview.validationStates[check.state]:'待校验';row[v.label+'适用性']=check?.applicability||'unknown';row[v.label+'原因']=check?.reason||'未执行';}
    const entry=validationIndex.get(issue.task+':'+issue.revision);row['校验原始值与计算值JSON']=JSON.stringify({source:entry?.source,calculated:entry?.calculated});row['校验依据JSON']=JSON.stringify(entry?.checks||{});row['校验时间']=entry?.checked_at||'';row['校验版本']=entry?.validation_version||'';row['题库更新日期']=bankUpdatedLabel;
    row['回答原文']=record.body||'';return overview.excelFields(row);});
    const XLSX=window.ensureGeoSpreadsheet(),book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(records),'问题回答');XLSX.writeFile(book,filename);
  }catch(error){modal('导出未完成','<p>'+esc(error.message)+'</p>');}
}
$('export-issues').onclick=()=>exportAnswers(currentIssues,selectedIssues,'问题回答导出.xlsx');
$('export-originals').onclick=()=>exportAnswers(currentOriginals,selectedOriginals,'题库关联待补.xlsx');
$('original-anomalies').addEventListener('change',event=>{if(event.target.dataset.selectOriginal){const key=event.target.dataset.selectOriginal;event.target.checked?selectedOriginals.add(key):selectedOriginals.delete(key);}});
function setupFilters(){
  $('batch-filter').innerHTML=geoBatches.items.map(item=>'<option value="'+esc(item.id)+'" '+(item.id===geoBatches.current.id?'selected':'')+'>'+esc(item.task_batch_code)+'</option>').join('');
  $('country-filter').innerHTML='<option value="selected">所选市场合计</option>'+['中国','东南亚','欧美','日韩'].map(name=>{const codes=permitted.filter(m=>overview.region(m)===name),options=codes.map(m=>'<option value="'+m+'">'+esc(marketName(m))+'</option>').join('');return codes.length>1?'<optgroup label="'+name+'"><option value="region:'+name+'">'+name+'合计</option>'+options+'</optgroup>':options;}).join('');
  $('platform-filter').innerHTML='<option value="">全部平台</option>'+[...new Set((D.rows||[]).map(r=>r.d[1]))].sort().map(e=>'<option value="'+esc(e)+'">'+esc(engineName(e))+'</option>').join('');
  $('group-filter').innerHTML='<option value="">全部题组</option>'+[...new Set(Object.values(D.groups||{}))].map(g=>'<option value="'+esc(g)+'">'+esc(g)+'</option>').join('');
  const tagGroups=overview.answerbitTagGroups(D),tagOption=tag=>'<option value="'+esc(tag.id)+'">'+esc(tag.name)+'</option>';
  $('tag-filter').innerHTML='<option value="">全部自定义标签</option>'+tagGroups.custom.map(group=>'<optgroup label="'+esc(group.label)+'">'+group.items.map(tagOption).join('')+'</optgroup>').join('');
  for(const id of ['date-from','date-to']){$(id).min=D.batch.begin_date;$(id).max=D.batch.end_date;}
  $('batch-filter').onchange=e=>geoBatches.open(e.target.value);for(const id of ['country-filter','platform-filter','group-filter','date-from','date-to','tag-filter'])$(id).onchange=()=>{issuePage=0;originalPage=0;selectedIssues.clear();selectedOriginals.clear();render();};
  $('sentiment-scope').onchange=drawSentiment;
}
window.addEventListener('hashchange',()=>showPage());
window.addEventListener('geo-ready',async()=>{
  setupFilters();$('batch-meta').textContent=(D.batch.task_batch_code||'')+' · '+(D.batch.begin_date||'')+' 至 '+(D.batch.end_date||'')+' · 题库更新日期：'+bankUpdatedLabel;
  if(!geoPrivateWorkspace())for(const node of document.querySelectorAll('[data-owner-nav]'))node.remove();
  showPage();if(geoBatches.previousCode&&D.batch.task_batch_code!==geoBatches.previousCode)try{const batches=await geoBatches.list();previousData=batches.find(item=>item.task_batch_code===geoBatches.previousCode)?.bundle?.data||null;$('comparison-batches').textContent=previousData?previousData.batch.task_batch_code+' → '+D.batch.task_batch_code:'';render();}catch(error){$('comparison-label').textContent='上批读取未完成';$('comparison-note').textContent='上批读取未完成：'+error.message;}
});

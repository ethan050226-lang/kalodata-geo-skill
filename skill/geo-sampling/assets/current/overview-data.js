(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./metric-policy.js'):root.GeoMetricPolicy);if(typeof module==='object'&&module.exports)module.exports=api;else root.GeoOverviewData=api;})(globalThis,function(policy){
'use strict';
const labels={positive:'正面',negative:'负面',mixed:'褒贬并存',neutral:'中性'};
const ratio=(hits,n)=>n?100*hits/n:null;
const text=v=>typeof v==='string'?v:'';
function questionNumbers(record){
  if(record.q?.trim())return [record.q];
  if(record.association?.status!=='linked_multiple')return [];
  return [...new Set((record.association.linked_questions||[]).filter(link=>typeof link.number==='string'&&link.number.trim()&&link.question_version).map(link=>link.number))];
}
function excelFields(row){
  const result={},max=30000;
  for(const [key,value] of Object.entries(row)){
    if(typeof value!=='string'||value.length<=max){result[key]=value;continue;}
    let start=0,part=1;
    while(start<value.length){let end=Math.min(start+max,value.length);if(end<value.length&&/[\uD800-\uDBFF]/.test(value[end-1]))end--;result[key+'（分段'+part+++'）']=value.slice(start,end);start=end;}
  }
  return result;
}
function countries(catalog,markets){
  const codes=new Set((catalog?.records||[]).map(q=>q.market).filter(Boolean));
  return Object.keys(markets||{}).filter(code=>codes.has(code));
}
function region(code){return code==='CN'?'中国':['ID','TH','VN','MY','SG','PH','BN','KH','LA','MM','TL'].includes(code)?'东南亚':['JP','KR'].includes(code)?'日韩':'欧美';}
function answerbitTagGroups(data){
  const nativeModels=new Set(),nativeCustom=new Set(),platforms=new Set(['doubao','yuanbao','deepseek','kimi','qianwen','yiyan','chatgpt','google_ai_mode','gemini','perplexity','google_ai_overviews',...(data.rows||[]).map(r=>r.d?.[1]).filter(Boolean)]);
  for(const record of data.answer_details?.records||[])for(const tag of record.answerbit_tags||[]){if(tag.tag_type===3)nativeModels.add(String(tag.tag_id));else if(tag.tag_type===1)nativeCustom.add(String(tag.tag_id));}
  const markets=new Set([...Object.values(data.markets||{}),'中国','东南亚','欧美','日韩','印度尼西亚']);
  const groups=[{key:'market',label:'市场标签',items:[]},{key:'tier',label:'题库层级',items:[]},{key:'intent',label:'监测方向',items:[]},{key:'other',label:'其他标签',items:[]}],models=[];
  for(const [id,name] of Object.entries(data.tags||{})){
    const item={id,name};
    // Historical tags may omit their type even when that model has no answers in this batch.
    if(nativeModels.has(id)||(!nativeCustom.has(id)&&platforms.has(name))){models.push(item);continue;}
    const key=markets.has(name)?'market':['Core','Extension'].includes(name)?'tier':['发现度','品牌健康','数据引用','对比'].includes(name)?'intent':'other';
    groups.find(g=>g.key===key).items.push(item);
  }
  return {custom:groups.filter(g=>g.items.length),models};
}
function rowsFor(data,selection={}){
  const ctx=policy.create(data),groups=new Set(selection.groups||[]),platforms=new Set(selection.platforms||[]),tags=new Set(selection.tags||[]),modelTags=new Set(selection.modelTags||[]);
  return ctx.geoAnalysisRows(data.rows||[],data).filter(row=>ctx.geoCountryMatches(row,selection.markets||[],data)
    &&(!platforms.size||platforms.has(row.d?.[1]))&&(!groups.size||groups.has(data.groups?.[row.d?.[3]]||'__unknown'))
    &&(!selection.dateFrom||row.d?.[2]>=selection.dateFrom)&&(!selection.dateTo||row.d?.[2]<=selection.dateTo)
    &&(!tags.size||(row.d?.[5]||[]).some(tag=>tags.has(String(tag))))
    &&(!modelTags.size||(row.d?.[5]||[]).some(tag=>modelTags.has(String(tag)))));
}
function formalUrls(record,officialOnly=true){
  if(record.source_semantics!=='formal_citations')return [];
  const urls=[];
  // Compact views omit sources but retain the citation parser's filtered URL list.
  const sources=Array.isArray(record.sources)?record.sources:record.citation?.semantics==='formal_citations'?record.citation.urls||[]:[];
  for(const source of sources){
    if(source?.is_cited===false||/search|candidate|retriev|visited/i.test(source?.type||source?.source_type||''))continue;
    try{const url=new URL(typeof source==='string'?source:source.url||source.link);
      if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&(!officialOnly||url.hostname==='kalodata.com'||url.hostname.endsWith('.kalodata.com')))urls.push(url.href);
    }catch{}
  }
  return [...new Set(urls)];
}
function citationPageUrl(raw){
  const url=new URL(raw);url.hostname=url.hostname.toLowerCase().replace(/\.$/,'');url.hash='';
  for(const key of [...url.searchParams.keys()])if(/^(utm_.+|gclid|fbclid)$/i.test(key))url.searchParams.delete(key);
  url.searchParams.sort();return url.href;
}
function summary(data,selection={}){
  const ctx=policy.create(data),rows=rowsFor(data,selection),brands=ctx.selectedBrands({m:selection.markets||[]},data);
  const metric=key=>ctx.geoMetricStats(rows,key,'Kalodata',data,brands);
  const mention=metric('mention'),first=metric('first'),voice=metric('voice'),formal=metric('formal');
  const sentiment=ctx.geoSentimentGroups(rows,data).map(group=>{
    const state=ctx.geoSentimentSummary(group.rows,data);
    return {id:group.id,title:group.title,...state,distribution:Object.entries(state.counts).map(([key,hits])=>({key,label:labels[key],hits,n:state.n,value:ratio(hits,state.n)}))};
  });
  const keywords=new Map(),sections=new Map(),articles=new Map();let keywordUnknown=0,citationUnknown=0,articleUnknown=0;
  const recordIndex=new Map((data.answer_details?.records||[]).map(record=>[String(record.task)+':'+(record.revision||''),record]));
  for(const row of ctx.geoAnalysisRows(rows,data)){
    const record=recordIndex.get(String(row.task)+':'+(row.revision||''))||ctx.geoPromptRecord(row,data),id=String(row.task)+':'+(row.revision||record.revision||'');
    const keywordCurrent=record.keyword_source&&['answerbit_detail','source_record'].includes(record.keyword_source);
    if(!keywordCurrent||!['returned','extracted_empty'].includes(record.keyword_state))keywordUnknown++;
    const words=new Set(keywordCurrent
      ?[...(record.keywords||[]),...Object.values(record.keyword_groups||{}).flat()].filter(word=>typeof word==='string'&&word.trim()):[]);
    for(const word of words){if(!keywords.has(word))keywords.set(word,new Map());keywords.get(word).set(id,record);}
    if(!ctx.geoMetricStats([row],'formal','Kalodata',data,brands).n)citationUnknown++;
    if(record.source_semantics!=='formal_citations'||!Array.isArray(record.sources)&&!(record.citation?.semantics==='formal_citations'&&Array.isArray(record.citation.urls))||record.citation?.complete===false)articleUnknown++;
    for(const raw of formalUrls(record,false)){
      const page=citationPageUrl(raw),url=new URL(page),official=url.hostname==='kalodata.com'||url.hostname.endsWith('.kalodata.com');
      if(!articles.has(page))articles.set(page,{records:new Map(),official});articles.get(page).records.set(id,record);
      if(!official)continue;const section='/'+(url.pathname.split('/').filter(Boolean)[0]||'');
      if(!sections.has(section))sections.set(section,{records:new Map(),urls:new Set()});const group=sections.get(section);group.records.set(id,record);group.urls.add(raw);}
  }
  const sentimentAll=ctx.geoSentimentSummary(rows,data);
  const coverage=[['mention','提及',mention.n,mention.n+mention.unknown],['first','首位',first.n,first.n+first.unknown],
    ['sentiment','口碑',sentimentAll.n,sentimentAll.mentioned],['formal','正式引用',formal.n,formal.n+formal.unknown]]
    .map(([key,label,hits,n])=>({key,label,hits,n,unknown:n-hits,value:ratio(hits,n)}));
  const rank=map=>[...map].map(([term,records])=>({term,count:records.size,records:[...records.values()]})).sort((a,b)=>b.count-a.count||a.term.localeCompare(b.term));
  return {names:policy.names,rows,brands,mention,first,voice,sentiment,formal,
    keywords:rank(keywords),sections:[...sections].map(([term,item])=>({term,count:item.records.size,records:[...item.records.values()],urls:[...item.urls]})).sort((a,b)=>b.count-a.count||a.term.localeCompare(b.term)),
    articles:[...articles].map(([term,item])=>({term,count:item.records.size,records:[...item.records.values()],urls:[term],official:item.official})).sort((a,b)=>b.count-a.count||a.term.localeCompare(b.term)),
    coverage,keywordUnknown,citationUnknown,articleUnknown};
}
function comparison(current,previous,selection={}){
  const now=summary(current,selection),before=previous?summary(previous,selection):null;
  const changes=Object.fromEntries(['mention','first','voice','formal'].map(key=>[key,before&&now[key].value!==null&&before[key].value!==null?now[key].value-before[key].value:null]));
  const scope=data=>{
    const ctx=policy.create(data);
    return [...new Set(rowsFor(data,selection).filter(row=>ctx.geoPromptNamed(row,data)===false).map(row=>{
      const record=ctx.geoPromptRecord(row,data);
      return JSON.stringify([ctx.geoStatisticalMarkets(row,data),row.d?.[1],record.q||null,record.text||'',data.competitors]);
    }))].sort();
  };
  const comparable=!!previous&&JSON.stringify(scope(current))===JSON.stringify(scope(previous));
  return {now,before,changes,comparable,note:!before?'没有上批可比较数据':comparable?'同范围观察差值，不直接代表运营带来的效果':'两批国家、题目、平台或竞品范围存在差异；下列为观察差值，不能直接解释为运营效果'};
}
const validationVersion='geo-validation/2026-12-01.1';
const validationLabels={mention:'提及',first:'首次出现位置',sentiment:'口碑',formal:'正式引用'};
const validationStates={passed:'校验通过',anomaly:'发现异常',pending:'待校验'};
function validateRecords(data,independentReviews=[],checkedAt=new Date().toISOString()){
  const ctx=policy.create(data),rowIndex=new Map(ctx.geoUniqueRows(data.rows||[]).map(r=>[String(r.task),r]));
  const independent=new Map(independentReviews.map(r=>[String(r.task)+':'+r.revision,r]));
  const records=[];
  for(const record of data.answer_details?.records||[]){
    const row=rowIndex.get(String(record.task)),key=String(record.task)+':'+record.revision;
    if(!row)continue;
    const supplied=independent.get(key),bound=supplied&&supplied.body_sha256===record.original_sha256&&supplied.question_sha256===record.question_sha256;
    const own=row.mentions?.Kalodata,order=(row.brand_scope||[]).filter(b=>Number.isFinite(row.brand_positions?.[b])).sort((a,b)=>row.brand_positions[a]-row.brand_positions[b]||a.localeCompare(b));
    const checks={};
    for(const metric of Object.keys(validationLabels)){
      const reasons=[],basis=[],anomalies=[],missing=[],semantic=bound?supplied.metrics?.[metric]:null;
      if(!record.task||!record.revision||!record.original_sha256||!record.question_sha256)missing.push('原文或身份校验凭据缺失');
      if(!record.body?.trim())missing.push('原文未取得');
      if(!record.text?.trim())missing.push('实际题文未取得');
      if(row.n!==1)missing.push('聚合记录缺少逐条核验条件');
      if(row.metric_version!==policy.version)missing.push('计算版本未对应');
      if(record.identity_conflict?.length)anomalies.push('稳定回答身份字段冲突');
      if(metric==='mention'){
        if(row.brand_eligible?.Kalodata!==1)missing.push('提及结果尚未明确');
        else if(![0,1].includes(own))anomalies.push('提及结果不在0/1范围');
      }
      if(metric==='first'){
        if(!row.eligible?.position||!row.brand_positions)missing.push('正文品牌顺序尚未明确');
        else if(![0,1].includes(row.first)||row.first!==Number(order[0]==='Kalodata'))anomalies.push('首位结果与正文品牌顺序不符');
      }
      if(metric==='sentiment'){
        const mapped=({0:'not_mentioned',1:'positive',2:'negative',3:'mixed',4:'neutral'})[record.reputation_code];
        if(!mapped||!['positive','negative','mixed','neutral','not_mentioned'].includes(record.source_sentiment))missing.push('平台原始口碑或枚举未明确');
        else if(mapped!==record.source_sentiment)anomalies.push('平台口碑枚举映射不一致');
        if(record.sentiment_conflict)anomalies.push('平台口碑标签与本站正文品牌识别不一致，需定位哪一方需修正');
        if(!row.eligible?.sentiment&&own===1)missing.push('口碑结果尚未明确');
        const classes=Object.entries(row.sent||{}).filter(([k,v])=>['positive','negative','mixed','neutral'].includes(k)&&v>0);
        if(row.eligible?.sentiment&&(classes.length!==1||classes[0][1]!==1))anomalies.push('口碑分类并非单一互斥类别');
      }
      if(metric==='formal'){
        if(record.source_semantics!=='formal_citations'||!record.citation?.determined)missing.push(record.citation?.reason||'正式引用来源语义未确认');
        else if(row.links?.Kalodata?.[3]!==1||row.links.Kalodata[2]!==Number(record.citation.hit))anomalies.push('引用逐条判断与计算字段不一致');
        if(record.citation?.determined&&record.citation.hit!==Boolean(formalUrls(record).length))anomalies.push('官网引用命中与来源网址对应不一致');
      }
      const semanticValid=semantic?.independent===true&&semantic.method==='agent_full_context'&&semantic.basis&&semantic.checked_at&&Object.hasOwn(semantic,'expected');
      if(semanticValid){
        const actual=metric==='mention'?own:metric==='first'?order:metric==='sentiment'?record.sentiment:Number(record.citation?.hit);
        if(JSON.stringify(actual)!==JSON.stringify(semantic.expected))anomalies.push('独立原文复核结果与当前计算结果不符');
        basis.push(semantic.basis);
      }else missing.push('尚未完成独立原文复核');
      reasons.push(...anomalies,...missing);
      checks[metric]={state:anomalies.length?'anomaly':missing.length?'pending':'passed',reasons:[...new Set(reasons)],basis,
        rule_state:anomalies.length?'anomaly':missing.some(r=>r!=='尚未完成独立原文复核')?'pending':'passed',
        semantic_state:semanticValid?(anomalies.includes('独立原文复核结果与当前计算结果不符')?'anomaly':'passed'):'pending',
        semantic:semanticValid?semantic:null};
    }
    records.push({task:String(record.task),revision:record.revision,body_sha256:record.original_sha256,question_sha256:record.question_sha256,checked_at:checkedAt,validation_version:validationVersion,metric_version:policy.version,
      source:{reputation_code:record.reputation_code,source_sentiment:record.source_sentiment,source_semantics:record.source_semantics,source_citation:record.citation,platform_rank:record.platform_rank??null},
      calculated:{prompt_named:ctx.geoPromptNamed(row,data),mention:own,brand_positions:row.brand_positions,first:row.first,sentiment:record.sentiment,formal:row.links?.Kalodata},checks});
  }
  const reviewed=records.filter(r=>Object.values(r.checks).some(c=>c.semantic)).length;
  return {version:validationVersion,checked_at:checkedAt,scope:'规则已检查'+records.length+'条；独立全文复核'+reviewed+'条。其他语义待校验。',uncovered:'未逐条独立复核的语义判断保留待校验；平台排名不作为正文首位',records};
}
function validation(data,selection={}){
  const ctx=policy.create(data),rows=rowsFor(data,selection),index=new Map((data.metric_validation?.records||[]).map(r=>[r.task+':'+r.revision,r]));
  return Object.entries(validationLabels).map(([key,label])=>{
    const records=[];let hits=0,anomaly=0,pending=0,notApplicable=0,applicabilityUnknown=0;
    for(const row of rows){
      const original=ctx.geoPromptRecord(row,data),id=String(row.task)+':'+(row.revision||original.revision||''),entry=index.get(id);
      let applicability='applicable',excludedReason='';const named=ctx.geoPromptNamed(row,data);
      if(!ctx.geoAnalysisRows([row],data).length){applicability='not_applicable';excludedReason='该版本已有人工排除决定';}
      else if(['mention','first'].includes(key)&&named===true){applicability='not_applicable';excludedReason='实际题文已点名Kalodata，按原指标定义排除';}
      else if(['mention','first'].includes(key)&&named===null){applicability='unknown';excludedReason='题文点名状态未确认';}
      else if(key==='sentiment'&&row.brand_eligible?.Kalodata===1&&row.mentions?.Kalodata===0&&!original.sentiment_conflict){applicability='not_applicable';excludedReason='未提及Kalodata，不进入口碑指标';}
      else if(key==='sentiment'&&(row.brand_eligible?.Kalodata!==1||row.mentions?.Kalodata!==1)){applicability='unknown';excludedReason='是否提及品牌尚待核查';}
      const valid=entry?.validation_version===validationVersion&&entry.metric_version===policy.version&&entry.body_sha256===original.original_sha256&&entry.question_sha256===original.question_sha256;
      const check=valid?entry.checks?.[key]:null,state=check?.state||'pending';
      if(applicability==='not_applicable')notApplicable++;else if(applicability==='unknown')applicabilityUnknown++;else if(state==='passed')hits++;else if(state==='anomaly')anomaly++;else pending++;
      records.push({task:String(row.task),revision:original.revision||'',q:original.q||'',applicability,state,reason:excludedReason||check?.reasons?.join('；')||'尚未执行本版本校验',basis:check?.basis||[],checked_at:entry?.checked_at||null,validation_version:valid?entry.validation_version:validationVersion,rule_state:check?.rule_state||'pending',semantic_state:check?.semantic_state||'pending'});
    }
    const n=hits+anomaly+pending;
    return {key,label,hits,n,anomaly,pending,notApplicable,applicabilityUnknown,value:ratio(hits,n),records,version:validationVersion};
  });
}
function review(data,catalog){
  const known=new Map((catalog?.records||[]).map(q=>[q.id,q])),ctx=policy.create(data),rows=new Map((data.rows||[]).map(r=>[String(r.task),r]));
  const issues=new Map(),gaps=new Map();
  const add=(record,type,reason,quote='',basis='',state='疑似，需复核',lane='issue')=>{
    const target=lane==='gap'?gaps:issues,key=String(record.task)+':'+(record.revision||'');if(!target.has(key))target.set(key,{task:String(record.task),revision:record.revision||'',q:record.q||'',types:[],reasons:[],quotes:[],basis:[],state});
    const issue=target.get(key);for(const [field,value] of [['types',type],['reasons',reason],['quotes',quote],['basis',basis]])if(value&&!issue[field].includes(value))issue[field].push(value);
  };
  const gap=(record,type,reason,quote='',basis='')=>add(record,type,reason,quote,basis,'资料或关联待补','gap');
  const records=new Map(),byTask=new Map();
  for(const record of data.answer_details?.records||[]){if(!record.task)continue;records.set(String(record.task)+':'+(record.revision||''),record);byTask.set(String(record.task),record);}
  // Unmatched/quality entries are indexes into the same answers, not extra empty originals.
  for(const record of [...(data.unmatched_answers||[]),...(data.answer_details?.quality_originals||[])])if(record.task&&!byTask.has(String(record.task))){records.set(String(record.task)+':'+(record.revision||''),record);byTask.set(String(record.task),record);}
  for(const record of records.values()){
    const body=text(record.body),row=rows.get(String(record.task)),question=known.get(record.q);
    const linkReview=record.association?.link_review;
    const reviewedLink=record.association?.match_method==='confirmed_mapping'&&linkReview?.decision==='confirmed'
      &&linkReview.answer_revision===record.revision&&linkReview.actual_prompt===record.text
      &&linkReview.question_number===question?.id&&linkReview.bank_question_version===question?.version&&linkReview.bank_prompt===question?.prompt;
    if(!questionNumbers(record).length)gap(record,'题库关联','题号未能唯一关联',record.text||'','保留来源问题、候选号及关联原因，不编造题号');
    else if(record.q&&!question)gap(record,'题库关联','来源题号不在本次题库',record.text||'','本次飞书题库');
    else if(question&&record.text&&question.prompt&&record.text.trim().normalize('NFKC')!==question.prompt.trim().normalize('NFKC')&&!(record.association?.match_method==='unique_typography'&&record.association.bank_question_version===question.version)&&!reviewedLink)gap(record,'题库关联','该题号的实际题文与当前题库不同',record.text,'可能是历史题目版本，需先查版本，不能直接判成错题');
    if(question&&record.market_context?.target_market&&record.market_context.target_market!==question.market)add(record,'题库关联','记录的题库目标国家与题号所属国家不一致',record.text||'','只核对同含义字段；跨国标签本身不当作错误');
    if(record.association?.status==='conflict')add(record,'题库关联','来源题号与实际题文的关联存在冲突',record.text||'',record.association.reason||'以可靠ID和对应题目版本核对，不自动换号');
    if(!body.trim()&&(!data.batch?.overview_only||record.original_loaded))add(record,'正文或记录','回答正文未取得','','缺失不等于没有提及');
    else if(/^(?:HTTP\s*[45]\d\d|Too Many Requests|Internal Server Error|Traceback \(most recent call last\)|Sorry, something went wrong\.)/i.test(body.trim()))add(record,'正文或记录','正文为错误信息',body.slice(0,700),'来源正文');
    if(record.identity_conflict?.length)add(record,'正文或记录','来源身份字段存在冲突',record.text||'',record.identity_conflict.join('；'));
    const knownSentiment=new Set(['positive','negative','mixed','neutral','not_mentioned']);
    if(knownSentiment.has(record.source_sentiment)&&record.sentiment&&record.source_sentiment!==record.sentiment&&(knownSentiment.has(record.sentiment)||record.sentiment_conflict))add(record,'平台判断','平台口碑标签与本站正文品牌识别不同',body,'平台原值：'+record.source_sentiment+'；本站结果：'+record.sentiment+'。需核对代称、仅链接或表格连写，不能直接认定平台标错');
    if(record.reputation_code===0&&row?.mentions?.Kalodata===1)add(record,'平台判断','来源口碑标为未提及，正文却出现品牌',body,'仅标记来源判断冲突，不自动排除提及');
    if(row?.unknown_reasons)for(const key of ['mention','position','sentiment','citation'])for(const reason of [row.unknown_reasons[key]].flat().filter(v=>typeof v==='string'&&v))gap(record,'判断资料',reason,'','未知不等于回答错误');
  }
  for(const item of data.quality?.records||[]){
    const record=byTask.get(String(item.task));if(!record)continue;
    if(item.kind&&item.quote)add(record,'正文或记录',item.kind,item.quote,'已有逐条原文自查线索，仍需核对全文');
    else if(item.status==='invalid')add(record,'正文或记录',item.reason||'来源记录无效',item.fragment||'','来源质量检查');
    else if(item.reason&&/长度|篇幅/.test(item.reason))gap(record,'长度提示',item.reason,'','单纯长度变短不作为回答错误');
  }
  for(const item of data.answer_audit?.issues||[]){
    const record=[...records.values()].find(r=>String(r.task)===String(item.task)&&(!item.revision||r.revision===item.revision));if(!record)continue;
    add(record,item.type||item.types?.join(' / ')||'正文或记录',item.reason||item.reasons?.join('；')||item.label||'来源已有核查标记',item.quote||item.quotes?.join('\n')||item.fragment||item.snippet||'',Array.isArray(item.basis)?item.basis.join('；'):item.basis||item.version||'',item.state||'疑似，需复核');
  }
  for(const entry of data.metric_validation?.records||[])for(const [metric,check] of Object.entries(entry.checks||{})){
    if(check.state!=='anomaly')continue;const record=byTask.get(entry.task);if(!record||record.revision!==entry.revision)continue;
    add(record,'指标校验',validationLabels[metric]+'：'+check.reasons.filter(r=>r!=='尚未完成独立原文复核').join('；'),check.semantic?.quote||'',check.basis.join('；')||'逐条原始字段与计算字段核对；'+entry.validation_version,'发现校验异常，待定位修正方');
  }
  for(const item of data.answer_audit?.rule_issues||[]){
    const record=byTask.get(String(item.task));if(!record||record.revision!==item.revision||record.original_sha256!==item.body_sha256)continue;
    const key=String(record.task)+':'+record.revision,existing=issues.get(key);
    if(!existing)issues.set(key,{...item});
    else for(const field of ['types','reasons','quotes','basis'])existing[field]=[...new Set([...existing[field],...(item[field]||[])])];
  }
  const originalAnomalies=[...records.values()].filter(r=>!questionNumbers(r).length).map(record=>{
    const existing=issues.get(String(record.task)+':'+(record.revision||''));
    return {task:String(record.task),revision:record.revision||'',q:'',types:['题号未确定',...(existing?.types||[])],
      reasons:[record.association?.reason||record.match_reason||'题号未能唯一关联',...(existing?.reasons||[])],quotes:existing?.quotes||[],basis:existing?.basis||['本次题库与来源题文关联结果'],
      state:existing?.state||'题号未确定，待核对原文',candidate_numbers:record.association?.candidate_numbers||[],has_other_issue:!!existing};
  });
  return {records:[...records.values()],issues:[...issues.values()],originalAnomalies,gaps:[...gaps.values()],checked:records.size,method:'全量规则核对；疑点另读完整上下文。资料缺口不等于回答错误，未检出不等于全文语义核实正确'};
}
function actionEvidenceStatus(data,plan){
  const index=new Map((data.answer_details?.records||[]).map(r=>[String(r.task),r])),reasons=[];
  if(!plan.evidence?.length)reasons.push('行动没有对应回答依据');
  for(const evidence of plan.evidence||[]){
    const record=index.get(String(evidence.task));
    if(!record||!evidence.revision||record.revision!==evidence.revision){reasons.push('依据回答版本未对应');continue;}
    if(!policy.create(data).geoAnalysisRows([record],data).length)reasons.push('依据回答版本已从当前分析排除');
    if(!questionNumbers(record).length)reasons.push('依据题号未确定');
    if(record.identity_conflict?.length||record.association?.status==='conflict')reasons.push('依据身份或题文关联冲突');
    if(record.status!=='ok')reasons.push('依据回答状态尚未明确');
    if(record.body?.trim()){
      if(/^(?:HTTP\s*[45]\d\d|Too Many Requests|Internal Server Error|Traceback \(most recent call last\)|Sorry, something went wrong\.)/i.test(record.body.trim()))reasons.push('依据正文为报错信息');
    }else if(!data.batch?.overview_only||!record.original_sha256||!data.answer_audit?.rule_complete)reasons.push('尚未完成完整原文核对');
    if((data.quality?.records||[]).some(q=>String(q.task)===String(record.task)&&(q.kind||q.status==='invalid')))reasons.push('依据正文存在未完成或采集异常');
    if((data.answer_audit?.rule_issues||[]).some(i=>String(i.task)===String(record.task)&&i.revision===record.revision&&i.body_sha256===record.original_sha256&&(i.types||[]).includes('正文或记录')))reasons.push('依据正文或来源记录异常');
  }
  return {usable:!reasons.length,reasons:[...new Set(reasons)]};
}
return {names:policy.names,labels,countries,region,rowsFor,formalUrls,summary,comparison,review,validation,validateRecords,validationVersion,validationStates,excelFields,actionEvidenceStatus,answerbitTagGroups,questionNumbers};
});

(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GeoMetricPolicy=api;})(globalThis,function(){
'use strict';
const version='geo-metrics/2026-11-27.1';
const names=['品牌提及率','AI回答首位率','AI声量份额','品牌口碑分布','Answerbit口碑关键词排行','官网正式引用率','官网栏目引用排行','较上批变化'];
function create(D,filters=()=>({m:[]})){
const GEO_METRIC_VERSION=version;
const sum=(rows,fn)=>rows.reduce((n,r)=>n+fn(r),0),total=rows=>sum(rows,r=>r.n||0);
function selectedBrands(f=filters(),data=D){return [...new Set(Object.entries(data.competitors).filter(([m])=>!f.m.length||f.m.includes(m)).flatMap(([,brands])=>brands))];}
const GEO_SAMPLE_VERSION='kalodata-unprompted/1';
const geoPromptIndexes=new WeakMap();
function geoPromptRecord(row,data=D){
  if(!geoPromptIndexes.has(data))geoPromptIndexes.set(data,new Map((data.answer_details?.records||[]).map(record=>[String(record.task),record])));
  return geoPromptIndexes.get(data).get(String(row.task))||row;
}
const GEO_COUNTRY_SCOPE_VERSION='answerbit-country-tags/1';
const geoCountryLabels={'美国':'US','英国':'GB','德国':'DE','法国':'FR','中国':'CN','泰国':'TH','越南':'VN','印尼':'ID','印度尼西亚':'ID','马来西亚':'MY','日本':'JP','韩国':'KR','新加坡':'SG'};
// Statistical labels never change d[0], original ownership, or any authorization index.
function geoStatisticalMarkets(row,data=D){
  const d=Array.isArray(row)?row:row.d,record=Array.isArray(row)?null:geoPromptRecord(row,data);
  const raw=record?.answerbit_tags||record?.tags;
  const names=Array.isArray(raw)?raw.filter(tag=>tag&&tag.tag_type!==3).map(tag=>tag.tag_name):(d?.[5]||[]).map(id=>data.tags?.[id]||id);
  const tagged=[...new Set(names.map(name=>geoCountryLabels[name]).filter(Boolean))];
  const countries=tagged.length?tagged:d?.[0]?[d[0]]:[];
  return countries.filter(code=>Object.hasOwn(data.markets||{},code)).sort();
}
function geoCountryMatches(row,selected,data=D){return !selected.length||geoStatisticalMarkets(row,data).some(code=>selected.includes(code));}
function geoStatisticalCountryLabel(row,data=D){return geoStatisticalMarkets(row,data).map(marketName).join('、')||'国家待确定';}
function geoUniqueRows(rows,data=D){
  const seen=new Set();
  return rows.filter(row=>{
    if(!row.task||row.n>1)return true;
    const key=JSON.stringify([String(row.task),row.revision||geoPromptRecord(row,data).revision||null]);
    if(seen.has(key))return false;seen.add(key);return true;
  });
}
function geoPromptNamed(row,data=D){
  const record=geoPromptRecord(row,data),text=record.text;
  if(typeof text!=='string'||!text.trim()||record.identity_conflict?.length)return null;
  const basis=row.own_prompt_basis??record.own_prompt_basis;
  const named=row.own_prompt_named??record.own_prompt_named;
  if(['source','confirmed_mapping'].includes(basis)&&typeof named==='boolean')return named;
  if(Object.hasOwn(row,'own_prompt_named')||Object.hasOwn(record,'own_prompt_named'))return null;
  // Old snapshots retain the original prompt and its independently calculated flag.
  // A missing prompt, inferred bank text, or unresolved source identity never means "not named".
  if(!['source','confirmed_mapping'].includes(record.prompt_origin)||record.status!=='ok'||record.identity_conflict?.length)return null;
  const flag=record.d?.[4];return flag===0?false:flag===1?true:null;
}
function geoAnswerReview(row,data=D){
  const revision=row.revision||geoPromptRecord(row,data).revision;
  if(!row.task||!revision)return null;
  const key=JSON.stringify([String(row.task),revision]);
  const local=typeof window!=='undefined'?window.geoAnswerReviews:null,decisions=data.answer_reviews;
  const current=local?.get?.(key)||(typeof decisions?.get==='function'?decisions.get(key):decisions?.[key]);
  if(current)return current;
  return row.analysis_review?.revision===revision?row.analysis_review:null;
}
function geoAnalysisIncluded(row,data=D){return geoAnswerReview(row,data)?.decision!=='exclude';}
function geoAnalysisRows(rows,data=D){return geoUniqueRows(rows,data).filter(row=>geoAnalysisIncluded(row,data));}
function geoMetricPopulation(rows,data=D){
  const source=geoAnalysisRows(rows,data),selected=[];let excludedNamed=0,promptUnknown=0;
  for(const row of source){const named=geoPromptNamed(row,data);if(named===false)selected.push(row);else if(named===true)excludedNamed+=row.n;else promptUnknown+=row.n;}
  return {rows:selected,total:total(source),population:total(selected),excluded_named:excludedNamed,prompt_unknown:promptUnknown,...(source.length!==rows.length?{review_excluded:total(rows)-total(source)}:{})};
}
function geoCurrentCitationRecord(row,data=D){
  const state=data.current_citations;
  if(!row.task||!state?.complete||state.rule_version!=='answerbit-native-citations/2026-11-30.1'||typeof state.records?.get!=='function')return null;
  const revision=row.revision||geoPromptRecord(row,data).revision;
  return revision?state.records.get(String(row.task)+':'+revision)||null:null;
}
function geoCurrentCitation(row,brand,data=D){
  if(row.n!==1)return null;
  const value=geoCurrentCitationRecord(row,data)?.formal?.[brand];
  if(!value||![value.hits,value.n,value.unknown].every(n=>Number.isInteger(n)&&n>=0&&n<=1)||value.hits>value.n||value.n+value.unknown!==1)return null;
  return value;
}
function geoMetricStats(rows,metric='mention',brand='Kalodata',data=D,brands=selectedBrands(filters(),data)){
  let hits=0,n=0,unknown=0;const eligibleIds=[];
  const reviewed=geoAnalysisRows(rows,data),main=['mention','first','voice','rank'].includes(metric),population=main?geoMetricPopulation(rows,data):{rows:reviewed,total:total(reviewed),population:total(reviewed),excluded_named:0,prompt_unknown:0,...(reviewed.length!==rows.length?{review_excluded:total(rows)-total(reviewed)}:{})};
  const selected=[...new Set(brands)],current=population.rows.filter(r=>r.metric_version===GEO_METRIC_VERSION);
  const eligible=row=>{if(row.n===1&&row.task){const record=geoPromptRecord(row,data);eligibleIds.push(String(row.task)+':'+(row.revision||record.revision||''));}else eligibleIds.push(null);};
  for(const r of current){
    const brandKnown=b=>(r.brand_scope||[]).includes(b)&&(r.brand_eligible?.[b]??r.eligible?.mention)===1;
    if(metric==='mention'){if(!brandKnown(brand)){unknown+=r.n;continue;}eligible(r);n+=r.n;hits+=r.mentions[brand]||0;continue;}
    if(metric==='formal'){const verified=geoCurrentCitation(r,brand,data);if(verified){hits+=verified.hits;n+=verified.n;unknown+=verified.unknown;if(verified.n)eligible(r);continue;}const link=r.links?.[brand];if(!link?.[3]){unknown+=r.n;continue;}eligible(r);n+=link[3];hits+=link[2];continue;}
    if(metric==='sentiment'){if(!r.eligible?.sentiment){unknown+=r.n;continue;}eligible(r);n+=r.eligible.sentiment;hits+=r.sent.positive||0;continue;}
    if(!selected.length||!selected.includes(brand)||!selected.every(brandKnown)){unknown+=r.n;continue;}
    if(metric==='voice'){eligible(r);for(const b of selected)n+=r.mentions[b]||0;hits+=r.mentions[brand]||0;continue;}
    if(!r.eligible?.position||!r.brand_positions){unknown+=r.n;continue;}
    const order=selected.filter(b=>Number.isFinite(r.brand_positions[b])).sort((a,b)=>r.brand_positions[a]-r.brand_positions[b]||a.localeCompare(b));
    const rank=order.indexOf(brand)+1;
    if(metric==='first'){eligible(r);n+=r.n;if(rank===1)hits+=r.n;}
    else if(metric==='rank'&&rank){eligible(r);n+=r.n;hits+=rank*r.n;}
  }
  unknown+=population.population-total(current)+population.prompt_unknown;
  return {hits,n,unknown,total:population.total,population:population.population,...(population.review_excluded?{review_excluded:population.review_excluded}:{}),excluded_named:population.excluded_named,prompt_unknown:population.prompt_unknown,eligibility_unknown:unknown-population.prompt_unknown,
    value:n?hits/n*(metric==='rank'?1:100):null,version:GEO_METRIC_VERSION,sample_version:GEO_SAMPLE_VERSION,brands:selected,
    ...(metric==='formal'&&data.current_citations?.complete?{citation_rule_version:data.current_citations.rule_version}:{}),
    eligible_ids:eligibleIds.filter(Boolean),cohort_key:eligibleIds.length&&eligibleIds.every(Boolean)?JSON.stringify(eligibleIds.slice().sort()):null};
}
function geoSentimentSummary(rows,data=D){
  const keys=['positive','negative','mixed','neutral'],counts=Object.fromEntries(keys.map(k=>[k,0]));
  let n=0,mentioned=0,absent=0,unknown=0,refused=0;
  for(const r of geoAnalysisRows(rows,data)){const known=r.brand_eligible?.Kalodata===1,present=known&&r.mentions?.Kalodata===1||r.eligible?.sentiment===1;if(present)mentioned+=r.n;else if(known&&!r.sent?.unknown){absent+=r.n;if(r.response_kind==='refusal')refused+=r.n;}if(present&&r.eligible?.sentiment){for(const k of keys)counts[k]+=r.sent[k]||0;n+=r.eligible.sentiment;}else if(present||!known||r.sent?.unknown)unknown+=r.n;}
  return {keys,counts,n,mentioned,absent,unknown,refused};
}
function geoSentimentGroups(rows,data=D){
  return [{id:'unnamed',title:'未点名 Kalodata',named:false},{id:'named',title:'已点名 Kalodata',named:true},{id:'unknown',title:'原题待判断',named:null}]
    .map(group=>({...group,rows:rows.filter(row=>geoPromptNamed(row,data)===group.named)}));
}

return {selectedBrands,geoPromptRecord,geoStatisticalMarkets,geoCountryMatches,geoUniqueRows,geoPromptNamed,geoAnalysisRows,geoMetricPopulation,geoMetricStats,geoSentimentSummary,geoSentimentGroups};
}
return {version,names,create};
});

const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const api=require('./overview-data.js');
const [input,output,reviews]=process.argv.slice(2);
if(!input||!output)throw new Error('Usage: node validate-bundle.cjs input.json output.json [independent-reviews.json]');
const bundle=JSON.parse(fs.readFileSync(input)),data=bundle.data||bundle,sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const seen=new Set();
for(const record of data.answer_details.records){
 const key=JSON.stringify([record.task,record.revision]);assert(!seen.has(key),'重复回答版本');seen.add(key);
 assert.equal(typeof record.body,'string','原文缺失');assert.equal(typeof record.text,'string','题文缺失');
 assert.equal(sha(record.body),record.original_sha256,'原文指纹不符');record.question_sha256=sha(record.text);
}
data.metric_validation=api.validateRecords(data,reviews?JSON.parse(fs.readFileSync(reviews)):[]);
assert.equal(data.metric_validation.records.length,seen.size,'逐条结果不完整');
for(const item of api.validation(data))assert.equal(item.hits+item.anomaly+item.pending,item.n);
const temp=output+'.validating';fs.writeFileSync(temp,JSON.stringify(bundle));fs.renameSync(temp,output);
console.log(JSON.stringify({records:seen.size,version:api.validationVersion}));

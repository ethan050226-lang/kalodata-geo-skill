const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../assets/current'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function build(catalog,view={}){
 assert(Array.isArray(catalog?.records)&&catalog.records.length,'需要已核对的私有题库；不使用样例或空题库替代。');
 const read=name=>fs.readFileSync(path.join(assets,name),'utf8');let html=read('workbench.html');
 html=html.replace(/(<script id="question-bank-data" type="application\/json">)[\s\S]*?(<\/script>)/,(_,a,b)=>a+JSON.stringify(catalog).replace(/</g,'\\u003c')+b);
 html=html.replace('<!-- GEO_STYLES -->','<style>'+read('overview.css')+'</style>');
 const programs=['metric-policy.js','overview-data.js','overview.js','question-banks.js','materials.js','bank-audit.js'].map(name=>'<script type="application/x-geo-program"'+(['materials.js','bank-audit.js'].includes(name)?' data-geo-owner':'')+'>'+read(name).replace(/<\/script/gi,'<\\/script')+'</script>').join('');
 const config='<script id="geo-view-config" type="application/json">'+JSON.stringify(view).replace(/</g,'\\u003c')+'</script>';
 return html.replace('<!-- GEO_PROGRAMS -->',config+programs+'<script>'+read('overview-bootstrap.js').replace(/<\/script/gi,'<\\/script')+'</script>');
}
if(require.main===module){const [out,bank]=process.argv.slice(2);if(!out||!bank)throw new Error('Usage: node build-dashboard.cjs private-output.html private-bank.json');
 const html=build(JSON.parse(fs.readFileSync(bank))),digest=sha(html);if(fs.existsSync(out))assert.equal(sha(fs.readFileSync(out)),digest,'输出已有不同内容，换一个隔离候选路径，不覆盖正式文件。');else{const temp=out+'.building';fs.writeFileSync(temp,html,{mode:0o600,flag:'wx'});fs.renameSync(temp,out);}
 console.log(JSON.stringify({status:'candidate_built_requires_authenticated_backend',output:out,sha256:digest,bytes:Buffer.byteLength(html),published:false,acceptance:'not_executed'}));}
module.exports={build};

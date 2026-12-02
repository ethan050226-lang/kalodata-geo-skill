"""Agent-owned manual pull. No user-exported SQLite is a prerequisite."""
import argparse, hashlib, json, os, shutil, subprocess, sys, uuid
from pathlib import Path
from answerbit import operator_credentials, question_bank_url, load_bank, MARKETS
from feishu_bank import fetch_bank
from archive import require, write_atomic


def current(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--plan',type=Path,default=Path('.trial/current-plan.json'),help='Agent依据已确认任务维护的私有配置，不要求用户提供')
    p.add_argument('--workdir',type=Path,default=Path('.trial/current-run'))
    args=p.parse_args(argv); require(args.plan.is_file(),'Agent须先按当前对话写入国家、任务用途、来源ID范围及日期的私有执行计划；不能向用户索取SQLite')
    plan=json.loads(args.plan.read_text())
    if not plan.get('request_id'):
        plan['request_id']=str(uuid.uuid4());write_atomic(args.plan,json.dumps(plan,ensure_ascii=False).encode());os.chmod(args.plan,0o600)
    key,brand=operator_credentials(); url=question_bank_url(key)
    require(url,'Agent应检查已有私有题库连接；缺少资源时报告具体连接缺项，不要求用户导出题库')
    args.workdir.mkdir(parents=True,exist_ok=True,mode=0o700); bank=args.workdir/'bank.xlsx';receipt=fetch_bank(url,bank)
    version,questions,prompts=load_bank(bank)
    from openpyxl import load_workbook
    book=load_workbook(bank,read_only=True,data_only=True); records=[];reverse={number:prompt for prompt,numbers in prompts.items()for number in numbers}
    for sheet in book:
        if sheet.title not in MARKETS:continue
        sheet.reset_dimensions();values=sheet.iter_rows(values_only=True);header=next(values,())
        for values_row in values:
            raw=dict(zip(header,values_row));number=raw.get('编号')
            if number not in questions:continue
            market,category,*_=questions[number];prompt=reverse[number]
            raw={str(k):v.isoformat()if hasattr(v,'isoformat')else v for k,v in raw.items()if k is not None}
            prior=next((raw[k]for k in ('修订前题文','修改前问题','原题文','旧题文')if isinstance(raw.get(k),str)),None)
            records.append({'id':number,'market':market,'category':category,'prompt':prompt,'version':hashlib.sha256(json.dumps([number,prompt,category,prior],ensure_ascii=False,separators=(',',':')).encode()).hexdigest(),'tier':number.split('-')[0],'previous_prompt':prior,'tags':[],'raw':raw})
    book.close();plan['catalog']={'version':version,'records':records,'source_url':url};plan['bank_receipt']=receipt
    # Recover prior originals/reviews from this Agent's existing private state when present.
    previous=plan.setdefault('previous_bundles',{})
    for batch in plan['batches']:
        saved=args.workdir/(batch['code']+'.json')
        if saved.is_file():plan.setdefault('previous_bundle_files',{})[batch['code']]=str(saved.resolve())
    prepared=args.workdir/'prepared-plan.json';write_atomic(prepared,json.dumps(plan,ensure_ascii=False).encode());os.chmod(prepared,0o600)
    node=shutil.which('node');require(node,'Agent运行环境缺少Node；不是用户数据文件缺失')
    environment=dict(os.environ,ANSWERBIT_API_KEY=key,ANSWERBIT_BRAND_ID=brand)
    return subprocess.run([node,str(Path(__file__).parent/'skill/geo-sampling/scripts/run-current.cjs'),str(prepared),str(args.workdir)],env=environment).returncode

if __name__=='__main__':raise SystemExit(current())

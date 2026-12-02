"""Default Skill entry: refresh validated data, then deduplicate and stage Feishu delivery."""
import argparse
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import sqlite3

from archive import ArchiveError
import dashboard
from feishu_publish import load_config, publish, failure
from market_scope import default_selection, normalize_markets, scope_config
from publication import report


def preflight(bank, markets, default_markets=()):
    """Local prerequisite checks only. Never echo identifiers, URLs or credential values."""
    import answerbit
    markets = normalize_markets(markets)
    default_selection(default_markets, markets)
    key,_ = answerbit.operator_credentials()  # Do not open private publishing configuration before the Key gate.
    problems = []; publication_warnings = []
    if not answerbit.question_bank_url(key):
        problems.append('缺少在线题库私有配置；真实取数前必须核对最新版，本地缓存不能替代')
    try:
        config = load_config()
        missing = [k for k in ('folder_url','approved_members') if not config.get(k)]
        if missing: publication_warnings.append('飞书发布配置待补：'+'、'.join(missing))
    except (ArchiveError,OSError,ValueError):
        publication_warnings.append('飞书发布未配置或不可读；本地分析可独立运行')
    return {'status':'preflight_only','markets':markets,'blockers':problems,
            'publication_warnings':publication_warnings,
            'next_step':'补齐取数前置条件后再刷新' if problems else '继续数据校验；飞书发布缺项须一次列清，本地生成不等于在线交付完成',
            'verified':'仅核对本机配置；未请求Answerbit或飞书，平台权限和实时访问尚未验证'}


def run(bank, snapshot, output, options=(), *, markets=(), local_only=False):
    config = {}; batch = None
    try:
        markets = normalize_markets(markets)
        options = list(options)
        for market in markets:
            options.extend(['--market',market])
        errors = []
        with redirect_stdout(io.StringIO()):
            result = dashboard.main(['refresh',str(bank),str(snapshot),str(output),*options],status_callback=errors.append)
        if result:
            why = '读取或校验失败；请查看本次具体失败环节，不发布新版本'
            saved = errors[-1] if errors else {}
            if saved:
                why = saved['stage']+' / '+saved['error']
            if saved.get('stage') not in (None,'配置','只读凭证'):
                try: config = scope_config(load_config(), markets)
                except (ArchiveError,OSError,ValueError): pass
            return failure(config,'取数与数据校验',why,saved.get('requested_window')), 1
        data = dashboard.retained_data(output)[1]
        online = (data.get('bank_source') or {}).get('source') == 'feishu-live'
        batch = data['batch']
        local = {'dashboard':str(output.resolve()), 'snapshot':str(snapshot.resolve()), 'report':report(data)}
        needs_analysis=data.get('model_policy') and not data.get('core_findings')
        if needs_analysis:
            from core_findings import context
            from archive import write_atomic
            analysis_path=output.with_suffix('.analysis-context.json')
            write_atomic(analysis_path,json.dumps(context(data),ensure_ascii=False).encode())
            local['analysis_context']=str(analysis_path.resolve())
        blockers = []
        if not online:
            blockers.append('本次使用本地题库，未核实在线最新版；管理员配置 GEO_QUESTION_BANK_URL 后再发布')
        if local_only:
            if needs_analysis:
                return {'status':'local_ready_pending_analysis','local':local,
                        'next_step':'Agent继续分析同批上下文，用core_findings.py apply写入并校验后交付本地看板；用户选择仅本地，不上传飞书'},0
            return {'status':'local_ready','local':local,'publication':'用户选择仅本地，不上传飞书'}, 0
        try:
            config = scope_config(load_config(), markets)
            missing = [name for name in ('folder_url','approved_members') if not config.get(name)]
            if missing:
                blockers.append('飞书发布配置待补：'+ '、'.join(missing)+'；仅在获批私有环境配置，不发送实际值到聊天')
        except (ArchiveError,OSError,ValueError) as error:
            blockers.append(str(error) if isinstance(error,ArchiveError) else '飞书发布配置无法读取或解析')
        if blockers:
            next_step = '补齐发布连接后仅运行 feishu_publish.py，不重新取数'
            if needs_analysis:
                next_step = '先按同批分析上下文完成 core_findings.py apply，再' + next_step
            return {'status':'local_ready_pending_publication', 'local':local, 'blockers':blockers,
                    'delivery_status':'incomplete',
                    'next_step':next_step,
                    'publication':'未上传，未替换上一成功飞书版本；请管理员配置独立发布授权，勿在聊天发送凭证'}, 0
        if needs_analysis:
            return {'status':'local_ready_pending_analysis','local':local,'delivery_status':'incomplete',
                    'analysis_context':str(analysis_path.resolve()),
                    'next_step':'Agent继续读取同批分析上下文，分别分析总体及各国家核心发现，用core_findings.py apply写入并校验，再用feishu_publish.py发布；不要停在此处或重新取数'}, 0
        try:
            return publish(output,snapshot,config), 0
        except (ArchiveError,OSError,ValueError,KeyError,TypeError,sqlite3.Error) as error:
            why = str(error) if isinstance(error,ArchiveError) else '飞书发布配置、文件或响应异常'
            return {'status':'local_ready_pending_publication','local':local,
                    'delivery_status':'incomplete',
                    'next_step':'免下载交付未完成；按飞书交付规程修复或使用获准的界面辅助发布，仅复用本批结果，不默认重取或只发附件',
                    'publication_check':getattr(error,'publication_check',None),
                    'publication':failure(config,'飞书查重、上传或验收',why,batch)}, 0
    except (ArchiveError,OSError,ValueError,KeyError,TypeError,sqlite3.Error) as error:
        why = str(error) if isinstance(error,ArchiveError) else '本地配置、文件或数据库异常，保留上一成功入口'
        return failure(config,'自动交付',why,batch), 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bank',type=Path); parser.add_argument('snapshot',type=Path); parser.add_argument('output',type=Path)
    parser.add_argument('--begin'); parser.add_argument('--end'); parser.add_argument('--excel',type=Path)
    parser.add_argument('--market',action='append',required=True,help='本次获准交付的国家，可重复')
    parser.add_argument('--default-market',action='append',help='看板默认分析的运营国家，可重复；无偏好时传无偏好')
    parser.add_argument('--local-only',action='store_true',help='仅生成本地看板与简报，不调用飞书发布')
    parser.add_argument('--check',action='store_true',help='仅检查本机前置条件，不请求平台、不发布')
    args = parser.parse_args(); options = []
    for name in ('begin','end','excel'):
        if getattr(args,name) is not None: options.extend(['--'+name,str(getattr(args,name))])
    for market in args.default_market or ():
        options.extend(['--default-market',market])
    if args.check:
        try: result,code = preflight(args.bank,args.market,args.default_market),0
        except ArchiveError as error: result,code = {'status':'failed','stage':'运行前检查','reason':str(error)},1
    else:
        result, code = run(args.bank,args.snapshot,args.output,options,markets=args.market,local_only=args.local_only)
    print(json.dumps(result,ensure_ascii=False)); return code


if __name__ == '__main__':
    import sys
    if '--current' in sys.argv:
        from current_workflow import current
        raise SystemExit(current([x for x in sys.argv[1:] if x != '--current']))
    if '--legacy-diagnostics' not in sys.argv:
        print('旧版历史诊断入口，不能生成现行正式看板。请读取 skill/geo-sampling/SKILL.md。', file=sys.stderr)
        raise SystemExit(2)
    sys.argv.remove('--legacy-diagnostics')
    raise SystemExit(main())

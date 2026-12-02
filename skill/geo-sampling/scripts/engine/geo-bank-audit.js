"use strict";
Object.defineProperty(exports, "__esModule", {
    value: true
});
function _export(target, all) {
    for(var name in all)Object.defineProperty(target, name, {
        enumerable: true,
        get: Object.getOwnPropertyDescriptor(all, name).get
    });
}
_export(exports, {
    get ASSOCIATION_RULE_VERSION () {
        return ASSOCIATION_RULE_VERSION;
    },
    get MARKET_NAMES () {
        return MARKET_NAMES;
    },
    get associateQuestion () {
        return associateQuestion;
    },
    get auditQuestionBank () {
        return auditQuestionBank;
    },
    get normalizedMarket () {
        return normalizedMarket;
    },
    get parseQuestionSheetExport () {
        return parseQuestionSheetExport;
    },
    get questionTypographyKey () {
        return questionTypographyKey;
    },
    get sourceQuestionIdentity () {
        return sourceQuestionIdentity;
    },
    get sourceTime () {
        return sourceTime;
    },
    get validateBankBackup () {
        return validateBankBackup;
    }
});
const _nodecrypto = require("node:crypto");
const _geoanalysis = require("./geo-analysis");
const ASSOCIATION_RULE_VERSION = 'question-association/2026-12-02.1';
const MARKET_NAMES = {
    US: '美国',
    GB: '英国',
    DE: '德国',
    FR: '法国',
    CN: '中国',
    TH: '泰国',
    VN: '越南',
    ID: '印尼',
    MY: '马来西亚',
    JP: '日本',
    KR: '韩国',
    SG: '新加坡'
};
function normalizedMarket(value) {
    if (typeof value !== 'string') return null;
    const raw = value.trim(), code = raw.toUpperCase();
    if (code === 'UK') return 'GB';
    return MARKET_NAMES[code] || /^[A-Z]{2}$/.test(code) ? code : Object.keys(MARKET_NAMES).find((key)=>MARKET_NAMES[key] === raw) || null;
}
function questionTypographyKey(value) {
    const text = (0, _geoanalysis.normalizedQuestion)(value);
    if (!text || /https?:\/\/|www\.|`|<[^>]*>|[\r\n\t]/u.test(String(value))) return '';
    return text.replace(/[！-～]/gu, (c)=>String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[。‘’“”‐‑]/gu, (c)=>({
            '。': '.',
            '‘': "'",
            '’': "'",
            '“': '"',
            '”': '"',
            '‐': '-',
            '‑': '-'
        })[c]).replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{L}\p{N}])/gu, '$1').replace(/([\p{L}\p{N}])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '$1').replace(/\s*([,;:?!()\[\]])\s*/gu, '$1');
}
const indices = new WeakMap();
function index(bank) {
    const cached = indices.get(bank);
    if (cached) return cached;
    const value = {
        byId: new Map(),
        byText: new Map(),
        byTypography: new Map()
    };
    for (const question of bank){
        if (!question.id || !question.prompt) continue;
        value.byId.set(question.id, [
            ...value.byId.get(question.id) || [],
            question
        ]);
        const text = (0, _geoanalysis.normalizedQuestion)(question.prompt);
        value.byText.set(text, [
            ...value.byText.get(text) || [],
            question
        ]);
        const typography = questionTypographyKey(question.prompt);
        if (typography) value.byTypography.set(typography, [
            ...value.byTypography.get(typography) || [],
            question
        ]);
    }
    indices.set(bank, value);
    return value;
}
const string = (value)=>typeof value === 'string' ? value : '';
function sourceQuestionIdentity(observation) {
    const d = observation.detail || {}, l = observation.list;
    const sourceQueryId = string(d.query_id || l.query_id || d.prompt_id || l.prompt_id);
    return {
        sourceQueryId,
        sourceNamespace: d.query_id || l.query_id ? 'answerbit:query' : d.prompt_id || l.prompt_id ? 'answerbit:prompt' : observation.provider + ':question',
        sourceVersion: string(d.prompt_version ?? d.question_version ?? l.prompt_version ?? l.question_version)
    };
}
function associateQuestion(observation, bank, mappings = [], planned) {
    const d = observation.detail || {}, l = observation.list, r = observation.record || {}, lookup = index(bank);
    const source = sourceQuestionIdentity(observation);
    const actualPrompt = [
        d.query,
        d.prompt,
        ...l.prompt_inferred ? [] : [
            l.query_str
        ],
        ...observation.provider === 'answerbit' || l.prompt_inferred ? [] : [
            r.text
        ]
    ].find((value)=>typeof value === 'string' && value.trim()) || '';
    const declared = string(d.question_number || l.question_number || r.declared_q || r.q);
    const declaredOrigin = !declared ? 'none' : observation.provider === 'upload' ? 'import_declared' : l.question_number_origin === 'source' || d.question_number && d.question_number === declared ? 'source' : observation.provider === 'legacy' || l.question_number_origin === 'legacy_site' || r.q || r.declared_q ? 'legacy_site' : 'source';
    const declaredQuestions = lookup.byId.get(declared) || [];
    const scopeValues = [
        ...new Set([
            r.d?.[0],
            l.market,
            l.target_market,
            r.monitoring_market
        ].map(normalizedMarket).filter(Boolean))
    ];
    const executionValues = [
        ...new Set([
            d.zone,
            l.zone
        ].map(normalizedMarket).filter(Boolean))
    ];
    const conflicts = [];
    if (scopeValues.length > 1) conflicts.push('同语义的原监测目标市场字段不一致');
    if (executionValues.length > 1) conflicts.push('列表和详情的执行地区字段不一致');
    const plannedMarkets = [
        ...new Set((planned?.markets || []).map(normalizedMarket).filter(Boolean))
    ];
    const monitoringMarket = scopeValues.length === 1 ? scopeValues[0] : !scopeValues.length && plannedMarkets.length === 1 ? plannedMarkets[0] : null;
    const conditionViolations = [], conditionUnknowns = [];
    const check = (values, actual, label)=>{
        if (!values?.length) return;
        if (!actual) conditionUnknowns.push(label + '未返回');
        else if (!values.includes(String(actual))) conditionViolations.push(label + '不符合该任务预先约定范围');
    };
    check(plannedMarkets, monitoringMarket, '监测目标市场');
    check(planned?.languages, d.language || l.language || r.language, '回答语言');
    check(planned?.platforms, d.platform || l.platform || r.d?.[1], 'AI平台');
    const verifiedMapping = source.sourceQueryId && source.sourceVersion ? mappings.find((mapping)=>mapping && typeof mapping.evidence === 'string' && mapping.sourceNamespace === source.sourceNamespace && mapping.sourceQueryId === source.sourceQueryId && mapping.sourceVersion === source.sourceVersion && !!mapping.bankVersion && !!mapping.evidence.trim() && !!mapping.confirmedAt && (lookup.byId.get(mapping.businessNumber) || []).some((question)=>(0, _geoanalysis.normalizedQuestion)(question.prompt) === (0, _geoanalysis.normalizedQuestion)(mapping.prompt) && (!mapping.questionVersion || question.version === mapping.questionVersion))) : undefined;
    const restoredPrompt = !actualPrompt && verifiedMapping ? verifiedMapping.prompt : '';
    const prompt = actualPrompt || restoredPrompt, text = (0, _geoanalysis.normalizedQuestion)(prompt);
    const exact = lookup.byText.get(text) || [];
    const inScope = monitoringMarket ? exact.filter((question)=>normalizedMarket(question.market) === monitoringMarket) : exact;
    const formatting = !declared && !exact.length ? lookup.byTypography.get(questionTypographyKey(prompt)) || [] : [];
    const formattingScope = monitoringMarket ? formatting.filter((question)=>normalizedMarket(question.market) === monitoringMarket) : formatting;
    const candidates = exact.length ? inScope.length ? inScope : exact : formattingScope;
    const uniqueCandidates = [
        ...new Map(candidates.map((question)=>[
                question.id + ':' + (question.version || (0, _geoanalysis.normalizedQuestion)(question.prompt)),
                question
            ])).values()
    ];
    const declaredExact = declaredQuestions.filter((question)=>(0, _geoanalysis.normalizedQuestion)(question.prompt) === text);
    let question = null, status = 'pending', reason = null;
    if (!prompt) reason = '来源未返回题文，且没有稳定问题ID与版本的已确认映射';
    else if (declared) {
        if (declaredExact.length) {
            question = declaredExact.find((item)=>item.version === source.sourceVersion) || declaredExact[0];
            status = restoredPrompt ? 'restored' : 'matched';
        } else if (verifiedMapping && verifiedMapping.businessNumber === declared && (0, _geoanalysis.normalizedQuestion)(verifiedMapping.prompt) === text) {
            question = (lookup.byId.get(declared) || []).find((item)=>(0, _geoanalysis.normalizedQuestion)(item.prompt) === text) || null;
            status = restoredPrompt ? 'restored' : 'matched';
        } else {
            status = 'conflict';
            reason = '声明题号与实际题文／已确认历史版本不对应；候选不自动改号';
        }
    } else if (verifiedMapping && (0, _geoanalysis.normalizedQuestion)(verifiedMapping.prompt) === text) {
        question = (lookup.byId.get(verifiedMapping.businessNumber) || []).find((item)=>(0, _geoanalysis.normalizedQuestion)(item.prompt) === text) || null;
        status = restoredPrompt ? 'restored' : 'matched';
    } else if (new Set(uniqueCandidates.map((item)=>item.id)).size === 1 && (exact.length || uniqueCandidates.length === 1)) {
        question = uniqueCandidates[0];
        status = 'matched';
    } else reason = !uniqueCandidates.length ? '题文尚无唯一精确题库关联' : !exact.length && new Set(uniqueCandidates.map((item)=>item.id)).size === 1 ? '排版等价题文有多个历史版本，缺少可验证的版本依据' : '同题文有多个正式题号，缺少可验证范围或来源映射';
    // Same text in distinct country banks is a relation set, never a guessed target country or a new sample.
    const multiple = status === 'pending' && !declared && !monitoringMarket && !conflicts.length && exact.length > 1 && uniqueCandidates.length === new Set(uniqueCandidates.map((item)=>item.id)).size && uniqueCandidates.every((item)=>normalizedMarket(item.market) && item.version) && new Set(uniqueCandidates.map((item)=>normalizedMarket(item.market))).size === uniqueCandidates.length;
    const matchMethod = question ? !exact.length && formattingScope.length ? 'unique_typography' : verifiedMapping ? 'confirmed_mapping' : 'exact' : null;
    const linkedQuestions = (question ? [
        question
    ] : multiple ? uniqueCandidates : []).map((item)=>({
            number: item.id,
            question_version: item.version || null,
            market: normalizedMarket(item.market),
            method: matchMethod || 'exact'
        }));
    if (multiple) {
        status = 'linked_multiple';
        reason = null;
    }
    const targetMarket = question ? normalizedMarket(question.market) : null;
    const market = conflicts.length ? null : monitoringMarket || targetMarket;
    const rawTags = Array.isArray(d.tags) ? d.tags : Array.isArray(l.tags) ? l.tags : [];
    return {
        question,
        text,
        market,
        reason: reason || (conflicts.length ? conflicts.join('；') : null),
        association: {
            status,
            match_method: multiple ? 'multiple_exact' : matchMethod,
            linked_questions: linkedQuestions,
            declared_number: declared || null,
            declared_number_origin: declaredOrigin,
            candidate_numbers: [
                ...new Set(uniqueCandidates.map((item)=>item.id))
            ],
            source_query_id: source.sourceQueryId || null,
            source_namespace: source.sourceNamespace,
            source_question_version: source.sourceVersion || null,
            prompt_origin: actualPrompt ? 'source' : restoredPrompt ? 'confirmed_mapping' : 'missing',
            actual_prompt: actualPrompt || null,
            restored_prompt: restoredPrompt || null,
            effective_prompt: prompt,
            isolated: status === 'conflict',
            reason,
            bank_question_version: question?.version || null,
            rule_version: ASSOCIATION_RULE_VERSION
        },
        market_context: {
            target_market: targetMarket,
            declared_target_market: declaredQuestions.length === 1 ? normalizedMarket(declaredQuestions[0].market) : null,
            monitoring_market: monitoringMarket,
            statistical_market_source: market ? monitoringMarket ? 'monitoring_scope' : 'question_bank_target' : 'unknown',
            content_markets: Array.isArray(d.content_markets) ? d.content_markets : [],
            execution_zone: executionValues.length === 1 ? executionValues[0] : null,
            execution_zone_raw: {
                list: l.zone ?? null,
                detail: d.zone ?? null
            },
            monitoring_market_raw: {
                list: l.market ?? null,
                record: r.d?.[0] ?? null
            },
            language: d.language || l.language || r.language || null,
            raw_tags: rawTags,
            conflicts,
            planned_conditions: planned || null,
            condition_violations: conditionViolations,
            condition_unknowns: conditionUnknowns,
            condition_status: conditionViolations.length ? 'violated' : conditionUnknowns.length ? 'unknown' : planned ? 'satisfied' : 'not_constrained'
        }
    };
}
function sourceTime(observation) {
    const d = observation.detail || {}, l = observation.list, r = observation.record || {};
    const raw = d.generated_at ?? l.generated_at ?? observation.produced_at ?? d.date ?? l.date ?? r.source_date ?? r.d?.[2] ?? null;
    const timezone = string(d.timezone || l.timezone || d.time_zone || l.time_zone) || null;
    const result = {
        source_value: raw,
        source_timezone: timezone,
        beijing_time: null,
        day: null,
        precision: 'unknown',
        status: 'unknown',
        reason: ''
    };
    if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(raw + 'T00:00:00Z'))) {
        result.day = raw;
        result.precision = 'day';
        result.status = 'source_day';
        result.reason = '来源仅提供日期，未推定具体时刻或时区';
        return result;
    }
    let value = null;
    if (typeof raw === 'number' && Number.isFinite(raw)) value = raw < 1e12 ? raw * 1000 : raw;
    else if (typeof raw === 'string' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) value = raw;
    else if (typeof raw === 'string' && /^(Asia\/Shanghai|UTC\+08:00|\+08:00)$/.test(timezone || '') && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(raw)) value = raw.replace(' ', 'T') + '+08:00';
    if (value === null || !Number.isFinite(new Date(value).getTime())) {
        result.reason = raw ? '来源时间缺少可靠时区或格式无法解析' : '来源未提供回答产生时间';
        return result;
    }
    const date = new Date(value), parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(date);
    const get = (type)=>parts.find((part)=>part.type === type)?.value || '';
    result.day = get('year') + '-' + get('month') + '-' + get('day');
    result.beijing_time = result.day + 'T' + get('hour') + ':' + get('minute') + ':' + get('second') + '+08:00';
    result.precision = 'second';
    result.status = 'converted';
    return result;
}
function auditQuestionBank(bank, observations, options = {}) {
    const unique = new Map();
    for (const observation of observations)unique.set(observation.task_id, observation);
    const associations = [
        ...unique.values()
    ].map((observation)=>({
            answer_id: observation.task_id,
            answer_revision: observation.revision,
            ...associateQuestion(observation, bank, options.confirmedMappings, options.plannedConditions)
        }));
    const counts = {
        matched: 0,
        restored: 0,
        linked_multiple: 0,
        pending: 0,
        conflict: 0,
        unknown_market: 0,
        execution_field_conflict: 0
    };
    for (const item of associations){
        counts[item.association.status]++;
        if (!item.market) counts.unknown_market++;
        if (item.market_context.conflicts.some((reason)=>reason.includes('执行地区'))) counts.execution_field_conflict++;
    }
    const enabled = bank.filter((question)=>question.enabled === true), ids = new Set(bank.map((question)=>question.id));
    return {
        rule_version: ASSOCIATION_RULE_VERSION,
        bank_version: options.bankVersion || 'compiled_fallback',
        bank: {
            source_declared_total: null,
            actual_source_read_records: null,
            parsed_records: bank.length,
            unique_question_count: ids.size,
            enabled_question_count: bank.every((question)=>typeof question.enabled === 'boolean') ? new Set(enabled.map((question)=>question.id)).size : null,
            planned_question_count: null
        },
        answers: {
            actual_records: observations.length,
            unique_answer_ids: unique.size,
            duplicate_reads: observations.length - unique.size,
            ...counts
        },
        content_check_status: 'not_run',
        details: associations,
        signature: (0, _nodecrypto.createHash)('sha256').update(JSON.stringify(associations.map((item)=>[
                item.answer_id,
                item.answer_revision,
                item.association.status
            ]))).digest('hex')
    };
}
function parseQuestionSheetExport(raw, config) {
    const questions = [], pending = [];
    const sheets = [];
    for (const definition of config.sheets.filter((sheet)=>sheet.enabled)){
        const source = raw.sheets.find((sheet)=>sheet.name === definition.name), columns = definition.columns;
        if (!source || !columns || !definition.market) {
            pending.push({
                sheet: definition.name,
                row: 0,
                values: [],
                reason: '配置范围缺少工作表、列位置或目标市场映射'
            });
            continue;
        }
        let emptyRows = 0, headerRows = 0, noteRows = 0, validQuestions = 0;
        for (const [position, cells] of source.cells.entries()){
            const value = (column)=>typeof cells[column] === 'string' ? String(cells[column]) : cells[column] == null ? '' : String(cells[column]);
            if (!cells.some((cell)=>cell != null && String(cell).trim())) {
                emptyRows++;
                continue;
            }
            if (columns.headerRows.includes(position)) {
                headerRows++;
                continue;
            }
            const id = value(columns.id).trim(), prompt = value(columns.prompt), category = value(columns.category).trim();
            if (!id && !prompt.trim()) {
                noteRows++;
                continue;
            }
            if (!id || !prompt.trim()) {
                pending.push({
                    sheet: source.name,
                    row: position + 1,
                    values: cells,
                    reason: '题号或题文缺失，未自动补造'
                });
                continue;
            }
            questions.push({
                id,
                prompt,
                market: definition.market,
                category,
                sourceSheet: source.name,
                sourceRow: position + 1,
                sourceNamespace: config.sourceId,
                sourceVersion: raw.file_sha256 || undefined,
                tags: columns.tags.map((column)=>value(column)).filter(Boolean),
                previous_prompt: columns.previousPrompt === undefined ? '' : value(columns.previousPrompt),
                revision_note: columns.revisionNote === undefined ? '' : value(columns.revisionNote),
                raw: {
                    cells,
                    declaredGrid: source.declared_grid
                }
            });
            validQuestions++;
        }
        sheets.push({
            name: source.name,
            actualRows: source.cells.length,
            validQuestions,
            emptyRows,
            headerRows,
            noteRows,
            declaredGrid: source.declared_grid
        });
    }
    return {
        questions,
        pending,
        sheets,
        counts: {
            sourceDeclaredTotal: null,
            actualReadRows: sheets.reduce((sum, sheet)=>sum + sheet.actualRows, 0),
            actualReadRecords: questions.length + pending.filter((item)=>item.row > 0).length,
            parsedQuestionRecords: questions.length,
            uniqueQuestions: new Set(questions.map((question)=>question.id)).size,
            pendingRecords: pending.length,
            emptyRows: sheets.reduce((sum, sheet)=>sum + sheet.emptyRows, 0),
            headerRows: sheets.reduce((sum, sheet)=>sum + sheet.headerRows, 0),
            noteRows: sheets.reduce((sum, sheet)=>sum + sheet.noteRows, 0)
        },
        ignoredSheets: raw.sheets.filter((sheet)=>!config.sheets.some((definition)=>definition.enabled && definition.name === sheet.name)).map((sheet)=>sheet.name),
        scopeCompleteness: 'not_claimed',
        dimensionUsedAsReadBoundary: false
    };
}
function validateBankBackup(key, value) {
    if (!/^question-bank\/(?:config|current|source-status)\.json$/.test(key) && !/^question-bank\/(?:releases|previews|audits)\/[A-Za-z0-9:_.+-]+\.json$/.test(key)) throw new Error('题库备份路径无效');
    if (key.includes('..') || !value || typeof value !== 'object' || Array.isArray(value)) throw new Error('题库备份需为可识别对象');
    const data = value;
    if (key.endsWith('/current.json')) {
        if (typeof data.releaseId !== 'string' || !/^(?:[a-f0-9]{64}|compiled-[a-f0-9]{24})$/.test(data.releaseId) || typeof data.version !== 'string') throw new Error('题库正式版本指针无效');
    }
    if (key.includes('/releases/')) {
        if (typeof data.id !== 'string' || typeof data.version !== 'string' || !Array.isArray(data.questions) || !Array.isArray(data.history) || !Array.isArray(data.mappings)) throw new Error('题库版本缺少原题或历史');
        for (const question of [
            ...data.questions,
            ...data.history
        ]){
            if (!question || typeof question !== 'object' || typeof question.id !== 'string' || typeof question.prompt !== 'string') throw new Error('题库备份含无法识别的题目');
        }
    }
    if (key.endsWith('/config.json') && (typeof data.sourceId !== 'string' || !Array.isArray(data.sheets) || ![
        'snapshot',
        'incremental',
        'rolling'
    ].includes(String(data.readMode)))) throw new Error('题库读取配置备份无效');
    if (key.includes('/previews/') && (typeof data.id !== 'string' || typeof data.baseVersion !== 'string' || !Array.isArray(data.questions) || !data.input)) throw new Error('题库预览备份无效');
}

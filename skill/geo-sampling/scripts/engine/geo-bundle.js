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
    get KEYWORD_RULE_VERSION () {
        return KEYWORD_RULE_VERSION;
    },
    get answerKeywordFields () {
        return answerKeywordFields;
    },
    get bankPrompt () {
        return bankPrompt;
    },
    get buildBundle () {
        return buildBundle;
    },
    get digest () {
        return digest;
    },
    get identifyQuestion () {
        return identifyQuestion;
    },
    get keywordRecordSummary () {
        return keywordRecordSummary;
    },
    get markets () {
        return markets;
    },
    get observationView () {
        return observationView;
    },
    get sourceKey () {
        return sourceKey;
    },
    get taskKey () {
        return taskKey;
    }
});
const _nodecrypto = require("node:crypto");
const _questionindex = /*#__PURE__*/ _interop_require_default(require("./question-index"));
const _geoanalysis = require("./geo-analysis");
const _geobankaudit = require("./geo-bank-audit");
const _geobank = require("./geo-bank-schema");
const _geometrics = require("./geo-metrics");
const _geogroups = require("./geo-groups");
function _interop_require_default(obj) {
    return obj && obj.__esModule ? obj : {
        default: obj
    };
}
const KEYWORD_RULE_VERSION = 'answer-keywords/2026-11-29.1';
const digest = (value)=>(0, _nodecrypto.createHash)('sha256').update(stable(value)).digest('hex');
function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().filter((k)=>value[k] !== undefined).map((k)=>JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
    return JSON.stringify(value) ?? 'null';
}
const sourceKey = (id)=>'answerbit/answers/' + encodeURIComponent(id) + '.json';
const taskKey = (id)=>'monitoring/tasks/' + digest(id) + '.json';
const markets = _geobankaudit.MARKET_NAMES;
const bankPrompt = (number, bank = _questionindex.default)=>bank.find((question)=>question.id === number)?.prompt;
function identifyQuestion(observation, bank = _questionindex.default, confirmedMapping = [], planned) {
    return (0, _geobankaudit.associateQuestion)(observation, bank, confirmedMapping, planned);
}
function observationView(o, options = {}) {
    const found = identifyQuestion(o, options.questionBank, options.confirmedMappings, options.plannedConditions), c = (0, _geoanalysis.answerConditions)(o), l = o.list, d = o.detail || {}, r = o.record || {};
    const prompt = found.association.effective_prompt, time = (0, _geobankaudit.sourceTime)(o);
    return {
        task_id: o.task_id,
        query_id: d.query_id || d.prompt_id || l.query_id || l.prompt_id || null,
        q: found.question?.id || null,
        question_version: !prompt || l.prompt_inferred && found.association.prompt_origin !== 'confirmed_mapping' ? null : digest({
            prompt: (0, _geoanalysis.normalizedQuestion)(prompt),
            version: d.prompt_version ?? d.question_version ?? l.prompt_version ?? l.question_version ?? null
        }),
        text: prompt,
        source_zone: found.market_context.execution_zone,
        association: found.association,
        market_context: found.market_context,
        time_context: time,
        body: typeof d.llm_output === 'string' ? d.llm_output : typeof r.body === 'string' ? r.body : '',
        market: found.market,
        language: c.language,
        platform: c.platform,
        date: time.day,
        tags: Array.isArray(d.tags) ? d.tags : l.tags || [],
        source_title: (0, _geogroups.answerbitTitle)(o),
        sources: Array.isArray(d.formal_citations) ? d.formal_citations : Array.isArray(d.citations) ? d.citations : Array.isArray(d.links) ? d.links : Array.isArray(r.sources) ? r.sources : null,
        // Answerbit's detail API defines links as the indexed citation list.
        source_semantics: Array.isArray(d.formal_citations) || Array.isArray(d.citations) || o.provider === 'answerbit' && Array.isArray(d.links) || d.source_semantics === 'formal_citations' || r.source_semantics === 'formal_citations' ? 'formal_citations' : 'unknown',
        configuration: c.configuration,
        match_reason: found.reason,
        revision: o.revision,
        observed_at: o.observed_at,
        changed_at: o.changed_at,
        source_updated_at: o.source_updated_at,
        produced_at: o.produced_at,
        detail_checked_at: o.detail_checked_at || null,
        identity_conflict: o.identity_conflict || [],
        detail_current: o.provider !== 'answerbit' || !!o.detail && !!o.detail_checked_at && o.detail_list_fingerprint === o.source_list_fingerprint,
        last_error: o.last_error || null,
        analysis_state: l.analysis?.state ?? d.analysis?.state ?? (o.provider !== 'answerbit' ? 2 : null)
    };
}
function host(value) {
    try {
        const url = new URL(String(value));
        return [
            'http:',
            'https:'
        ].includes(url.protocol) ? url.hostname.toLowerCase().replace(/\.$/, '') : null;
    } catch  {
        return null;
    }
}
const hit = (hosts, domain)=>hosts.some((h)=>h === domain || h.endsWith('.' + domain));
function close(text, start, opening, closing) {
    let depth = 0;
    for(let i = start; i < text.length; i++){
        if (text[i - 1] === '\\') continue;
        if (text[i] === opening) depth++;
        else if (text[i] === closing && --depth === 0) return i;
    }
    return -1;
}
function bodyHosts(body) {
    const targets = [], refs = new Map();
    let text = body.replace(/^\s*(`{3,}|~{3,}).*?^\s*\1\s*$/gms, ' ').replace(/`+[^`]*`+/g, ' ').replace(/<(https?:\/\/[^<>\s]+)>/gi, ' $1 ').replace(/<(script|style|code|pre)\b[^>]*>.*?<\/\1\s*>/gis, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>.*?<\/a\s*>/gis, (_, href)=>{
        targets.push(href);
        return ' ';
    }).replace(/<[^>]*>/g, ' ');
    const destination = (s)=>s.trim().startsWith('<') ? s.trim().slice(1).split('>')[0] : s.trim().split(/\s/)[0];
    text = text.replace(/^ {0,3}\[([^\]\n]+)\]:[^\S\n]*(.*)$/gm, (_, label, url)=>{
        refs.set(label.trim().toLowerCase(), destination(url));
        return ' ';
    });
    let plain = '';
    for(let i = 0; i < text.length;){
        if (text[i] !== '[') {
            plain += text[i++];
            continue;
        }
        const end = close(text, i, '[', ']');
        if (end < 0) {
            plain += text[i++];
            continue;
        }
        const label = text.slice(i + 1, end), j = end + 1;
        let target, stop = j;
        if (text[j] === '(') {
            const e = close(text, j, '(', ')');
            if (e >= 0) {
                target = destination(text.slice(j + 1, e));
                stop = e + 1;
            }
        } else if (text[j] === '[') {
            const e = close(text, j, '[', ']');
            if (e >= 0) {
                target = refs.get((text.slice(j + 1, e) || label).trim().toLowerCase()) || '';
                stop = e + 1;
            }
        } else if (refs.has(label.trim().toLowerCase())) target = refs.get(label.trim().toLowerCase());
        if (target !== undefined) {
            if (!i || text[i - 1] !== '!') targets.push(target);
            plain += ' ';
            i = stop;
        } else {
            plain += text.slice(i, end + 1);
            i = end + 1;
        }
    }
    targets.push(...(plain.match(/https?:\/\/[^\s<>"'`\[\]）】，。；！？、]+/gi) || []).map((u)=>u.replace(/[.,;!?)\]}]+$/g, '')));
    return targets.map((u)=>host(u.startsWith('//') ? 'https:' + u : u)).filter(Boolean);
}
function answerKeywordFields(o, v, available) {
    const old = o.record || {}, bodyHash = digest(v.body), detail = o.detail || {};
    const nativeDetail = o.provider === 'answerbit', failed = v.analysis_state === 4 || !nativeDetail && old.keyword_state === 'failed';
    const ready = available && v.analysis_state === 2;
    const recordCurrent = old.body === v.body && (!old.revision || old.revision === o.revision) && (!old.keyword_revision || old.keyword_revision === o.revision) && (!old.keyword_body_hash || old.keyword_body_hash === bodyHash);
    const source = nativeDetail ? detail : recordCurrent ? old : {};
    const rawWords = nativeDetail ? source.brand_reputation_keywords : source.keywords;
    const rawGroups = nativeDetail ? source.brand_reputation_keyword_groups : source.keyword_groups;
    const present = rawWords !== undefined || rawGroups !== undefined;
    const wordsValid = rawWords === undefined || Array.isArray(rawWords) && rawWords.every((word)=>typeof word === 'string');
    const groupsValid = rawGroups === undefined || !!rawGroups && typeof rawGroups === 'object' && !Array.isArray(rawGroups) && Object.values(rawGroups).every((words)=>Array.isArray(words) && words.every((word)=>typeof word === 'string'));
    const usable = ready && !failed && present && wordsValid && groupsValid;
    const keywords = usable ? (rawWords || []).filter((word)=>word.trim()) : [];
    const groups = usable ? Object.fromEntries(Object.entries(rawGroups || {}).map(([key, words])=>[
            key,
            words.filter((word)=>word.trim())
        ])) : {};
    const malformed = ready && present && (!wordsValid || !groupsValid);
    const state = failed || malformed ? 'failed' : !usable ? 'not_returned' : keywords.length || Object.values(groups).some((words)=>words.length) ? 'returned' : 'extracted_empty';
    const reason = failed ? '来源关键词分析失败，保留未知' : malformed ? '来源关键词字段格式无效，保留未知' : !ready ? v.analysis_state !== 2 ? '来源尚未完成关键词分析' : '当前回答版本原文尚不可判定' : !nativeDetail && !recordCurrent ? '关键词未绑定当前回答版本' : !present ? '当前版本来源未返回关键词' : state === 'extracted_empty' ? '已分析，未提取到可靠关键词' : '';
    const localCurrent = ready && state !== 'failed' && old.body === v.body && (old.local_keyword_revision || old.revision) === o.revision && (!old.local_keyword_body_hash || old.local_keyword_body_hash === bodyHash);
    const rawLocal = Array.isArray(old.local_keywords) ? old.local_keywords : [];
    const localStatus = [
        'extracted',
        'no_brand_context',
        'no_attributable_aspect',
        'not_run',
        'failed'
    ].includes(old.local_keyword_status) ? old.local_keyword_status : 'not_run';
    const localValid = rawLocal.every((word)=>word && typeof word.text === 'string' && word.text.trim() && word.origin === 'local' && typeof word.polarity === 'string');
    return {
        keywords,
        keyword_groups: groups,
        keyword_state: state,
        keyword_reason: reason,
        keyword_rule_version: KEYWORD_RULE_VERSION,
        keyword_source: usable ? nativeDetail ? 'answerbit_detail' : 'source_record' : null,
        keyword_revision: usable ? o.revision : null,
        keyword_body_hash: usable ? bodyHash : null,
        // Unbound historical words remain inspectable evidence, never a fresh extraction result.
        local_keywords: rawLocal,
        local_keyword_status: localCurrent ? localStatus === 'extracted' && !localValid ? 'failed' : localStatus : rawLocal.length ? 'pending_review' : 'not_run',
        local_keyword_revision: localCurrent ? o.revision : old.local_keyword_revision || old.revision || null,
        local_keyword_body_hash: localCurrent ? bodyHash : old.local_keyword_body_hash || null
    };
}
function keywordRecordSummary(records) {
    const counts = Object.fromEntries([
        'returned',
        'extracted_empty',
        'not_returned',
        'failed'
    ].map((state)=>[
            state,
            records.filter((record)=>record.keyword_state === state).length
        ]));
    const local = records.filter((record)=>![
            'returned',
            'failed'
        ].includes(record.keyword_state) && record.local_keyword_status === 'extracted' && record.local_keyword_revision === record.revision && /^[a-f0-9]{64}$/.test(record.local_keyword_body_hash || '') && record.local_keywords?.length).length;
    return {
        keyword_states: counts,
        summary: {
            platform: counts.returned,
            local,
            empty: counts.extracted_empty
        }
    };
}
function buildBundle(template, manifest, observations, options = {}) {
    const base = structuredClone(template), d = base.data, now = new Date().toISOString();
    const scoped = manifest.purpose === 'regular' ? observations.filter((o)=>manifest.scope_ids.includes(o.task_id)) : observations;
    const unique = new Map();
    for (const observation of scoped){
        const old = unique.get(observation.task_id);
        if (old && old.revision !== observation.revision) throw new Error('同一回答的多个版本必须先通过共同入库流程确定当前版本');
        unique.set(observation.task_id, observation);
    }
    const views = [
        ...unique.values()
    ].map((o)=>({
            o,
            v: observationView(o, options),
            q: identifyQuestion(o, options.questionBank, options.confirmedMappings, options.plannedConditions).question
        }));
    const quality = (0, _geoanalysis.assessQuality)(views.map(({ o, v })=>({
            task: o.task_id,
            prompt: v.text,
            body: v.body,
            key: stable([
                v.q,
                v.text,
                v.platform,
                v.language,
                v.market,
                v.configuration
            ])
        })));
    const records = [], excluded = [], unmatched = [], rows = [], checks = [];
    const recommendations = [], neutral = [], savedReviews = [], groups = {}, tags = {};
    for (const { o, v, q } of views){
        const sourceTitle = (0, _geogroups.answerbitTitle)(o);
        const category = sourceTitle?.title_name || '题组未标记';
        const group = sourceTitle?.title_id || '__unknown';
        groups[group] = category;
        for (const tag of v.tags)if (typeof tag.tag_name === 'string') tags[String(tag.tag_id || tag.tag_name)] = tag.tag_name;
        const dim = [
            v.market || '',
            v.platform || '',
            v.date || '',
            group,
            (0, _geoanalysis.namedPrompt)(v.text),
            v.tags.filter((t)=>typeof t.tag_name === 'string').map((t)=>String(t.tag_id || t.tag_name))
        ];
        const detail = o.detail || {}, old = o.record || {}, code = detail.brand_reputation ?? o.list.brand_reputation ?? old.reputation_code;
        const platformSentiment = typeof code === 'number' ? ({
            0: 'not_mentioned',
            1: 'positive',
            2: 'negative',
            3: 'mixed',
            4: 'neutral'
        })[code] || 'unknown' : old.sentiment || 'unknown';
        const qual = quality[o.task_id], identityConflict = !!o.identity_conflict?.length;
        const namingBasis = !identityConflict && v.detail_current && (0, _geoanalysis.normalizedQuestion)(v.text) && [
            'source',
            'confirmed_mapping'
        ].includes(v.association.prompt_origin) ? v.association.prompt_origin : 'unknown';
        const naming = {
            own_prompt_named: namingBasis === 'unknown' ? null : (0, _geoanalysis.namedPrompt)(v.text) === 1,
            own_prompt_basis: namingBasis
        };
        const collectionFailure = [
            '空白回答',
            '仅复述题文',
            '报错或采集失败文本'
        ].includes(qual.reason || '');
        const available = !collectionFailure && !identityConflict && v.detail_current && (!!o.detail || o.provider !== 'answerbit');
        const position = (0, _geometrics.positionState)(v.body, v.text, available, qual.reason === '明确的回答截断标记');
        const promptClass = (0, _geoanalysis.classifyPrompt)(v.text, identityConflict);
        const formal = Object.fromEntries([
            'Kalodata',
            'FastMoss'
        ].map((brand)=>{
            const state = (0, _geometrics.citationState)(v.sources, brand, v.source_semantics);
            return [brand, collectionFailure ? {...state, determined:false, complete:false, hit:false, reason:'未取得可判定回答，正式引用状态未知'} : state];
        }));
        const ownMentioned = position.mentions.Kalodata === 1 && position.brandEligible.Kalodata === 1;
        const sentimentConflict = position.mentionEligible === 1 && (ownMentioned ? platformSentiment === 'not_mentioned' : ![
            'not_mentioned',
            'unknown'
        ].includes(platformSentiment));
        const sentiment = !ownMentioned ? position.mentionEligible && !sentimentConflict ? 'not_mentioned' : 'unknown' : sentimentConflict || ![
            'positive',
            'negative',
            'mixed',
            'neutral'
        ].includes(platformSentiment) || o.provider === 'answerbit' && v.analysis_state !== 2 ? 'unknown' : platformSentiment;
        const rec = available ? old.body === v.body && old.label ? {
            label: old.label,
            reason: old.reason || '',
            table: !!old.table
        } : (0, _geoanalysis.recommendation)(v.body, v.text, v.market || 'DEFAULT') : {
            label: 'unknown',
            reason: '回答正文尚不可判定',
            table: false
        };
        const eligible = {
            mention: position.mentionEligible,
            position: position.positionEligible,
            citation: formal.Kalodata.determined ? 1 : 0,
            sentiment: ownMentioned && sentiment !== 'unknown' ? 1 : 0
        };
        const unknownReasons = {};
        if (!v.market) unknownReasons.market = v.match_reason || '来源未提供可靠国家';
        if (!eligible.mention) unknownReasons.mention = position.reason;
        if (!eligible.position) unknownReasons.position = position.reason;
        if (!eligible.citation) unknownReasons.citation = formal.Kalodata.reason;
        if ((ownMentioned || sentimentConflict) && !eligible.sentiment) unknownReasons.sentiment = sentimentConflict ? '来源口碑标签与正文品牌识别冲突' : '未取得可判定的目标品牌口碑标签';
        const original = {
            ...old,
            task: o.task_id,
            q: q?.id || '',
            declared_q: v.association.declared_number,
            match_reason: v.match_reason,
            association: v.association,
            market_context: v.market_context,
            time_context: v.time_context,
            original_question_market: q?.market || null,
            original_monitoring_market: old.d?.[0] || o.list.market || null,
            source_execution_zone: v.source_zone,
            prompt_origin: v.association.prompt_origin,
            text: v.text,
            body: v.body,
            d: dim,
            category,
            source_title: sourceTitle,
            language: v.language,
            prompt_class: promptClass,
            ...naming,
            classification_version: _geometrics.CLASSIFICATION_VERSION,
            metric_version: _geometrics.METRIC_VERSION,
            reputation_code: typeof code === 'number' ? code : null,
            sentiment,
            source_sentiment: platformSentiment,
            sentiment_conflict: sentimentConflict,
            sentiment_source: o.provider === 'answerbit' ? 'Answerbit.brand_reputation' : 'imported_original',
            ...answerKeywordFields(o, v, available),
            ...rec,
            response_kind: collectionFailure ? 'incomplete' : qual.reason?.startsWith('模型真实拒答') ? 'refusal' : 'answer',
            status: available ? 'ok' : 'unknown',
            fetched_at: o.observed_at,
            sources: v.sources,
            source_semantics: v.source_semantics,
            citation: formal.Kalodata,
            eligible,
            unknown_reasons: unknownReasons,
            revision: o.revision,
            question_version: v.question_version,
            source_updated_at: o.source_updated_at,
            produced_at: o.produced_at,
            changed_at: o.changed_at,
            configuration: v.configuration,
            answerbit_tags: v.tags,
            source_zone: v.source_zone
        };
        delete original.body_units;
        delete original.own_units;
        delete original.total_units;
        const entry = Object.fromEntries([
            'task',
            'q',
            'text',
            'd',
            'category',
            'label',
            'reason',
            'status',
            'table',
            'prompt_class'
        ].map((k)=>[
                k,
                original[k]
            ]));
        if (identityConflict) {
            qual.status = 'invalid';
            qual.reason = '稳定任务ID的题文或运行配置与原记录不一致，待核对';
        }
        if (qual.reason) checks.push({
            ...entry,
            ...qual
        });
        if (!q || !v.market || !v.platform || !v.language || !/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) {
            unmatched.push({
                ...original,
                task: o.task_id,
                market: v.market || '',
                platform: v.platform,
                date: v.date || '',
                reason: v.match_reason || '任务维度缺失',
                tags: v.tags
            });
        }
        if (!available) excluded.push(original);
        const body = bodyHosts(v.body);
        const links = Object.fromEntries([
            [
                'Kalodata',
                'kalodata.com'
            ],
            [
                'FastMoss',
                'fastmoss.com'
            ]
        ].map(([brand, domain])=>[
                brand,
                [
                    hit(body, domain) ? 1 : 0,
                    available ? 1 : 0,
                    formal[brand].hit ? 1 : 0,
                    formal[brand].determined ? 1 : 0
                ]
            ]));
        const row = {
            task: o.task_id,
            d: dim,
            n: 1,
            mentions: position.mentions,
            first: eligible.position ? position.ranks.Kalodata === 1 ? 1 : 0 : null,
            rank: eligible.position && position.ranks.Kalodata ? [
                position.ranks.Kalodata,
                1
            ] : [
                0,
                0
            ],
            brand_positions: position.positions,
            brand_scope: (0, _geoanalysis.monitoredBrands)(),
            brand_eligible: position.brandEligible,
            ...naming,
            prompt_class: promptClass,
            metric_version: _geometrics.METRIC_VERSION,
            classification_version: _geometrics.CLASSIFICATION_VERSION,
            eligible,
            unknown_reasons: unknownReasons,
            links,
            rec: {
                [rec.label]: 1
            },
            sent: {
                [sentiment]: 1
            },
            response_kind: original.response_kind,
            evidence_counts: {
                formal: eligible.citation,
                sentiment: eligible.sentiment,
                recommendation: rec.label === 'unknown' ? 0 : 1
            },
            evidence: Object.fromEntries([
                'formal',
                'sentiment',
                'recommendation',
                'rank',
                'absence'
            ].map((k)=>[
                    k,
                    entry
                ]))
        };
        records.push(original);
        rows.push(row);
        recommendations.push(entry);
        if (rec.label === 'neutral') neutral.push(entry);
        if (old.body === v.body) {
            for (const saved of old.saved_checks || [])checks.push({
                ...saved,
                ...entry,
                d: dim
            });
            for (const saved of old.saved_reviews || [])savedReviews.push({
                ...saved,
                task: o.task_id,
                q: original.q,
                d: dim,
                original_review: saved
            });
        }
    }
    const lastSyncedAt = views.flatMap((item)=>[
            item.o.observed_at,
            item.o.detail_checked_at || ''
        ]).filter((value)=>value && Number.isFinite(Date.parse(value))).sort().at(-1) || template.data.batch['fetched_at_utc'] || null;
    const dates = views.map((x)=>x.v.date).filter((date)=>/^\d{4}-\d{2}-\d{2}$/.test(date || '')).sort();
    d.rows = rows;
    d.groups = groups;
    d.tags = tags;
    const observedMarkets = [
        ...new Set(records.map((record)=>record.d[0]).filter(Boolean))
    ];
    d.markets = {
        ...markets,
        ...Object.fromEntries(observedMarkets.filter((market)=>!markets[market]).map((market)=>[
                market,
                market
            ]))
    };
    d.competitors = Object.fromEntries(Object.keys(d.markets).map((market)=>[
            market,
            market === 'SG' || !markets[market] ? (0, _geoanalysis.monitoredBrands)() : (0, _geoanalysis.marketBrands)(market)
        ]));
    d.competitor_configuration = Object.fromEntries(Object.keys(d.markets).filter((market)=>market === 'SG' || !markets[market]).map((market)=>[
            market,
            {
                state: 'unconfigured',
                display_scope: 'all_monitored_brands'
            }
        ]));
    d.calculation = {
        version: _geometrics.METRIC_VERSION,
        classification_version: _geometrics.CLASSIFICATION_VERSION,
        brand_scope: (0, _geoanalysis.monitoredBrands)(),
        association_version: _geobankaudit.ASSOCIATION_RULE_VERSION,
        bank_version: options.bankVersion || 'compiled_fallback',
        calculated_at: now
    };
    d.batch = {
        ...d.batch,
        source: 'Answerbit / 网站上传',
        task_batch_id: manifest.id,
        task_batch_name: manifest.name,
        task_batch_code: manifest.code,
        metric_version: _geometrics.METRIC_VERSION,
        classification_version: _geometrics.CLASSIFICATION_VERSION,
        association_version: _geobankaudit.ASSOCIATION_RULE_VERSION,
        bank_version: options.bankVersion || 'compiled_fallback',
        begin_date: dates[0] || '',
        end_date: dates.at(-1) || '',
        fetched_at_utc: lastSyncedAt,
        returned_records: views.length,
        purpose: manifest.purpose,
        task_state: manifest.state,
        task_completed_at: manifest.completed_at,
        keyword_rule_version: KEYWORD_RULE_VERSION,
        scope_version: manifest.scope_version,
        excluded_targeted: observations.length - scoped.length
    };
    delete d.platform;
    delete d.core_mention;
    delete d.question_named;
    d.analysis_version = _geometrics.METRIC_VERSION;
    d.prompt_basis = '按回答来源的题目原文，使用固定全市场品牌词表分类';
    d.recommendations = recommendations;
    d.neutral = neutral;
    d.quality = {
        version: 'answer-quality/3',
        checked: views.length,
        comparable: Object.values(quality).filter((item)=>item.reference_task).length,
        records: checks
    };
    const keywordSummary = keywordRecordSummary(records);
    d.answer_details = {
        ...d.answer_details,
        records,
        record_count: records.length,
        version: 'answer-detail/2-metric-eligibility',
        keyword_rule_version: KEYWORD_RULE_VERSION,
        quality_originals: excluded,
        completed_at: now,
        calculated_at: now,
        keyword_states: keywordSummary.keyword_states,
        local_extraction: {
            version: 'not-run',
            summary: keywordSummary.summary
        }
    };
    d.unmatched_answers = unmatched;
    const reviews = [
        ...(d.review?.rows || []).filter((review)=>unique.has(String(review.task))),
        ...savedReviews
    ];
    const reviewRows = [
        ...new Map(reviews.map((review)=>[
                digest(review.original_review || review),
                review
            ])).values()
    ];
    d.review = {
        ...d.review,
        rows: reviewRows,
        version: 'recommendation-review/preserved',
        assembled_at: now,
        checked_at: reviewRows.map((review)=>String(review.checked_at || review.updated_at || '')).filter(Boolean).sort().at(-1) || null
    };
    d.question_scope = {
        ...d.question_scope,
        signature: manifest.scope_version,
        verified: !!manifest.scope_note,
        question_count: new Set(records.map((record)=>record.q).filter(Boolean)).size,
        answer_source_sha256: digest(views.map((item)=>[
                item.o.task_id,
                item.o.revision
            ]))
    };
    d.bank_source = {
        ...d.bank_source,
        source: 'existing-site-question-bank',
        published_version: options.bankVersion || 'compiled_fallback'
    };
    d.association_audit = {
        rule_version: _geobankaudit.ASSOCIATION_RULE_VERSION,
        bank_version: options.bankVersion || 'compiled_fallback',
        checked_at: now,
        actual_answers: records.length,
        counts: Object.fromEntries(_geobank.QUESTION_ASSOCIATION_STATUSES.map((status)=>[
                status,
                records.filter((record)=>record.association.status === status).length
            ])),
        unknown_monitoring_market: records.filter((record)=>!record.d[0]).length,
        unknown_question_target_market: records.filter((record)=>!record.market_context.target_market).length,
        content_check_status: 'not_run'
    };
    d.model_policy = {
        signature: digest(views.map((item)=>item.v.configuration)),
        models: Object.fromEntries(Object.keys(d.markets).map((market)=>[
                market,
                [
                    ...new Set(records.filter((record)=>record.d[0] === market).map((record)=>record.d[1]))
                ]
            ])),
        excluded_records: []
    };
    d.market_scope = {
        ...d.market_scope,
        markets: [
            ...new Set(records.map((record)=>record.d[0]).filter(Boolean))
        ],
        default_markets: []
    };
    d.presentation = {
        default_markets: []
    };
    d.comparison = {
        ...d.comparison,
        previous_batch: null,
        previous_metrics: [],
        metrics: []
    };
    d.preview = {
        ...d.preview,
        source_batch: d.batch,
        window: [
            d.batch.begin_date,
            d.batch.end_date
        ],
        reconciliation: {
            verified_dual_tags: 0
        },
        previous_candidate: {
            rows: [],
            source_label: '需核对监测范围后比较'
        }
    };
    if (d.core_findings) d.core_findings.entries = [];
    delete d.analysis_report;
    base.checks = {
        date: dates.at(-1) || '',
        population: views.length,
        length_candidates: checks.filter((check)=>check.reference_task).length,
        records: checks,
        review_method: 'answer-quality/3；采集有效性、长度线索与事实问题分别记录，按指标独立判断。'
    };
    delete base.shares;
    return base;
}

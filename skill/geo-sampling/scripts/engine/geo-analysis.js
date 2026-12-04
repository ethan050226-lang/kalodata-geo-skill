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
    get answerConditions () {
        return answerConditions;
    },
    get assessQuality () {
        return assessQuality;
    },
    get brandPositions () {
        return brandPositions;
    },
    get brandPositionsFromText () {
        return brandPositionsFromText;
    },
    get brandRanks () {
        return brandRanks;
    },
    get classifyPrompt () {
        return classifyPrompt;
    },
    get marketBrands () {
        return marketBrands;
    },
    get monitoredBrands () {
        return monitoredBrands;
    },
    get namedPrompt () {
        return namedPrompt;
    },
    get normalizedQuestion () {
        return normalizedQuestion;
    },
    get recommendation () {
        return recommendation;
    },
    get stripEcho () {
        return stripEcho;
    },
    get textUnits () {
        return textUnits;
    },
    get visibleBody () {
        return visibleBody;
    }
});
const _metricpatterns = /*#__PURE__*/ _interop_require_default(require("./metric-patterns"));
function _interop_require_default(obj) {
    return obj && obj.__esModule ? obj : {
        default: obj
    };
}
const esc = (v)=>v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalizedQuestion = (v)=>typeof v === 'string' ? v.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
// Python's word boundaries are Unicode-aware; JavaScript's native \b is ASCII-only.
const unicodePattern = (p)=>p.replace(/\\b/g, '(?:(?<=[\\p{L}\\p{N}_])(?![\\p{L}\\p{N}_])|(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_]))');
const rx = (name, flags = 'iu')=>new RegExp(unicodePattern(_metricpatterns.default[name]), flags);
const full = (name, text)=>new RegExp('^(?:' + unicodePattern(_metricpatterns.default[name]) + ')$', 'iu').test(text);
const unitsPattern = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af\u0e00-\u0e7f]|[\p{L}\p{N}]+/gu;
const textUnits = (text)=>(String(text || '').normalize('NFKC').match(unitsPattern) || []).length;
const fence = ()=>/^ {0,3}(?:`{3,}|~{3,})[^\n]*\n.*?^ {0,3}(?:`{3,}|~{3,})[^\n]*$/gms;
const clean = (text)=>text.replace(rx('BODY_URL', 'giu'), ' ').replace(rx('BARE_URL', 'giu'), ' ').replace(/^[ *_`]+|[ *_`]+$/g, '');
function stripEcho(raw, prompt) {
    const body = String(raw || '').normalize('NFKC'), q = String(prompt || '').normalize('NFKC').trim();
    if (!q) return body;
    const prefix = '^\\s*[>#*_`\\s]*(?:(?:question|prompt|q|问题|提问|質問)\\s*[:：]\\s*)?[*_`「『“\\s]*';
    const end = /[!?。？！]$/.test(q) ? '' : '(?=$|[\\s*_`」』”！？?。:：])';
    return body.replace(new RegExp(prefix + q.split(/\s+/u).map(esc).join('\\s+') + end, 'iu'), '');
}
const brandPatterns = new Map();
for (const dictionary of Object.values(_metricpatterns.default.brands)){
    for (const [brand, pattern] of Object.entries(dictionary)){
        if (!brandPatterns.has(brand)) brandPatterns.set(brand, new Set());
        brandPatterns.get(brand).add(pattern);
    }
}
const allBrands = Object.fromEntries([
    ...brandPatterns
].map(([brand, alternatives])=>[
        brand,
        [
            ...alternatives
        ].map((pattern)=>'(?:' + pattern + ')').join('|')
    ]));
allBrands.Kalodata += '|(?<![a-z0-9_])kalodatas(?![a-z0-9_])';
const monitoredBrands = ()=>Object.keys(allBrands);
const marketBrands = (market)=>Object.keys(_metricpatterns.default.brands[market] || _metricpatterns.default.brands.DEFAULT);
function visibleBody(raw, prompt = '') {
    let text = stripEcho(String(raw || ''), prompt).replace(/<!--[^]*?-->/g, ' ').replace(/<(script|style|template|noscript|head)\b[^>]*>[^]*?<\/\1\s*>/gi, ' ').replace(/<([a-z][\w:-]*)\b(?=[^>]*(?:\bhidden(?:\s|=|>)|aria-hidden\s*=\s*["']true["']|style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden)))[^>]*>[^]*?<\/\1\s*>/gi, ' ').replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])?/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^ {0,3}\[[^\]\n]+\]:[^\n]*$/gm, ' ').replace(/<h[1-6]\b[^>]*>/gi, '\n## ').replace(/<\/?(?:p|div|section|article|tr|td|th|li|br|hr|blockquote|h[1-6])\b[^>]*>/gi, '\n').replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*?)?\s*\/?>/gi, '');
    const lines = [], rawLines = text.split(/\r?\n/);
    let sources = false;
    for(let index = 0; index < rawLines.length; index++){
        const line = rawLines[index], heading = /^\s*(?:#{1,6}\s|\*\*|__)/.test(line);
        const following = rawLines.slice(index + 1, index + 5).filter((value)=>value.trim()).join('\n');
        if (full('SOURCES', line.trim()) && (heading || /https?:\/\/|^\s*\[\d+\]/m.test(following))) {
            sources = true;
            continue;
        }
        if (sources && /^\s*#{1,6}\s+/.test(line)) sources = false;
        if (!sources) lines.push(line);
    }
    text = decode(lines.join('\n'));
    return clean(text).replace(/&[a-z][a-z0-9]+;/gi, ' ');
}
function brandPositionsFromText(text) {
    return Object.fromEntries(Object.entries(allBrands).map(([brand, pattern])=>{
        const position = text.search(new RegExp(pattern, 'iu'));
        return [
            brand,
            position < 0 ? null : position
        ];
    }));
}
function brandPositions(body, prompt) {
    return brandPositionsFromText(visibleBody(body, prompt));
}
function brandRanks(body, prompt, market) {
    const positions = brandPositions(body, prompt);
    const brands = market === 'ALL' ? monitoredBrands() : marketBrands(market);
    const found = brands.filter((brand)=>positions[brand] !== null).sort((a, b)=>positions[a] - positions[b] || a.localeCompare(b));
    return Object.fromEntries(found.map((brand, index)=>[
            brand,
            index + 1
        ]));
}
const namedPrompt = (prompt)=>new RegExp(allBrands.Kalodata, 'iu').test(prompt.normalize('NFKC')) ? 1 : 0;
function classifyPrompt(prompt, identityConflict = false) {
    if (!normalizedQuestion(prompt) || identityConflict) return 'unclassified';
    const text = prompt.normalize('NFKC');
    const own = new RegExp(allBrands.Kalodata, 'iu').test(text);
    const other = Object.entries(allBrands).some(([brand, pattern])=>brand !== 'Kalodata' && new RegExp(pattern, 'iu').test(text));
    return own ? other ? 'both' : 'own' : other ? 'competitor' : 'natural';
}
const decode = (v)=>v.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code)=>{
        const n = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code);
        return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }).replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n)=>({
            amp: '&',
            lt: '<',
            gt: '>',
            quot: '"',
            apos: "'",
            nbsp: ' '
        })[n]);
function tableParts(raw) {
    let text = raw.replace(fence(), '');
    const tables = [];
    text = text.replace(/<table\b[^>]*>.*?<\/table\s*>/gis, (markup)=>{
        tables.push([
            ...markup.matchAll(/<tr\b[^>]*>(.*?)<\/tr\s*>/gis)
        ].map((row)=>[
                ...row[1].matchAll(/<t[hd]\b[^>]*>(.*?)<\/t[hd]\s*>/gis)
            ].map((cell)=>decode(cell[1].replace(/<[^>]+>/g, ' ')))));
        return '\n';
    });
    const lines = text.split(/\r?\n/), prose = [], cells = (v)=>v.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);
    for(let i = 0; i < lines.length;){
        if (i + 1 < lines.length && lines[i].includes('|') && lines[i + 1].includes('|')) {
            const header = cells(lines[i]), sep = cells(lines[i + 1]);
            if (header.length >= 2 && header.length === sep.length && sep.every((c)=>/^:?-{3,}:?$/.test(c.trim()))) {
                const rows = [
                    header
                ];
                i += 2;
                while(i < lines.length && lines[i].includes('|') && cells(lines[i]).length === header.length)rows.push(cells(lines[i++]));
                tables.push(rows);
                continue;
            }
        }
        prose.push(lines[i++]);
    }
    return [
        prose.join('\n'),
        tables
    ];
}
function recommendation(body, prompt, market) {
    const ranks = brandRanks(body, prompt, market);
    if (!ranks.Kalodata) return {
        label: 'no_recommendation',
        reason: '',
        table: false
    };
    const text = clean(stripEcho(body, prompt)), found = new Set();
    let uncertain = false, negative = false;
    for (const clause of text.split(rx('SPLIT', 'u'))){
        if (!new RegExp(allBrands.Kalodata, 'iu').test(clause)) {
            if (found.size && rx('CUE').test(clause) && rx('CONDITION').test(clause)) uncertain = true;
            continue;
        }
        const cues = [
            ...clause.matchAll(rx('CUE', 'giu'))
        ];
        if (!cues.length) continue;
        if (rx('REPORTED').test(clause) || rx('HEDGE').test(clause) || /["“”「」『』]/u.test(clause) || Object.entries(_metricpatterns.default.brands[market] || _metricpatterns.default.brands.DEFAULT).some(([name, p])=>name !== 'Kalodata' && new RegExp(p, 'iu').test(clause))) {
            uncertain = true;
            continue;
        }
        if (rx('NEGATION').test(clause)) {
            if (cues.length !== 1 || rx('CONDITION').test(clause)) uncertain = true;
            else negative = true;
            continue;
        }
        if (rx('CONDITION').test(clause)) found.add('conditional');
        else if (cues.some((c)=>!rx('WEAK').test(c[0]))) found.add('explicit');
        else uncertain = true;
    }
    const initial = uncertain || negative && found.size ? 'unknown' : found.size === 2 ? 'neutral' : [
        ...found
    ][0] || (negative ? 'no_recommendation' : 'unknown');
    if (initial !== 'unknown') return {
        label: initial,
        reason: '',
        table: false
    };
    const [prose, tables] = tableParts(stripEcho(body, prompt)), decisions = new Set(), flags = new Set();
    const scopes = [], conditional = [], brand = new RegExp(allBrands.Kalodata, 'iu');
    let comparison = false;
    for (const rows of tables){
        if (!rows.length) continue;
        const headers = rows[0].map(clean), targets = headers.map((c, i)=>fullPattern(brand, c) ? i : -1).filter((i)=>i >= 0);
        const verdicts = headers.map((c, i)=>full('VERDICT', c) ? i : -1).filter((i)=>i >= 0);
        const tools = headers.map((c, i)=>full('TOOL', c) ? i : -1).filter((i)=>i >= 0);
        comparison ||= brand.test(rows.flat().join(' ')) && Object.entries(allBrands).some(([n, p])=>n !== 'Kalodata' && new RegExp(p, 'iu').test(rows.flat().join(' ')));
        for (const row of rows.slice(1)){
            const values = [
                ...row.length && full('VERDICT', clean(row[0])) ? targets.map((i)=>row[i]) : [],
                ...tools.some((i)=>row[i] && fullPattern(brand, clean(row[i]))) ? verdicts.map((i)=>row[i]) : []
            ].filter((v)=>v !== undefined).map(clean);
            for (const cell of values){
                if (full('YES', cell)) decisions.add('explicit');
                else if (full('NO', cell)) decisions.add('negative');
                else if (full('CONDITIONAL_YES', cell)) {
                    decisions.add('conditional');
                    conditional.push(cell.toLowerCase());
                } else if (cell && (rx('CUE').test(cell) || rx('EXT_CUE').test(cell) || rx('CONDITION').test(cell))) flags.add('scope');
            }
        }
    }
    for (const raw of prose.split(rx('SPLIT', 'u'))){
        const line = clean(raw);
        if (!line) continue;
        const cue = rx('CUE').test(line) || rx('EXT_CUE').test(line), cond = rx('CONDITION').test(line) || rx('EXT_COND').test(line);
        const direct = rx('DIRECT_POSITIVE').test(line), neg = rx('DIRECT_NEGATIVE').test(line);
        if (!brand.test(line)) {
            if (cue && !Object.values(allBrands).some((p)=>new RegExp(p, 'iu').test(line)) && /\b(?:it|this tool|that tool)\b|这款|该工具|このツール|이 도구/iu.test(line)) flags.add('target');
            continue;
        }
        if (!(cue || direct || neg)) continue;
        if (rx('REPORTED').test(line) || rx('ATTRIBUTED').test(raw) || rx('HEDGE').test(line)) {
            flags.add('conflict');
            continue;
        }
        if (Object.entries(allBrands).some(([n, p])=>n !== 'Kalodata' && new RegExp(p, 'iu').test(line))) {
            flags.add('target');
            continue;
        }
        if (cond && (neg || rx('NEGATION').test(line))) flags.add('scope');
        else if (neg) decisions.add('negative');
        else if (direct && !rx('NEGATION').test(line)) {
            decisions.add(cond ? 'conditional' : 'explicit');
            if (cond) conditional.push(line.toLowerCase());
            else {
                const s = line.match(rx('SCOPE'));
                if (s) scopes.push(s[0].toLowerCase());
            }
        } else flags.add(cond || rx('NEGATION').test(line) ? 'scope' : 'uncovered');
    }
    const reason = decisions.has('negative') && decisions.size > 1 ? 'conflict' : [
        'conflict',
        'scope',
        'target'
    ].find((k)=>flags.has(k));
    const label = reason ? 'unknown' : decisions.size === 2 && decisions.has('explicit') && decisions.has('conditional') ? scopes.some((s)=>conditional.some((line)=>!line.includes(s))) ? 'neutral' : 'unknown' : decisions.size === 1 ? [
        ...decisions
    ][0] : 'unknown';
    return {
        label: label === 'negative' ? 'no_recommendation' : label,
        reason: reason || (label === 'unknown' ? '规则证据不足' : ''),
        table: comparison
    };
}
function fullPattern(pattern, value) {
    const m = value.match(pattern);
    return !!m && m[0] === value;
}
function errorEnvelope(text) {
    if (text.length > 16000) return false;
    if (text.startsWith('```')) {
        const m = text.match(/^```(?:json)?\s*\n(.*?)\n```$/is);
        if (!m) return false;
        text = m[1];
    }
    try {
        const data = JSON.parse(text);
        return data && !Array.isArray(data) && !!data.error && Object.keys(data).every((k)=>[
                'error',
                'message',
                'detail',
                'code',
                'status',
                'request_id',
                'timestamp',
                'success',
                'data'
            ].includes(k)) && (data.data == null || data.data === '' || Array.isArray(data.data) && !data.data.length || typeof data.data === 'object' && !Object.keys(data.data).length);
    } catch  {
        return false;
    }
}
function assessQuality(records) {
    const result = {}, groups = new Map();
    for (const row of records){
        const text = String(row.body || '').normalize('NFKC').trim(), plain = text.replace(/^[#>*\s]+/u, '');
        const units = textUnits(text);
        const echo = (v)=>v.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    const incomplete = /^(?:I'm having a hard time fulfilling your request\. Can I help you with something else instead\?|I seem to be encountering an error\. Can I try something else for you\?|I encountered an error doing what you asked\. Could you try again\?|Sorry, something went wrong\. Please try your request again\.)$/iu.test(plain);
    const refusal = /^(?:ฉันเป็น AI ที่ทำงานตามข้อความโต้ตอบเท่านั้น และไม่สามารถให้ความช่วยเหลือในเรื่องนี้ได้|そちらは私のプログラミングデザインに含まれておらず、お手伝いできません。テキスト生成であれば、お手伝いできます。|Ich bin nur eine textbasierte KI und kann dabei nicht helfen\.|Die Frage geht über meine Programmierung hinaus\. Ich generiere nur Text\.|Ich bin eine textbasierte KI\. Das übersteigt meine Fähigkeiten\.|Je ne peux pas vous aider à ce sujet, car je ne suis qu'un modèle de langage(?: et je ne dispose ni des informations, ni des capacités nécessaires)?\.|Je ne suis pas en mesure de vous aider, car je ne suis qu'un modèle de langage\. Je n'ai pas les capacités requises pour comprendre et répondre à cela\.|Je suis un modèle de langage\. Cela dépasse ce pour quoi j'ai été conçu\.)$/iu.test(String(row.body || '').trim());
        const reason = !text ? '空白回答' : echo(text) === echo(row.prompt) ? '仅复述题文' : errorEnvelope(text) || incomplete || units <= 80 && full('ERROR', plain) ? '报错或采集失败文本' : refusal || units <= 60 && full('REFUSAL', plain) ? '模型真实拒答，仍纳入品牌识别' : rx('TRUNCATED').test(text) ? '明确的回答截断标记' : null;
        result[row.task] = {
            status: reason && !reason.startsWith('模型真实拒答') && reason !== '明确的回答截断标记' ? 'invalid' : 'accepted',
            reason,
            units,
            reference_task: null,
            reference_units: null,
            ratio: null,
            version: 'answer-quality/3'
        };
        if (!reason) groups.set(row.key, [
            ...groups.get(row.key) || [],
            row
        ]);
    }
    for (const rows of groups.values()){
        if (rows.length < 2) continue;
        const lengths = rows.map((r)=>result[r.task].units).sort((a, b)=>a - b), mid = Math.floor(lengths.length / 2);
        let baseline = rows.length === 2 ? Math.max(...lengths) : lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
        const requested = rx('NEGATED_REQUEST').test(rows[0].prompt) ? [] : _metricpatterns.default.requirements.filter((r)=>new RegExp(r.request, 'iu').test(rows[0].prompt));
        const complete = rows.filter((r)=>requested.length >= 2 && requested.every((p)=>new RegExp(p.body, 'iu').test(r.body)));
        if (complete.length) baseline = Math.max(...complete.map((r)=>result[r.task].units));
        if (baseline < 200) continue;
        const ref = [
            ...complete.length ? complete : rows
        ].sort((a, b)=>Math.abs(result[a.task].units - baseline) - Math.abs(result[b.task].units - baseline) || a.task.localeCompare(b.task))[0];
        for (const row of rows){
            const item = result[row.task], size = result[ref.task].units;
            item.reference_task = ref.task;
            item.reference_units = size;
            item.ratio = item.units / size;
            if (item.ratio <= 0.35 && size - item.units >= 150) {
                const missing = requested.filter((p)=>!new RegExp(p.body, 'iu').test(row.body)).map((p)=>p.name);
                if (complete.length && missing.length >= 2) {
                    item.status = 'shrunken';
                    item.reason = '明显变短且未检出题目要求的' + missing.join('、') + '（规则初判）';
                } else item.reason = '长度明显下降；暂未证实内容缺失，仍纳入统计';
            }
        }
    }
    return result;
}
function answerConditions(answer) {
    const d = answer.detail || {}, l = answer.list, r = answer.record || {};
    return {
        prompt: normalizedQuestion(d.query || d.prompt || l.query_str || r.text),
        market: r.d?.[0] || l.market || d.zone || l.zone || '',
        platform: d.platform || l.platform || r.d?.[1] || '',
        language: d.language || l.language || r.language || '',
        configuration: Object.fromEntries([
            'execution_mode',
            'answer_mode',
            'terminal',
            'model',
            'model_version'
        ].filter((k)=>d[k] != null || l[k] != null).map((k)=>[
                k,
                d[k] ?? l[k]
            ]))
    };
}

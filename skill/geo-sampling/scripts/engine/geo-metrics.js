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
    get CLASSIFICATION_VERSION () {
        return CLASSIFICATION_VERSION;
    },
    get METRIC_VERSION () {
        return METRIC_VERSION;
    },
    get OFFICIAL_DOMAINS () {
        return OFFICIAL_DOMAINS;
    },
    get citationState () {
        return citationState;
    },
    get normalizedUrl () {
        return normalizedUrl;
    },
    get officialUrl () {
        return officialUrl;
    },
    get positionState () {
        return positionState;
    }
});
const _geoanalysis = require("./geo-analysis");
const METRIC_VERSION = 'geo-metrics/2026-11-27.1';
const CLASSIFICATION_VERSION = 'prompt-brand-cues/2026-11-27.1';
const OFFICIAL_DOMAINS = {
    Kalodata: [
        'kalodata.com'
    ],
    FastMoss: [
        'fastmoss.com'
    ]
};
function object(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
function normalizedUrl(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value);
        if (![
            'http:',
            'https:'
        ].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
        url.hostname = url.hostname.toLowerCase().replace(/\.$/, '');
        url.hash = '';
        for (const key of [
            ...url.searchParams.keys()
        ])if (/^(utm_.+|gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
        url.searchParams.sort();
        return url.toString();
    } catch  {
        return null;
    }
}
function officialUrl(value, brand) {
    const normalized = normalizedUrl(value);
    if (!normalized) return false;
    const host = new URL(normalized).hostname;
    return (OFFICIAL_DOMAINS[brand] || []).some((domain)=>host === domain || host.endsWith('.' + domain));
}
function citationState(sources, brand = 'Kalodata', semantics = 'unknown') {
    const result = {
        determined: false,
        complete: false,
        hit: false,
        reason: '',
        urls: [],
        original_urls: [],
        invalid: 0,
        semantics
    };
    if (!Array.isArray(sources)) {
        result.reason = '来源未提供正式引用字段';
        return result;
    }
    const listFormal = semantics === 'formal_citations';
    if (!sources.length) {
        result.determined = listFormal;
        result.complete = listFormal;
        result.reason = listFormal ? '' : '空来源列表的正式引用语义未确认';
        return result;
    }
    let unknown = false;
    for (const entry of sources){
        const item = object(entry), raw = typeof entry === 'string' ? entry : item?.url ?? item?.link;
        if (typeof raw === 'string') result.original_urls.push(raw);
        const type = String(item?.type ?? item?.source_type ?? item?.kind ?? '').toLowerCase();
        const excluded = item?.is_cited === false || /search|candidate|retriev|visited/.test(type);
        if (excluded) {
            unknown = true;
            continue;
        }
        const explicit = item?.is_cited === true || item?.cited === true || /^(citation|cited|formal_citation|reference_cited)$/.test(type);
        const normalized = normalizedUrl(raw);
        if (!normalized) {
            result.invalid++;
            unknown = true;
            continue;
        }
        if (!listFormal && !explicit) {
            unknown = true;
            continue;
        }
        result.urls.push(normalized);
        if (officialUrl(normalized, brand)) result.hit = true;
    }
    result.urls = [
        ...new Set(result.urls)
    ];
    result.complete = listFormal && !unknown;
    result.determined = result.hit || result.complete;
    result.reason = result.determined ? '' : result.invalid ? '引用链接解析失败且没有已确认官网引用' : '来源链接尚未确认属于正式引用';
    return result;
}
function positionState(body, prompt, available, truncated = false) {
    const text = (0, _geoanalysis.visibleBody)(body, prompt), positions = (0, _geoanalysis.brandPositionsFromText)(text), brands = (0, _geoanalysis.monitoredBrands)();
    const textAvailable = available && !!text.trim();
    const present = brands.filter((brand)=>positions[brand] !== null).sort((a, b)=>positions[a] - positions[b] || a.localeCompare(b));
    return {
        positions,
        ranks: Object.fromEntries(present.map((brand, index)=>[
                brand,
                index + 1
            ])),
        mentions: Object.fromEntries(brands.map((brand)=>[
                brand,
                !textAvailable || truncated && positions[brand] === null ? null : positions[brand] !== null ? 1 : 0
            ])),
        brandEligible: Object.fromEntries(brands.map((brand)=>[
                brand,
                textAvailable && (!truncated || positions[brand] !== null) ? 1 : 0
            ])),
        mentionEligible: textAvailable && !truncated ? 1 : 0,
        positionEligible: textAvailable && !truncated ? 1 : 0,
        reason: !available ? '正文未取得、来源版本未确认或身份冲突' : !textAvailable ? '缺少可判定的回答正文' : truncated ? '正文明确截断，未出现的品牌不能确认未提及' : ''
    };
}

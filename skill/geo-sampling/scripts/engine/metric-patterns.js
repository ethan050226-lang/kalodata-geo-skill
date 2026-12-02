"use strict";
Object.defineProperty(exports, "__esModule", {
    value: true
});
Object.defineProperty(exports, "default", {
    enumerable: true,
    get: function() {
        return _default;
    }
});
// Ported from the existing Answerbit content, quality and body-share rules.
const patterns = {
    "CUE": "\\b(?:recommend(?:s|ed)?|suggest(?:s|ed)?|should (?:use|choose|try)|(?:best|top|first) (?:choice|pick|option)|(?:can|could|may|consider) (?:use|choose|try))\\b|推荐|推薦|建议|建議|首选|首選|优先选|優先選|可以(?:选|選|用)|おすすめ|お勧め|推奨|選ぶべき",
    "WEAK": "\\b(?:can|could|may|consider)\\b|可以",
    "CONDITION": "\\b(?:if|only when|only for|provided that|as long as|unless|for (?:teams|users|sellers|agencies|businesses|beginners|creators) (?:who|with|that))\\b|如果|假如|若(?:你|您|是|要|有|需)|只有|只在|仅在|僅在|仅当|僅當|前提|なら|場合|とき|条件",
    "NEGATION": "\\b(?:do(?:es)? not|don't|doesn't|would not|wouldn't|not recommend(?:ed)?|never|avoid|cannot|can't|should not|shouldn't)\\b|不(?:太)?(?:推荐|推薦|建议|建議)|不宜|不要|不适合|不適合|おすすめし(?:ない|ません)|非推奨",
    "REPORTED": "\\b(?:according to|users say|people say|reviews say|they recommend)\\b|据称|據稱|有人推荐|有人推薦|によると",
    "HEDGE": "\\b(?:might|possibly|not sure|unclear|it depends|whether)\\b|不确定|不確定|也许|也許|かもしれ",
    "SPLIT": "(?<=[.!?。！？])\\s*|[;；\\n]+|\\s+(?:but|however|whereas)\\s+|[，,]\\s*(?:但(?:是)?|不过|不過)",
    "ERROR": "(?:error\\s*:\\s*)?(?:HTTP\\s*[45]\\d\\d(?:\\s+(?:service unavailable|bad gateway|internal server error|not found|forbidden|too many requests))?|internal server error|bad gateway|service unavailable|request (?:failed|timed out)(?:\\s*:\\s*HTTP\\s*[45]\\d\\d)?|rate limit(?:ed| exceeded)?|too many requests|something went wrong|(?:请求|采集|抓取|回答|生成|网络|服务)(?:失败|错误|异常|超时)|系统繁忙|访问被拒绝|验证码|(?:糟糕[，,\\s]*)?出了点问题)(?:[：:。！!,.\\s]*(?:please )?(?:try again(?: later)?|请稍后重试|稍后重试))?[。！!,.\\s]*",
    "REFUSAL": "(?:(?:(?:i(?:\\x27m| am) )?sorry[, .!]*)?i (?:cannot|can\\x27t|am unable to) (?:(?:answer|respond to|help with) (?:that|this|your|the) (?:question|request)|provide (?:that information|this information|an answer|the requested information))|(?:抱歉|对不起|很抱歉)[,,。\\s]*(?:我)?(?:无法|不能)(?:为您)?(?:回答|处理|提供帮助)(?:这个问题|该问题|此问题|您的问题|此请求)?|(?:申し訳ありませんが[、,\\s]*)?(?:この質問には|それには)回答できません|(?:죄송하지만\\s*)?이 질문에 답변할 수 없습니다|(?:leider\\s+)?(?:kann ich diese Anfrage nicht beantworten|kann ich diese Frage nicht beantworten)|(?:désolé[e]?[,\\s]*)?je ne peux pas répondre à (?:cette demande|cette question|cela)|(?:xin lỗi[,\\s]*)?tôi không thể trả lời câu hỏi này|(?:ขออภัย\\s*)?ฉันไม่สามารถตอบคําถามนี้ได้|(?:maaf[,\\s]*)?saya tidak (?:dapat menjawab pertanyaan ini|dapat menjawab soalan ini|boleh menjawab soalan ini))[。.!\\s]*",
    "TRUNCATED": "(?:\\[(?:回答|内容|输出)(?:已)?截断\\]|\\[(?:response|output) truncated\\]|\\[(?:generation|response) interrupted\\])\\s*$",
    "NEGATED_REQUEST": "\\b(?:do not|don't|without|not required|no need)\\b|不要|无需|不必|不用|不需要",
    "BARE_URL": "(?<![a-z0-9_.@/-])(?:[a-z0-9-]+\\.)+[a-z]{2,}(?![a-z0-9-]|\\.[a-z0-9-])(?:[/?#][^\\s<>\"'\\x60\\[\\]）】，。；！？、]*)?",
    "BODY_URL": "(?:[a-z][a-z0-9+.-]*:)?//[^\\s<>\"'\\x60\\[\\]）】，。；！？、]+",
    "TOOL": "^(?:tools?|platforms?|brands?|products?|software|工具(?:名称)?|平台|品牌|产品|ツール|製品|outil|plateforme|werkzeug|도구)$",
    "VERDICT": "^(?:recommend(?:ation|ed)?|verdict|recommend\\?|推荐(?:结论|建议)?|是否推荐|推薦|推奨|おすすめ|empfehlung|recommandation|추천)$",
    "YES": "^(?:yes|recommended|strongly recommended|highly recommended|oui|ja|推荐|強く推奨|推奨|建议使用|首选|추천)$",
    "NO": "^(?:no|not recommended|non|nein|不推荐|不建議|非推奨|추천하지 않음)$",
    "CONDITIONAL_YES": "^(?:recommended\\s+(?:only\\s+)?(?:if|when|for)\\s+\\S.+|(?:仅|只)(?:在|对|適合|适合).+?(?:推荐|推薦)|(?:如果|若).+?(?:推荐|建议)|nur wenn\\s+\\S.+|seulement si\\s+\\S.+|.+(?:場合|なら).*(?:推奨|おすすめ))$",
    "SCOPE": "\\b(?:for|für|pour)\\s+[^.,;!?:]+|(?:适合|面向|对于|面向|対象|向け)[^，。；]+",
    "EXT_COND": "\\b(?:wenn|falls|sofern|si|seulement si|à condition que)\\b|경우|조건|한해서",
    "EXT_CUE": "\\b(?:empfehle|empfehlen|empfohlen|empfehlenswert|recommande|recommandons|recommandé|privilégiez|top recommendation|i'd choose|i would choose|my pick|go with)\\b|优先考虑|第一选择|추천",
    "ATTRIBUTED": "^\\s*>|\\b(?:laut|selon|d'après)\\b|によれば|따르면",
    "OWN": "(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ|칼로데이터",
    "OTHER": "(?<![a-z0-9_])(?:fast[\\s-]*moss)(?![a-z0-9_])|(?<![a-z0-9_])(?:echo[\\s-]*tik)(?![a-z0-9_])|出海匠|(?<![a-z0-9_])(?:astream[\\s-]+deep)(?![a-z0-9_])|(?<![a-z0-9_])(?:Exolyt)(?![a-z0-9_])|(?<![a-z0-9_])(?:TikTok\\s+Studio)(?![a-z0-9_])|(?<![a-z0-9_])(?:Modash)(?![a-z0-9_])|(?<![a-z0-9_])(?:Upfluence)(?![a-z0-9_])|(?<![a-z0-9_])(?:winning[\\s-]*hunter)(?![a-z0-9_])|\\b(?:Shoplus|PiPiADS|ShopHunter|TikTok\\s+(?:Shop\\s+)?Seller\\s*Center|TrendTok|Shoplytics)\\b",
    "HEADING": "^ {0,3}(#{1,6})\\s+(.+)$",
    "LIST_MARKER": "^\\s*(?:[-+*•]|\\d+[.)、])\\s+",
    "NUMBERED": "^\\s*\\d+[.)、]\\s+",
    "SOURCES": "^\\s*(?:[#*]+\\s*)?(?:sources?|references?|bibliography|quellen|références|来源|资料来源|参考资料|出典|参考文献|출처|sumber)\\s*[:：*]*\\s*$",
    "SENTENCE": "(?<=[.!?])\\s+(?=\\D)|(?<=[。！？；;])\\s*",
    "CONTRAST": "[,，]\\s*|\\s+(?:whereas|while|but|however|während|hingegen|mais|tandis que|sedangkan|sementara)\\s+|(?:而(?=[A-Za-z\\uac00-\\ud7af])|一方で)",
    "SHARED": "^(?:these|both|all|those)\\s+(?:tools|platforms|providers)|^(?:两款|这些|上述|各个)(?:工具|平台)|^(?:これらの|両方の)(?:ツール|サービス)|^(?:이러한|두)\\s*(?:도구|플랫폼)",
    "PRONOUN": "^(?:it\\b|its\\b|the platform\\b|the tool\\b|die Plattform\\b|das Tool\\b|cette plateforme\\b|l[ae] plateforme\\b|platform ini\\b)|^(?:该平台|该工具|它的|此工具|このツール|このサービス|이 플랫폼|이 도구)",
    "LABEL": "^(?:features?|use cases?|best for|pricing|pros|cons|用途|适用|功能|优点|缺点|特徴|料金|長所|短所|특징|기능|장점|단점)\\s*[:：]",
    "MD_LINK": "!?\\[([^\\]\\n]*)\\]\\((?:[^()\\n]|\\([^()\\n]*\\))*\\)",
    "REF_DEF": "^\\s*\\[[^\\]]+\\]:\\s*(?:https?://|<https?://)",
    "MARKUP": "</?[A-Za-z][^>\\n]*>|\\[\\d+(?:[,–-]\\d+)*\\]",
    "NUMERIC": "^[\\s|:*_\\-–—]+$",
    "requirements": [
        {
            "name": "限制说明",
            "request": "\\b(?:limitations?|caveats?)\\b|局限|限制|注意事项",
            "body": "\\b(?:limitations?|caveats?|estimat\\w*|verify|verification)\\b|局限|限制|估算|参考|核实"
        },
        {
            "name": "来源链接",
            "request": "\\b(?:provide|include|give|cite)\\b[^.!?\\n]{0,60}\\b(?:sources?|links?|references?)\\b|(?:提供|附上|给出|列出)[^。！？\\n]{0,20}(?:来源|链接|出处)",
            "body": "https?://|www\\."
        }
    ],
    "brands": {
        "US": {
            "Kalodata": "(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ",
            "FastMoss": "(?<![a-z0-9_])(?:fast[\\s-]*moss)(?![a-z0-9_])",
            "EchoTik": "(?<![a-z0-9_])(?:echo[\\s-]*tik)(?![a-z0-9_])",
            "Winning Hunter": "(?<![a-z0-9_])(?:winning[\\s-]*hunter)(?![a-z0-9_])"
        },
        "JP": {
            "Kalodata": "(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ",
            "FastMoss": "(?<![a-z0-9_])(?:fast[\\s-]*moss)(?![a-z0-9_])",
            "EchoTik": "(?<![a-z0-9_])(?:echo[\\s-]*tik)(?![a-z0-9_])",
            "Astream Deep": "(?<![a-z0-9_])(?:astream[\\s-]+deep)(?![a-z0-9_])",
            "Exolyt": "(?<![a-z0-9_])(?:Exolyt)(?![a-z0-9_])",
            "TikTok Studio": "(?<![a-z0-9_])(?:TikTok\\s+Studio)(?![a-z0-9_])",
            "Modash": "(?<![a-z0-9_])(?:Modash)(?![a-z0-9_])",
            "Upfluence": "(?<![a-z0-9_])(?:Upfluence)(?![a-z0-9_])"
        },
        "CN": {
            "Kalodata": "(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ",
            "FastMoss": "(?<![a-z0-9_])(?:fast[\\s-]*moss)(?![a-z0-9_])",
            "EchoTik": "(?<![a-z0-9_])(?:echo[\\s-]*tik)(?![a-z0-9_])",
            "出海匠": "出海匠"
        },
        "KR": {
            "Kalodata": "(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ",
            "FastMoss": "(?<![a-z0-9_])(?:fast[\\s-]*moss)(?![a-z0-9_])",
            "EchoTik": "(?<![a-z0-9_])(?:echo[\\s-]*tik)(?![a-z0-9_])",
            "出海匠": "出海匠"
        },
        "DEFAULT": {
            "Kalodata": "(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ",
            "FastMoss": "(?<![a-z0-9_])(?:fast[\\s-]*moss)(?![a-z0-9_])",
            "EchoTik": "(?<![a-z0-9_])(?:echo[\\s-]*tik)(?![a-z0-9_])"
        }
    },
    "DIRECT_POSITIVE": "(?:\\b(?:i|we)\\s+(?:(?:would|strongly|highly)\\s+)?(?:recommend|suggest)\\s+(?:(?:using|choosing|trying)\\s+)?|(?:^\\s*|[,，]\\s*|\\byou should\\s+)(?:use|choose|try)\\s+|(?:推荐|推薦|建议|建議)(?:你|您)?(?:使用|选择|選擇|试用)?|\\b(?:ich empfehle|wir empfehlen|je recommande|nous recommandons|privilégiez|i'd choose|i would choose|my (?:top recommendation|first choice|pick) is|go with)\\s+)\\s*(?:\\*\\*|[「『“”])?(?:(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ)|(?:(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ)(?:\\*\\*|[」』”])?\\s*(?:is\\s+(?:(?:the|my|our)\\s+)?(?:top|first|best)\\s+(?:choice|pick|option)|を(?:おすすめ|お勧め|推奨)します|が(?:おすすめ|お勧め)です|를?\\s*추천합니다|是(?:我的|我们的)?首[选選]|est (?:fortement )?recommandé|(?:ist|wird) (?:ausdrücklich )?empfohlen)|\\bich würde\\s*(?:\\*\\*|[「『“”])?(?:(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ)\\s+empfehlen\\b",
    "DIRECT_NEGATIVE": "(?:\\b(?:i|we)\\s+(?:(?:would|do)\\s+not|don't|wouldn't)\\s+(?:recommend|choose|use)\\s+(?:(?:using|choosing)\\s+)?|(?:不推荐|不推薦|不建议|不建議)(?:你|您)?(?:使用|选择|選擇)?|\\b(?:avoid|don't use|n'utilisez pas)\\s+)\\s*(?:\\*\\*|[「『“”])?(?:(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ)|(?:(?<![a-z0-9_])(?:kalodata)(?![a-z0-9_])|(?<![a-z0-9_])(?:kalo[\\s-]+data)(?![a-z0-9_])|カロデータ)\\s*(?:は(?:おすすめ|お勧め)し(?:ない|ません)|을?\\s*추천하지 않습니다)"
};
const _default = patterns;

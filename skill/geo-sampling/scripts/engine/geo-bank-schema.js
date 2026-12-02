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
    get BANK_READ_MODES () {
        return BANK_READ_MODES;
    },
    get QUESTION_ASSOCIATION_STATUSES () {
        return QUESTION_ASSOCIATION_STATUSES;
    }
});
const QUESTION_ASSOCIATION_STATUSES = [
    'matched',
    'restored',
    'linked_multiple',
    'pending',
    'conflict'
];
const BANK_READ_MODES = [
    'snapshot',
    'incremental',
    'rolling'
];

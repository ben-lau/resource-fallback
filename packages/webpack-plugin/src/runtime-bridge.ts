/** Connect webpack's own loader to the active page runtime. */
export function generateWebpackRuntimeBridge(): string {
  return [
    '/* @resource-fallback */',
    'if (typeof window !== "undefined" && typeof __webpack_require__.l === "function" && !__webpack_require__.l.__rf_wrapped) {',
    '  var __rf_original = __webpack_require__.l;',
    '  var __rf_wrapped = function(url, done, key, chunkId, fetchPriority) {',
    '    var internal = window.__RF__ && window.__RF__.internal;',
    '    var receiver = this;',
    '    if (internal && internal.loadWebpack && internal.loadWebpack({',
    '      runtime: __webpack_require__, url: url, done: done, key: key, chunkId: chunkId,',
    '      load: function(candidate, complete) {',
    '        __rf_original.call(receiver, candidate, complete, key, chunkId, fetchPriority);',
    '      },',
    '    })) return;',
    '    return __rf_original.apply(this, arguments);',
    '  };',
    '  __rf_wrapped.__rf_wrapped = true;',
    '  __webpack_require__.l = __rf_wrapped;',
    '}',
  ].join('\n');
}

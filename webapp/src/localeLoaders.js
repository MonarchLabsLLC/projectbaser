// Keep native dynamic imports for Webpack while this legacy app compiles TypeScript to CommonJS.
export const localeLoaders = {
    'ca': () => import(/* webpackChunkName: "locale-ca" */ '../i18n/ca.json'),
    'de': () => import(/* webpackChunkName: "locale-de" */ '../i18n/de.json'),
    'el': () => import(/* webpackChunkName: "locale-el" */ '../i18n/el.json'),
    'es': () => import(/* webpackChunkName: "locale-es" */ '../i18n/es.json'),
    'fr': () => import(/* webpackChunkName: "locale-fr" */ '../i18n/fr.json'),
    'id': () => import(/* webpackChunkName: "locale-id" */ '../i18n/id.json'),
    'it': () => import(/* webpackChunkName: "locale-it" */ '../i18n/it.json'),
    'ja': () => import(/* webpackChunkName: "locale-ja" */ '../i18n/ja.json'),
    'nl': () => import(/* webpackChunkName: "locale-nl" */ '../i18n/nl.json'),
    'oc': () => import(/* webpackChunkName: "locale-oc" */ '../i18n/oc.json'),
    'pt-br': () => import(/* webpackChunkName: "locale-pt-br" */ '../i18n/pt_BR.json'),
    'ru': () => import(/* webpackChunkName: "locale-ru" */ '../i18n/ru.json'),
    'sv': () => import(/* webpackChunkName: "locale-sv" */ '../i18n/sv.json'),
    'tr': () => import(/* webpackChunkName: "locale-tr" */ '../i18n/tr.json'),
    'zh-cn': () => import(/* webpackChunkName: "locale-zh-cn" */ '../i18n/zh_Hans.json'),
    'zh-tw': () => import(/* webpackChunkName: "locale-zh-tw" */ '../i18n/zh_Hant.json'),
}

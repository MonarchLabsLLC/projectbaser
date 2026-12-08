import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'

const locales = ['fr', 'es', 'de', 'it']
const load = file => JSON.parse(readFileSync(file, 'utf8'))
const temp = mkdtempSync(path.join(tmpdir(), 'projectbaser-gt-'))
const markdownStructure = value => value.split('\n').map(line => line.match(/^\s*(?:#{1,2} |[-*] |\d+\. |\*\[|\[)/)?.[0] || '')
const params = value => [...value.matchAll(/\{(\w+)[,}]/g)].map(match => match[1]).sort()
try {
    const publicFile = path.join(temp, 'public.json')
    execFileSync('python3', ['scripts/localize-landing.py', '--extract', publicFile])
    const marketing = load(publicFile)
    const boards = load('webapp/i18n/en.json')
    const templateSources = Object.keys(load('server/assets/template-locales/fr.json')).sort()
    const sortedKeys = object => Object.keys(object).sort()
    for (const locale of locales) {
        const catalog = load('webapp/i18n/' + locale + '.json')
        const templates = load('server/assets/template-locales/' + locale + '.json')
        assert.deepEqual(Object.keys(templates).sort(), templateSources, locale + ' starter catalog coverage')
        assert.ok(Object.values(templates).every(s => typeof s === 'string' && s.trim()))
        for (const source of templateSources.filter(s => /^#{1,2} /.test(s))) {
            assert.deepEqual(markdownStructure(templates[source]), markdownStructure(source), locale + ' starter Markdown: ' + source)
        }
        const site = load('webapp/i18n/marketing/' + locale + '.json')
        assert.deepEqual(sortedKeys(catalog), sortedKeys(boards), locale + ' board catalog coverage')
        assert.deepEqual(sortedKeys(site), [...marketing].sort(), locale + ' public catalog coverage')
        for (const [id, source] of Object.entries(boards)) {
            assert.ok(catalog[id].trim(), locale + '/' + id)
            assert.deepEqual(params(catalog[id]), params(source), locale + '/' + id)
        }
        for (const source of marketing) assert.ok(site[source]?.trim(), locale + '/' + source)
    }
    const dictionary = Object.fromEntries([...Object.values(boards), ...marketing, ...templateSources].map((s, i) =>
        ['s' + i, s.replaceAll("'", "''").replace(/[<>]/g, c => "'" + c + "'")]))
    writeFileSync(path.join(temp, 'dictionary.json'), JSON.stringify(dictionary))
    writeFileSync(path.join(temp, 'gt.config.json'), JSON.stringify({
        defaultLocale: 'en', locales, files: {gt: {output: path.relative(process.cwd(), path.join(temp, '[locale].json'))}},
    }))
    execFileSync('gt', ['--skip-version-check', 'generate', '-c', path.join(temp, 'gt.config.json'), '--dictionary',
        path.relative(process.cwd(), path.join(temp, 'dictionary.json'))], {stdio: 'inherit'})
    assert.deepEqual(new Set(Object.values(load(path.join(temp, 'en.json')))), new Set(Object.values(dictionary)))
    console.log(Object.keys(boards).length + ' board UI and ' + marketing.length + ' marketing and ' + templateSources.length + ' starter entries verified in four regional catalogs.')
} finally {
    rmSync(temp, {recursive: true, force: true})
}

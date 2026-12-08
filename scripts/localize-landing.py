#!/usr/bin/env python3
"""Generate locale HTML by replacing text in the canonical English documents."""
import argparse
from collections import Counter
from html import escape, unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]
HOST = 'https://projectbaser.com'
LOCALES = {'en': 'English', 'fr': 'Français', 'es': 'Español', 'de': 'Deutsch', 'it': 'Italiano'}
SOCIAL_LOCALES = {'fr': 'fr_FR', 'es': 'es_ES', 'de': 'de_DE', 'it': 'it_IT'}
TAGS = {'en': 'en', 'fr': 'fr-FR', 'es': 'es-ES', 'de': 'de-DE', 'it': 'it-IT'}
FLAGS = {'en': '🇺🇸', 'fr': '🇫🇷', 'es': '🇪🇸', 'de': '🇩🇪', 'it': '🇮🇹'}
TITLES = {
    'en': 'Project management boards for delivery teams | ProjectBaser',
    'fr': 'Tableaux de gestion de projet en France | ProjectBaser',
    'es': 'Tableros de gestión de proyectos en España | ProjectBaser',
    'de': 'Projektmanagement-Boards für Deutschland | ProjectBaser',
    'it': 'Bacheche di gestione progetti in Italia | ProjectBaser',
}
LANGUAGE_LABELS = {'en': 'Language', 'fr': 'Langue', 'es': 'Idioma', 'de': 'Sprache', 'it': 'Lingua'}
SEGMENT_SPACE = re.compile(r'\s+')
MANAGED = re.compile(r'^[ \t]*<!-- localization:(head|switcher) -->.*?<!-- /localization:\1 -->\n', re.M | re.S)
ATTRIBUTE = re.compile(r"""([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""")
TEXT_ATTRIBUTES = {
    'alt', 'aria-description', 'aria-label', 'aria-roledescription', 'placeholder', 'title',
    'data-title', 'data-description', 'data-label', 'data-shot-title', 'data-shot-text',
    'data-word', 'data-pf-cta-label', 'data-checkout-label'
}
TEXT_META = {'description', 'og:title', 'og:description', 'og:image:alt', 'twitter:title',
             'twitter:description', 'twitter:image:alt'}
URL_ATTRIBUTES = {'src', 'poster', 'href', 'action', 'data-full', 'data-tree-src', 'data-pf-more-href', 'data-pf-cta-href'}
SCHEMA_TEXT = {'headline', 'alternativeHeadline', 'description', 'text', 'caption', 'abstract', 'articleBody', 'articleSection'}
NON_TRANSLATABLE_TERMS = {'Scale', 'Scale.gg', 'ScalePlus', 'ScalePay', 'USD', 'EUR', 'GBP',
                          'Stripe', 'PayPal', 'YouTube', 'Facebook', 'LinkedIn', 'GitHub', 'API',
                          'Starter', 'Starter Plus', 'Plus', 'Pro', 'Pro Max', 'White Label',
                          'CalendarBug', 'ClickCampaigns', 'PageBuilder', 'MyStore', 'PipeLeads',
                          'Courses.gg', 'MailBaser', 'ChatBaser', 'HDHelpDesk', 'BrandBaser',
                          'AppBuilder', 'Invoicer', 'BlogBaser', 'Imager', 'CreatorStudio',
                          'VideoPlayer', 'DocSigner', 'TOSDocs', 'ProjectBaser', 'FunnelMapper',
                          'QuizFunnels', 'HighTicketGPT', 'ScaleGPTs', 'WebinarBaser', 'A/B Lincoln'}

def key(raw):
    value = SEGMENT_SPACE.sub(' ', unescape(raw)).strip()
    if value in NON_TRANSLATABLE_TERMS or not re.search(r'[A-Za-z]{2}', value):
        return ''
    if re.fullmatch(r'(?:[\w.-]+\.(?:gg|ai|com|io|co|net)|https?://\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,})', value, re.I):
        return ''
    return value

def locale_route(locale, route):
    return route if locale == "en" else f"/{locale}{route}".rstrip("/") + "/"

def with_outer_space(raw, value):
    return raw[:len(raw) - len(raw.lstrip())] + value + raw[len(raw.rstrip()):]

class Page(HTMLParser):
    def __init__(self, source, route, locale=None, translations=None, published=()):
        super().__init__(convert_charrefs=False)
        self.source = source
        self.route = route
        self.locale = locale
        self.translations = translations or {}
        self.published = published
        self.messages = Counter()
        self.patches = []
        self.text_start = None
        self.text_end = None
        self.start_lines = [0, *[match.end() for match in re.finditer('\n', source)]]
        self.skip = []
        self.schema = False
        self.feed(source)
        self.flush()

    def pos(self):
        line, column = self.getpos()
        return self.start_lines[line - 1] + column

    def translate(self, raw):
        segment = key(raw)
        if segment:
            self.messages[segment] += 1
        translation = self.translations.get(segment)
        return translation

    def flush(self):
        if self.text_start is not None:
            raw = self.source[self.text_start:self.text_end]
            value = self.translate(raw)
            if value:
                self.patches.append((self.text_start, self.text_end, with_outer_space(raw, escape(value, quote=False))))
            self.text_start = self.text_end = None

    def schema_item(self, content, field=''):
        if isinstance(content, list):
            return [self.schema_item(item, field) for item in content]
        if isinstance(content, dict):
            return {name: self.schema_item(item, name) for name, item in content.items()}
        if isinstance(content, str):
            if field == 'inLanguage' and self.locale:
                return self.locale
            if field in SCHEMA_TEXT:
                return self.translate(content) or content
            if field == 'name':
                return self.translate(content) or content
            if field in {'url', '@id', 'item', 'mainEntityOfPage'}:
                parts = urlsplit(content)
                if self.locale and parts.netloc == 'projectbaser.com' and parts.path == self.route and field != '@id':
                    return urlunsplit(parts._replace(path=locale_route(self.locale, self.route)))
        return content

    def handle_data(self, data):
        if self.skip:
            if self.schema:
                try:
                    original = json.loads(data)
                except json.JSONDecodeError:
                    return
                content = self.schema_item(original)
                if self.locale:
                    payload = json.dumps(content, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
                    self.patches.append((self.pos(), self.pos() + len(data), payload))
            return
        self.text_segment(len(data))

    def text_segment(self, length):
        offset = self.pos()
        if self.text_start is None:
            self.text_start = offset
        self.text_end = offset + length

    def handle_entityref(self, name):
        if not self.skip:
            raw = f'&{name}'
            self.text_segment(len(raw) + int(self.source.startswith(f'{raw};', self.pos())))

    def handle_charref(self, name):
        if not self.skip:
            raw = f'&#{name}'
            self.text_segment(len(raw) + int(self.source.startswith(f'{raw};', self.pos())))

    def rewrite_url(self, raw, is_navigation=False):
        if not self.locale or not raw or raw.startswith(('#', 'javascript:', 'tel:', 'mailto:')):
            return raw
        parsed = urlsplit(raw)
        if is_navigation and parsed.hostname == 'scale.gg' and self.locale != 'en':
            pathname = parsed.path.rstrip('/') or '/'
            if pathname in {'/', '/pricing', '/projectbaser'} or pathname.startswith('/feature-atlas/projectbaser'):
                regional = '/' + self.locale + ('/' if pathname == '/' else pathname + '/')
                return urlunsplit(('https', 'scale.gg', regional, parsed.query, parsed.fragment))
        if (parsed.netloc and parsed.netloc != 'projectbaser.com') or (parsed.scheme and parsed.scheme not in {'http', 'https'}):
            return raw
        resolved = urlsplit(urljoin(HOST + self.route, raw))
        if is_navigation:
            candidate = resolved.path
            if candidate not in self.published:
                candidate = candidate.rstrip('/') + '/'
            if candidate in self.published:
                return urlunsplit(('', '', locale_route(self.locale, candidate), resolved.query, resolved.fragment))
        if not parsed.netloc and not parsed.scheme:
            return urlunsplit(('', '', resolved.path, resolved.query, resolved.fragment))
        return raw

    def handle_starttag(self, tag, attrs):
        self.flush()
        attributes = dict(attrs)
        if tag in {'script', 'style', 'code', 'pre', 'svg'}:
            self.skip.append(tag)
            self.schema = tag == 'script' and attributes.get('type') == 'application/ld+json'
        if self.skip and self.skip[-1] in {'style', 'code', 'pre'}:
            return
        raw = self.get_starttag_text()
        offset = self.pos()
        for attr in ATTRIBUTE.finditer(raw):
            name, *values = attr.groups()
            name = name.lower()
            value_index = next(i for i in range(3) if values[i] is not None)
            value = values[value_index]
            replacement = None
            if name in TEXT_ATTRIBUTES or (tag == 'meta' and name == 'content' and
                (attributes.get('name') in TEXT_META or attributes.get('property') in TEXT_META)):
                replacement = self.translate(value)
            elif tag == 'html' and name == 'lang':
                replacement = self.locale
            elif tag == 'meta' and attributes.get('property') == 'og:locale' and name == 'content':
                replacement = SOCIAL_LOCALES.get(self.locale)
            elif tag == 'meta' and attributes.get('property') == 'og:url' and name == 'content' and self.locale:
                replacement = HOST + locale_route(self.locale, self.route)
            elif tag == 'link' and attributes.get('rel') == 'canonical' and name == 'href' and self.locale:
                replacement = HOST + locale_route(self.locale, self.route)
            elif name in URL_ATTRIBUTES:
                replacement = self.rewrite_url(unescape(value), is_navigation=(tag in {'a', 'area'} or name in {'data-pf-more-href', 'data-pf-cta-href'}))
            elif name == 'data-annual-copy':
                replacement = self.translate(value)
            elif name == 'srcset' and self.locale and 'data:' not in value:
                replacement = ', '.join(' '.join([self.rewrite_url(parts[0]), *parts[1:]]) for item in unescape(value).split(',') if (parts := item.strip().split()))
            if replacement is not None and replacement != unescape(value):
                start, end = attr.span(value_index + 2)
                escaped = escape(replacement, quote=True)
                if value_index == 2:
                    escaped = f'"{escaped}"'
                self.patches.append((offset + start, offset + end, escaped))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if self.skip and self.skip[-1] == tag:
            self.skip.pop()

    def handle_endtag(self, tag):
        self.flush()
        if self.skip and self.skip[-1] == tag:
            self.skip.pop()
            self.schema = False

    def handle_comment(self, _):
        self.flush()

    def html(self):
        source = self.source
        for start, end, replacement in sorted(self.patches, reverse=True):
            source = source[:start] + replacement + source[end:]
        return source



def decorate(source, locale, route):
    def localize_boards_link(match):
        parts = urlsplit(unescape(match[1]))
        query = [(key, value) for key, value in parse_qsl(parts.query, keep_blank_values=True) if key != 'lang']
        query.append(('lang', locale))
        return 'href="' + escape(urlunsplit(parts._replace(query=urlencode(query))), quote=True) + '"'

    source = re.sub(r'href="(https://go\.pipeleads\.ai/pm/boards(?:[?#][^"]*)?)"', localize_boards_link, source)
    alternates = [f'<link rel="alternate" hreflang="{TAGS[code]}" href="{HOST}{locale_route(code, route)}">' for code in LOCALES]
    alternates.append(f'<link rel="alternate" hreflang="x-default" href="{HOST}{route}">')
    links = ''.join(f'<a href="{locale_route(code, route)}" lang="{TAGS[code]}" hreflang="{TAGS[code]}" data-language="{code}">{FLAGS[code]} {name}</a>' for code, name in LOCALES.items())
    picker = f'<details class="market-picker" data-market-menu="{locale}"><summary aria-label="{LANGUAGE_LABELS[locale]}">{FLAGS[locale]} {locale.upper()}</summary><nav aria-label="{LANGUAGE_LABELS[locale]}">{links}</nav></details>'
    source = re.sub(r'<html[^>]*>', f'<html lang="{TAGS[locale]}" dir="ltr">', source, count=1)
    source = re.sub(r'<title>.*?</title>', f'<title>{TITLES[locale]}</title>', source, count=1)
    source = re.sub(r'(<meta (?:property|name)="(?:og:title|twitter:title)" content=")[^"]*', lambda match: match[1] + TITLES[locale], source)
    style = '<style>@media(max-width:700px){.closing-inner{grid-template-columns:minmax(0,1fr)}.closing-inner>*,.closing-copy,.closing-actions{min-width:0;max-width:100%}.closing h2{overflow-wrap:anywhere;hyphens:auto}.closing-copy,.closing-actions .button{overflow-wrap:anywhere;white-space:normal}}.market-picker{position:relative;flex:none;font:600 .85rem system-ui;color:inherit}.market-picker summary{cursor:pointer;white-space:nowrap;padding:.4rem;border:1px solid currentColor;border-radius:.45rem}.market-picker nav{position:absolute;inset-inline-end:0;top:100%;z-index:30;background:white;color:#17212d;min-width:10rem;padding:.4rem;border:1px solid #cbd5e1;border-radius:.5rem}.market-picker a{display:block;padding:.45rem .65rem}</style>'
    head = '\n'.join(alternates) + style + '<script defer src="/static/landing/language.js"></script>'
    return source.replace("</head>", head + "\n</head>", 1).replace('<div class="header-actions">', '<div class="header-actions">' + picker, 1)


def write_sitemap(public):
    urls = {code: HOST + locale_route(code, "/") for code in LOCALES}
    alternates = {TAGS[code]: url for code, url in urls.items()}
    alternates['x-default'] = urls['en']
    links = ''.join(f'<xhtml:link rel="alternate" hreflang="{tag}" href="{url}"/>' for tag, url in alternates.items())
    header = '<?xml version="1.0" encoding="UTF-8"?>\n'
    schema = 'http://www.sitemaps.org/schemas/sitemap/0.9'
    for locale, url in urls.items():
        markup = f'<urlset xmlns="{schema}" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>{url}</loc>{links}</url></urlset>'
        (public / f'sitemap-{locale}.xml').write_text(header + markup + '\n')
    entries = ''.join(f'<sitemap><loc>{HOST}/sitemap-{code}.xml</loc></sitemap>' for code in LOCALES)
    (public / 'sitemap.xml').write_text(header + f'<sitemapindex xmlns="{schema}">{entries}</sitemapindex>\n')
    (public / 'robots.txt').write_text('User-agent: *\nDisallow: /api/\nSitemap: ' + HOST + '/sitemap.xml\n')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--extract", type=Path)
    args=parser.parse_args()
    public=ROOT/"webapp/static/landing"
    source=MANAGED.sub("", (public/"index.html").read_text())
    if args.extract:
        args.extract.write_text(json.dumps(list(Page(source,"/").messages),ensure_ascii=False))
        return
    for locale in LOCALES:
        catalog={} if locale == "en" else json.loads((ROOT/"webapp/i18n/marketing"/f"{locale}.json").read_text())
        page=re.sub(r'(?<=[\x22\x27( ])\./', "/static/landing/", source)
        rendered=Page(page,"/",locale,catalog,{"/"}).html() if locale != "en" else re.sub(r"^[ \t]+$", "", page, flags=re.M)
        (public/f"{locale}.html").write_text(decorate(rendered,locale,"/"))
    write_sitemap(public)

if __name__=="__main__":
    main()

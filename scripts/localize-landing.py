#!/usr/bin/env python3
"""Generate locale HTML by replacing text in the canonical English documents."""
import argparse
from collections import Counter
from html import escape, unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]
HOST = 'https://projectbaser.com'
LOCALES = {'en': 'English', 'fr': 'Français', 'es': 'Español', 'de': 'Deutsch', 'it': 'Italiano'}
SOCIAL_LOCALES = {'fr': 'fr_FR', 'es': 'es_ES', 'de': 'de_DE', 'it': 'it_IT'}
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
    alternates = [f'<link rel="alternate" hreflang="{code}" href="{HOST}{locale_route(code, route)}">' for code in LOCALES]
    alternates.append(f'<link rel="alternate" hreflang="x-default" href="{HOST}{route}">')
    links = " · ".join(f'<a href="{locale_route(code,route)}" lang="{code}" hreflang="{code}">{name}</a>' for code,name in LOCALES.items())
    nav = f'<nav aria-label="{LANGUAGE_LABELS[locale]}" style="padding:1rem;text-align:center">{links}</nav>'
    return source.replace("</head>", "\n".join(alternates)+"\n</head>", 1).replace("</body>", nav+"\n</body>", 1)

def write_sitemap(public):
    home_pages = {code: HOST + locale_route(code, "/") for code in LOCALES}
    alternates = {**home_pages, "x-default": home_pages["en"]}
    alternate_links = "\n".join(
        f'    <xhtml:link rel="alternate" hreflang="{code}" href="{url}" />'
        for code, url in alternates.items()
    )
    entries = "\n".join(
        f"  <url>\n    <loc>{url}</loc>\n{alternate_links}\n  </url>"
        for url in home_pages.values()
    )
    (public / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + entries + "\n</urlset>\n",
        encoding="utf-8",
    )

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--extract", type=Path)
    args=parser.parse_args()
    public=ROOT/"webapp/static/landing"
    source=MANAGED.sub("", (public/"index.html").read_text())
    if args.extract:
        args.extract.write_text(json.dumps(list(Page(source,"/").messages),ensure_ascii=False))
        return
    for locale in SOCIAL_LOCALES:
        catalog=json.loads((ROOT/"webapp/i18n/marketing"/f"{locale}.json").read_text())
        page=re.sub(r'(?<=[\x22\x27( ])\./', "/static/landing/", source)
        rendered=Page(page,"/",locale,catalog,{"/"}).html()
        (public/f"{locale}.html").write_text(decorate(rendered,locale,"/"))
    write_sitemap(public)

if __name__=="__main__":
    main()

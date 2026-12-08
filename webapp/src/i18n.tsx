// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {useEffect, useState} from 'react'

import messages_en from '../i18n/en.json'

import {localeLoaders} from './localeLoaders'
import {UserSettings} from './userSettings'

type Messages = Record<string, string>
const loaders: Record<string, () => Promise<{default: Messages}>> = localeLoaders
const supportedLanguages = ['en', ...Object.keys(loaders)]
const loaded: Record<string, Messages> = {en: messages_en}
const pending = new Map<string, Promise<void>>()

export function useMessages(language: string): Messages {
    const [, redraw] = useState(0)
    useEffect(() => {
        if (loaded[language] || !loaders[language]) {
            return undefined
        }
        let active = true
        if (!pending.has(language)) {
            pending.set(language, loaders[language]().then(({default: messages}) => {
                loaded[language] = messages
            }).catch(() => {
                loaded[language] = messages_en
            }).finally(() => pending.delete(language)))
        }
        pending.get(language)?.then(() => {
            if (active) {
                redraw((value) => value + 1)
            }
        })
        return () => {
            active = false
        }
    }, [language])
    return loaded[language] || messages_en
}

export function getCurrentLanguage(): string {
    let lang = UserSettings.language
    if (!lang) {
        if (supportedLanguages.includes(navigator.language.toLowerCase())) {
            lang = navigator.language.toLowerCase()
        } else if (supportedLanguages.includes(navigator.language.split(/[-_]/)[0])) {
            lang = navigator.language.split(/[-_]/)[0]
        } else {
            lang = 'en'
        }
    }
    return lang
}

export function storeLanguage(lang: string): void {
    UserSettings.language = lang
}

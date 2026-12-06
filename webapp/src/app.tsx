// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import React, {useEffect} from 'react'
import {IntlProvider} from 'react-intl'
import {DndProvider} from 'react-dnd'
import {HTML5Backend} from 'react-dnd-html5-backend'
import {TouchBackend} from 'react-dnd-touch-backend'
import {History} from 'history'

import TelemetryClient from './telemetry/telemetryClient'

import {getKeycloakToken} from './services/keycloak'
import {getMessages} from './i18n'
import {FlashMessages} from './components/flashMessages'
import NewVersionBanner from './components/newVersionBanner'
import {Utils} from './utils'
import {fetchMe, getMe} from './store/users'
import {getLanguage, fetchLanguage, setLanguage} from './store/language'
import {useAppSelector, useAppDispatch} from './store/hooks'
import {fetchClientConfig} from './store/clientConfig'
import FocalboardRouter from './router'

import {IUser} from './user'

type Props = {
    history?: History<unknown>
}

const App = (props: Props): JSX.Element => {
    const language = useAppSelector<string>(getLanguage)
    const me = useAppSelector<IUser|null>(getMe)
    const dispatch = useAppDispatch()

    useEffect(() => {
        dispatch(fetchLanguage())
        dispatch(fetchMe())
        dispatch(fetchClientConfig())
    }, [])

    useEffect(() => {
        const doc = document.documentElement
        const previous = {lang: doc.lang, dir: doc.dir}
        doc.lang = language.replaceAll('_', '-')
        doc.dir = /^(ar|fa|he|ur)([-_]|$)/i.test(language) ? 'rtl' : 'ltr'
        return () => {
            doc.lang = previous.lang
            doc.dir = previous.dir
        }
    }, [language])

    useEffect(() => {
        if (me) {
            TelemetryClient.setUser(me)
        }
    }, [me])

    useEffect(() => {
        if (!me) return undefined
        const token = getKeycloakToken()
        if (!token) return undefined
        const controller = new AbortController()
        let lastRead = 0
        const refresh = async () => {
            const current = getKeycloakToken()
            if (!current || Date.now() - lastRead < 60_000) return
            lastRead = Date.now()
            try {
                const response = await fetch('/api/v2/auth/profile-language', {
                    headers: {Authorization: 'Bearer ' + current}, signal: controller.signal,
                    cache: 'no-store', redirect: 'error',
                })
                if (!response.ok) return
                const {uiLocale} = await response.json()
                const lang = typeof uiLocale === 'string' ? uiLocale.split('-')[0] : ''
                if (!controller.signal.aborted && current === getKeycloakToken() && ['en', 'fr', 'es', 'de', 'it'].includes(lang)) {
                    dispatch(setLanguage(lang))
                }
            } catch { /* Keep the existing board language while offline. */ }
        }
        void refresh()
        window.addEventListener('focus', refresh)
        return () => {
            controller.abort()
            window.removeEventListener('focus', refresh)
        }
    }, [me?.id, dispatch])

    return (
        <IntlProvider
            locale={language.split(/[_]/)[0]}
            messages={getMessages(language)}
        >
            <DndProvider backend={Utils.isMobile() ? TouchBackend : HTML5Backend}>
                <FlashMessages milliseconds={2000}/>
                <div id='frame'>
                    <div id='main'>
                        <NewVersionBanner/>
                        <FocalboardRouter history={props.history}/>
                    </div>
                </div>
            </DndProvider>
        </IntlProvider>
    )
}

export default React.memo(App)

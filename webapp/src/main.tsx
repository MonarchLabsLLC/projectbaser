// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import React from 'react'
import ReactDOM from 'react-dom'
import {IntlProvider} from 'react-intl'

import {Provider as ReduxProvider} from 'react-redux'

import {store as emojiMartStore} from 'emoji-mart'

import {useMessages} from './i18n'
import {getLanguage} from './store/language'

import App from './app'
import {initThemes} from './theme'
import {importNativeAppSettings} from './nativeApp'
import {UserSettings} from './userSettings'

import {IUser} from './user'
import {getMe} from './store/users'
import {useAppSelector} from './store/hooks'

import '@mattermost/compass-icons/css/compass-icons.css'

import './styles/variables.scss'
import './styles/main.scss'
import './styles/labels.scss'
import './styles/_markdown.scss'

import store from './store'
import WithWebSockets from './components/withWebSockets'
import {KeycloakAuthProvider} from './components/keycloakAuthProvider'

emojiMartStore.setHandlers({getter: UserSettings.getEmojiMartSetting, setter: UserSettings.setEmojiMartSetting})
importNativeAppSettings()

initThemes()

const MainApp = () => {
    const me = useAppSelector<IUser|null>(getMe)

    return (
        <WithWebSockets userId={me?.id}>
            <App/>
        </WithWebSockets>
    )
}

const LocalizedAuth = () => {
    const language = useAppSelector<string>(getLanguage)
    const messages = useMessages(language)
    return (
        <IntlProvider
            locale={language}
            messages={messages}
        >
            <KeycloakAuthProvider>
                <MainApp/>
            </KeycloakAuthProvider>
        </IntlProvider>
    )
}

ReactDOM.render(
    (
        <ReduxProvider store={store}>
            <LocalizedAuth/>
        </ReduxProvider>
    ),
    document.getElementById('focalboard-app'),
)

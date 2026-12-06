// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {getKeycloakInstance, keycloakLogin} from './keycloak'

jest.mock('../../node_modules/keycloak-js/lib/keycloak.js', () => ({
    __esModule: true,
    default: class {
        login = jest.fn()
    },
}))

describe('keycloakLogin language handoff', () => {
    beforeEach(() => {
        localStorage.clear()
        window.history.replaceState(null, '', '/login')
        jest.clearAllMocks()
    })

    test.each(['en', 'fr', 'es', 'de', 'it'])('uses saved %s for interactive sign-in', (language) => {
        localStorage.setItem('projectbaser-public-language', language)

        keycloakLogin()

        expect(getKeycloakInstance().login).toHaveBeenCalledWith({
            redirectUri: window.location.origin + '/',
            locale: language,
        })
    })

    test('prefers a supported sign-in language without changing the saved selection or return path', () => {
        localStorage.setItem('projectbaser-public-language', 'fr')
        window.history.replaceState(null, '', '/login?lang=it')
        const returnPath = '/team/0?scale_workspace_code=example'

        keycloakLogin(returnPath)

        expect(getKeycloakInstance().login).toHaveBeenCalledWith({
            redirectUri: window.location.origin + returnPath,
            locale: 'it',
        })
        expect(localStorage.getItem('projectbaser-public-language')).toBe('fr')
    })

    test('uses the saved language if the URL hint is unsupported', () => {
        localStorage.setItem('projectbaser-public-language', 'de')
        window.history.replaceState(null, '', '/login?lang=unsupported')

        keycloakLogin()

        expect(getKeycloakInstance().login).toHaveBeenCalledWith({
            redirectUri: window.location.origin + '/',
            locale: 'de',
        })
    })

    test('lets Keycloak negotiate when there is no supported selection', () => {
        localStorage.setItem('projectbaser-public-language', 'unsupported')
        window.history.replaceState(null, '', '/login?lang=unsupported')

        keycloakLogin()

        expect(getKeycloakInstance().login).toHaveBeenCalledWith({
            redirectUri: window.location.origin + '/',
            locale: undefined,
        })
    })
})

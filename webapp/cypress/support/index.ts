// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import '@testing-library/cypress/add-commands'

import 'cypress-real-events/support'

import './api_commands'
import './ui_commands'

import 'cypress-failed-log'

// Native-account specs run entirely on loopback. The passive SSO check has
// no signed-in identity. All account and board requests use the real server.
beforeEach(() => {
    const base = new URL(Cypress.config('baseUrl') || '')
    expect(['localhost', '127.0.0.1', '[::1]']).to.include(base.hostname)
    cy.intercept('GET', 'https://auth.groovetech.io/**/protocol/openid-connect/3p-cookies/step1.html', {
        headers: {'content-type': 'text/html'},
        body: '<script>parent.postMessage("unsupported", "*")</script>',
    })
    cy.intercept('GET', 'https://auth.groovetech.io/**/protocol/openid-connect/auth?*', (request) => {
        const params = new URL(request.url).searchParams
        const target = new URL(params.get('redirect_uri') || '')
        expect(target.origin).to.equal(base.origin)
        expect(params.get('prompt')).to.equal('none')
        target.hash = new URLSearchParams({error: 'login_required', state: params.get('state') || ''}).toString()
        request.reply({statusCode: 302, headers: {location: target.toString()}})
    })
})

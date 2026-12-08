// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

describe('Login actions', () => {
    const username = Cypress.env('username')
    const email = Cypress.env('email')
    const password = Cypress.env('password')

    beforeEach(() => {
        localStorage.setItem('language', 'en')

        // Model external navigation without sending the synthetic account to a live provider.
        cy.intercept('GET', 'https://app.scaleplus.gg/logout?*', (request) => {
            const origin = new URL(Cypress.config('baseUrl') || '').origin
            expect(new URL(request.url).searchParams.get('redirect')).to.equal(origin)
            request.reply({statusCode: 302, headers: {location: origin + '/static/landing/en.html'}})
        }).as('sharedLogout')
        cy.intercept('GET', 'https://app.scaleplus.gg/app-launcher.js', {body: ''})
        cy.intercept('GET', 'https://auth.groovetech.io/**/protocol/openid-connect/auth?*', (request) => {
            if (new URL(request.url).searchParams.get('prompt') !== 'none') {
                request.alias = 'interactiveLogin'
                request.reply({statusCode: 200, headers: {'content-type': 'text/html'}, body: '<title>Test identity provider</title>'})
            }
        })
    })

    it('Shows the public sign-in destination and starts the ProjectBaser authorization flow', () => {
        // Signed-out visitors see the public site. The legacy /login route starts OIDC.
        cy.visit('/')
        cy.get('.login-link').should('have.attr', 'href').then((href) => {
            const target = new URL(String(href))
            expect(target.origin).to.equal('https://go.pipeleads.ai')
            expect(target.pathname).to.equal('/pm/boards')
        })
        cy.visit('/login')
        cy.wait('@interactiveLogin').then(({request}) => {
            const params = new URL(request.url).searchParams
            expect(params.get('client_id')).to.equal('app-projectbaser')
            expect(params.get('response_type')).to.equal('code')
            expect(params.get('code_challenge_method')).to.equal('S256')
            expect(params.get('redirect_uri')).to.equal(new URL('/', Cypress.config('baseUrl') || '').href)
        })
    })

    it('Keeps the public About heading and return link reachable on desktop and mobile', () => {
        for (const [width, height] of [[1440, 900], [390, 844]]) {
            cy.viewport(width, height)
            cy.visit('/about')
            cy.get('.AboutPage h1').should(($heading) => {
                expect($heading[0].getBoundingClientRect().top).to.be.at.least(0)
            })
            cy.get('.AboutPage .back-button').scrollIntoView().should(($link) => {
                const bounds = $link[0].getBoundingClientRect()
                expect(bounds.top).to.be.at.least(0)
                expect(bounds.bottom).to.be.at.most(height)
            })
        }
    })

    it('Clears an expired authenticated session and requests shared logout', () => {
        const origin = new URL(Cypress.config('baseUrl') || '').origin
        cy.intercept('GET', 'https://app.scaleplus.gg/logout?*', (request) => {
            expect(new URL(request.url).searchParams.get('redirect')).to.equal(origin)
            request.reply({statusCode: 302, headers: {location: origin + '/static/landing/en.html'}})
        }).as('expiredLogout')
        cy.visit('/static/landing/en.html')
        cy.window().then((win) => {
            win.localStorage.setItem('focalboardSessionId', 'expired-fixture-session')
            win.localStorage.setItem('focalboardTeamId', 'old-fixture-workspace')
        })
        cy.visit('/about')
        cy.wait('@expiredLogout')
        cy.get('.login-link').should('be.visible')
        cy.window().its('localStorage').then((storage) => {
            expect(storage.getItem('focalboardSessionId')).to.equal(null)
            expect(storage.getItem('focalboardTeamId')).to.equal(null)
        })
    })

    it('Registers in a private workspace, changes the native password and signs out', () => {
        // Register the first local account through the native registration route.
        cy.visit('/register')
        cy.location('pathname').should('eq', '/register')
        cy.get('.RegisterPage').contains('Sign up')
        cy.get('#login-email').type(email)
        cy.get('#login-username').type(username)
        cy.get('#login-password').type(password)
        cy.get('button').contains('Register').click()
        workspaceIsAvailable()

        logoutUser()
        cy.visit('/')
        cy.get('.login-link').should('be.visible')

        // Native credentials are supported by the API. Interactive sign-in uses OIDC.
        loginUser(password)

        // Can change password
        cy.log('**Can change password**')
        const newPassword = 'new_password'
        cy.visit('/change_password')
        cy.location('pathname').should('eq', '/change_password')
        cy.get('.ChangePasswordPage').contains('Change Password')
        cy.get('#login-oldpassword').type(password)
        cy.get('#login-newpassword').type(newPassword)
        cy.get('button').contains('Change password').click()

        // The authenticated profile also restores the right workspace on a fresh browser.
        cy.window().then((win) => {
            win.localStorage.removeItem('focalboardTeamId')
            win.localStorage.removeItem('lastTeamId')
        })
        cy.get('.succeeded').click()
        workspaceIsAvailable()
        logoutUser()

        // Can log in user with new password
        cy.log('**Can log in user with new password**')
        loginUser(newPassword).then(() => resetPassword(newPassword))
        logoutUser()
    })

    it('Rejects uninvited registration and accepts the workspace invitation', () => {
        const invitee = {email: 'new-user@mail.com', username: 'new-user', password: 'new-password'}

        // The existing account is required for the no-invitation check, including single-spec retries.
        cy.apiInitServer()
        cy.clearLocalStorage()
        cy.visit('/register')
        cy.get('#login-email').type(invitee.email)
        cy.get('#login-username').type(invitee.username)
        cy.get('#login-password').type(invitee.password)
        cy.get('button').contains('Register').click()
        cy.get('.error').contains('Invalid registration link').should('exist')

        // Copy invite link
        cy.log('**Copy invite link**')
        loginUser(password)
        cy.uiCreateNewBoard('Owner private board')
        cy.get('.Sidebar .SidebarUserMenu').click()
        cy.get('.menu-name').contains('Invite users').click()
        cy.get('.Button').contains('Copy link').click()
        cy.get('.Button').contains('Copied').should('exist')

        cy.get('a.shareUrl').invoke('attr', 'href').then((inviteLink) => {
            const invitation = new URL(String(inviteLink))
            const issuingTeam = invitation.searchParams.get('team')
            expect(issuingTeam).to.equal(localStorage.getItem('focalboardTeamId'))
            expect(issuingTeam).to.be.a('string').and.not.equal('0')
            logoutUser()

            // Register a new user
            cy.log('**Register new user**')
            cy.visit(inviteLink as string)
            cy.get('#login-email').type(invitee.email)
            cy.get('#login-username').type(invitee.username)
            cy.get('#login-password').type(invitee.password)
            cy.get('button').contains('Register').click()
            workspaceIsAvailable()
            cy.window().should((win) => {
                expect(win.localStorage.getItem('focalboardTeamId')).not.to.equal(issuingTeam)
            })
        })
    })

    const workspaceIsAvailable = () => {
        cy.window().should((win) => {
            const teamId = win.localStorage.getItem('focalboardTeamId')
            expect(teamId).to.be.a('string').and.not.equal('0')
            expect(win.location.pathname.split('/').slice(0, 3)).to.deep.equal(['', 'team', teamId])
        })
        cy.get('.Workspace').should('exist')
        return cy.get('.Sidebar').should('exist')
    }

    const loginUser = (withPassword: string) => {
        cy.apiLoginUser({username, password: withPassword})
        cy.visit('/')
        return workspaceIsAvailable()
    }

    const logoutUser = () => {
        cy.log('**Log out existing user**')
        cy.get('.SidebarUserMenu').click()
        cy.get('.menu-name').contains('Log out').click()
        cy.get('.login-link').should('be.visible')
        cy.window().its('localStorage').then((storage) => {
            expect(storage.getItem('focalboardSessionId')).to.equal(null)
        })
    }

    const resetPassword = (oldPassword: string) => {
        cy.apiGetMe().then((userId) => cy.apiChangePassword(userId, oldPassword, password))
    }
})

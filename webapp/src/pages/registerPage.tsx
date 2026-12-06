// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import React, {useState} from 'react'
import {useHistory, Link, Redirect} from 'react-router-dom'
import {useIntl, FormattedMessage} from 'react-intl'

import {Constants} from '../constants'
import {useAppDispatch, useAppSelector} from '../store/hooks'
import {fetchMe, getLoggedIn} from '../store/users'

import Button from '../widgets/buttons/button'
import client from '../octoClient'
import './registerPage.scss'

const RegisterPage = () => {
    const regionalIntl = useIntl()
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [email, setEmail] = useState('')
    const [errorMessage, setErrorMessage] = useState('')
    const history = useHistory()
    const dispatch = useAppDispatch()
    const loggedIn = useAppSelector<boolean|null>(getLoggedIn)

    const handleRegister = async (): Promise<void> => {
        const queryString = new URLSearchParams(window.location.search)
        const signupToken = queryString.get('t') || ''

        const response = await client.register(email, username, password, signupToken, queryString.get('team') || undefined)
        if (response.code === 200) {
            const logged = await client.login(username, password)
            if (logged) {
                await dispatch(fetchMe())
                history.push('/')
            }
        } else if (response.code === 401) {
            setErrorMessage(regionalIntl.formatMessage({id: 'ui.invalid.registration.link.please.contact.your.ad.877b6dc', defaultMessage: 'Invalid registration link, please contact your administrator'}))
        } else {
            setErrorMessage(`${response.json?.error}`)
        }
    }

    if (loggedIn) {
        return <Redirect to={'/'}/>
    }

    return (
        <div className='RegisterPage'>
            <div className='register-container'>
                <div className='register-header'>
                    <svg
                        className='register-logo'
                        viewBox='0 0 24 24'
                        fill='none'
                        stroke='currentColor'
                        strokeWidth='2'
                        strokeLinecap='round'
                        strokeLinejoin='round'
                    >
                        <polygon points='12 2 2 7 12 12 22 7 12 2'/>
                        <polyline points='2 17 12 22 22 17'/>
                        <polyline points='2 12 12 17 22 12'/>
                    </svg>
                    <h1>{Constants.productName}</h1>
                </div>
                <form
                    onSubmit={(e: React.FormEvent) => {
                        e.preventDefault()
                        handleRegister()
                    }}
                >
                    <div className='title'>
                        <FormattedMessage
                            id='register.signup-title'
                            defaultMessage='Sign up for your account'
                        />
                    </div>
                    <div className='email'>
                        <input
                            id='login-email'
                            placeholder={regionalIntl.formatMessage({id: 'ui.enter.email.26d4e9c', defaultMessage: 'Enter email'})}
                            value={email}
                            onChange={(e) => setEmail(e.target.value.trim())}
                        />
                    </div>
                    <div className='username'>
                        <input
                            id='login-username'
                            placeholder={regionalIntl.formatMessage({id: 'ui.enter.username.1b216be', defaultMessage: 'Enter username'})}
                            value={username}
                            onChange={(e) => setUsername(e.target.value.trim())}
                        />
                    </div>
                    <div className='password'>
                        <input
                            id='login-password'
                            type='password'
                            placeholder={regionalIntl.formatMessage({id: 'ui.enter.password.7014aff', defaultMessage: 'Enter password'})}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>
                    <Button
                        filled={true}
                        submit={true}
                    >
                        {regionalIntl.formatMessage({id: 'ui.register.bb7234e', defaultMessage: 'Register'})}
                    </Button>
                </form>
                <Link
                    to='/login'
                    className='login-link'
                >
                    <FormattedMessage
                        id='register.login-button'
                        defaultMessage={'or log in if you already have an account'}
                    />
                </Link>
                {errorMessage &&
                    <div className='error'>
                        {errorMessage}
                    </div>
                }
            </div>
        </div>
    )
}

export default React.memo(RegisterPage)

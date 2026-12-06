// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import { useIntl } from "react-intl";
import React, {useState} from 'react'
import {Link} from 'react-router-dom'

import Button from '../widgets/buttons/button'
import client from '../octoClient'
import './changePasswordPage.scss'
import {IUser} from '../user'
import {useAppSelector} from '../store/hooks'
import {getMe} from '../store/users'

const ChangePasswordPage = () => {
  const regionalIntl = useIntl();
    const [oldPassword, setOldPassword] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [errorMessage, setErrorMessage] = useState('')
    const [succeeded, setSucceeded] = useState(false)
    const user = useAppSelector<IUser|null>(getMe)

    if (!user) {
        return (
            <div className='ChangePasswordPage'>
                <div className='title'>{regionalIntl.formatMessage({ id: "ui.change.password.a949f46", defaultMessage: "Change Password" })}</div>
                <Link to='/login'>{regionalIntl.formatMessage({ id: "ui.log.in.first.dae1f37", defaultMessage: "Log in first" })}</Link>
            </div>
        )
    }

    const handleSubmit = async (userId: string): Promise<void> => {
        const response = await client.changePassword(userId, oldPassword, newPassword)
        if (response.code === 200) {
            setOldPassword('')
            setNewPassword('')
            setErrorMessage('')
            setSucceeded(true)
        } else {
            setErrorMessage(`Change password failed: ${response.json?.error}`)
        }
    }

    return (
        <div className='ChangePasswordPage'>
            <div className='title'>{regionalIntl.formatMessage({ id: "ui.change.password.a949f46", defaultMessage: "Change Password" })}</div>
            <form
                onSubmit={(e: React.FormEvent) => {
                    e.preventDefault()
                    handleSubmit(user.id)
                }}
            >
                <div className='oldPassword'>
                    <input
                        id='login-oldpassword'
                        type='password'
                        placeholder={regionalIntl.formatMessage({ id: "ui.enter.current.password.3e2b5df", defaultMessage: "Enter current password" })}
                        value={oldPassword}
                        onChange={(e) => {
                            setOldPassword(e.target.value)
                            setErrorMessage('')
                        }}
                    />
                </div>
                <div className='newPassword'>
                    <input
                        id='login-newpassword'
                        type='password'
                        placeholder={regionalIntl.formatMessage({ id: "ui.enter.new.password.15f691f", defaultMessage: "Enter new password" })}
                        value={newPassword}
                        onChange={(e) => {
                            setNewPassword(e.target.value)
                            setErrorMessage('')
                        }}
                    />
                </div>
                <Button
                    filled={true}
                    submit={true}
                >
                    {regionalIntl.formatMessage({ id: "ui.change.password.3f9c991", defaultMessage: "Change password" })}
                </Button>
            </form>
            {errorMessage &&
                <div className='error'>
                    {errorMessage}
                </div>
            }
            {succeeded &&
                <Link
                    className='succeeded'
                    to='/'
                >{regionalIntl.formatMessage({ id: "ui.password.changed.click.to.continue.1169032", defaultMessage: "Password changed, click to continue." })}</Link>
            }
            {!succeeded &&
                <Link to='/'>{regionalIntl.formatMessage({ id: "ui.cancel.19766ed", defaultMessage: "Cancel" })}</Link>
            }
        </div>
    )
}

export default React.memo(ChangePasswordPage)

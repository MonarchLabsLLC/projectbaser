// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import { useIntl } from "react-intl";
import React from 'react'
import {Link, useHistory} from 'react-router-dom'

import {IUser} from '../user'
import {getMe} from '../store/users'
import {useAppSelector} from '../store/hooks'

import './aboutPage.scss'

const AboutPage = () => {
  const regionalIntl = useIntl();
    const history = useHistory()
    const user = useAppSelector<IUser|null>(getMe)
    
    const handleBackClick = (e: React.MouseEvent) => {
        e.preventDefault()
        if (user) {
            // User is logged in, go to their boards
            history.push('/')
        } else {
            // User is not logged in, go to login page
            history.push('/login')
        }
    }

    return (
        <div className='AboutPage'>
            <div className='about-container'>
                <div className='about-header'>
                    <h1>ProjectBaser</h1>
                    <p className='tagline'>{regionalIntl.formatMessage({ id: "ui.your.collaborative.project.management.platform.a52c7fb", defaultMessage: "Your collaborative project management platform" })}</p>
                </div>

                <div className='about-content'>
                    <section className='about-section'>
                        <h2>{regionalIntl.formatMessage({ id: "ui.what.is.projectbaser.1add15c", defaultMessage: "What is ProjectBaser?" })}</h2>
                        <p>{regionalIntl.formatMessage({ id: "ui.projectbaser.is.a.powerful.open.source.project.m.3af6342", defaultMessage: "ProjectBaser is a powerful, open-source project management tool designed to help teams organize their work, collaborate effectively, and achieve their goals. Built on the foundation of FocalBoard, ProjectBaser provides a flexible workspace where you can create boards, manage tasks, and track progress in real-time." })}</p>
                    </section>

                    <section className='about-section'>
                        <h2>{regionalIntl.formatMessage({ id: "ui.key.features.1d4105a", defaultMessage: "Key Features" })}</h2>
                        <ul className='features-list'>
                            <li>
                                <strong>{regionalIntl.formatMessage({ id: "ui.flexible.boards.44eb790", defaultMessage: "Flexible Boards:" })}</strong>{" "}{regionalIntl.formatMessage({ id: "ui.create.customizable.boards.with.multiple.views.i.a708ee7", defaultMessage: "Create customizable boards with multiple views including Kanban, table, gallery, and calendar layouts" })}</li>
                            <li>
                                <strong>{regionalIntl.formatMessage({ id: "ui.multi.tenant.architecture.cdf748e", defaultMessage: "Multi-Tenant Architecture:" })}</strong>{" "}{regionalIntl.formatMessage({ id: "ui.each.organization.operates.independently.with.co.755ef29", defaultMessage: "Each organization operates independently with complete data isolation and security" })}</li>
                            <li>
                                <strong>{regionalIntl.formatMessage({ id: "ui.real.time.collaboration.4e7e67e", defaultMessage: "Real-Time Collaboration:" })}</strong>{" "}{regionalIntl.formatMessage({ id: "ui.work.together.with.your.team.members.with.live.u.9cd2eea", defaultMessage: "Work together with your team members with live updates and seamless synchronization" })}</li>
                            <li>
                                <strong>{regionalIntl.formatMessage({ id: "ui.rich.templates.52432fd", defaultMessage: "Rich Templates:" })}</strong>{" "}{regionalIntl.formatMessage({ id: "ui.get.started.quickly.with.pre.built.templates.for.3de453d", defaultMessage: "Get started quickly with pre-built templates for common project types" })}</li>
                            <li>
                                <strong>{regionalIntl.formatMessage({ id: "ui.custom.properties.f29870b", defaultMessage: "Custom Properties:" })}</strong>{" "}{regionalIntl.formatMessage({ id: "ui.add.custom.fields.to.cards.to.track.the.informat.78ef5bf", defaultMessage: "Add custom fields to cards to track the information that matters to your team" })}</li>
                            <li>
                                <strong>{regionalIntl.formatMessage({ id: "ui.team.management.a1196de", defaultMessage: "Team Management:" })}</strong>{" "}{regionalIntl.formatMessage({ id: "ui.invite.team.members.manage.roles.and.control.acc.2fe906b", defaultMessage: "Invite team members, manage roles, and control access to your organization's data" })}</li>
                        </ul>
                    </section>

                    <section className='about-section'>
                        <h2>{regionalIntl.formatMessage({ id: "ui.built.with.db34605", defaultMessage: "Built With" })}</h2>
                        <p>{regionalIntl.formatMessage({ id: "ui.projectbaser.is.built.with.modern.technologies.i.4a68380", defaultMessage: "ProjectBaser is built with modern technologies including React, TypeScript, and Go, ensuring a fast, reliable, and secure experience for all users." })}</p>
                    </section>

                    <section className='about-section version-info'>
                        <p className='version'>{regionalIntl.formatMessage({ id: "ui.version.8.0.0.8c2be18", defaultMessage: "Version 8.0.0" })}</p>
                        <p className='copyright'>{regionalIntl.formatMessage({ id: "ui.based.on.focalboard.by.mattermost.inc.6e23eeb", defaultMessage: "Based on FocalBoard by Mattermost, Inc." })}</p>
                    </section>
                </div>

                <div className='about-actions'>
                    <a
                        href='/'
                        className='back-button'
                        onClick={handleBackClick}
                    >
                        {user ? regionalIntl.formatMessage({ id: "ui.back.to.boards.0103ad3", defaultMessage: "Back to Boards" }) : regionalIntl.formatMessage({ id: "ui.go.to.login.6dd273b", defaultMessage: "Go to Login" })}
                    </a>
                </div>
            </div>
        </div>
    )
}

export default React.memo(AboutPage)

// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react'
import {fireEvent, render, screen} from '@testing-library/react'

import Menu from '.'

test('keeps the hovered Add view submenu open when board updates rerender the menu', () => {
    const select = jest.fn()
    const viewMenu = (name: string) => (
        <Menu>
            <Menu.Text
                id='active'
                name={name}
                onClick={select}
            />
            <Menu.SubMenu
                id='add'
                name='Add view'
            >
                <Menu.Text
                    id='gallery'
                    name='Gallery'
                    onClick={select}
                />
            </Menu.SubMenu>
        </Menu>
    )
    const {rerender} = render(viewMenu('Board view'))
    fireEvent.mouseEnter(screen.getByText('Add view'))
    expect(screen.getByRole('button', {name: 'Gallery'})).toBeTruthy()

    rerender(viewMenu('Table view'))
    fireEvent.click(screen.getByRole('button', {name: 'Gallery'}))
    expect(select).toHaveBeenCalledWith('gallery')
})

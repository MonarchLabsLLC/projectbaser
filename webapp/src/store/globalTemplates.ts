// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createSlice, createAsyncThunk} from '@reduxjs/toolkit'

import {default as client} from '../octoClient'
import {Board} from '../blocks/board'

import {Constants} from '../constants'

import {RootState} from './index'

export const fetchGlobalTemplates = createAsyncThunk(
    'globalTemplates/fetch',
    async (locale?: string) => {
        const templates = await client.getTeamTemplates(Constants.globalTeamId, locale)
        return templates.sort((a, b) => a.title.localeCompare(b.title))
    },
)

const globalTemplatesSlice = createSlice({
    name: 'globalTemplates',
    initialState: {value: [], requestId: ''} as {value: Board[], requestId: string},
    reducers: {},
    extraReducers: (builder) => {
        builder.addCase(fetchGlobalTemplates.pending, (state, action) => {
            state.requestId = action.meta.requestId
        })
        builder.addCase(fetchGlobalTemplates.fulfilled, (state, action) => {
            if (state.requestId !== action.meta.requestId) {
                return
            }
            state.value = action.payload || []
        })
    },
})

export const {reducer} = globalTemplatesSlice

export function getGlobalTemplates(state: RootState): Board[] {
    return state.globalTemplates.value
}

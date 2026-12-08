package integrationtests

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/mattermost/focalboard/server/client"
	"github.com/mattermost/focalboard/server/model"
	"github.com/stretchr/testify/require"
)

func TestWorkspaceInvitation(t *testing.T) {
	th := SetupTestHelper(t).InitBasic()
	defer th.TearDown()
	owner, member := th.Client, th.Client2
	invitee := client.NewClient(th.Server.Config().ServerRoot, "")
	board := th.CreateBoard(testTeamID, model.BoardTypePrivate)

	// An old private workspace token may have been visible to ordinary members.
	legacy, err := th.Server.App().GetTeam(testTeamID)
	require.NoError(t, err)
	legacy.SignupToken = "existing-private-workspace-token"
	require.NoError(t, th.Server.App().UpsertTeamSignupToken(*legacy))
	team, response := owner.GetTeam(testTeamID)
	th.CheckOK(response)
	require.True(t, team.CanManageSignup)
	require.Empty(t, team.SignupToken)

	request := &model.RegisterRequest{Username: "invitee", Password: password, Email: "invitee@example.test", InviteTeamID: testTeamID, Token: legacy.SignupToken}
	_, response = invitee.Register(request)
	th.CheckUnauthorized(response)

	rotate := func(account *client.Client, target string, expected int) {
		t.Helper()
		r, rotateErr := account.DoAPIPost("/teams/"+target+"/regenerate_signup_token", "")
		require.NotNil(t, r)
		require.Equal(t, expected, r.StatusCode)
		if expected == http.StatusOK {
			require.NoError(t, rotateErr)
			r.Body.Close()
		} else {
			require.Error(t, rotateErr)
		}
	}
	rotate(member, testTeamID, http.StatusForbidden)
	rotate(owner, "other-team", http.StatusForbidden)
	rotate(owner, testTeamID, http.StatusOK)
	first, response := owner.GetTeam(testTeamID)
	th.CheckOK(response)
	require.NotEmpty(t, first.SignupToken)
	rotate(owner, testTeamID, http.StatusOK)
	team, response = owner.GetTeam(testTeamID)
	th.CheckOK(response)
	require.NotEqual(t, first.SignupToken, team.SignupToken)

	current, err := owner.DoAPIGet("/users/me?teamID=other-team", "")
	require.NoError(t, err)
	var me struct {
		SessionTeamID string `json:"sessionTeamId"`
	}
	require.NoError(t, json.NewDecoder(current.Body).Decode(&me))
	current.Body.Close()
	require.Equal(t, testTeamID, me.SessionTeamID)

	root, response := member.GetTeam(model.GlobalTeamID)
	th.CheckOK(response)
	require.Empty(t, root.SignupToken)
	public, response := member.GetTeam(testTeamID)
	th.CheckOK(response)
	require.False(t, public.CanManageSignup)
	require.Empty(t, public.SignupToken)
	r, err := member.DoAPIGet("/teams", "")
	require.NoError(t, err)
	defer r.Body.Close()
	var teams []model.Team
	require.NoError(t, json.NewDecoder(r.Body).Decode(&teams))
	require.NotEmpty(t, teams)
	for _, listed := range teams {
		require.Empty(t, listed.SignupToken)
	}

	request.Token = first.SignupToken
	_, response = invitee.Register(request)
	th.CheckUnauthorized(response)
	request.Token = team.SignupToken
	request.InviteTeamID = ""
	_, response = invitee.Register(request)
	th.CheckUnauthorized(response)
	request.InviteTeamID = "other-team"
	_, response = invitee.Register(request)
	th.CheckUnauthorized(response)
	request.InviteTeamID = testTeamID
	_, response = invitee.Register(request)
	th.CheckOK(response)

	login, response := invitee.Login(&model.LoginRequest{Username: request.Username, Password: password, Type: "normal"})
	th.CheckOK(response)
	require.NotEmpty(t, login.TeamID)
	require.NotEqual(t, model.GlobalTeamID, login.TeamID)
	require.NotEqual(t, testTeamID, login.TeamID)
	_, response = invitee.GetTeam(login.TeamID)
	th.CheckOK(response)
	_, response = invitee.GetTeam(testTeamID)
	th.CheckForbidden(response)
	_, response = invitee.GetBoard(board.ID, "")
	th.CheckForbidden(response)
	_, response = owner.GetTeam(login.TeamID)
	th.CheckForbidden(response)
}

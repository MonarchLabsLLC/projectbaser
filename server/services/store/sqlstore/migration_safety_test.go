// Copyright (c) 2015-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

package sqlstore

import (
	"crypto/sha256"
	"fmt"
	"io/fs"
	"strings"
	"testing"

	"github.com/mattermost/focalboard/server/model"
	"github.com/stretchr/testify/require"
)

func TestMigrationHistory(t *testing.T) {
	// Versions 41 and 42 shipped with destructive down scripts.
	// Preserve their exact history. The supported rollback restores application
	// artifacts and keeps the migrated schema and tenant data in place.
	deployed := map[string]string{
		"migrations/000041_create_team_users_table.up.sql":   "b20d61ce65af80844a3784008b5099f7c5c5d301b557ef3f1d03fe7c8a6959e2",
		"migrations/000041_create_team_users_table.down.sql": "ead215ef662684be5821bde2efb3e6e8dc9981aa2e2c5b26375771da56c53ce2",
		"migrations/000042_add_keycloak_sub_id.up.sql":       "1dd98b6d4cb472e6cdf0cdabcbe9a0e7da7edd3514d0321600506c3f9229980f",
		"migrations/000042_add_keycloak_sub_id.down.sql":     "40eaad34c32a896e568379acdd016b890a771230ad32369d7e3aefe15b5b7628",
	}
	for path, digest := range deployed {
		raw, err := Assets.ReadFile(path)
		require.NoError(t, err)
		require.Equal(t, digest, fmt.Sprintf("%x", sha256.Sum256(raw)), path)
	}

	down, err := fs.Glob(Assets, "migrations/*.down.sql")
	require.NoError(t, err)
	require.NotEmpty(t, down)
	for _, path := range down {
		if _, verified := deployed[path]; verified {
			continue
		}
		raw, readErr := Assets.ReadFile(path)
		require.NoError(t, readErr)
		require.Equal(t, []string{"SELECT", "1;"}, strings.Fields(string(raw)), path)
	}
}

func TestMigrationRestartPreservesWorkspaceIdentity(t *testing.T) {
	store, tearDown := SetupTests(t)
	defer tearDown()

	user, err := store.CreateUser(&model.User{
		ID: "existing-user", Username: "existing-user", Email: "existing@example.test",
		AuthService: "keycloak", KeycloakSubID: "existing-subject",
	})
	require.NoError(t, err)
	team, err := store.CreateTeam(&model.Team{ID: "existing-workspace"})
	require.NoError(t, err)
	require.NoError(t, store.AddUserToTeam(team.ID, user.ID, "member"))

	// Re-enter the same migration sequence the service calls on startup.
	require.NoError(t, store.(*SQLStore).Migrate())
	identity, err := store.GetUserByKeycloakSubID(user.KeycloakSubID)
	require.NoError(t, err)
	require.Equal(t, user.ID, identity.ID)
	role, err := store.GetUserTeamRole(team.ID, user.ID)
	require.NoError(t, err)
	require.Equal(t, "member", role)
	_, err = store.GetUserTeamRole(model.GlobalTeamID, user.ID)
	require.True(t, model.IsErrNotFound(err))
}

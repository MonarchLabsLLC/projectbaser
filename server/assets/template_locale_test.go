package assets

import (
	"testing"

	"github.com/mattermost/focalboard/server/model"
	"github.com/stretchr/testify/require"
)

func TestStarterEligibility(t *testing.T) {
	src := &model.Board{
		IsTemplate: true,
		TeamID:     model.GlobalTeamID,
		CreatedBy:  model.SystemUserID,
		ModifiedBy: model.SystemUserID,
		Properties: map[string]interface{}{"trackingTemplateId": "65aba997282f3ac457cd66736fb86915"},
	}
	for _, locale := range []string{"fr-FR", "es-ES", "de-DE", "it-IT"} {
		render := TemplateTranslator(src, locale)
		require.NotNil(t, render)
		require.NotEqual(t, "Welcome to Boards!", render("Welcome to Boards!"))
		require.Equal(t, "Synthetic customer title", render("Synthetic customer title"))
	}
	require.Nil(t, TemplateTranslator(src, "en"))
	src.TeamID = "tenant"
	require.Nil(t, TemplateTranslator(src, "fr"))
	src.TeamID = model.GlobalTeamID
	src.ModifiedBy = "editor"
	require.Nil(t, TemplateTranslator(src, "fr"))
	src.ModifiedBy = model.SystemUserID
	src.Properties["trackingTemplateId"] = "unknown"
	require.Nil(t, TemplateTranslator(src, "fr"))
}

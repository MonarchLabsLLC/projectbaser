package assets

import (
	"embed"
	"encoding/json"
	"strings"
	"sync"

	"github.com/mattermost/focalboard/server/model"
)

//go:embed template-locales/*.json
var templateFiles embed.FS

var templateIDs = sync.OnceValue(func() map[string]bool {
	var ids []string
	readCatalog("builtins", &ids)
	known := make(map[string]bool, len(ids))
	for _, id := range ids {
		known[id] = true
	}
	return known
})

var templateCatalogs sync.Map

func readCatalog(name string, destination any) {
	data, err := templateFiles.ReadFile("template-locales/" + name + ".json")
	if err != nil {
		panic(err)
	}
	if err = json.Unmarshal(data, destination); err != nil {
		panic(err)
	}
}

// TemplateTranslator is available only on an original, unmodified system starter.
func TemplateTranslator(board *model.Board, locale string) func(string) string {
	code := strings.ToLower(strings.Split(locale, "-")[0])
	switch code {
	case "fr", "es", "de", "it":
	default:
		return nil
	}
	id, _ := board.Properties["trackingTemplateId"].(string)
	if !board.IsTemplate || board.TeamID != model.GlobalTeamID || board.CreatedBy != model.SystemUserID || board.ModifiedBy != model.SystemUserID || !templateIDs()[id] {
		return nil
	}
	catalog, ok := templateCatalogs.Load(code)
	if !ok {
		messages := map[string]string{}
		readCatalog(code, &messages)
		catalog, _ = templateCatalogs.LoadOrStore(code, messages)
	}
	messages := catalog.(map[string]string)
	return func(old string) string {
		if text, ok := messages[strings.TrimSpace(old)]; ok {
			return text
		}
		return old
	}
}

func TranslateTemplateBoard(board *model.Board, translate func(string) string) {
	board.Title = translate(board.Title)
	board.Description = translate(board.Description)
	for _, property := range board.CardProperties {
		if name, ok := property["name"].(string); ok {
			property["name"] = translate(name)
		}
		options, _ := property["options"].([]interface{})
		for _, raw := range options {
			if option, ok := raw.(map[string]interface{}); ok {
				if name, ok := option["value"].(string); ok {
					option["value"] = translate(name)
				}
			}
		}
	}
}

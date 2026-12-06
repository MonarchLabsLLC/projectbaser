package api

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

type profileTestTransport func(*http.Request) (*http.Response, error)

func (f profileTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestScaleProfileLanguage(t *testing.T) {
	old := profileLanguageClient
	t.Cleanup(func() { profileLanguageClient = old })
	api := &API{}
	for _, locale := range []string{"en", "fr-FR", "es-ES", "de-DE", "it-IT"} {
		profileLanguageClient = &http.Client{Transport: profileTestTransport(func(r *http.Request) (*http.Response, error) {
			require.Equal(t, "https://app.scaleplus.gg/api/cross-app/preferences", r.URL.String())
			require.Equal(t, "Bearer test-preference-session", r.Header.Get("Authorization"))
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"uiLocale":"` + locale + `","currency":"EUR"}`))}, nil
		})}
		req := httptest.NewRequest("GET", "/api/v2/auth/profile-language", nil)
		req.Header.Set("Authorization", "Bearer test-preference-session")
		w := httptest.NewRecorder()
		api.handleProfileLanguage(w, req)
		require.Equal(t, 200, w.Code)
		require.JSONEq(t, `{"uiLocale":"`+locale+`"}`, w.Body.String())
		require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	}
	req := httptest.NewRequest("GET", "/api/v2/auth/profile-language", nil)
	w := httptest.NewRecorder()
	api.handleProfileLanguage(w, req)
	require.Equal(t, 401, w.Code)
}

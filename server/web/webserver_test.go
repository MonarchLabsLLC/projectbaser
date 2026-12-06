package web

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/mattermost/mattermost/server/public/shared/mlog"
)

func TestLocalizedMarketingRoutes(t *testing.T) {
	root := t.TempDir()
	landing := filepath.Join(root, "static", "landing")
	require.NoError(t, os.MkdirAll(landing, 0755))
	require.NoError(t, os.WriteFile(filepath.Join(root, "index.html"), []byte("<html>app</html>"), 0600))
	require.NoError(t, os.WriteFile(filepath.Join(landing, "fr.html"), []byte(`<html lang="fr"></html>`), 0600))
	require.NoError(t, os.WriteFile(filepath.Join(landing, "robots.txt"), []byte("Sitemap: https://projectbaser.com/sitemap.xml"), 0600))
	require.NoError(t, os.WriteFile(filepath.Join(landing, "sitemap.xml"), []byte("<urlset/>"), 0600))
	require.NoError(t, os.WriteFile(filepath.Join(landing, "en.html"), []byte("<h1>Public</h1>"), 0600))
	require.NoError(t, os.WriteFile(filepath.Join(landing, "sitemap-es.xml"), []byte("<urlset/>"), 0600))
	ws := NewServer(root, "https://projectbaser.com", -1, false, true, &mlog.Logger{})
	ws.registerRoutes()

	for _, test := range []struct {
		host, path, contents, language string
	}{
		{"projectbaser.com", "/fr/", `lang="fr"`, "fr-FR"},
		{"projectbaser.com", "/", "Public", "en"},
		{"projectbaser.com", "/sitemap-es.xml", "<urlset/>", ""},
		{"projectbaser.com", "/team/0", "<html>app</html>", ""},
		{"www.projectbaser.com", "/robots.txt", "Sitemap: https://projectbaser.com/sitemap.xml", ""},
		{"projectbaser.com", "/sitemap.xml", "<urlset/>", ""},
		{"tenant.example.org", "/fr/", "<html>app</html>", ""},
		{"tenant.projectbaser.com", "/robots.txt", "<html>app</html>", ""},
		{"tenant.projectbaser.com", "/sitemap.xml", "<html>app</html>", ""},
	} {
		t.Run(test.host+test.path, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "https://"+test.host+test.path, nil)
			response := httptest.NewRecorder()
			ws.Router().ServeHTTP(response, request)
			require.Equal(t, http.StatusOK, response.Code)
			require.Equal(t, test.language, response.Header().Get("Content-Language"))
			require.Contains(t, response.Body.String(), test.contents)
		})
	}
}

func TestCustomerShareCrawlerBehavior(t *testing.T) {
	root := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(root, "index.html"), []byte("Shell"), 0600))
	ws := NewServer(root, "https://projectbaser.com", -1, false, true, &mlog.Logger{})
	ws.registerRoutes()
	for _, p := range []string{"/shared/example", "/team/0/shared/example", "/workspace/0/shared/example", "/board/example?r=fixture"} {
		response := httptest.NewRecorder()
		ws.Router().ServeHTTP(response, httptest.NewRequest("GET", "https://projectbaser.com"+p, nil))
		require.Equal(t, 200, response.Code)
		require.Empty(t, response.Header().Get("X-Robots-Tag"))
	}
}

func Test_NewServer(t *testing.T) {
	tests := []struct {
		name               string
		rootPath           string
		serverRoot         string
		ssl                bool
		port               int
		localOnly          bool
		logger             mlog.LoggerIFace
		expectedBaseURL    string
		expectedServerAddr string
	}{
		{
			name:               "should return server with given properties",
			rootPath:           "./test/path/to/root",
			serverRoot:         "https://some-fake-server.com/fake-url",
			ssl:                false,
			port:               9999, // fake port number
			localOnly:          false,
			logger:             &mlog.Logger{},
			expectedBaseURL:    "/fake-url",
			expectedServerAddr: ":9999",
		},
		{
			name:               "should return local server with given properties",
			rootPath:           "./test/path/to/root",
			serverRoot:         "https://some-fake-server.com/fake-url",
			ssl:                false,
			port:               3000, // fake port number
			localOnly:          true,
			logger:             &mlog.Logger{},
			expectedBaseURL:    "/fake-url",
			expectedServerAddr: "localhost:3000",
		},
		{
			name:               "should match Server properties when ssl true",
			rootPath:           "./test/path/to/root",
			serverRoot:         "https://some-fake-server.com/fake-url",
			ssl:                true,
			port:               8000, // fake port number
			localOnly:          false,
			logger:             &mlog.Logger{},
			expectedBaseURL:    "/fake-url",
			expectedServerAddr: ":8000",
		},
		{
			name:               "should return local server when ssl true",
			rootPath:           "./test/path/to/root",
			serverRoot:         "https://localhost:8080/fake-url",
			ssl:                true,
			port:               9999, // fake port number
			localOnly:          true,
			logger:             &mlog.Logger{},
			expectedBaseURL:    "/fake-url",
			expectedServerAddr: "localhost:9999",
		},
		{
			name:               "should return '/' as base url is not good!",
			rootPath:           "",
			serverRoot:         "https://localhost:8080/#!@$@#@",
			ssl:                true,
			port:               9999, // fake port number
			localOnly:          true,
			logger:             &mlog.Logger{},
			expectedBaseURL:    "/",
			expectedServerAddr: "localhost:9999",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			ws := NewServer(test.rootPath, test.serverRoot, test.port, test.ssl, test.localOnly, test.logger)

			require.NotNil(t, ws, "The webserver object is nil!")

			require.Equal(t, test.expectedBaseURL, ws.baseURL, "baseURL does not match")
			require.Equal(t, test.rootPath, ws.rootPath, "rootPath does not match")
			require.Equal(t, test.port, ws.port, "rootPath does not match")
			require.Equal(t, test.ssl, ws.ssl, "logger pointer does not match")
			require.Equal(t, test.logger, ws.logger, "logger pointer does not match")

			if test.localOnly == true {
				require.Equal(t, test.expectedServerAddr, ws.Server.Addr, "localhost address not as matching!")
			} else {
				require.Equal(t, test.expectedServerAddr, ws.Server.Addr, "server address not matching!")
			}
		})
	}
}

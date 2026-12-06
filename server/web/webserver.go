package web

import (
        "errors"
        "fmt"
        "net"
        "net/http"
        "net/url"
        "os"
        "path"
        "path/filepath"
        "regexp"
        "strings"
        "text/template"

        "github.com/gorilla/mux"

        "github.com/mattermost/mattermost/server/public/shared/mlog"
)

// RoutedService defines the interface that is needed for any service to
// register themself in the web server to provide new endpoints. (see
// AddRoutes).
type RoutedService interface {
        RegisterRoutes(*mux.Router)
}

// Server is the structure responsible for managing our http web server.
type Server struct {
        http.Server

        baseURL    string
        rootPath   string
        basePrefix string
        port       int
        ssl        bool
        logger     mlog.LoggerIFace
}

// NewServer creates a new instance of the webserver.
func NewServer(rootPath string, serverRoot string, port int, ssl, localOnly bool, logger mlog.LoggerIFace) *Server {
        r := mux.NewRouter()

        basePrefix := os.Getenv("FOCALBOARD_HTTP_SERVER_BASEPATH")
        if basePrefix != "" {
                r = r.PathPrefix(basePrefix).Subrouter()
        }

        var addr string
        if localOnly {
                addr = fmt.Sprintf(`localhost:%d`, port)
        } else {
                addr = fmt.Sprintf(`:%d`, port)
        }

        baseURL := ""
        url, err := url.Parse(serverRoot)
        if err != nil {
                logger.Error("Invalid ServerRoot setting", mlog.Err(err))
        }
        baseURL = url.Path

        ws := &Server{
                // (TODO: Add ReadHeaderTimeout)
                Server: http.Server{ //nolint:gosec
                        Addr:    addr,
                        Handler: r,
                },
                baseURL:    baseURL,
                rootPath:   rootPath,
                port:       port,
                ssl:        ssl,
                logger:     logger,
                basePrefix: basePrefix,
        }

        return ws
}

func (ws *Server) Router() *mux.Router {
        return ws.Server.Handler.(*mux.Router)
}

// AddRoutes allows services to register themself in the webserver router and provide new endpoints.
func (ws *Server) AddRoutes(rs RoutedService) {
        rs.RegisterRoutes(ws.Router())
}

func (ws *Server) registerRoutes() {
        marketingHost := func(r *http.Request, _ *mux.RouteMatch) bool {
                hostname := r.Host
                if host, _, err := net.SplitHostPort(hostname); err == nil {
                        hostname = host
                }
                hostname = strings.ToLower(hostname)
                return hostname == "projectbaser.com" || hostname == "www.projectbaser.com"
        }
        marketingFile := func(file string) http.HandlerFunc {
                return func(w http.ResponseWriter, r *http.Request) {
                        w.Header().Set("Cache-Control", "public, max-age=300")
                        http.ServeFile(w, r, filepath.Join(ws.rootPath, "static", "landing", file))
                }
        }
        for _, file := range []string{"robots.txt", "sitemap.xml"} {
                ws.Router().MatcherFunc(marketingHost).Path("/"+file).HandlerFunc(marketingFile(file)).Methods("GET", "HEAD")
        }
        for _, market := range []struct{code, tag string}{
                {"en", "en"}, {"fr", "fr-FR"}, {"es", "es-ES"}, {"de", "de-DE"}, {"it", "it-IT"},
        } {
                code, tag := market.code, market.tag
                route := "/"
                if code != "en" { route = "/"+code+"/" }
                file := marketingFile(code+".html")
                serve := func(w http.ResponseWriter, r *http.Request) {
                        w.Header().Set("Content-Language", tag)
                        file(w, r)
                }
                ws.Router().MatcherFunc(marketingHost).Path(route).HandlerFunc(serve).Methods("GET", "HEAD")
                canonical := func(w http.ResponseWriter, r *http.Request) {
                        target := route
                        if r.URL.RawQuery != "" { target += "?" + r.URL.RawQuery }
                        http.Redirect(w, r, target, http.StatusMovedPermanently)
                }
                aliases := []string{"/static/landing/"+code+".html"}
                if code == "en" { aliases = append(aliases, "/static/landing/index.html") } else { aliases = append(aliases, "/"+code) }
                for _, alias := range aliases {
                        ws.Router().MatcherFunc(marketingHost).Path(alias).HandlerFunc(canonical).Methods("GET", "HEAD")
                }
                sitemap := "sitemap-"+code+".xml"
                ws.Router().MatcherFunc(marketingHost).Path("/"+sitemap).HandlerFunc(marketingFile(sitemap)).Methods("GET", "HEAD")
        }
        // Only Webpack content-hashed board catalogs are immutable.
        localeBundle := regexp.MustCompile(`^/static/locale-[a-z-]+\.[a-f0-9]{8}\.js$`)

        staticHandler := http.StripPrefix(ws.basePrefix+"/static/", http.FileServer(http.Dir(filepath.Join(ws.rootPath, "static"))))
        ws.Router().PathPrefix("/static").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
                if localeBundle.MatchString(strings.TrimPrefix(r.URL.Path, ws.basePrefix)) {
                        w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
                        staticHandler.ServeHTTP(w, r)
                        return
                }
                w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
                w.Header().Set("Pragma", "no-cache")
                w.Header().Set("Expires", "0")
                staticHandler.ServeHTTP(w, r)
        })
        
        ws.Router().PathPrefix("/").HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
                // The company public page has its own canonical routes. Keep account/workspace shell URLs out of search.
                route := strings.TrimPrefix(r.URL.Path, ws.basePrefix)
                shared := strings.HasPrefix(route,"/shared/") || strings.Contains(route, "/shared/") || r.URL.Query().Has("r") || r.URL.Query().Has("read_token")
                if marketingHost(r, nil) && !shared {
                        w.Header().Set("X-Robots-Tag", "noindex")
                }
                w.Header().Set("Content-Type", "text/html; charset=utf-8")
                indexTemplate, err := template.New("index").ParseFiles(path.Join(ws.rootPath, "index.html"))
                if err != nil {
                        ws.logger.Log(errorOrWarn(), "Unable to serve the index.html file", mlog.Err(err))
                        w.WriteHeader(http.StatusInternalServerError)
                        return
                }
                err = indexTemplate.ExecuteTemplate(w, "index.html", map[string]string{"BaseURL": ws.baseURL})
                if err != nil {
                        ws.logger.Log(errorOrWarn(), "Unable to serve the index.html file", mlog.Err(err))
                        w.WriteHeader(http.StatusInternalServerError)
                        return
                }
        })
}

// Start runs the web server and start listening for connections.
func (ws *Server) Start() {
        ws.registerRoutes()
        if ws.port == -1 {
                ws.logger.Debug("server not bind to any port")
                return
        }

        isSSL := ws.ssl && fileExists("./cert/cert.pem") && fileExists("./cert/key.pem")
        if isSSL {
                ws.logger.Info("https server started", mlog.Int("port", ws.port))
                go func() {
                        if err := ws.ListenAndServeTLS("./cert/cert.pem", "./cert/key.pem"); err != nil {
                                ws.logger.Fatal("ListenAndServeTLS", mlog.Err(err))
                        }
                }()

                return
        }

        ws.logger.Info("http server started", mlog.Int("port", ws.port))
        go func() {
                if err := ws.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
                        ws.logger.Fatal("ListenAndServeTLS", mlog.Err(err))
                }
                ws.logger.Info("http server stopped")
        }()
}

func (ws *Server) Shutdown() error {
        return ws.Close()
}

// fileExists returns true if a file exists at the path.
func fileExists(path string) bool {
        _, err := os.Stat(path)
        if os.IsNotExist(err) {
                return false
        }

        return err == nil
}

// errorOrWarn returns a `warn` level if this server instance is running unit tests, otherwise `error`.
func errorOrWarn() mlog.Level {
        unitTesting := strings.ToLower(strings.TrimSpace(os.Getenv("FOCALBOARD_UNIT_TESTING")))
        if unitTesting == "1" || unitTesting == "y" || unitTesting == "t" {
                return mlog.LvlWarn
        }
        return mlog.LvlError
}

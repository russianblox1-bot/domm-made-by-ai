package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

type ProcessRequest struct { Text string `json:"text"` }
type ProcessResponse struct {
	Status string `json:"status"`
	Text string `json:"text"`
	Coordinator string `json:"coordinator"`
	PlannedLanguages []string `json:"planned_languages"`
	Note string `json:"note"`
}

var languages = []string{"Go","Java","C#","JavaScript","TypeScript","Kotlin","Swift","Zig","Lua","Elixir"}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"status":"ok","service":"coolgpt-polyglot-worker","coordinator":"Go","active_languages":[]string{"Go"},"planned_languages":languages})
	})
	mux.HandleFunc("/v1/process", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost { http.Error(w,"method not allowed",http.StatusMethodNotAllowed); return }
		var req ProcessRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil { http.Error(w,"invalid JSON",http.StatusBadRequest); return }
		req.Text = strings.TrimSpace(req.Text)
		if req.Text == "" { http.Error(w,"text is required",http.StatusBadRequest); return }
		if len(req.Text) > 12000 { http.Error(w,"text too long",http.StatusRequestEntityTooLarge); return }
		writeJSON(w, ProcessResponse{
			Status:"ok", Text:req.Text, Coordinator:"Go",
			PlannedLanguages:languages,
			Note:"Polyglot routing layer is online. Groq remains the AI inference provider; language runtimes are added as isolated adapters, not independent AI models.",
		})
	})
	port := os.Getenv("PORT"); if port == "" { port = "8080" }
	s := &http.Server{Addr:":"+port, Handler:mux, ReadHeaderTimeout:5*time.Second}
	log.Printf("COOLGPT polyglot worker listening on :%s",port)
	log.Fatal(s.ListenAndServe())
}
func writeJSON(w http.ResponseWriter, v any) { w.Header().Set("Content-Type","application/json"); _ = json.NewEncoder(w).Encode(v) }

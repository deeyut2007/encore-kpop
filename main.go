package main

import (
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"time"
)

//go:embed web config.json bootstrap.json readers/jyp.cjs
var bundle embed.FS
var desktop = "no"
var result atomic.Value

func refresh(dir string, state *State, force bool) error {
	var cfg Config
	b, e := os.ReadFile(filepath.Join(dir, "config.json"))
	if e != nil {
		return e
	}
	if e = json.Unmarshal(b, &cfg); e != nil {
		return e
	}
	if force {
		for i := range state.Public.Groups {
			state.Public.Groups[i].PhotoChecked = ""
		}
	}
	if e = syncAll(dir, cfg, state, force, prefetch(cfg, state, force)); e != nil {
		return e
	}
	result.Store(encode(display(state.Public)))
	return nil
}
func launch(u string) {
	var opts [][]string
	if runtime.GOOS == "darwin" {
		opts = [][]string{{"open", "-na", "Google Chrome", "--args", "--app=" + u}, {"open", u}}
	} else {
		for _, d := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			for _, app := range []string{"Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"} {
				p := filepath.Join(os.Getenv(d), app)
				if _, e := os.Stat(p); e == nil {
					opts = append(opts, []string{p, "--app=" + u})
				}
			}
		}
		opts = append(opts, []string{"rundll32", "url.dll,FileProtocolHandler", u})
	}
	for _, a := range opts {
		if exec.Command(a[0], a[1:]...).Run() == nil {
			return
		}
	}
}
func main() {
	addr := flag.String("listen", "127.0.0.1:17623", "backend address")
	dir := flag.String("data", ".", "config + state directory")
	once := flag.Bool("sync", false, "update all sources and export")
	export := flag.String("export", "", "data.js path")
	app := flag.Bool("app", desktop == "yes", "open desktop window")
	patch := flag.String("review", "", "reviewed Notices + Events JSON patch")
	flag.Parse()
	if *app && *dir == "." {
		home, e := os.UserConfigDir()
		if e != nil {
			log.Fatal(e)
		}
		*dir = filepath.Join(home, "EncoreSchedule")
	}
	if filepath.Base(*dir) == "EncoreSchedule" {
		*dir = filepath.Join(*dir, "v2")
	}
	if e := os.MkdirAll(*dir, 0700); e != nil {
		log.Fatal(e)
	}
	cfg := filepath.Join(*dir, "config.json")
	// Upgrade only the exact shipped catalog, preserving locally edited configurations.
	prior, readErr := os.ReadFile(cfg)
	if os.IsNotExist(readErr) || readErr == nil && digest(prior) == "f0ae2137b8c22c3a154f52d9399f4e9564259fd2fa6187f460d3a941052c0c03" {
		b, _ := bundle.ReadFile("config.json")
		if e := storeFile(cfg, b); e != nil {
			log.Fatal(e)
		}
	}
	if *patch != "" {
		if e := review(*patch, cfg); e != nil {
			log.Fatal(e)
		}
		fmt.Println("已写入复核记录，服务下一轮载入")
		return
	}
	var state State
	if b, e := os.ReadFile(filepath.Join(*dir, "state.json")); e == nil {
		if e = json.Unmarshal(b, &state); e != nil {
			log.Fatal(e)
		}
	} else {
		b, _ := bundle.ReadFile("bootstrap.json")
		if err := json.Unmarshal(b, &state); err != nil {
			log.Fatal(err)
		}
	}
	if os.Getenv("ENCORE_BROWSER_READER") == "1" {
		collect := func() {
			script, _ := bundle.ReadFile("readers/jyp.cjs")
			cmd := exec.Command("node", "-e", string(script))
			cmd.Dir = *dir
			cmd.Stdout = os.Stdout
			cmd.Stderr = os.Stderr
			if err := cmd.Run(); err != nil {
				log.Print(err)
			}
		}
		if *once {
			collect()
		} else {
			go func() {
				for {
					collect()
					time.Sleep(55 * time.Minute)
				}
			}()
		}
	}
	if *once {
		if e := refresh(*dir, &state, true); e != nil {
			log.Fatal(e)
		}
		for id, h := range state.Public.Health {
			fmt.Println(id, h.Success, h.Problem)
		}
		fmt.Println("events", len(display(state.Public).Events), "candidates", len(state.Queue))
		if *export != "" && filepath.Ext(*export) == ".json" {
			if e := storeFile(*export, encode(display(state.Public))); e != nil {
				log.Fatal(e)
			}
			return
		}
		if *export != "" {
			if e := storeFile(*export, []byte("window.SEED="+string(encode(display(state.Public)))+";")); e != nil {
				log.Fatal(e)
			}
		}
		return
	}
	u := "http://" + *addr + "/"
	ln, e := net.Listen("tcp", *addr)
	if e != nil {
		if *app {
			r, er := http.Get(u + "status")
			if er == nil && r.Header.Get("X-Encore") == "1" {
				launch(u)
				return
			}
		}
		log.Fatal(e)
	}
	result.Store(encode(display(state.Public)))
	go func() {
		for {
			if e := refresh(*dir, &state, false); e != nil {
				log.Print(e)
			}
			time.Sleep(time.Minute)
		}
	}()
	assets, _ := fs.Sub(bundle, "web")
	var active atomic.Int64
	active.Store(time.Now().Unix())
	if *app {
		go func() {
			for range time.Tick(time.Minute) {
				if time.Now().Unix()-active.Load() > 600 {
					os.Exit(0)
				}
			}
		}()
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(assets)))
	mux.HandleFunc("/status", func(w http.ResponseWriter, r *http.Request) { w.Header().Set("X-Encore", "1"); fmt.Fprint(w, "Encore") })
	mux.HandleFunc("/api/v1", func(w http.ResponseWriter, r *http.Request) {
		active.Store(time.Now().Unix())
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		w.Write(result.Load().([]byte))
	})
	if *app {
		go launch(u)
	}
	log.Println("Encore", u)
	server := http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second, WriteTimeout: 30 * time.Second}
	log.Fatal(server.Serve(ln))
}

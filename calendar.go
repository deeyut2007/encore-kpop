package main

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Bounded requests per host. Identical URLs in a sync pass share one response.
func prefetch(c Config, s *State, force bool) func(string) (string, error) {
	type reply struct {
		text string
		err  error
	}
	cache := map[string]*reply{}
	pool := make(chan struct{}, 6)
	hosts := map[string]chan struct{}{}
	var wg sync.WaitGroup
	queue := func(u string) {
		if !allowed(u, "https://") || cache[u] != nil {
			return
		}
		a, _ := url.Parse(u)
		host := hosts[a.Host]
		if host == nil {
			host = make(chan struct{}, 2)
			hosts[a.Host] = host
		}
		r := new(reply)
		cache[u] = r
		wg.Add(1)
		go func() {
			defer wg.Done()
			host <- struct{}{}
			pool <- struct{}{}
			r.text, r.err = pull(u)
			<-pool
			<-host
		}()
	}
	for _, src := range c.Sources {
		t, _ := time.Parse(time.RFC3339, s.Public.Health[src.ID].Last)
		if src.Minutes <= 0 || src.Mode == "jyp" || social(src.Mode) || (!force && time.Since(t) < time.Duration(src.Minutes)*time.Minute) {
			continue
		}
		queue(src.Feed)
		if src.Mode == "jp" {
			for _, n := range s.Public.Notices {
				if n.Source == src.ID && strings.HasPrefix(n.ID, "link-") && allowed(n.URL, src.Prefix) {
					queue(n.URL)
				}
			}
		}
		for _, n := range c.Notices {
			if n.Source == src.ID && allowed(n.URL, src.Prefix) {
				queue(n.URL)
			}
		}
	}
	wg.Wait()
	return func(u string) (string, error) {
		if r := cache[u]; r != nil {
			return r.text, r.err
		}
		b, e := pull(u)
		cache[u] = &reply{b, e}
		return b, e
	}
}

var jpRow = regexp.MustCompile(`^(20\d\d)\.(\d\d)[. ](\d\d) (?:\[ |\| )(TV|MAGAZINE|RADIO|EVENT＆LIVE|EVENT & LIVE|LIVE/EVENT) (?:\] )?(?:NEW )?(.+)$`)
var jpPath = regexp.MustCompile(`^/schedule/[a-zA-Z0-9_-]+$`)
var jpMeta = regexp.MustCompile(`20\d\d\.\d\d\.\d\d \| (?:TV|EVENT & LIVE|MAGAZINE|RADIO)$`)

func discoverJP(src Source, b string, known map[string]bool, q map[string]string) error {
	count := 0
	base, _ := url.Parse(src.Feed)
	for _, a := range anchor.FindAllStringSubmatchIndex(b, -1) {
		link, err := base.Parse(b[a[2]:a[3]])
		if err != nil || !jpPath.MatchString(link.Path) {
			continue
		}
		link.RawQuery = ""
		link.Fragment = ""
		u := link.String()
		if !allowed(u, src.Prefix) {
			continue
		}
		title := plain(b[a[4]:a[5]])
		if !jpRow.MatchString(title) {
			meta := jpMeta.FindString(plain(b[max(0, a[0]-650):a[0]]))
			if meta != "" {
				title = meta + " " + title
			}
		}
		m := jpRow.FindStringSubmatch(title)
		if m == nil {
			continue
		}
		count++
		if !known[u] {
			q[u] = title
		}
	}
	if count == 0 {
		return fmt.Errorf("未识别艺人日历日期")
	}
	return nil
}

var jpStart = regexp.MustCompile(`(?:放送日時|放送日|放送時間)[：: ]+[^～~〜]{0,39}?(\d{1,2}:\d\d)`)

func parseJP(e Event, g Group, title, body string) (Event, bool) {
	m := jpRow.FindStringSubmatch(title)
	if m == nil {
		return e, false
	}
	e.At = m[1] + "-" + m[2] + "-" + m[3]
	e.Title = m[5]
	if !strings.Contains(body, strings.ReplaceAll(e.At, "-", ".")) || !strings.Contains(body, e.Title) {
		return e, false
	}
	switch m[4] {
	case "TV", "RADIO":
		e.Kind = "电视节目"
		if m[4] == "RADIO" {
			e.Kind = "电台"
		}
		if t := jpStart.FindAllStringSubmatch(body, -1); len(t) == 1 {
			e.At += " " + fmt.Sprintf("%05s", t[0][1])
			e.Note = "节目播出时间，具体登台时刻待公布。"
		}
	case "MAGAZINE":
		e.Kind = "杂志"
	default:
		e.Kind = "公开活动"
		times := showstart.FindAllStringSubmatch(body, -1)
		if len(times) > 1 {
			return e, false
		}
		if len(times) == 1 {
			e.At += " " + times[0][1] + times[0][2]
		}
		if regexp.MustCompile(`(?i)TOUR|CONCERT`).MatchString(e.Title) {
			e.Kind = "演唱会"
		}
	}
	for _, v := range g.Members {
		if len(v[1]) > 1 && regexp.MustCompile("(?i)\\b"+regexp.QuoteMeta(v[1])+"\\b").MatchString(e.Title) {
			e.Members = append(e.Members, v[0])
		}
	}
	return e, true
}

package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	_ "time/tzdata"
)

type Group struct {
	ArtistURL                                                                                    string
	Solo                                                                                         bool
	ID, Name, Agency, Aliases, Photo, PhotoPage, PhotoPattern, PhotoChecked, PhotoError, Release string
	Members                                                                                      [][]string
}
type Source struct {
	Agency                                                                               string
	ID, Group, Publisher, Platform, Account, Prefix, Evidence, Reason, Feed, Links, Mode string
	Minutes                                                                              int
}
type Notice struct {
	Adapter                                              string
	ID, Source, URL, Published, Reviewer, Reviewed, Note string
	Checks                                               []string
	Extract                                              map[string]string
}
type Slot struct {
	ID, Name, At, Until, Zone, Platform, URL, Scope string
	Refs                                            []string
	Stamp, EndStamp                                 int64
}
type Event struct {
	ID, Title, Kind, City, Venue, At, Until, Zone, Status, Note string
	Groups, Members, Refs                                       []string
	Tickets                                                     []Slot
	Stamp                                                       int64
}
type Config struct {
	Groups  []Group
	Sources []Source
	Notices []Notice
	Events  []Event
}
type Check struct {
	Slots                          []Slot
	Last, Success, Problem, Digest string
	Values                         map[string]string
}
type Revision struct {
	When string
	Old  Event
}
type State struct {
	Checks map[string]Check
	Queue  map[string]string
	Public Payload
}
type Payload struct {
	Groups  []Group
	Sources []Source
	Notices map[string]Notice
	Events  []Event
	Health  map[string]Check
	History map[string][]Revision
	Updated string
}

var tags = regexp.MustCompile("(?s)<[^>]+>")
var noise = regexp.MustCompile("(?is)<script\\b.*?</script>|<style\\b.*?</style>|<!--.*?-->")
var anchor = regexp.MustCompile(`(?is)<a\s[^>]*?href=["']([^"']+)["'][^>]*>(.*?)</a>`)
var ima = regexp.MustCompile(`&ima=\d+`)

func plain(b string) string {
	b = strings.ReplaceAll(b, "\x00", "")
	return strings.Join(strings.Fields(html.UnescapeString(tags.ReplaceAllString(noise.ReplaceAllString(b, ""), " "))), " ")
}
func digest(b []byte) string { return fmt.Sprintf("%x", sha256.Sum256(b)) }
func encode(x any) []byte {
	b, e := json.Marshal(x)
	if e != nil {
		panic(e)
	}
	return b
}
func storeFile(p string, b []byte) error {
	tmp := p + ".tmp"
	if e := os.WriteFile(tmp, b, 0600); e != nil {
		return e
	}
	return os.Rename(tmp, p)
}
func allowed(link, prefix string) bool {
	a, e := url.Parse(link)
	p, er := url.Parse(prefix)
	return e == nil && er == nil && a.Scheme == "https" && p.Scheme == "https" && a.Host != "" && a.User == nil && (prefix == "https://" || a.Host == p.Host) && strings.HasPrefix(link, prefix)
}
func pull(link string) (string, error) {
	client := http.Client{Timeout: 22 * time.Second, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) > 4 || r.URL.Host != via[0].URL.Host || r.URL.Scheme != "https" {
			return fmt.Errorf("异常重定向")
		}
		return nil
	}}
	req, e := http.NewRequest("GET", link, nil)
	if e != nil {
		return "", e
	}
	req.Header.Set("User-Agent", "EncoreSchedule/1.0 (public schedule reader)")
	r, e := client.Do(req)
	if e != nil {
		return "", e
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return "", fmt.Errorf("HTTP %d", r.StatusCode)
	}
	b, e := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	if len(b) >= 4<<20 {
		return "", fmt.Errorf("页面超过限制")
	}
	return string(b), e
}
func extract(n Notice, b string) (map[string]string, error) {
	v := map[string]string{}
	body := plain(b)
	if len(n.Checks) == 0 {
		return nil, fmt.Errorf("缺少核对字段")
	}
	for _, word := range n.Checks {
		if word == "" || !strings.Contains(body, word) {
			return nil, fmt.Errorf("原文变动，需复核 %s", n.ID)
		}
	}
	for k, pat := range n.Extract {
		re, e := regexp.Compile(pat)
		if e != nil {
			return nil, e
		}
		m := re.FindStringSubmatch(body)
		if len(m) != 2 {
			return nil, fmt.Errorf("字段未命中 %s", k)
		}
		v[k] = m[1]
	}
	return v, nil
}
func discover(src Source, b string, known map[string]bool, queue map[string]string) error {
	if src.Mode == "jp" {
		return discoverJP(src, b, known, queue)
	}
	re, e := regexp.Compile(src.Links)
	if e != nil {
		return e
	}
	base, e := url.Parse(src.Feed)
	if e != nil {
		return e
	}
	count := 0
	for _, a := range anchor.FindAllStringSubmatch(b, -1) {
		link, e := base.Parse(ima.ReplaceAllString(html.UnescapeString(a[1]), ""))
		if e != nil {
			continue
		}
		u := link.String()
		t := plain(a[2])
		if !allowed(u, src.Prefix) || t == "" {
			continue
		}
		count++
		if !known[u] && re.MatchString(t) {
			queue[u] = t
		}
	}
	if count == 0 {
		return fmt.Errorf("未找到官方消息链接，请检查栏目")
	}
	return nil
}
func stamp(s, zone string) (int64, error) {
	loc, e := time.LoadLocation(zone)
	if zone == "" || e != nil {
		return 0, fmt.Errorf("需要有效时区 %s", zone)
	}
	if s == "" {
		return 0, nil
	}
	if len(s) == 10 {
		_, e = time.Parse("2006-01-02", s)
		return 0, e
	}
	const layout = "2006-01-02 15:04"
	t, e := time.ParseInLocation(layout, s, loc)
	if e != nil || t.Format(layout) != s {
		return 0, fmt.Errorf("无效时间 %s", s)
	}
	return t.UnixMilli(), nil
}
func contains(list []string, x string) bool {
	for _, s := range list {
		if s == x {
			return true
		}
	}
	return false
}
func validRefs(p Payload, refs []string) bool {
	if len(refs) == 0 {
		return false
	}
	for _, r := range refs {
		if p.Notices[r].URL == "" {
			return false
		}
	}
	return true
}
func normalize(e Event, p Payload, values map[string]string) (Event, error) {
	fail := func() (Event, error) { return e, fmt.Errorf("%s 缺来源、字段无效或成员不匹配", e.ID) }
	if e.Title == "" || len(e.Groups) == 0 || !validRefs(p, e.Refs) || !contains([]string{"已公布", "延期", "改期", "取消", "待公布"}, e.Status) {
		return fail()
	}
	members := map[string]bool{}
	for _, id := range e.Groups {
		ok := false
		for _, g := range p.Groups {
			if g.ID == id {
				ok = true
				for _, m := range g.Members {
					members[m[0]] = true
				}
			}
		}
		if !ok {
			return fail()
		}
	}
	for _, m := range e.Members {
		if !members[m] {
			return fail()
		}
	}
	replace := func(s string) string {
		for k, v := range values {
			s = strings.ReplaceAll(s, "{"+k+"}", v)
		}
		return s
	}
	var err error
	e.At = replace(e.At)
	e.Until = replace(e.Until)
	e.Stamp, err = stamp(e.At, e.Zone)
	if err != nil {
		return fail()
	}
	if _, err = stamp(e.Until, e.Zone); err != nil || e.Until != "" && e.Until < e.At {
		return fail()
	}
	seen := map[string]bool{}
	for i, t := range e.Tickets {
		if !validRefs(p, t.Refs) || t.ID == "" || seen[t.ID] || t.Name == "" || t.Scope == "" || t.URL != "" && !allowed(t.URL, "https://") {
			return fail()
		}
		seen[t.ID] = true
		t.At = replace(t.At)
		t.Until = replace(t.Until)
		t.Stamp, err = stamp(t.At, t.Zone)
		if err != nil {
			return fail()
		}
		t.EndStamp, err = stamp(t.Until, t.Zone)
		if err != nil || t.Until != "" && t.Until < t.At {
			return fail()
		}
		e.Tickets[i] = t
	}
	return e, nil
}
func apply(p *Payload, e Event, now string) {
	for i, old := range p.Events {
		if old.ID == e.ID {
			if !bytes.Equal(encode(old), encode(e)) {
				p.History[e.ID] = append(p.History[e.ID], Revision{now, old})
				p.Events[i] = e
			}
			return
		}
	}
	p.Events = append(p.Events, e)
}
func syncAll(dir string, c Config, s *State, force bool, get func(string) (string, error)) error {
	if s.Checks == nil {
		s.Checks = map[string]Check{}
		s.Queue = map[string]string{}
	}
	now := time.Now().UTC()
	when := now.Format(time.RFC3339)
	p := Payload{Groups: c.Groups, Sources: c.Sources, Notices: map[string]Notice{}, Health: map[string]Check{}, History: s.Public.History, Updated: when}
	if p.History == nil {
		p.History = map[string][]Revision{}
	}
	known := map[string]bool{}
	values := map[string]string{}
	bad := map[string]bool{}
	ids := map[string]bool{}
	for _, n := range c.Notices {
		if known[n.URL] || ids[n.ID] {
			return fmt.Errorf("重复公告 %s", n.ID)
		}
		known[n.URL] = true
		ids[n.ID] = true
		if s.Checks[n.ID].Problem == "" {
			delete(s.Queue, n.URL)
		}
	}
	for _, g := range c.Groups {
		for _, m := range g.Members {
			if len(m) < 3 {
				return fmt.Errorf("请补全成员字段")
			}
		}
	}
	for i := range p.Groups {
		refreshPhoto(&p.Groups[i], s.Public.Groups, get, when)
		refreshRoster(dir, &p.Groups[i], s.Public.Groups, when)
	}
	broadcasts := map[string]string{}
	auto := map[string][]post{}
	for _, src := range c.Sources {
		if src.Account == "" || src.Platform == "" || src.Publisher == "" || src.Reason == "" || !allowed(src.Evidence, "https://") || !allowed(src.Prefix, "https://") || src.Minutes < 0 {
			return fmt.Errorf("来源未核验 %s", src.ID)
		}
		h := s.Public.Health[src.ID]
		last, _ := time.Parse(time.RFC3339, h.Last)
		due := force || now.Sub(last) >= time.Duration(src.Minutes)*time.Minute
		problems := []string{}
		if due {
			h.Problem = ""
			if src.Minutes > 0 {
				h.Last = when
			}
		}
		if src.Mode == "jyp" {
			p.Health[src.ID] = s.Public.Health[src.ID]
			continue
		}
		if due && social(src.Mode) {
			posts, er := fetchSocial(src)
			if er != nil {
				problems = append(problems, er.Error())
			} else {
				auto[src.ID] = posts
				h.Success = when
				for _, a := range posts {
					if !known[a.URL] {
						s.Queue[a.URL] = a.Text
					}
				}
			}
		}
		if due && src.Mode != "jyp" && src.Minutes > 0 && src.Feed != "" {
			if !allowed(src.Feed, "https://") {
				return fmt.Errorf("索引无效")
			}
			b, er := get(src.Feed)
			if er == nil {
				if src.Mode == "cdtv" {
					broadcasts[src.ID] = b
				} else {
					er = discover(src, b, known, s.Queue)
				}
			}
			if er != nil {
				problems = append(problems, er.Error())
			} else {
				var links []string
				for u, t := range s.Queue {
					if !allowed(u, src.Prefix) {
						continue
					}
					if src.Mode == "jp" && jpRow.MatchString(t) || src.Mode == "ls" && lsRows.MatchString(t) || src.Mode == "ive" && iveRows.MatchString(t) || (src.Mode == "" && likelyShow.MatchString(t) && !risky.MatchString(t)) {
						links = append(links, u)
					}
				}
				sort.Strings(links)
				for _, u := range links {
					body, err := get(u)
					if err != nil {
						problems = append(problems, "日程详情读取失败")
						continue
					}
					if src.Mode == "" {
						body = lines(body)
					} else {
						body = plain(body)
					}
					auto[src.ID] = append(auto[src.ID], post{u, body, ""})
				}
			}
		}
		total := 0
		for _, n := range c.Notices {
			if n.Source != src.ID {
				continue
			}
			total++
			if n.Reviewer == "" || n.Reviewed == "" || !allowed(n.URL, src.Prefix) {
				bad[n.ID] = true
				problems = append(problems, "待人工核验 "+n.ID)
				continue
			}
			check := s.Checks[n.ID]
			if prev := s.Public.Notices[n.ID]; prev.ID != "" && (prev.URL != n.URL || prev.Source != n.Source) {
				return fmt.Errorf("新链接请使用新的公告 ID %s", n.ID)
			}
			if src.Minutes == 0 {
				if n.Note == "" {
					bad[n.ID] = true
					problems = append(problems, "缺复核依据")
					continue
				}
				check = Check{Success: n.Reviewed, Digest: digest(encode(n))}
				h.Success = n.Reviewed
			} else if due || check.Success == "" {
				check.Last = when
				b, er := get(n.URL)
				var v map[string]string
				if er == nil {
					v, er = extract(n, b)
					d := digest([]byte(plain(b)))
					var slots []Slot
					if er == nil && n.Adapter == "yg-encore" {
						slots, er = tourWindows(n, b)
					}
					if er == nil && n.Adapter == "" && check.Digest != "" && d != check.Digest && s.Public.Notices[n.ID].Reviewed == n.Reviewed {
						er = fmt.Errorf("原文变化待复核 %s", n.ID)
						s.Queue[n.URL] = "原文变化 " + d
					}
					if er == nil {
						check = Check{Last: when, Success: when, Digest: d, Values: v, Slots: slots}
					}
				}
				if er != nil {
					check.Problem = er.Error()
					problems = append(problems, er.Error())
				}
			}
			if check.Problem == "" {
				delete(s.Queue, n.URL)
			} else {
				s.Queue[n.URL] = check.Problem
			}
			s.Checks[n.ID] = check
			if check.Problem != "" {
				if check.Success == "" && s.Public.Notices[n.ID].ID != "" {
					check.Success = s.Public.Notices[n.ID].Reviewed
				}
				bad[n.ID] = true
				n = s.Public.Notices[n.ID]
			}
			if check.Success != "" && n.ID != "" {
				p.Notices[n.ID] = n
				for k, v := range check.Values {
					values[n.ID+"."+k] = v
				}
			}
		}
		if len(problems) > 0 {
			h.Problem = strings.Join(problems, " · ")
		} else if due && src.Minutes > 0 && (total > 0 || src.Feed != "") {
			h.Success = when
		}
		p.Health[src.ID] = h
	}
	touched := map[string]bool{}
	for _, e := range c.Events {
		if touched[e.ID] || e.ID == "" {
			return fmt.Errorf("每场请使用唯一 ID，并合并 Refs %s", e.ID)
		}
		touched[e.ID] = true
		var old *Event
		for i := range s.Public.Events {
			if s.Public.Events[i].ID == e.ID {
				old = &s.Public.Events[i]
				break
			}
		}
		blocked := false
		for _, r := range e.Refs {
			if bad[r] {
				blocked = true
			}
		}
		for _, t := range e.Tickets {
			for _, r := range t.Refs {
				if bad[r] {
					blocked = true
				}
			}
		}
		for _, ref := range e.Refs {
			for _, t := range s.Checks[ref].Slots {
				replaced := false
				for i, slot := range e.Tickets {
					if slot.ID == t.ID {
						if slot.URL != "" {
							t.URL = slot.URL
						}
						t.Refs = slot.Refs
						e.Tickets[i] = t
						replaced = true
						break
					}
				}
				if !replaced {
					e.Tickets = append(e.Tickets, t)
				}
			}
		}
		e, err := normalize(e, p, values)
		if old != nil && validRefs(p, old.Refs) {
			p.Events = append(p.Events, *old)
		}
		if blocked || err != nil {
			if err != nil {
				fmt.Println(err)
			}
			if old == nil || !validRefs(p, old.Refs) {
				continue
			}
			if err != nil && !blocked {
				p.Events = p.Events[:len(p.Events)-1]
			}
			continue
		}
		apply(&p, e, when)
	}
	for id, n := range s.Public.Notices {
		if strings.HasPrefix(id, "link-") && !known[n.URL] {
			p.Notices[id] = n
		}
	}
	for _, old := range s.Public.Events {
		if !touched[old.ID] && strings.HasPrefix(old.ID, "auto-") && validRefs(p, old.Refs) {
			p.Events = append(p.Events, old)
		}
	}
	for _, src := range c.Sources {
		if page, ok := broadcasts[src.ID]; ok {
			if err := broadcastList(src, page, &p, when); err != nil {
				h := p.Health[src.ID]
				h.Success = s.Public.Health[src.ID].Success
				h.Problem = err.Error()
				p.Health[src.ID] = h
			}
			continue
		}
		if src.Mode == "jyp" {
			last, _ := time.Parse(time.RFC3339, p.Health[src.ID].Last)
			if force || time.Since(last) >= time.Duration(src.Minutes)*time.Minute {
				importMonth(dir, src, &p, s.Queue, when)
			}
			continue
		}
		for _, g := range p.Groups {
			if src.Group == g.ID {
				autoload(src, g, auto[src.ID], s, &p, when)
			}
		}
	}
	sort.SliceStable(p.Events, func(i, j int) bool { return p.Events[i].At < p.Events[j].At })
	if !force && bytes.Equal(encode(p.Health), encode(s.Public.Health)) && bytes.Equal(encode(p.Groups), encode(s.Public.Groups)) && bytes.Equal(encode(p.Events), encode(s.Public.Events)) && bytes.Equal(encode(p.Sources), encode(s.Public.Sources)) && bytes.Equal(encode(p.Notices), encode(s.Public.Notices)) {
		return nil
	}
	s.Public = p
	if dir != "" {
		if err := storeFile(filepath.Join(dir, "state.json"), encode(s)); err != nil {
			return err
		}
		f, err := os.OpenFile(filepath.Join(dir, "audit.jsonl"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		defer f.Close()
		return json.NewEncoder(f).Encode(map[string]any{"when": when, "config": digest(encode(c)), "health": p.Health, "checks": s.Checks, "results": p.Events})
	}
	return nil
}

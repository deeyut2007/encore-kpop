package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type calendarRow struct{ At, Title, Type string }
type monthFile struct {
	URL, Checked string
	Rows         []calendarRow
}

func importMonth(dir string, src Source, p *Payload, q map[string]string, now string) {
	h := p.Health[src.ID]
	h.Last = now
	defer func() { p.Health[src.ID] = h }()
	h.Problem = "未读到新月历，需启用浏览器采集器或检查空月历"
	if !regexp.MustCompile("^[a-z0-9-]+$").MatchString(src.Group) {
		return
	}
	b, err := os.ReadFile(filepath.Join(dir, "calendar-"+src.Group+".json"))
	var data monthFile
	if err != nil || json.Unmarshal(b, &data) != nil || data.URL != src.Feed || len(data.Rows) == 0 {
		return
	}
	t, err := time.Parse(time.RFC3339, data.Checked)
	if err != nil || time.Since(t) > 3*time.Hour || time.Until(t) > time.Minute {
		return
	}
	n := Notice{ID: "link-" + src.ID + "-" + data.Rows[0].At[:min(7, len(data.Rows[0].At))], Source: src.ID, URL: src.Feed, Reviewed: data.Checked, Reviewer: "JYP 官方月历提取", Note: "原始日历按年月存档，公演当地日期依官方日历标注。"}
	g := Group{}
	for _, a := range p.Groups {
		if a.ID == src.Group {
			g = a
		}
	}
	if g.ID == "" {
		return
	}
	p.Notices[n.ID] = n
	count := 0
	for _, r := range data.Rows {
		if r.Type != "E" && r.Type != "S" && r.Type != "R" {
			continue
		}
		if len(r.At) != 10 || r.Title == "" || !strings.HasPrefix(r.At, data.Rows[0].At[:7]) {
			continue
		}
		u := strings.ToUpper(r.Title)
		if risky.MatchString(strings.ReplaceAll(r.Title, "연기대상", "")) {
			q[src.Feed+"#"+r.At] = r.Title
			continue
		}
		e := Event{ID: "auto-" + digest([]byte(src.ID + r.At + u))[:16], Title: r.Title, Groups: []string{g.ID}, Kind: "公开活动", At: r.At, Zone: "Asia/Seoul", Status: "已公布", Refs: []string{n.ID}, Note: "按 JYP 官方月历原日期展示，未公布具体时刻。"}
		switch {
		case r.Type == "R":
			e.Kind = "作品发行"
		case strings.Contains(u, "가요대전") || strings.Contains(u, "가요대제전") || strings.Contains(u, "K-WONDER"):
			e.Kind = "拼盘演出"
		case strings.Contains(u, "MEET & CALL"):
			e.Kind = "签售会"
		case strings.Contains(u, "FAN MEETING") || strings.Contains(u, "MEET& GREET"):
			e.Kind = "见面会"
		case strings.Contains(u, "CONCERT") || strings.Contains(u, "WORLD TOUR"):
			e.Kind = "演唱会"
		case r.Type == "S":
			e.Kind = "电视节目"
		}
		switch {
		case strings.Contains(u, "TAIPEI"):
			e.City = "台北"
			e.Zone = "Asia/Taipei"
		case strings.Contains(u, "HONG KONG"):
			e.City = "香港"
			e.Zone = "Asia/Hong_Kong"
		case strings.Contains(u, "KAOHSIUNG"):
			e.City = "高雄"
			e.Zone = "Asia/Taipei"
		case strings.Contains(u, "AICHI"):
			e.City = "爱知"
			e.Zone = "Asia/Tokyo"
		case strings.Contains(u, " NYC "):
			e.City = "纽约"
			e.Zone = "America/New_York"
		}
		for _, m := range g.Members {
			for _, alias := range append([]string{m[1]}, strings.FieldsFunc(m[2], func(r rune) bool { return r == ',' || r == ' ' })...) {
				if len([]rune(alias)) > 1 && regexp.MustCompile("(?i)(^|[^[:alnum:]가-힣])"+regexp.QuoteMeta(alias)+"($|[^[:alnum:]가-힣])").MatchString(r.Title) {
					e.Members = append(e.Members, m[0])
					break
				}
			}
		}
		if out, err := normalize(e, *p, nil); err == nil {
			apply(p, out, now)
			count++
		}
	}
	if count > 0 {
		h.Success = data.Checked
		h.Problem = ""
	}
}

// Keep source records separate in the audit store. Merge only matching broadcast/lineup keys in the public view.
func identity(e Event) string {
	title := strings.ToLower(strings.Join(strings.Fields(e.Title), ""))
	key := ""
	switch {
	case strings.Contains(title, "sbs") && strings.Contains(title, "가요대전"):
		key = "sbs-gayo"
	case strings.Contains(title, "mbc") && strings.Contains(title, "가요대제전") && !strings.Contains(title, "special"):
		key = "mbc-gayo"
	case strings.Contains(title, "k-wonderconcert"):
		key = "k-wonder"
	case strings.Contains(title, "musicbankglobalfestivalinjapan") || strings.Contains(title, "뮤직뱅크글로벌페스티벌injapan"):
		key = "music-bank-japan"
	case strings.Contains(title, "今年イチバン聴いた歌"):
		key = "ntv-annual"
	case strings.Contains(title, "cdtvライブ！ライブ！クリスマス"):
		key = "cdtv-xmas"
	case strings.Contains(title, "asiaartistawards") || strings.Contains(title, "aaa2026"):
		key = "asia-artist-awards"
	}
	if key != "" && len(e.At) >= 10 {
		return key + e.At[:10]
	}
	return e.ID
}
func union(a, b []string) []string {
	out := append([]string{}, a...)
	for _, x := range b {
		if !contains(out, x) {
			out = append(out, x)
		}
	}
	return out
}
func display(p Payload) Payload {
	pos := map[string]int{}
	var out []Event
	for _, e := range p.Events {
		k := identity(e)
		if i, ok := pos[k]; ok {
			old := out[i]
			if len(old.At) > len(e.At) || len(old.At) == len(e.At) && len(old.Refs) >= len(e.Refs) {
				old, e = e, old
			}
			e.Refs = union(e.Refs, old.Refs)
			e.Groups = union(e.Groups, old.Groups)
			e.Members = union(e.Members, old.Members)
			for _, t := range old.Tickets {
				seen := false
				for _, existing := range e.Tickets {
					if t.ID == existing.ID {
						seen = true
					}
				}
				if !seen {
					e.Tickets = append(append([]Slot{}, e.Tickets...), t)
				}
			}
			out[i] = e
		} else {
			pos[k] = len(out)
			out = append(out, e)
		}
	}
	p.Events = out
	return p
}

func refreshRoster(dir string, g *Group, prior []Group, now string) {
	if g.Agency != "STARSHIP" || g.PhotoPattern != "" {
		return
	}
	for _, o := range prior {
		if o.ID == g.ID && o.Photo != "" {
			g.Photo = o.Photo
			g.PhotoChecked = o.PhotoChecked
		}
	}
	var data struct {
		Checked string
		Photos  map[string]string
	}
	g.PhotoError = "艺人目录未更新，保留原图"
	b, err := os.ReadFile(filepath.Join(dir, "portraits.json"))
	if err != nil || json.Unmarshal(b, &data) != nil {
		return
	}
	t, err := time.Parse(time.RFC3339, data.Checked)
	if err != nil || time.Since(t) > 3*time.Hour || time.Until(t) > time.Minute {
		return
	}
	if link := data.Photos[g.ArtistURL]; allowed(link, "https://cdn.starship-ent.com/uploads/profile/") {
		g.Photo = link
		g.PhotoPage = "https://starship-ent.com/musician"
		g.PhotoChecked = data.Checked
		g.PhotoError = ""
	}
}

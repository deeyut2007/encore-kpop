package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"
)

// Accept an operator-reviewed patch from a local file. No public write API.
func review(file, path string) error {
	var base, patch Config
	read := func(p string, v *Config) error {
		b, e := os.ReadFile(p)
		if e != nil {
			return e
		}
		d := json.NewDecoder(strings.NewReader(string(b)))
		d.DisallowUnknownFields()
		return d.Decode(v)
	}
	if err := read(path, &base); err != nil {
		return err
	}
	if err := read(file, &patch); err != nil {
		return err
	}
	if len(patch.Notices) == 0 || len(patch.Events) == 0 || len(patch.Groups)+len(patch.Sources) > 0 {
		return fmt.Errorf("导入须提供 Notices、Events。团体与来源请在 config.json 核验配置")
	}
	for _, n := range patch.Notices {
		ok := false
		for _, src := range base.Sources {
			if src.ID == n.Source && allowed(n.URL, src.Prefix) && n.Note != "" && n.Reviewer != "" && (src.Minutes == 0 || len(n.Checks) > 0) {
				ok = true
			}
		}
		if !ok {
			return fmt.Errorf("原文、复核人或证据不完整 %s", n.ID)
		}
		n.Reviewed = time.Now().UTC().Format(time.RFC3339)
		added := false
		for i, old := range base.Notices {
			if old.ID == n.ID && old.URL == n.URL {
				base.Notices[i] = n
				added = true
			} else if old.ID == n.ID || old.URL == n.URL {
				return fmt.Errorf("公告 ID 冲突")
			}
		}
		if !added {
			base.Notices = append(base.Notices, n)
		}
	}
	for _, e := range patch.Events {
		if e.Title == "" || e.ID == "" || len(e.Refs) == 0 {
			return fmt.Errorf("缺少活动信息或引用")
		}
		for _, r := range e.Refs {
			found := false
			for _, n := range base.Notices {
				if r == n.ID {
					found = true
				}
			}
			if !found {
				return fmt.Errorf("公告不存在 %s", r)
			}
		}
		updated := false
		for i, old := range base.Events {
			if old.ID == e.ID {
				for _, r := range old.Refs {
					if !contains(e.Refs, r) {
						e.Refs = append(e.Refs, r)
					}
				}
				base.Events[i] = e
				updated = true
			}
		}
		if !updated {
			base.Events = append(base.Events, e)
		}
	}
	b, e := json.MarshalIndent(base, "", "  ")
	if e != nil {
		return e
	}
	return storeFile(path, b)
}

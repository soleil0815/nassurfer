// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBookmarks(t *testing.T) {
	t.Setenv("BS_VAR", t.TempDir())
	d := &daemon{m: &manager{sessions: map[string]*session{}}}
	id := identity{User: "michael", Admin: true}
	call := func(method, body string) (int, []bookmark) {
		r := httptest.NewRequest(method, "/bookmarks", strings.NewReader(body))
		w := httptest.NewRecorder()
		d.bookmarks(w, r, id)
		var res struct {
			Items []bookmark `json:"items"`
		}
		json.Unmarshal(w.Body.Bytes(), &res)
		return w.Code, res.Items
	}
	if c, items := call("GET", ""); c != 200 || len(items) != 0 {
		t.Fatalf("empty: %d %v", c, items)
	}
	call("POST", `{"op":"add","url":"192.168.0.1","title":"FRITZ!Box"}`)
	_, items := call("POST", `{"op":"add","url":"https://pve:8006/","title":"Proxmox\n"}`)
	if len(items) != 2 || items[0].URL != "https://pve:8006/" || items[0].Title != "Proxmox" || items[1].URL != "http://192.168.0.1" {
		t.Errorf("add: %+v", items)
	}
	_, items = call("POST", `{"op":"add","url":"192.168.0.1","title":"neu"}`) // kein Duplikat
	if len(items) != 2 || items[0].Title != "neu" {
		t.Errorf("dedupe: %+v", items)
	}
	if c, _ := call("POST", `{"op":"add","url":"file:///etc/passwd"}`); c != 400 {
		t.Errorf("file url accepted: %d", c)
	}
	// Umbenennen: Titel ändern, Reihenfolge bleibt
	_, items = call("POST", `{"op":"rename","url":"https://pve:8006/","title":"  Mein\tProxmox "}`)
	if len(items) != 2 || items[0].URL != "http://192.168.0.1" || items[1].Title != "Mein Proxmox" {
		t.Errorf("rename: %+v", items)
	}
	_, items = call("POST", `{"op":"rename","url":"https://pve:8006/","title":""}`) // leer → Adresse
	if items[1].Title != "https://pve:8006/" {
		t.Errorf("rename empty: %+v", items)
	}
	if c, _ := call("POST", `{"op":"rename","url":"http://gibt-es-nicht/","title":"x"}`); c != 404 {
		t.Errorf("rename missing: %d", c)
	}
	_, items = call("POST", `{"op":"remove","url":"https://pve:8006/"}`)
	if len(items) != 1 {
		t.Errorf("remove: %+v", items)
	}
	fi, err := os.Stat(filepath.Join(os.Getenv("BS_VAR"), "bookmarks", userKey("michael")+".json"))
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Errorf("file perms: %v %v", err, fi)
	}
}

func TestFreshProfile(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "p")
	os.MkdirAll(filepath.Join(dir, "Default", "Local Storage"), 0o700)
	for _, f := range []string{"Login Data", "History", "Cookies", "Preferences", "Local Storage/x"} {
		os.WriteFile(filepath.Join(dir, "Default", f), []byte(`{"homepage":"x"}`), 0o600)
	}
	if err := freshProfile(dir); err != nil {
		t.Fatal(err)
	}
	left, _ := os.ReadDir(filepath.Join(dir, "Default"))
	if len(left) != 1 || left[0].Name() != "Preferences" {
		t.Errorf("profile not empty: %v", left)
	}
	var p map[string]any
	b, _ := os.ReadFile(filepath.Join(dir, "Default", "Preferences"))
	json.Unmarshal(b, &p)
	pr, _ := p["profile"].(map[string]any)
	hi, _ := p["history"].(map[string]any)
	if p["credentials_enable_service"] != false || pr["password_manager_enabled"] != false || hi["saving_disabled"] != true || p["homepage"] != nil {
		t.Errorf("prefs: %s", b)
	}
}

func TestCloseWindow(t *testing.T) {
	m := newManager()
	m.seen("a", "w1")
	m.seen("a", "w2")
	m.seen("b", "w3")
	if m.closeWindow("a", "w1") {
		t.Error("w2 is still open")
	}
	m.seen("a", "w1") // verspätete Anfrage zählt nicht mehr
	if !m.closeWindow("a", "w2") {
		t.Error("w2 was the last window")
	}
	if _, err := m.get("a", "w1", prefs{}); err != errWindowClosed {
		t.Errorf("closed window must not start a browser: %v", err)
	}
	m.seen("a", "w4")
	m.windows["a"]["w4"] = timeNow().Add(-2 * windowAlive) // Gerät weg, ohne sich abzumelden
	m.seen("a", "w5")
	if !m.closeWindow("a", "w5") {
		t.Error("silent window must not keep the browser running")
	}
}

func TestDropWipes(t *testing.T) {
	t.Setenv("BS_VAR", t.TempDir())
	m := newManager()
	k := userKey("a")
	for _, d := range []string{"profiles", "sessions", "bookmarks"} {
		os.MkdirAll(filepath.Join(varDir(), d, k), 0o700)
	}
	if err := m.drop("a"); err != nil {
		t.Fatal(err)
	}
	for d, want := range map[string]bool{"profiles": false, "sessions": false, "bookmarks": true} {
		if _, err := os.Stat(filepath.Join(varDir(), d, k)); (err == nil) != want {
			t.Errorf("%s: exists=%v, want %v", d, err == nil, want)
		}
	}
	if len(m.starting) != 0 {
		t.Error("drop must release the user")
	}
}

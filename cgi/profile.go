// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"time"
)

// NASsurfer ist ein Notfall-Browser und soll nichts behalten: Das Profil
// (Cookies, Anmeldungen, Verlauf, Website-Daten, Zwischenspeicher) lebt nur,
// solange Chromium läuft. Es wird gelöscht, sobald Chromium endet, und
// sicherheitshalber vor jedem Start. Favoriten liegen außerhalb des Profils.

// wipeDir löscht einen Ordner vollständig. Gerade beendete Chromium-Prozesse
// können kurz noch hineinschreiben, deshalb mehrere Versuche.
func wipeDir(dir string) error {
	var err error
	for i := 0; i < 20; i++ {
		if err = os.RemoveAll(dir); err == nil {
			return nil
		}
		time.Sleep(100 * time.Millisecond)
	}
	return err
}

// freshProfile legt ein leeres Profil an, in dem Passwort-Manager, Autofill
// und Verlauf abgeschaltet sind.
func freshProfile(profile string) error {
	if err := wipeDir(profile); err != nil {
		return err
	}
	def := filepath.Join(profile, "Default")
	if err := os.MkdirAll(def, 0o700); err != nil {
		return err
	}
	p := filepath.Join(def, "Preferences")
	prefs := map[string]any{}
	sub := func(key string) map[string]any {
		m := map[string]any{}
		prefs[key] = m
		return m
	}
	prefs["credentials_enable_service"] = false
	prefs["credentials_enable_autosignin"] = false
	pr := sub("profile")
	pr["password_manager_enabled"] = false
	pr["password_manager_leak_detection"] = false
	af := sub("autofill")
	af["enabled"] = false
	af["profile_enabled"] = false
	af["credit_card_enabled"] = false
	hi := sub("history")
	hi["saving_disabled"] = true // kein Verlauf
	hi["deleting_enabled"] = true
	se := sub("search")
	se["suggest_enabled"] = false
	sess := sub("session")
	sess["restore_on_startup"] = 5 // immer leer starten, keine alten Tabs
	pm := sub("password_manager")
	pm["autofillable_credentials_account_storage_opted_in"] = false
	b, err := json.Marshal(prefs)
	if err != nil {
		return err
	}
	return os.WriteFile(p, b, 0o600)
}

// Package config loads server settings from environment variables.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"strings"
)

// Config holds every setting the server needs. Secrets come only from the environment.
type Config struct {
	Port        string
	DatabaseURL string
	SentryDSN   string
	// MinAppVersion is the oldest app build still allowed (forced update gate).
	MinAppVersion string
	// CriticalUpdate tells current apps to fetch and apply a waiting OTA update right away.
	CriticalUpdate bool
	// PublicBaseURL is this server's public https address, used to build share links.
	PublicBaseURL string
}

var semver = regexp.MustCompile(`^\d+\.\d+\.\d+$`)

// Load reads the configuration and fails fast, listing every problem at once.
func Load() (Config, error) {
	cfg := Config{
		Port:           getenv("PORT", "8080"),
		DatabaseURL:    os.Getenv("DATABASE_URL"),
		SentryDSN:      os.Getenv("SENTRY_DSN"),
		MinAppVersion:  getenv("MIN_APP_VERSION", "0.0.0"),
		CriticalUpdate: os.Getenv("CRITICAL_UPDATE") == "true",
		PublicBaseURL:  strings.TrimRight(os.Getenv("PUBLIC_BASE_URL"), "/"),
	}
	var problems []error
	if cfg.DatabaseURL == "" {
		problems = append(problems, errors.New("DATABASE_URL is required"))
	}
	if !semver.MatchString(cfg.MinAppVersion) {
		problems = append(problems, fmt.Errorf("MIN_APP_VERSION must look like 1.2.3"))
	}
	if u, err := url.Parse(cfg.PublicBaseURL); err != nil || u.Scheme != "https" || u.Host == "" {
		problems = append(problems, errors.New("PUBLIC_BASE_URL must be an https URL"))
	}
	return cfg, errors.Join(problems...)
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

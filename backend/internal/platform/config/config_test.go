package config

import (
	"strings"
	"testing"
)

func TestLoadListsEveryProblem(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("MIN_APP_VERSION", "one")
	t.Setenv("PUBLIC_BASE_URL", "http://insecure.example")

	_, err := Load()
	if err == nil {
		t.Fatal("want an error")
	}
	for _, want := range []string{"DATABASE_URL", "MIN_APP_VERSION", "PUBLIC_BASE_URL"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error does not mention %s: %v", want, err)
		}
	}
}

func TestLoadAcceptsAValidSetup(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://agla@db/agla")
	t.Setenv("MIN_APP_VERSION", "1.0.0")
	t.Setenv("PUBLIC_BASE_URL", "https://agla.example/")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.PublicBaseURL != "https://agla.example" {
		t.Errorf("trailing slash not trimmed: %q", cfg.PublicBaseURL)
	}
}

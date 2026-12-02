package trips

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/vaibhav/agla-server/internal/platform/httpx"
)

// Handler exposes the trips endpoints. It decodes, calls the Service and encodes; no rules here.
type Handler struct {
	svc *Service
}

// NewHandler returns the HTTP layer for svc. Routes are mounted by internal/app with limits.
func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// Required fields are pointers so a missing field is a 400, not a silent zero.
type createRequest struct {
	PackVersion string   `json:"packVersion"`
	Route       []string `json:"route"`
	AlarmAt     *int     `json:"alarmAt"`
	DisplayName string   `json:"displayName"`
}

type createResponse struct {
	TripID     string    `json:"tripId"`
	WriteToken string    `json:"writeToken"`
	ViewURL    string    `json:"viewUrl"`
	ExpiresAt  time.Time `json:"expiresAt"`
}

type statusRequest struct {
	Seq          *int       `json:"seq"`
	StationIndex *int       `json:"stationIndex"`
	State        State      `json:"state"`
	Confidence   *int       `json:"confidence"`
	At           *time.Time `json:"at"`
}

type statusBody struct {
	Seq          int       `json:"seq"`
	StationIndex int       `json:"stationIndex"`
	State        State     `json:"state"`
	Confidence   int       `json:"confidence"`
	At           time.Time `json:"at"`
}

type viewResponse struct {
	PackVersion    string      `json:"packVersion"`
	Route          []string    `json:"route"`
	ElapsedSeconds []int       `json:"elapsedSeconds"`
	AlarmAt        int         `json:"alarmAt"`
	DisplayName    *string     `json:"displayName"`
	Status         *statusBody `json:"status"`
	StartedAt      time.Time   `json:"startedAt"`
	ExpiresAt      time.Time   `json:"expiresAt"`
}

// Create handles POST /v1/trips.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req createRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	if req.PackVersion == "" || req.Route == nil || req.AlarmAt == nil {
		httpx.WriteError(w, r, httpx.BadRequest("packVersion, route and alarmAt are required."))
		return
	}
	created, err := h.svc.Create(r.Context(), CreateInput{
		PackVersion: req.PackVersion,
		Route:       req.Route,
		AlarmAt:     *req.AlarmAt,
		DisplayName: req.DisplayName,
	})
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, createResponse{
		TripID:     created.TripID,
		WriteToken: created.WriteToken,
		ViewURL:    created.ViewURL,
		ExpiresAt:  created.ExpiresAt,
	})
}

// UpdateStatus handles PUT /v1/trips/{tripId}/status.
func (h *Handler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		httpx.WriteError(w, r, httpx.ErrUnauthorized)
		return
	}
	var req statusRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	if req.Seq == nil || req.StationIndex == nil || req.State == "" || req.Confidence == nil || req.At == nil {
		httpx.WriteError(w, r, httpx.BadRequest("seq, stationIndex, state, confidence and at are required."))
		return
	}
	err := h.svc.UpdateStatus(r.Context(), chi.URLParam(r, "tripId"), token, StatusInput{
		Seq:          *req.Seq,
		StationIndex: *req.StationIndex,
		State:        req.State,
		Confidence:   *req.Confidence,
		At:           *req.At,
	})
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// End handles DELETE /v1/trips/{tripId}.
func (h *Handler) End(w http.ResponseWriter, r *http.Request) {
	token, ok := bearerToken(r)
	if !ok {
		httpx.WriteError(w, r, httpx.ErrUnauthorized)
		return
	}
	if err := h.svc.End(r.Context(), chi.URLParam(r, "tripId"), token); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// View handles GET /v1/view/{viewToken}. Polls with a matching If-None-Match get 304.
func (h *Handler) View(w http.ResponseWriter, r *http.Request) {
	v, err := h.svc.View(r.Context(), chi.URLParam(r, "viewToken"))
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	etag := viewETag(v)
	w.Header().Set("ETag", etag)
	w.Header().Set("X-Robots-Tag", "noindex")
	if r.Header.Get("If-None-Match") == etag {
		w.Header().Set("Cache-Control", "private, no-store")
		w.WriteHeader(http.StatusNotModified)
		return
	}
	resp := viewResponse{
		PackVersion:    v.PackVersion,
		Route:          v.Route,
		ElapsedSeconds: v.ElapsedSeconds,
		AlarmAt:        v.AlarmAt,
		DisplayName:    v.DisplayName,
		StartedAt:      v.StartedAt,
		ExpiresAt:      v.ExpiresAt,
	}
	if v.Status != nil {
		resp.Status = &statusBody{
			Seq:          v.Status.Seq,
			StationIndex: v.Status.StationIndex,
			State:        v.Status.State,
			Confidence:   v.Status.Confidence,
			At:           v.Status.At,
		}
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

// viewETag changes whenever a viewer would see something new: every accepted update bumps
// seq, and "arrived" (which also moves expiry) comes with a new seq.
func viewETag(v View) string {
	seq := 0
	if v.Status != nil {
		seq = v.Status.Seq
	}
	return `"s` + strconv.Itoa(seq) + `"`
}

// bearerToken reads "Authorization: Bearer <token>".
func bearerToken(r *http.Request) (string, bool) {
	const prefix = "Bearer "
	h := r.Header.Get("Authorization")
	if len(h) <= len(prefix) || !strings.EqualFold(h[:len(prefix)], prefix) {
		return "", false
	}
	return strings.TrimSpace(h[len(prefix):]), true
}

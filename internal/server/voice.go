package server

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
)

type ICEServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
}

type VoiceICEConfig struct {
	ICEServers         []ICEServer `json:"iceServers"`
	ICETransportPolicy string      `json:"iceTransportPolicy"`
}

type VoiceConfigEnv struct {
	StunURLs   string
	TurnURLs   string
	TurnSecret string
	RelayOnly  bool
}

var (
	stunURLPattern     = regexp.MustCompile(`^stuns?:[^\s]+$`)
	turnURLPattern     = regexp.MustCompile(`^turns?:[^\s]+$`)
	voiceAttemptRe     = regexp.MustCompile(`^[a-zA-Z0-9-]{8,64}$`)
	sdpAudioLineRe     = regexp.MustCompile(`(?m)^m=audio `)
	sdpForbiddenLineRe = regexp.MustCompile(`(?m)^m=(video|application) `)
)

func parseICEURLs(raw string, pattern *regexp.Regexp) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		s := strings.TrimSpace(p)
		if s == "" || len(s) > 512 || !pattern.MatchString(s) {
			continue
		}
		out = append(out, s)
		if len(out) >= 4 {
			break
		}
	}
	return out
}

func BuildICEConfig(userID int64, env VoiceConfigEnv, now time.Time) (*VoiceICEConfig, error) {
	stun := parseICEURLs(env.StunURLs, stunURLPattern)
	turn := parseICEURLs(env.TurnURLs, turnURLPattern)
	servers := make([]ICEServer, 0, 2)
	if len(stun) > 0 {
		servers = append(servers, ICEServer{URLs: stun})
	}
	hasTurn := false
	if len(turn) > 0 && len(env.TurnSecret) >= 16 {
		username := fmt.Sprintf("%d:%d", now.Unix()+86400, userID)
		mac := hmac.New(sha1.New, []byte(env.TurnSecret))
		_, _ = mac.Write([]byte(username))
		cred := base64.StdEncoding.EncodeToString(mac.Sum(nil))
		servers = append(servers, ICEServer{
			URLs:       turn,
			Username:   username,
			Credential: cred,
		})
		hasTurn = true
	}
	if env.RelayOnly && !hasTurn {
		return nil, errors.New("语音中继尚未配置，请联系管理员")
	}
	policy := "all"
	if env.RelayOnly {
		policy = "relay"
	}
	return &VoiceICEConfig{
		ICEServers:         servers,
		ICETransportPolicy: policy,
	}, nil
}

type VoiceParticipant struct {
	ID       string `json:"id"`
	UserID   int64  `json:"userId"`
	Username string `json:"username"`
	Nickname string `json:"nickname,omitempty"`
	Avatar   string `json:"avatar,omitempty"`
	Muted    bool   `json:"muted"`
}

type voiceEntry struct {
	id       string
	attempt  string
	code     string
	userID   int64
	username string
	nickname string
	avatar   string
	muted    bool
	client   *Client
}

type VoiceSignalPayload struct {
	Description *VoiceDescription `json:"description,omitempty"`
	Candidate   *VoiceCandidate   `json:"candidate,omitempty"`
}

type VoiceDescription struct {
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}

type VoiceCandidate struct {
	Candidate     string  `json:"candidate"`
	SDPMid        *string `json:"sdpMid"`
	SDPMLineIndex *int    `json:"sdpMLineIndex"`
}

func validateVoiceSignal(sig *VoiceSignalPayload) (*VoiceSignalPayload, error) {
	if sig == nil {
		return nil, errors.New("无效的语音信令")
	}
	if sig.Description != nil {
		d := sig.Description
		if (d.Type != "offer" && d.Type != "answer") ||
			len(d.SDP) > 6000 ||
			!strings.HasPrefix(d.SDP, "v=0") ||
			!sdpAudioLineRe.MatchString(d.SDP) ||
			sdpForbiddenLineRe.MatchString(d.SDP) {
			return nil, errors.New("无效的语音描述")
		}
		return &VoiceSignalPayload{
			Description: &VoiceDescription{Type: d.Type, SDP: d.SDP},
		}, nil
	}
	if sig.Candidate != nil {
		c := sig.Candidate
		if len(c.Candidate) > 2048 {
			return nil, errors.New("无效的语音候选地址")
		}
		if c.SDPMid != nil && len(*c.SDPMid) > 32 {
			return nil, errors.New("无效的语音候选地址")
		}
		if c.SDPMLineIndex != nil && (*c.SDPMLineIndex < 0 || *c.SDPMLineIndex > 1) {
			return nil, errors.New("无效的语音候选地址")
		}
		return &VoiceSignalPayload{
			Candidate: &VoiceCandidate{
				Candidate:     c.Candidate,
				SDPMid:        c.SDPMid,
				SDPMLineIndex: c.SDPMLineIndex,
			},
		}, nil
	}
	return nil, errors.New("无效的语音信令")
}

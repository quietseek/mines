package desktop

import (
	"encoding/base64"
	"testing"
)

func TestSanitizePNGFilename(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"", "mines-board.png"},
		{"   ", "mines-board.png"},
		{"room-AB12", "room-AB12.png"},
		{"room-AB12.PNG", "room-AB12.PNG"},
		{"../bad/path/a:b*c?.png", "a_b_c_.png"},
		{`C:\temp\board<1>.png`, "board_1_.png"},
	}
	for _, tc := range cases {
		if got := sanitizePNGFilename(tc.in); got != tc.want {
			t.Fatalf("sanitizePNGFilename(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestDecodePNGDataURL(t *testing.T) {
	raw := []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}
	b64 := base64.StdEncoding.EncodeToString(raw)

	got, err := decodePNGDataURL("data:image/png;base64," + b64)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if string(got) != string(raw) {
		t.Fatalf("decoded bytes mismatch")
	}

	gotPlain, err := decodePNGDataURL(b64)
	if err != nil || string(gotPlain) != string(raw) {
		t.Fatalf("plain base64 decode failed: %v", err)
	}

	if _, err := decodePNGDataURL(""); err == nil {
		t.Fatalf("expected error on empty input")
	}
	if _, err := decodePNGDataURL("not-valid-base64!!!"); err == nil {
		t.Fatalf("expected error on invalid base64")
	}
}

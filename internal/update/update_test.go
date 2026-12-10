package update

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCompareVersions(t *testing.T) {
	cases := []struct {
		a, b string
		sign int
	}{
		{"2.0.1", "2.0.0", 1},
		{"2.0.0", "2.0.0", 0},
		{"2.0", "2.0.1", -1},
		{"2.10.0", "2.9.0", 1},
		{"2.1.0-beta", "2.1.0", 0},
	}
	for _, c := range cases {
		got := CompareVersions(c.a, c.b)
		if (got > 0) != (c.sign > 0) || (got < 0) != (c.sign < 0) {
			t.Errorf("%s vs %s = %d", c.a, c.b, got)
		}
	}
}

func TestPickAsset(t *testing.T) {
	assets := []Asset{
		{Name: "Mines-2.0.1-mac-universal.dmg"},
		{Name: "Mines-2.0.1-win-x64-setup.exe"},
		{Name: "Mines-2.0.1-win-x64-portable.exe"},
		{Name: "Mines-2.0.1-linux-amd64.deb"},
	}
	for kind, want := range map[Kind]string{KindMac: "dmg", KindWindows: "setup.exe", KindDeb: "deb"} {
		if a := PickAsset(assets, kind); a == nil || !strings.HasSuffix(a.Name, want) {
			t.Errorf("%s: %v", kind, a)
		}
	}
	if PickAsset(assets, "") != nil || PickAsset(assets[:1], KindDeb) != nil {
		t.Error("expected no asset")
	}
}

func TestLatestAndDownload(t *testing.T) {
	body := strings.Repeat("x", 1<<20)
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/latest":
			_, _ = w.Write([]byte(`{
				"tag_name":"v9.0.0",
				"html_url":"https://github.com/quietseek/mines/releases/tag/v9.0.0",
				"draft":false,
				"prerelease":false,
				"assets":[
					{"name":"Mines-9.0.0-win-x64-portable.exe","browser_download_url":"https://github.com/quietseek/mines/releases/download/v9.0.0/Mines-9.0.0-win-x64-portable.exe","size":1048576},
					{"name":"Mines-9.0.0-linux-amd64.deb","browser_download_url":"https://github.com/quietseek/mines/releases/download/v9.0.0/Mines-9.0.0-linux-amd64.deb","size":1048576}
				]
			}`))
		case "/pkg":
			_, _ = w.Write([]byte(body))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	cachePath := filepath.Join(t.TempDir(), "update-cache.json")
	checker := NewChecker(cachePath)
	checker.url = srv.URL + "/latest"
	c := checker.Check("2.0.1", KindDeb, false)
	if !c.OK || !c.HasUpdate || !c.Installable || c.Asset == nil {
		t.Fatalf("check = %+v", c)
	}
	if checker.Check("2.0.1", KindMac, false).Installable {
		t.Fatal("mac asset should be missing")
	}
	if _, err := os.Stat(cachePath); err != nil {
		t.Fatalf("expected cache file: %v", err)
	}

	// Reload from disk cache even without network
	checker2 := NewChecker(cachePath)
	checker2.url = srv.URL + "/missing"
	c2 := checker2.Check("2.0.1", KindDeb, false)
	if !c2.OK || !c2.HasUpdate || !c2.Installable {
		t.Fatalf("cached check = %+v", c2)
	}

	dest := filepath.Join(t.TempDir(), "pkg")
	var last int64
	if err := Download(srv.URL+"/pkg", dest, func(r, _ int64) { last = r }); err != nil {
		t.Fatal(err)
	}
	if st, _ := os.Stat(dest); st.Size() != int64(len(body)) || last != int64(len(body)) {
		t.Fatalf("size=%d last=%d", st.Size(), last)
	}
	if err := Download(srv.URL+"/missing", dest, nil); err == nil {
		t.Fatal("expected error")
	}
}

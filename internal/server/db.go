package server

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

type User struct {
	ID         int64  `json:"id"`
	Username   string `json:"username"`
	Nickname   string `json:"nickname"`
	Avatar     string `json:"avatar"`
	Bio        string `json:"bio"`
	Role       string `json:"role"`
	InviteCode string `json:"inviteCode,omitempty"`
	FlagColor  string `json:"flagColor,omitempty"`
	CreatedAt  int64  `json:"createdAt,omitempty"`
}

func (u User) DisplayName() string {
	if s := strings.TrimSpace(u.Nickname); s != "" {
		return s
	}
	return u.Username
}

type FullUser struct {
	ID         int64
	Username   string
	Nickname   string
	Avatar     string
	Bio        string
	Salt       string
	Password   string
	Role       string
	Disabled   bool
	CreatedAt  int64
	InviteCode string
	FlagColor  string
}

type ProfileUpdate struct {
	Username  *string
	Nickname  *string
	Avatar    *string
	Bio       *string
	FlagColor *string
}

type Settings struct {
	SiteName     string `json:"siteName"`
	Announcement string `json:"announcement"`
	Maintenance  bool   `json:"maintenance"`
	MaxRooms     int    `json:"maxRooms"`
	DefaultLevel string `json:"defaultLevel"`
}

type PublicSettings struct {
	SiteName     string `json:"siteName"`
	Announcement string `json:"announcement"`
	Maintenance  bool   `json:"maintenance"`
	DefaultLevel string `json:"defaultLevel"`
}

type AuditRow struct {
	ID     int64  `json:"id"`
	Actor  string `json:"actor"`
	Action string `json:"action"`
	Target string `json:"target"`
	At     int64  `json:"at"`
}

type LeaderboardEntry struct {
	ID         int64  `json:"id"`
	Username   string `json:"username"`
	Nickname   string `json:"nickname"`
	Avatar     string `json:"avatar"`
	Bio        string `json:"bio,omitempty"`
	Games      int    `json:"games"`
	Wins       int    `json:"wins"`
	Revealed   int    `json:"revealed"`
	BestTimeMs *int64 `json:"bestTimeMs"`
	Rank       int    `json:"rank"`
	WinRate    int    `json:"winRate"`
}

type LeaderboardResponse struct {
	Level   string             `json:"level"`
	Players []LeaderboardEntry `json:"players"`
	Me      *LeaderboardEntry  `json:"me"`
}

type APIError struct {
	Status  int
	Message string
}

func (e *APIError) Error() string { return e.Message }

var inviteCodePattern = regexp.MustCompile(`^[A-Z2-9]{12}$`)

type Store struct {
	db *sql.DB
}

func OpenStore(dbPath, adminPassword string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &Store{db: db}
	if err := s.migrate(adminPassword); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) migrate(adminPassword string) error {
	pragmas := `
		PRAGMA journal_mode=WAL;
		PRAGMA foreign_keys=ON;
		PRAGMA busy_timeout=5000;
		CREATE TABLE IF NOT EXISTS users (
			id INTEGER PRIMARY KEY,
			username TEXT UNIQUE NOT NULL,
			salt TEXT NOT NULL,
			password TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS sessions (
			token TEXT PRIMARY KEY,
			user_id INTEGER NOT NULL,
			expires INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS settings (
			id INTEGER PRIMARY KEY CHECK (id = 1),
			value TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS audit (
			id INTEGER PRIMARY KEY,
			actor TEXT NOT NULL,
			action TEXT NOT NULL,
			target TEXT NOT NULL,
			at INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS player_stats (
			user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			level TEXT NOT NULL,
			games INTEGER NOT NULL DEFAULT 0,
			wins INTEGER NOT NULL DEFAULT 0,
			revealed INTEGER NOT NULL DEFAULT 0,
			best_time_ms INTEGER,
			PRIMARY KEY (user_id, level)
		);
		CREATE TABLE IF NOT EXISTS settled_rounds (
			id TEXT PRIMARY KEY,
			ended_at INTEGER NOT NULL
		);
	`
	if _, err := s.db.Exec(pragmas); err != nil {
		return err
	}

	cols, err := s.userColumns()
	if err != nil {
		return err
	}
	alterations := [][2]string{
		{"role", "TEXT NOT NULL DEFAULT 'player'"},
		{"disabled", "INTEGER NOT NULL DEFAULT 0"},
		{"created_at", "INTEGER NOT NULL DEFAULT 0"},
		{"invite_code", "TEXT"},
		{"invited_by", "INTEGER REFERENCES users(id) ON DELETE SET NULL"},
		{"flag_color", "TEXT NOT NULL DEFAULT ''"},
		{"nickname", "TEXT NOT NULL DEFAULT ''"},
		{"avatar", "TEXT NOT NULL DEFAULT ''"},
		{"bio", "TEXT NOT NULL DEFAULT ''"},
	}
	for _, alt := range alterations {
		if !cols[alt[0]] {
			if _, err := s.db.Exec(fmt.Sprintf("ALTER TABLE users ADD COLUMN %s %s", alt[0], alt[1])); err != nil {
				return err
			}
		}
	}
	if _, err := s.db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS users_invite_code ON users(invite_code)"); err != nil {
		return err
	}

	defaultSettings, _ := json.Marshal(Settings{
		SiteName:     "扫雷联机",
		Announcement: "",
		Maintenance:  false,
		MaxRooms:     100,
		DefaultLevel: "classic",
	})
	if _, err := s.db.Exec("INSERT OR IGNORE INTO settings (id, value) VALUES (1, ?)", string(defaultSettings)); err != nil {
		return err
	}

	// Ensure admin account exists.
	var adminID int64
	err = s.db.QueryRow("SELECT id FROM users WHERE username = 'admin' AND role = 'admin'").Scan(&adminID)
	if errors.Is(err, sql.ErrNoRows) {
		if !ValidPassword(adminPassword) {
			return errors.New("首次启动请配置 ADMIN_PASSWORD（8–128 位），用于初始化 admin 管理员。")
		}
		salt, passHash, err := PasswordRecord(adminPassword)
		if err != nil {
			return err
		}
		_, err = s.db.Exec(`
			INSERT INTO users (username, salt, password, role, created_at, avatar)
			VALUES ('admin', ?, ?, 'admin', ?, ?)
			ON CONFLICT(username) DO UPDATE SET
				salt = excluded.salt,
				password = excluded.password,
				role = 'admin',
				disabled = 0
		`, salt, passHash, time.Now().UnixMilli(), DefaultAvatarForSeed("admin"))
		if err != nil {
			return err
		}
		_, _ = s.db.Exec("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = 'admin')")
	} else if err != nil {
		return err
	}

	// Ensure all existing users have invite codes.
	rows, err := s.db.Query("SELECT id FROM users WHERE invite_code IS NULL OR invite_code = ''")
	if err != nil {
		return err
	}
	var missing []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err == nil {
			missing = append(missing, id)
		}
	}
	_ = rows.Close()
	for _, id := range missing {
		if _, err := s.EnsureInviteCode(id); err != nil {
			return err
		}
	}

	// Ensure all existing users have a default avatar.
	avRows, err := s.db.Query("SELECT id, username FROM users WHERE avatar IS NULL OR avatar = ''")
	if err != nil {
		return err
	}
	type userSeed struct {
		id       int64
		username string
	}
	var missingAvatars []userSeed
	for avRows.Next() {
		var item userSeed
		if err := avRows.Scan(&item.id, &item.username); err == nil {
			missingAvatars = append(missingAvatars, item)
		}
	}
	_ = avRows.Close()
	for _, item := range missingAvatars {
		if _, err := s.db.Exec("UPDATE users SET avatar = ? WHERE id = ?", DefaultAvatarForSeed(item.username), item.id); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) userColumns() (map[string]bool, error) {
	rows, err := s.db.Query("PRAGMA table_info(users)")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cols := map[string]bool{}
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull int
		var dflt sql.NullString
		var pk int
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return nil, err
		}
		cols[name] = true
	}
	return cols, nil
}

func (s *Store) newInviteCode() (string, error) {
	for {
		code, err := RandomCode(12)
		if err != nil {
			return "", err
		}
		var exists int64
		err = s.db.QueryRow("SELECT id FROM users WHERE invite_code = ?", code).Scan(&exists)
		if errors.Is(err, sql.ErrNoRows) {
			return code, nil
		}
		if err != nil {
			return "", err
		}
	}
}

func (s *Store) EnsureInviteCode(userID int64) (string, error) {
	var code sql.NullString
	err := s.db.QueryRow("SELECT invite_code FROM users WHERE id = ?", userID).Scan(&code)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if code.Valid && code.String != "" {
		return code.String, nil
	}
	generated, err := s.newInviteCode()
	if err != nil {
		return "", err
	}
	if _, err := s.db.Exec("UPDATE users SET invite_code = ? WHERE id = ?", generated, userID); err != nil {
		return "", err
	}
	return generated, nil
}

func (s *Store) GetSettings() Settings {
	var raw string
	_ = s.db.QueryRow("SELECT value FROM settings WHERE id = 1").Scan(&raw)
	cfg := Settings{SiteName: "扫雷联机", MaxRooms: 100, DefaultLevel: "classic"}
	_ = json.Unmarshal([]byte(raw), &cfg)
	return cfg
}

func (s *Store) PublicSettings() PublicSettings {
	cfg := s.GetSettings()
	return PublicSettings{
		SiteName:     cfg.SiteName,
		Announcement: cfg.Announcement,
		Maintenance:  cfg.Maintenance,
		DefaultLevel: cfg.DefaultLevel,
	}
}

func (s *Store) SaveSettings(cfg Settings) error {
	raw, err := json.Marshal(cfg)
	if err != nil {
		return err
	}
	_, err = s.db.Exec("UPDATE settings SET value = ? WHERE id = 1", string(raw))
	return err
}

func (s *Store) CreateSession(userID int64) (string, error) {
	token, err := RandomHex(32)
	if err != nil {
		return "", err
	}
	expires := time.Now().Add(7 * 24 * time.Hour).UnixMilli()
	_, err = s.db.Exec("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)", HashToken(token), userID, expires)
	return token, err
}

func (s *Store) DeleteSession(token string) {
	if token == "" {
		return
	}
	_, _ = s.db.Exec("DELETE FROM sessions WHERE token = ?", HashToken(token))
}

func (s *Store) DeleteUserSessions(userID int64) {
	_, _ = s.db.Exec("DELETE FROM sessions WHERE user_id = ?", userID)
}

func (s *Store) CleanupSessions() {
	_, _ = s.db.Exec("DELETE FROM sessions WHERE expires < ?", time.Now().UnixMilli())
}

func (s *Store) UserByToken(token string) *User {
	if token == "" {
		return nil
	}
	var u User
	err := s.db.QueryRow(`
		SELECT users.id, users.username, COALESCE(users.nickname, ''), COALESCE(users.avatar, ''), COALESCE(users.bio, ''), users.role, COALESCE(users.flag_color, ''), COALESCE(users.created_at, 0)
		FROM sessions
		JOIN users ON users.id = sessions.user_id
		WHERE sessions.token = ? AND sessions.expires > ? AND users.disabled = 0
	`, HashToken(token), time.Now().UnixMilli()).Scan(&u.ID, &u.Username, &u.Nickname, &u.Avatar, &u.Bio, &u.Role, &u.FlagColor, &u.CreatedAt)
	if err != nil {
		return nil
	}
	u.Avatar = NormalizeAvatar(u.Avatar, u.Username)
	return &u
}

func (s *Store) SetUserFlagColor(userID int64, color string) error {
	if !ValidFlagColor(color) {
		return errors.New("无效的旗子颜色")
	}
	_, err := s.db.Exec("UPDATE users SET flag_color = ? WHERE id = ?", color, userID)
	return err
}

func (s *Store) OwnProfile(u *User) *User {
	if u == nil {
		return nil
	}
	code, _ := s.EnsureInviteCode(u.ID)
	copyUser := *u
	copyUser.Avatar = NormalizeAvatar(copyUser.Avatar, copyUser.Username)
	copyUser.InviteCode = code
	return &copyUser
}

func (s *Store) FindUserByUsername(username string) (*FullUser, error) {
	var u FullUser
	var disabled int
	var invite sql.NullString
	err := s.db.QueryRow(`
		SELECT id, username, COALESCE(nickname, ''), COALESCE(avatar, ''), COALESCE(bio, ''), salt, password, role, disabled, created_at, invite_code, COALESCE(flag_color, '')
		FROM users WHERE username = ?
	`, username).Scan(&u.ID, &u.Username, &u.Nickname, &u.Avatar, &u.Bio, &u.Salt, &u.Password, &u.Role, &disabled, &u.CreatedAt, &invite, &u.FlagColor)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	u.Disabled = disabled != 0
	u.InviteCode = invite.String
	u.Avatar = NormalizeAvatar(u.Avatar, u.Username)
	return &u, nil
}

func (s *Store) FindUserByID(id int64) (*FullUser, error) {
	var u FullUser
	var disabled int
	var invite sql.NullString
	err := s.db.QueryRow(`
		SELECT id, username, COALESCE(nickname, ''), COALESCE(avatar, ''), COALESCE(bio, ''), salt, password, role, disabled, created_at, invite_code, COALESCE(flag_color, '')
		FROM users WHERE id = ?
	`, id).Scan(&u.ID, &u.Username, &u.Nickname, &u.Avatar, &u.Bio, &u.Salt, &u.Password, &u.Role, &disabled, &u.CreatedAt, &invite, &u.FlagColor)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	u.Disabled = disabled != 0
	u.InviteCode = invite.String
	u.Avatar = NormalizeAvatar(u.Avatar, u.Username)
	return &u, nil
}

func (s *Store) RegisterInvitedUser(username, nickname, avatar, password, rawInviteCode string) (*User, error) {
	inviteCode := strings.ToUpper(strings.TrimSpace(rawInviteCode))
	if !inviteCodePattern.MatchString(inviteCode) {
		return nil, &APIError{Status: 403, Message: "注册需要有效邀请码"}
	}
	var inviterID int64
	if err := s.db.QueryRow("SELECT id FROM users WHERE invite_code = ? AND disabled = 0", inviteCode).Scan(&inviterID); err != nil {
		return nil, &APIError{Status: 403, Message: "邀请码无效或已停用"}
	}
	username = strings.TrimSpace(username)
	if !ValidName(username) || strings.EqualFold(username, "admin") || !ValidPassword(password) {
		return nil, &APIError{Status: 400, Message: "用户名 2–16 字（不可为 admin），密码 8–128 位"}
	}
	cleanNick, ok := SanitizeNickname(nickname)
	if !ok {
		return nil, &APIError{Status: 400, Message: "昵称最多 20 字，且不能包含控制字符"}
	}
	cleanAvatar := strings.TrimSpace(avatar)
	if cleanAvatar == "" {
		cleanAvatar = DefaultAvatarForSeed(username)
	} else if !ValidAvatar(cleanAvatar) {
		return nil, &APIError{Status: 400, Message: "无效的头像格式"}
	}
	var existing int64
	if err := s.db.QueryRow("SELECT id FROM users WHERE username = ?", username).Scan(&existing); err == nil {
		return nil, &APIError{Status: 409, Message: "用户名已被使用"}
	}
	salt, passHash, err := PasswordRecord(password)
	if err != nil {
		return nil, err
	}
	// Re-verify inviter after scrypt derivation.
	var recheck int64
	if err := s.db.QueryRow("SELECT id FROM users WHERE id = ? AND invite_code = ? AND disabled = 0", inviterID, inviteCode).Scan(&recheck); err != nil {
		return nil, &APIError{Status: 403, Message: "邀请码已失效"}
	}
	ownCode, err := s.newInviteCode()
	if err != nil {
		return nil, err
	}
	nowMs := time.Now().UnixMilli()
	res, err := s.db.Exec(`
		INSERT INTO users (username, nickname, avatar, bio, salt, password, role, created_at, invite_code, invited_by)
		VALUES (?, ?, ?, '', ?, ?, 'player', ?, ?, ?)
	`, username, cleanNick, cleanAvatar, salt, passHash, nowMs, ownCode, inviterID)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, &APIError{Status: 409, Message: "用户名已被使用"}
		}
		return nil, err
	}
	id, _ := res.LastInsertId()
	return &User{
		ID:         id,
		Username:   username,
		Nickname:   cleanNick,
		Avatar:     cleanAvatar,
		Bio:        "",
		Role:       "player",
		InviteCode: ownCode,
		CreatedAt:  nowMs,
	}, nil
}

func (s *Store) CreatePlayerByAdmin(username, nickname, password string) (int64, error) {
	username = strings.TrimSpace(username)
	if !ValidName(username) || strings.EqualFold(username, "admin") || !ValidPassword(password) {
		return 0, &APIError{Status: 400, Message: "用户名 2–16 字（不可为 admin），密码 8–128 位"}
	}
	cleanNick, ok := SanitizeNickname(nickname)
	if !ok {
		return 0, &APIError{Status: 400, Message: "昵称最多 20 字，且不能包含控制字符"}
	}
	salt, passHash, err := PasswordRecord(password)
	if err != nil {
		return 0, err
	}
	ownCode, err := s.newInviteCode()
	if err != nil {
		return 0, err
	}
	avatar := DefaultAvatarForSeed(username)
	res, err := s.db.Exec(`
		INSERT INTO users (username, nickname, avatar, bio, salt, password, role, created_at, invite_code)
		VALUES (?, ?, ?, '', ?, ?, 'player', ?, ?)
	`, username, cleanNick, avatar, salt, passHash, time.Now().UnixMilli(), ownCode)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return 0, &APIError{Status: 409, Message: "用户名已被使用"}
		}
		return 0, err
	}
	id, _ := res.LastInsertId()
	return id, nil
}

func (s *Store) UpdateUserProfile(userID int64, patch ProfileUpdate) (*User, error) {
	current, err := s.FindUserByID(userID)
	if err != nil {
		return nil, err
	}
	if current == nil || current.Disabled {
		return nil, &APIError{Status: 401, Message: "账号不存在或已禁用"}
	}

	nextUsername := current.Username
	if patch.Username != nil {
		candidate := strings.TrimSpace(*patch.Username)
		if candidate != current.Username {
			if current.Role == "admin" || strings.EqualFold(current.Username, "admin") {
				return nil, &APIError{Status: 400, Message: "管理员登录账号不可修改"}
			}
			if !ValidName(candidate) || strings.EqualFold(candidate, "admin") {
				return nil, &APIError{Status: 400, Message: "用户名需为 2–16 字（字母、数字、汉字、_ 或 -，不可为 admin）"}
			}
			var existing int64
			if err := s.db.QueryRow("SELECT id FROM users WHERE username = ? AND id != ?", candidate, userID).Scan(&existing); err == nil {
				return nil, &APIError{Status: 409, Message: "用户名已被使用"}
			}
			nextUsername = candidate
		}
	}

	nextNickname := current.Nickname
	if patch.Nickname != nil {
		cleanNick, ok := SanitizeNickname(*patch.Nickname)
		if !ok {
			return nil, &APIError{Status: 400, Message: "昵称最多 20 字，且不能包含控制字符"}
		}
		nextNickname = cleanNick
	}

	nextAvatar := NormalizeAvatar(current.Avatar, nextUsername)
	if patch.Avatar != nil {
		candidate := strings.TrimSpace(*patch.Avatar)
		if candidate == "" {
			nextAvatar = DefaultAvatarForSeed(nextUsername)
		} else if !ValidAvatar(candidate) {
			return nil, &APIError{Status: 400, Message: "头像格式不支持或图片过大（支持 PNG/JPEG/WebP，不超过 100KB）"}
		} else {
			nextAvatar = candidate
		}
	}

	nextBio := current.Bio
	if patch.Bio != nil {
		cleanBio, ok := SanitizeBio(*patch.Bio)
		if !ok {
			return nil, &APIError{Status: 400, Message: "个性签名最多 80 字，且不能包含非法字符"}
		}
		nextBio = cleanBio
	}

	nextFlagColor := current.FlagColor
	if patch.FlagColor != nil {
		candidate := strings.TrimSpace(*patch.FlagColor)
		if candidate != "" && !ValidFlagColor(candidate) {
			return nil, &APIError{Status: 400, Message: "无效的旗子颜色"}
		}
		nextFlagColor = candidate
	}

	_, err = s.db.Exec(`
		UPDATE users
		SET username = ?, nickname = ?, avatar = ?, bio = ?, flag_color = ?
		WHERE id = ?
	`, nextUsername, nextNickname, nextAvatar, nextBio, nextFlagColor, userID)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, &APIError{Status: 409, Message: "用户名已被使用"}
		}
		return nil, err
	}

	updated := &User{
		ID:        current.ID,
		Username:  nextUsername,
		Nickname:  nextNickname,
		Avatar:    nextAvatar,
		Bio:       nextBio,
		Role:      current.Role,
		FlagColor: nextFlagColor,
		CreatedAt: current.CreatedAt,
	}
	return s.OwnProfile(updated), nil
}

func (s *Store) SetUserDisabled(userID int64, disabled bool) error {
	val := 0
	if disabled {
		val = 1
	}
	_, err := s.db.Exec("UPDATE users SET disabled = ? WHERE id = ?", val, userID)
	return err
}

func (s *Store) ResetPlayerPassword(userID int64, password string) (bool, error) {
	salt, passHash, err := PasswordRecord(password)
	if err != nil {
		return false, err
	}
	res, err := s.db.Exec("UPDATE users SET salt = ?, password = ? WHERE id = ? AND role = 'player'", salt, passHash, userID)
	if err != nil {
		return false, err
	}
	aff, _ := res.RowsAffected()
	return aff > 0, nil
}

func (s *Store) UpdateUserPassword(userID int64, oldPasswordHash, newPassword string) (bool, error) {
	salt, passHash, err := PasswordRecord(newPassword)
	if err != nil {
		return false, err
	}
	res, err := s.db.Exec("UPDATE users SET salt = ?, password = ? WHERE id = ? AND password = ?", salt, passHash, userID, oldPasswordHash)
	if err != nil {
		return false, err
	}
	aff, _ := res.RowsAffected()
	return aff > 0, nil
}

func (s *Store) UpdateAdminPassword(userID int64, oldPasswordHash, newPassword string) (bool, error) {
	return s.UpdateUserPassword(userID, oldPasswordHash, newPassword)
}

func (s *Store) DeleteUser(userID int64) error {
	_, err := s.db.Exec("DELETE FROM users WHERE id = ?", userID)
	return err
}

func (s *Store) AddAudit(actor, action, target string) {
	_, _ = s.db.Exec("INSERT INTO audit (actor, action, target, at) VALUES (?, ?, ?, ?)", actor, action, target, time.Now().UnixMilli())
	_, _ = s.db.Exec("DELETE FROM audit WHERE id NOT IN (SELECT id FROM audit ORDER BY id DESC LIMIT 500)")
}

func (s *Store) ListAudit(limit int) []AuditRow {
	rows, err := s.db.Query("SELECT id, actor, action, target, at FROM audit ORDER BY id DESC LIMIT ?", limit)
	if err != nil {
		return []AuditRow{}
	}
	defer rows.Close()
	out := make([]AuditRow, 0, limit)
	for rows.Next() {
		var r AuditRow
		if err := rows.Scan(&r.ID, &r.Actor, &r.Action, &r.Target, &r.At); err == nil {
			out = append(out, r)
		}
	}
	return out
}

func (s *Store) CountUsers() int {
	var n int
	_ = s.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&n)
	return n
}

type AdminUserRow struct {
	ID        int64   `json:"id"`
	Username  string  `json:"username"`
	Nickname  string  `json:"nickname"`
	Avatar    string  `json:"avatar"`
	Bio       string  `json:"bio,omitempty"`
	Role      string  `json:"role"`
	Disabled  int     `json:"disabled"`
	CreatedAt int64   `json:"created_at"`
	Online    bool    `json:"online"`
	Room      *string `json:"room"`
}

func (s *Store) ListUsers(online map[int64]bool, membership map[int64]string) []AdminUserRow {
	rows, err := s.db.Query("SELECT id, username, COALESCE(nickname, ''), COALESCE(avatar, ''), COALESCE(bio, ''), role, disabled, created_at FROM users ORDER BY role, id DESC")
	if err != nil {
		return []AdminUserRow{}
	}
	defer rows.Close()
	out := make([]AdminUserRow, 0)
	for rows.Next() {
		var r AdminUserRow
		if err := rows.Scan(&r.ID, &r.Username, &r.Nickname, &r.Avatar, &r.Bio, &r.Role, &r.Disabled, &r.CreatedAt); err == nil {
			r.Avatar = NormalizeAvatar(r.Avatar, r.Username)
			r.Online = online[r.ID]
			if code, ok := membership[r.ID]; ok && code != "" {
				c := code
				r.Room = &c
			}
			out = append(out, r)
		}
	}
	return out
}

func (s *Store) RecordRound(roomID string, game *Game, memberScores map[int64]int, contributors map[int64]bool) bool {
	if _, ok := Levels[game.Level]; !ok {
		return false
	}
	if (game.Status != "won" && game.Status != "lost") || game.StartedAt == nil || game.EndedAt == nil {
		return false
	}
	key := fmt.Sprintf("%s:%d", roomID, game.Round)
	won := 0
	if game.Status == "won" {
		won = 1
	}
	elapsed := *game.EndedAt - *game.StartedAt
	if elapsed < 0 {
		elapsed = 0
	}

	tx, err := s.db.Begin()
	if err != nil {
		return false
	}
	defer tx.Rollback()

	res, err := tx.Exec("INSERT OR IGNORE INTO settled_rounds (id, ended_at) VALUES (?, ?)", key, *game.EndedAt)
	if err != nil {
		return false
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		_ = tx.Commit()
		return false
	}

	for uid, score := range memberScores {
		if !contributors[uid] {
			continue
		}
		var activeID int64
		if err := tx.QueryRow("SELECT id FROM users WHERE id = ? AND disabled = 0", uid).Scan(&activeID); err != nil {
			continue
		}
		var best any
		if won == 1 {
			best = elapsed
		}
		_, err := tx.Exec(`
			INSERT INTO player_stats (user_id, level, games, wins, revealed, best_time_ms)
			VALUES (?, ?, 1, ?, ?, ?)
			ON CONFLICT(user_id, level) DO UPDATE SET
				games = games + 1,
				wins = wins + excluded.wins,
				revealed = revealed + excluded.revealed,
				best_time_ms = CASE
					WHEN excluded.best_time_ms IS NULL THEN best_time_ms
					WHEN best_time_ms IS NULL THEN excluded.best_time_ms
					ELSE MIN(best_time_ms, excluded.best_time_ms)
				END
		`, uid, game.Level, won, score, best)
		if err != nil {
			return false
		}
	}
	return tx.Commit() == nil
}

func (s *Store) ReadLeaderboard(level string, userID int64) (*LeaderboardResponse, error) {
	if level == "" {
		level = "all"
	}
	if level != "all" {
		if _, ok := Levels[level]; !ok {
			return nil, errors.New("无效的排行榜难度")
		}
	}
	rows, err := s.db.Query(`
		SELECT u.id, u.username, COALESCE(u.nickname, ''), COALESCE(u.avatar, ''), COALESCE(u.bio, ''), SUM(s.games) AS games, SUM(s.wins) AS wins, SUM(s.revealed) AS revealed,
			CASE WHEN ? = 'all' THEN NULL ELSE MIN(s.best_time_ms) END AS bestTimeMs
		FROM player_stats s
		JOIN users u ON u.id = s.user_id
		WHERE u.disabled = 0 AND (? = 'all' OR s.level = ?)
		GROUP BY u.id
		ORDER BY wins DESC, revealed DESC, u.id ASC
	`, level, level, level)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	all := make([]LeaderboardEntry, 0)
	var me *LeaderboardEntry
	rank := 0
	for rows.Next() {
		var e LeaderboardEntry
		var best sql.NullInt64
		if err := rows.Scan(&e.ID, &e.Username, &e.Nickname, &e.Avatar, &e.Bio, &e.Games, &e.Wins, &e.Revealed, &best); err != nil {
			continue
		}
		e.Avatar = NormalizeAvatar(e.Avatar, e.Username)
		rank++
		e.Rank = rank
		if e.Games > 0 {
			e.WinRate = int(math.Round(float64(e.Wins) / float64(e.Games) * 100))
		}
		if best.Valid {
			v := best.Int64
			e.BestTimeMs = &v
		}
		all = append(all, e)
		if e.ID == userID {
			cp := e
			me = &cp
		}
	}
	top := all
	if len(top) > 50 {
		top = top[:50]
	}
	return &LeaderboardResponse{Level: level, Players: top, Me: me}, nil
}

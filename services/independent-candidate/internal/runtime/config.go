package runtime

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
)

const (
	CandidateID = "wheelrouter-independent"
	Track       = "R"
)

var reservedPorts = map[int]struct{}{3000: {}, 8088: {}, 8091: {}}

type Config struct {
	CandidateID string
	Track       string
	ListenAddr  string
	Origin      string
}

// LoadConfig deliberately reads only the independent candidate namespace.
// The scaffold has no database, session, queue, payment, ledger or provider
// client and must not be given an ambient application configuration fallback.
func LoadConfig() (Config, error) {
	return ParseConfig(os.Getenv)
}

func ParseConfig(getenv func(string) string) (Config, error) {
	id := strings.TrimSpace(getenv("INDEPENDENT_CANDIDATE_ID"))
	track := strings.TrimSpace(getenv("INDEPENDENT_CANDIDATE_TRACK"))
	portText := strings.TrimSpace(getenv("INDEPENDENT_CANDIDATE_PORT"))
	originText := strings.TrimSpace(getenv("INDEPENDENT_CANDIDATE_ORIGIN"))
	if id != CandidateID || track != Track || portText == "" || originText == "" {
		return Config{}, errors.New("independent candidate identity, track, port and origin are required")
	}

	port, err := strconv.Atoi(portText)
	if err != nil || port < 1 || port > 65535 {
		return Config{}, errors.New("independent candidate port is invalid")
	}
	if _, reserved := reservedPorts[port]; reserved {
		return Config{}, errors.New("independent candidate port conflicts with an existing track")
	}

	origin, err := url.Parse(originText)
	if err != nil || (origin.Scheme != "http" && origin.Scheme != "https") || origin.Host == "" || origin.User != nil || origin.Path != "" || origin.RawQuery != "" || origin.Fragment != "" {
		return Config{}, errors.New("independent candidate origin is invalid")
	}
	originPort := origin.Port()
	if originPort == "" {
		if origin.Scheme == "https" {
			originPort = "443"
		} else {
			originPort = "80"
		}
	}
	if originPort != portText {
		return Config{}, errors.New("independent candidate origin and port do not match")
	}

	host := origin.Hostname()
	ip := net.ParseIP(host)
	if !strings.EqualFold(host, "localhost") && (ip == nil || !ip.IsLoopback()) {
		return Config{}, errors.New("independent candidate scaffold only accepts a local bind host")
	}
	return Config{
		CandidateID: CandidateID,
		Track:       Track,
		ListenAddr:  net.JoinHostPort(host, fmt.Sprint(port)),
		Origin:      origin.String(),
	}, nil
}

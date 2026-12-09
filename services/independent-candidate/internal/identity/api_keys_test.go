package identity

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

var testNow = time.Date(2026, 9, 22, 12, 0, 0, 0, time.UTC)

func testSubject(t *testing.T, fill byte) SubjectID {
	t.Helper()
	id, err := newSubjectID(bytes.NewReader(bytes.Repeat([]byte{fill}, idEntropyBytes)))
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func testKey(t *testing.T, policy AccessPolicy) CreatedAPIKey {
	t.Helper()
	entropy := append(bytes.Repeat([]byte{0x21}, idEntropyBytes), bytes.Repeat([]byte{0x42}, keyEntropyBytes)...)
	created, err := createAPIKey(testSubject(t, 0x11), policy, testNow, bytes.NewReader(entropy))
	if err != nil {
		t.Fatal(err)
	}
	return created
}

func scope(t *testing.T, value string) Scope {
	t.Helper()
	parsed, err := ParseScope(value)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

func TestStableOpaqueIdentifiers(t *testing.T) {
	subject := testSubject(t, 0xab)
	if string(subject) != "sub_abababababababababababababababab" {
		t.Fatalf("subject = %q", subject)
	}
	if _, err := ParseSubjectID(string(subject)); err != nil {
		t.Fatal(err)
	}
	for _, malformed := range []string{"", "key_abababababababababababababababab", "sub_ABC", "sub_zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"} {
		if _, err := ParseSubjectID(malformed); !errors.Is(err, ErrInvalid) {
			t.Fatalf("malformed subject %q accepted", malformed)
		}
	}
}

func TestCreationReturnsPlaintextOnceAndPersistenceFormDoesNotContainIt(t *testing.T) {
	created := testKey(t, AccessPolicy{Scopes: ScopeGrant{All: true}})
	if !strings.HasPrefix(created.Plaintext, "wrr_key_") || created.Key.Prefix != created.Plaintext[:16] {
		t.Fatalf("unexpected key format or prefix")
	}
	if strings.Contains(strings.Join([]string{string(created.Key.ID), string(created.Key.SubjectID), created.Key.Prefix}, " "), created.Plaintext) {
		t.Fatal("persistence fields contain plaintext")
	}
	persisted, err := json.Marshal(created.Key)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(persisted, []byte(created.Plaintext)) || bytes.Contains(persisted, []byte("Plaintext")) {
		t.Fatal("serialized persistence form contains plaintext key material")
	}
	if created.Key.SecretHash == ([32]byte{}) || created.Key.Status != KeyActive || created.Key.RevokedAt != nil {
		t.Fatal("persistence-safe key state is incomplete")
	}

	request := AuthorizationRequest{SubjectID: created.Key.SubjectID, RequiredScope: scope(t, "inference:chat")}
	if err := Authorize(created.Key, created.Plaintext, request); err != nil {
		t.Fatalf("created key rejected: %v", err)
	}
	if err := Authorize(created.Key, created.Plaintext+"x", request); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("tampered key error = %v", err)
	}
}

func TestScopeGrantAndOptionalRestrictionSemantics(t *testing.T) {
	maximum := int64(500)
	created := testKey(t, AccessPolicy{
		Scopes: ScopeGrant{Values: []Scope{scope(t, "inference:chat")}},
		Restrictions: &Restrictions{
			MaxRequestCostMicroUSD: &maximum,
			ModelAllowlist:         &ModelAllowlist{Values: []string{"openai/gpt-5.6"}},
		},
	})
	base := AuthorizationRequest{
		SubjectID: created.Key.SubjectID, RequiredScope: scope(t, "inference:chat"),
		Model: "openai/gpt-5.6", EstimatedCostMicroUSD: 500,
	}
	if err := Authorize(created.Key, created.Plaintext, base); err != nil {
		t.Fatal(err)
	}

	denied := []AuthorizationRequest{
		{SubjectID: base.SubjectID, RequiredScope: scope(t, "inference:images"), Model: base.Model, EstimatedCostMicroUSD: 1},
		{SubjectID: base.SubjectID, RequiredScope: base.RequiredScope, Model: "other/model", EstimatedCostMicroUSD: 1},
		{SubjectID: base.SubjectID, RequiredScope: base.RequiredScope, Model: base.Model, EstimatedCostMicroUSD: 501},
		{SubjectID: base.SubjectID, RequiredScope: base.RequiredScope, Model: base.Model, EstimatedCostMicroUSD: -1},
	}
	for _, request := range denied {
		if err := Authorize(created.Key, created.Plaintext, request); !errors.Is(err, ErrUnauthorized) {
			t.Fatalf("denial error = %v", err)
		}
	}

	denyAllModels := testKey(t, AccessPolicy{
		Scopes: ScopeGrant{All: true}, Restrictions: &Restrictions{ModelAllowlist: &ModelAllowlist{}},
	})
	if err := Authorize(denyAllModels.Key, denyAllModels.Plaintext, AuthorizationRequest{
		SubjectID: denyAllModels.Key.SubjectID, RequiredScope: base.RequiredScope, Model: base.Model,
	}); !errors.Is(err, ErrUnauthorized) {
		t.Fatal("present empty model allowlist must deny every model")
	}

	unrestricted := testKey(t, AccessPolicy{Scopes: ScopeGrant{All: true}})
	if err := Authorize(unrestricted.Key, unrestricted.Plaintext, AuthorizationRequest{
		SubjectID: unrestricted.Key.SubjectID, RequiredScope: base.RequiredScope, Model: "any/model", EstimatedCostMicroUSD: 999999,
	}); err != nil {
		t.Fatalf("nil restrictions must be unrestricted: %v", err)
	}
	if err := Authorize(unrestricted.Key, unrestricted.Plaintext, AuthorizationRequest{
		SubjectID: unrestricted.Key.SubjectID, RequiredScope: base.RequiredScope, Model: "any/model", EstimatedCostMicroUSD: -1,
	}); !errors.Is(err, ErrUnauthorized) {
		t.Fatal("negative estimated cost must be rejected even without restrictions")
	}
}

func TestCrossSubjectAndRevokedKeysAreRejectedWithoutDetail(t *testing.T) {
	created := testKey(t, AccessPolicy{Scopes: ScopeGrant{All: true}})
	request := AuthorizationRequest{SubjectID: testSubject(t, 0x99), RequiredScope: scope(t, "models:read")}
	if err := Authorize(created.Key, created.Plaintext, request); err != ErrUnauthorized || err.Error() != "unauthorized" {
		t.Fatalf("cross-subject error = %v", err)
	}
	if _, err := RevokeAPIKey(created.Key, request.SubjectID, testNow.Add(time.Minute)); err != ErrUnauthorized {
		t.Fatalf("cross-subject revoke error = %v", err)
	}
	if _, err := RevokeAPIKey(created.Key, created.Key.SubjectID, testNow.Add(-time.Second)); err != ErrUnauthorized {
		t.Fatalf("retroactive revoke error = %v", err)
	}
	revoked, err := RevokeAPIKey(created.Key, created.Key.SubjectID, testNow.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	request.SubjectID = created.Key.SubjectID
	if err := Authorize(revoked, created.Plaintext, request); err != ErrUnauthorized {
		t.Fatalf("revoked key error = %v", err)
	}
	if _, err := RevokeAPIKey(revoked, revoked.SubjectID, testNow.Add(2*time.Minute)); err != ErrUnauthorized {
		t.Fatalf("repeat revoke error = %v", err)
	}
}

func TestInvalidAndMutablePoliciesAreRejectedOrDefensivelyCopied(t *testing.T) {
	chat := scope(t, "inference:chat")
	invalid := []AccessPolicy{
		{},
		{Scopes: ScopeGrant{All: true, Values: []Scope{chat}}},
		{Scopes: ScopeGrant{Values: []Scope{chat, chat}}},
		{Scopes: ScopeGrant{Values: []Scope{"BAD SCOPE"}}},
	}
	for _, policy := range invalid {
		if _, err := createAPIKey(testSubject(t, 1), policy, testNow, bytes.NewReader(make([]byte, 64))); err != ErrInvalid {
			t.Fatalf("invalid policy error = %v", err)
		}
	}

	models := []string{"model/a"}
	maximum := int64(10)
	policy := AccessPolicy{Scopes: ScopeGrant{Values: []Scope{chat}}, Restrictions: &Restrictions{
		MaxRequestCostMicroUSD: &maximum, ModelAllowlist: &ModelAllowlist{Values: models},
	}}
	created := testKey(t, policy)
	policy.Scopes.Values[0] = scope(t, "other")
	models[0] = "model/b"
	maximum = 0
	if err := Authorize(created.Key, created.Plaintext, AuthorizationRequest{
		SubjectID: created.Key.SubjectID, RequiredScope: chat, Model: "model/a", EstimatedCostMicroUSD: 10,
	}); err != nil {
		t.Fatalf("caller mutation changed stored policy: %v", err)
	}
}

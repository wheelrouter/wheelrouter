package runtime

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestScaffoldHasNoWritableOrExternalClientImports(t *testing.T) {
	root := filepath.Clean(filepath.Join("..", ".."))
	forbidden := []string{
		"github.com/lib/pq", "github.com/redis/",
		"github.com/stripe/", "cloud.google.com/", "github.com/aws/", "net/rpc",
	}
	err := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, 0)
		if err != nil {
			return err
		}
		for _, item := range file.Imports {
			name, err := strconv.Unquote(item.Path.Value)
			if err != nil {
				return err
			}
			if name == "database/sql" {
				persistenceRoot := filepath.Join(root, "internal", "persistence") + string(filepath.Separator)
				if !strings.HasPrefix(path, persistenceRoot) {
					t.Errorf("database client import %q outside persistence boundary in %s", name, path)
				}
			}
			if strings.HasPrefix(name, "github.com/jackc/") {
				persistenceRoot := filepath.Join(root, "internal", "persistence") + string(filepath.Separator)
				if !strings.HasPrefix(path, persistenceRoot) || name != "github.com/jackc/pgx/v5/stdlib" {
					t.Errorf("postgres driver import %q outside approved persistence boundary in %s", name, path)
				}
			}
			for _, prefix := range forbidden {
				if strings.HasPrefix(name, prefix) {
					t.Errorf("forbidden client import %q in %s", name, path)
				}
			}
		}
		ast.Inspect(file, func(node ast.Node) bool {
			call, ok := node.(*ast.CallExpr)
			if !ok || len(call.Args) != 1 {
				return true
			}
			selector, ok := call.Fun.(*ast.SelectorExpr)
			if !ok || selector.Sel.Name != "Getenv" {
				return true
			}
			pkg, ok := selector.X.(*ast.Ident)
			literal, literalOK := call.Args[0].(*ast.BasicLit)
			if !ok || pkg.Name != "os" || !literalOK {
				return true
			}
			key, err := strconv.Unquote(literal.Value)
			if err == nil && !strings.HasPrefix(key, "INDEPENDENT_CANDIDATE_") {
				t.Errorf("ambient environment key %q read in %s", key, path)
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestGoModuleUsesOnlyTheApprovedPostgresDriverFamily(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "go.mod"))
	if err != nil {
		t.Fatal(err)
	}
	module := string(contents)
	if !strings.Contains(module, "github.com/jackc/pgx/v5") {
		t.Fatal("candidate persistence must use the approved pgx driver")
	}
	for _, forbidden := range []string{"github.com/lib/pq", "github.com/jmoiron/sqlx", "gorm.io/"} {
		if strings.Contains(module, forbidden) {
			t.Fatalf("unapproved database dependency %q", forbidden)
		}
	}
}

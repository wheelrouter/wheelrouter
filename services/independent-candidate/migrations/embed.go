// Package migrations embeds only the independent candidate SQL migrations.
// Importing this package performs no I/O and never opens a database connection.
package migrations

import "embed"

// Files deliberately embeds only SQL files colocated with this package. This
// prevents the candidate runner from reaching the main application's Drizzle
// migration directory.
//
//go:embed *.sql
var Files embed.FS

# Deployment checklist

Configure your own database, auth/encryption secrets, provider keys and canonical
origin. No private production credentials are supplied. Verify migrations and
backups before deployment; review costs, OAuth and mail configuration.

## Private browser acceptance state

`SMOKE_AUTH_STORAGE_STATE="$PWD/.artifacts/auth/storage-state.json"`

Capture and verify identity without submitting a chat request. Never commit cookies or tokens.

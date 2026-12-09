#!/usr/bin/env python3
"""Create isolated local credentials without displaying or overwriting them."""
import os
import pathlib
import secrets

root = pathlib.Path(__file__).resolve().parent
path = root / '.runtime.env'
if path.exists():
    if path.stat().st_mode & 0o077:
        raise SystemExit('Existing credentials must have mode 0600 before continuing.')
    print('Existing local credentials preserved.')
else:
    values = {
        'SUB2API_POSTGRES_PASSWORD': secrets.token_hex(32),
        'SUB2API_REDIS_PASSWORD': secrets.token_hex(32),
        'SUB2API_ADMIN_EMAIL': 'admin@sub2api.local',
        'SUB2API_ADMIN_PASSWORD': secrets.token_hex(24),
        'SUB2API_JWT_SECRET': secrets.token_hex(32),
        'SUB2API_TOTP_ENCRYPTION_KEY': secrets.token_hex(32),
    }
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as output:
        output.write(''.join(f'{key}={value}\n' for key, value in values.items()))
    print('Dedicated local credentials created (0600); values were not displayed.')

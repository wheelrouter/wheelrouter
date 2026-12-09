#!/usr/bin/env python3
"""Fetch and verify precisely the reviewed upstream source; never patch it."""
import hashlib
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
LOCK = json.loads((ROOT / 'source.lock.json').read_text())
SOURCE = ROOT / '.source'
COMMIT = LOCK['commit']
if not re.fullmatch(r'[0-9a-f]{40}', COMMIT):
    raise SystemExit('Invalid source lock commit.')
if LOCK['repository'] != 'https://github.com/Wei-Shaw/sub2api.git':
    raise SystemExit('Unexpected upstream repository; review the lock first.')

def git(*args):
    return subprocess.check_output(['git', '-C', str(SOURCE), *args], text=True).strip()

if not SOURCE.exists():
    subprocess.run(['git', 'init', '--quiet', str(SOURCE)], check=True)
    subprocess.run(['git', '-C', str(SOURCE), 'remote', 'add', 'origin', LOCK['repository']], check=True)
if git('remote', 'get-url', 'origin') != LOCK['repository']:
    raise SystemExit('Existing checkout has a different origin.')
if git('status', '--porcelain'):
    raise SystemExit('Existing upstream checkout is dirty; preserve/review its changes before retrying.')
if subprocess.run(['git', '-C', str(SOURCE), 'cat-file', '-e', f'{COMMIT}^{{commit}}'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
    subprocess.run(['git', '-C', str(SOURCE), 'fetch', '--depth=1', 'origin', COMMIT], check=True)
subprocess.run(['git', '-C', str(SOURCE), 'checkout', '--quiet', '--detach', COMMIT], check=True)
if git('rev-parse', 'HEAD') != COMMIT or git('rev-parse', 'HEAD^{tree}') != LOCK['tree']:
    raise SystemExit('Source commit/tree does not match lock.')
for relative, expected in LOCK['files'].items():
    if hashlib.sha256((SOURCE / relative).read_bytes()).hexdigest() != expected:
        raise SystemExit(f'Locked source file differs: {relative}')
print(f'Upstream source verified: {COMMIT}')

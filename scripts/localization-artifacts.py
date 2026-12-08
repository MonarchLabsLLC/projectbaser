#!/usr/bin/env python3
"""Prepare, switch, or restore the ProjectBaser server and web pack as a pair."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import tempfile


def digest(path):
    result = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
    return result.hexdigest()


def pack_digest(directory):
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError(f'Invalid pack directory {directory}')
    result = hashlib.sha256()
    for path in sorted(directory.rglob('*')):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError(f'Unexpected link or special file in {path}')
        if path.is_file():
            result.update(os.fsencode(path.relative_to(directory)) + b'\0')
            result.update(bytes.fromhex(digest(path)))
    return result.hexdigest()


def require_binary(path):
    if path.is_symlink() or not path.is_file() or not os.access(path, os.X_OK):
        raise ValueError(f'Missing regular executable {path}')


def ensure_stopped(binary):
    # Detect this exact running executable on Linux, even if it was unlinked.
    proc = Path('/proc')
    if proc.is_dir():
        for process in proc.glob('[0-9]*/exe'):
            try:
                target = os.readlink(process).removesuffix(' (deleted)')
            except (FileNotFoundError, PermissionError, ProcessLookupError):
                continue
            if target == str(binary):
                raise ValueError('Stop focalboard.service before switching artifacts')


def restore(binary, pack, slot, info):
    if digest(slot/'previous-server') != info['old_server']:
        raise ValueError('Previous server checksum mismatch')
    if digest(binary) not in (info['new_server'], info['old_server']):
        raise ValueError('Live server changed independently; inspect before restoring')
    previous = slot/'previous-pack'
    if previous.exists():
        if pack_digest(previous) != info['old_pack']:
            raise ValueError('Previous pack checksum mismatch')
        if pack.exists():
            if pack_digest(pack) != info['new_pack']:
                raise ValueError('Live pack changed independently; inspect before restoring')
            pack.rename(slot/'withdrawn-pack')
        previous.rename(pack)
    elif pack_digest(pack) != info['old_pack']:
        raise ValueError('Previous pack unavailable')
    if digest(binary) != info['old_server']:
        replacement = slot/'restore-server'
        if not replacement.exists():
            os.link(slot/'previous-server', replacement)
        if not os.path.samefile(replacement, slot/'previous-server'):
            raise ValueError('Unexpected existing recovery link')
        os.replace(replacement, binary)
    print('Verified original binary and pack restored')


def copy_owner(source, target):
    before, after = source.stat(), target.stat()
    if (after.st_uid, after.st_gid) != (before.st_uid, before.st_gid):
        os.chown(target, before.st_uid, before.st_gid)


def run(args, root, slot):
    binary, pack = root/'bin/focalboard-server', root/'pack'
    require_binary(binary)
    if args.action == 'prepare':
        source = args.artifact
        if not source or not args.expected_binary or not args.expected_pack:
            raise ValueError('Preparation requires --artifact, --expected-binary and --expected-pack')
        if slot.exists():
            raise ValueError('Release slot already exists')
        if not (source/'pack/index.html').is_file():
            raise ValueError('Missing built application index')
        require_binary(source/'focalboard-server')
        if digest(source/'focalboard-server') != args.expected_binary or pack_digest(source/'pack') != args.expected_pack:
            raise ValueError('Incoming artifacts differ from build-host digests')
        # Keep an independent original executable before touching any live name.
        with tempfile.TemporaryDirectory(dir=slot.parent) as temp:
            work = Path(temp)/'release'
            work.mkdir(mode=0o700)
            shutil.copy2(binary, work/'previous-server')
            copy_owner(binary, work/'previous-server')
            shutil.copy2(source/'focalboard-server', work/'next-server')
            os.chmod(work/'next-server', stat.S_IMODE(binary.stat().st_mode))
            copy_owner(binary, work/'next-server')
            shutil.copytree(source/'pack', work/'next-pack')
            if digest(work/'next-server') != args.expected_binary or pack_digest(work/'next-pack') != args.expected_pack:
                raise ValueError('Staged files differ from the verified artifact')
            info = {'old_server':digest(binary), 'new_server':args.expected_binary,
                    'old_pack':pack_digest(pack), 'new_pack':args.expected_pack}
            (work/'pair.json').write_text(json.dumps(info, indent=2)+'\n')
            work.rename(slot)
        print(json.dumps(info))
        return
    ensure_stopped(binary)
    info = json.loads((slot/'pair.json').read_text())
    if args.action == 'restore':
        restore(binary, pack, slot, info)
        return
    if digest(binary) != info['old_server'] or pack_digest(pack) != info['old_pack']:
        raise ValueError('Original artifacts changed after preparation')
    if digest(slot/'next-server') != info['new_server'] or pack_digest(slot/'next-pack') != info['new_pack']:
        raise ValueError('Staged artifacts changed after preparation')
    if (slot/'previous-pack').exists() or (slot/'withdrawn-pack').exists():
        raise ValueError('Use a new release ID for another activation')
    try:
        pack.rename(slot/'previous-pack')
        (slot/'next-pack').rename(pack)
        os.replace(slot/'next-server', binary)
    except BaseException:
        restore(binary, pack, slot, info)
        raise
    print('Installed verified binary and pack; previous pair retained')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['digest','prepare','activate','restore'])
    parser.add_argument('--artifact', type=Path)
    parser.add_argument('--runtime', type=Path)
    parser.add_argument('--release')
    parser.add_argument('--expected-binary')
    parser.add_argument('--expected-pack')
    args = parser.parse_args()
    if args.action == 'digest':
        if not args.artifact:
            parser.error('digest requires --artifact')
        require_binary(args.artifact/'focalboard-server')
        print(json.dumps({'binary':digest(args.artifact/'focalboard-server'), 'pack':pack_digest(args.artifact/'pack')}))
        return
    if not args.runtime or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}', args.release or ''):
        parser.error('provide --runtime and a simple unique --release ID')
    root = args.runtime.resolve(strict=True)
    if (root/'bin').is_symlink():
        raise ValueError('Unexpected runtime bin symlink')
    releases = root/'.artifact-releases'
    if releases.is_symlink():
        raise ValueError('Unexpected release directory symlink')
    releases.mkdir(mode=0o700, exist_ok=True)
    if (root/'bin').stat().st_dev != releases.stat().st_dev or root.stat().st_dev != releases.stat().st_dev:
        raise ValueError('Atomic rename requires a single local filesystem')
    with (releases/'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(args, root, releases/args.release)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(str(error))

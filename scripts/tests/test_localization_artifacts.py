import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


HELPER = Path(__file__).resolve().parents[1] / 'localization-artifacts.py'


class RuntimeArtifacts(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.runtime = Path(temporary.name) / 'runtime'
        self.artifact = Path(temporary.name) / 'artifact'
        for root, name in [(self.runtime, 'previous'), (self.artifact, 'candidate')]:
            (root/'pack').mkdir(parents=True)
            (root/'pack/index.html').write_text(name)
            executable = root / ('bin/focalboard-server' if root == self.runtime else 'focalboard-server')
            executable.parent.mkdir(exist_ok=True)
            executable.write_text(name)
            executable.chmod(0o755)
        (self.runtime/'config.json').write_text('preserve')
        self.digests = json.loads(self.call('digest','--artifact',self.artifact).stdout)

    def call(self, *args, check=True):
        return subprocess.run([sys.executable, HELPER, *map(str,args)], check=check,
                              capture_output=True, text=True)

    def operation(self, name, *extra, check=True):
        return self.call(name,'--runtime',self.runtime,'--release','fixture',*extra,check=check)

    def prepare(self):
        self.operation('prepare','--artifact',self.artifact,'--expected-binary',self.digests['binary'],
                       '--expected-pack',self.digests['pack'])

    def assert_pair(self, expected):
        self.assertEqual((self.runtime/'bin/focalboard-server').read_text(), expected)
        self.assertEqual((self.runtime/'pack/index.html').read_text(), expected)
        self.assertEqual((self.runtime/'config.json').read_text(), 'preserve')

    def test_prepare_activate_and_repeatable_restore(self):
        self.prepare()
        self.assert_pair('previous')
        self.operation('activate')
        self.assert_pair('candidate')
        self.operation('restore')
        self.operation('restore')
        self.assert_pair('previous')

    def test_interruption_between_pack_renames_is_recoverable(self):
        self.prepare()
        slot = self.runtime/'.artifact-releases/fixture'
        (self.runtime/'pack').rename(slot/'previous-pack')
        self.operation('restore')
        self.assert_pair('previous')

    def test_changed_staged_files_cannot_replace_the_runtime(self):
        self.prepare()
        (self.runtime/'.artifact-releases/fixture/next-pack/index.html').write_text('unexpected')
        self.assertNotEqual(self.operation('activate',check=False).returncode, 0)
        self.assert_pair('previous')


if __name__ == '__main__':
    unittest.main()

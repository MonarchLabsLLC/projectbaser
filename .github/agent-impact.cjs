const {execFileSync} = require('node:child_process');
const fs = require('node:fs');

function verify(paths, body) {
  const files = paths.filter(p => /(?:^|\/)SKILL\.md$/i.test(p) || !/^(?:\.github\/|(?:.*\/)?(?:AGENTS(?:\.override)?|CLAUDE)\.md$)|\.(?:md|mdx|png|jpg|svg|lock)$|(?:^|\/)(?:tests?|__tests__)\/|\.(?:spec|test)\.[^/]+$/i.test(p));
  if (!files.length) return 'Documentation, tests or workflow only';
  const decisions = [...body.matchAll(/^Agent-native:\s*(covered|updated|removed|human-only|no-impact|missing)\s*\|\s*(.+)$/gmi)];
  if (!decisions.length) throw Error('Add a line to the PR description per AGENTS.md. Example — Agent-native: updated | action name, contract and test evidence');
  const contract = files.some(p => /(?:plugin-capabilities|agent-actions\.contract|suite-catalog-reviewed|native-actions)\.json$|\/plugins\/apps\/contracts\/[^/]+\.json$/.test(p));
  const changed = decisions.some(([,kind]) => /^(updated|removed)$/i.test(kind));
  if (contract && !changed) throw Error('A changed action contract requires an updated or removed declaration');
  for (const [,kind,reason] of decisions) {
    if (reason.trim().length < 16) throw Error('Include specific evidence or a reason with each decision');
    if (/^missing$/i.test(kind) && !/(?:#\d+|https:\/\/github\.com\/[^ ]+\/(issues|pull)\/\d+)/.test(reason))
      throw Error('Missing coverage needs a tracked issue or PR');
  }
  if (changed && !paths.some(p => /(?:test|spec|fixtures?|contract|capabilities|agent-native\/resolutions)/i.test(p)))
    throw Error('Include the updated contract or test in the change');
  return 'Agent impact declared. Review the evidence and permission changes before merge.';
}
if (require.main === module) {
  const pr = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request;
  const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:16*1024*1024}).trimEnd();
  if (git('rev-parse','HEAD^1') !== pr.base.sha || git('rev-parse','HEAD^2') !== pr.head.sha)
    throw Error('PR base or head changed. Rerun on the current merge commit.');
  const paths = git('diff','--no-renames','--name-only','-z','HEAD^1','HEAD').split('\0').filter(Boolean);
  console.log(verify(paths,pr.body || ''));
}
module.exports = {verify};

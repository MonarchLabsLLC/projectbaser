

## Agent Native change review

For each added, changed or removed customer workflow, API or action, assess desktop agent and web agent support independently. Keep feature IDs stable. Update the app's existing handlers, action contracts, schemas, tests and in-product guide in the same change where affected. Document any dependent router change. Preserve existing tenant checks, authorization, approvals, costs and retry safety. Do not infer policy from names. Separate new execution rights, wider access, billing changes or reduced safeguards for explicit policy review. Never grant access by updating a catalog. Use no production migrations or secrets for checks.

For source changes, add one or more lines to the PR body. Replace the example with the actual decision and evidence.

    Agent-native: updated | feature ID, affected actions for both agents and contract or test evidence

Use one decision per line. Valid decisions are covered, updated, removed, human-only (explain why), no-impact (explain why), or missing (include an issue or PR number). Cover removals and stale references. Test authorized and denied use with fixtures. Distinguish local checks from production verification. Never mark an action live based on a merge alone.

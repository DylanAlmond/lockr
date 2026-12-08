## Agent skills

### Issue tracker

Issues live in GitHub Issues for `DylanAlmond/lockr`, driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Branch and Development links

Every work branch is created through `gh issue develop <issue> --base <base> --name <branch>`, which
links it in the issue's **Development** section. Open the PR from that branch and reference the issue
so both the PR and the issue show the association. Verify with `gh issue develop --list <issue>`.
Never leave a work branch or PR unlinked from its issue.

### PR lifecycle consent

Never merge or close a pull request without prior explicit consent from the driving dev. Open the PR,
report the evidence, and stop; merging and closing are the dev's decision.

### Triage labels

Defaults: the five canonical roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

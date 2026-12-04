# Git workflow

The same rules apply in `any-marketplace-server` and `any-marketplace-client`.

## Branches

- `main` is always deployable. It is protected: no direct pushes, a pull request is required, CI must pass, and history stays linear.
- One branch = one deliverable = one pull request, tracked by one GitHub issue.
- Name: `<type>/<short-kebab-description>`, for example `feat/cart`, `fix/stock-release-job`.

| Type | Use for |
| --- | --- |
| `feat` | New behaviour users or the admin can see |
| `fix` | A bug fix |
| `refactor` | Code change with no behaviour change |
| `test` | Tests only |
| `docs` | Documentation only |
| `chore` | Tooling, dependencies, project setup |
| `build` | Build or packaging changes |
| `ci` | GitHub Actions and deploy pipelines |
| `perf` | Performance improvement |

- Always branch from an up-to-date `main`: `git switch main && git pull --rebase && git switch -c feat/cart`.
- Keep branches short-lived (merge within 1–3 days). Update with `git rebase main`, never by merging `main` into the branch.
- Delete the branch after it is merged.

## Commits

Format ([Conventional Commits](https://www.conventionalcommits.org)):

```
<type>(<scope>): <summary>

<body: why this change, if not obvious>

Refs: CHK-3, CHK-4
```

- **Summary:** imperative mood, lowercase, no period, at most 72 characters: `feat(cart): merge guest cart after sign-in`.
- **Scope:** the module or area: `cart`, `checkout`, `db`, `auth`, `i18n`, `admin-orders`.
- **Refs:** PRD requirement ids when there is one.
- **Breaking API change:** footer `BREAKING CHANGE: <what and how to migrate>` (and a new `/api/v2` path, see the API contract).

Every commit must be:

1. **Atomic:** one logical change. If the summary needs "and", it is probably two commits.
2. **Green:** the project builds and `npm run check` passes at that commit.
3. **Tested together:** tests go in the same commit as the code they cover.
4. **Clean:** no `wip`, `fix typo`, `address review` commits left in the PR. Fold them into the commit they belong to with `git commit --fixup <sha>`, then `git rebase -i --autosquash main` before asking for review.

Generated files are committed in their own commit: `chore(api): regenerate openapi.json` / `chore(api): regenerate types`. Build output, `.env` files and secrets are never committed.

## Pull requests

- Title uses the commit format: `feat(cart): guest cart and merge after sign-in`.
- Description follows the PR template and lists the PRD requirement ids.
- Before opening: `git rebase main`, `npm run check` (server also `npm run test:int`).
- **Merge method: "Rebase and merge".** Each commit lands on `main` as-is, so history stays readable commit by commit. (Squash would collapse them into one.)
- API changes: the server PR merges and deploys first and stays backward-compatible; then the client PR regenerates types.

## Releases

- release-please reads the commits on `main` and keeps a release PR open (`chore(main): release x.y.z`) with the version bump and `CHANGELOG.md`.
- Merging that PR creates the tag (`v0.x.y` during the build, `v1.0.0` at the end of milestone 6). Tags deploy to production; `main` deploys to staging.
- Version bumps follow the commits: `fix` → patch, `feat` → minor, `BREAKING CHANGE` → major.
- Update the README (features, screenshots) at the end of each milestone so the repo always shows the current state.

## Enforcement

- commitlint (husky `commit-msg` hook) rejects commit messages that aren't Conventional Commits; lint-staged formats and lints changed files on `pre-commit`.
- CI checks PR titles, lint, types, tests and coverage; `main` branch protection requires a PR, passing CI and "Rebase and merge" only.
- Every branch has a GitHub issue; its PR says `Closes #<issue>` and the issue sits on the project board.

## When scope changes

If a branch grows beyond its issue, split it into a follow-up issue and branch instead of growing the PR. Note any change of scope in the PR description.

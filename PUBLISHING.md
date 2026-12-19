# Publishing to GitHub

This folder is a standalone Git repository, prepared for GitHub as
**`dsh-plugin-deferred-prompts`** (the package name in `package.json`). Nothing has been pushed
yet.

## 1. Fill in the GitHub account

Repository links in `package.json`, `README.md`, and this file use the
`OWNER` placeholder (`https://github.com/OWNER/dsh-plugin-deferred-prompts`). Set your GitHub
login once:

```sh
node scripts/set-github-owner.mjs <github-login>
git add -A
git commit -m "Set GitHub links"
```

Running the script again with another login replaces the previous owner too.

## 2. Create the repository and push

With the GitHub CLI:

```sh
gh repo create OWNER/dsh-plugin-deferred-prompts --public --source . --remote origin --push
git push origin --tags
```

Or create an empty repository in the GitHub web UI (no README, no license) and:

```sh
git remote add origin git@github.com:OWNER/dsh-plugin-deferred-prompts.git
git push -u origin main
git push origin --tags
```

The local folder (`dsh-deferred-prompts`) may keep its name; the GitHub repository
should be named `dsh-plugin-deferred-prompts` to match the package.

## 3. Repository settings and release

- **Description**: Keep prompts you do not want to forget in a floating window inside DeepSeek Harness and send any of them to the current chat with one click, with / command, skill, and @ reference suggestions.
- **Topics**: dsh, dsh-plugin, deepseek-harness, prompts, deferred-prompts, notes, ui
- **Release**: create a release from tag `v1.4.0` and paste the
  `## 1.4.0` section of [CHANGELOG.md](CHANGELOG.md).
- CI (`.github/workflows/ci.yml`) runs on every push and pull request; the
  README badge turns green after the first run.
- Installing from GitHub: **Plugins → Add plugin** →
  `https://github.com/<github-login>/dsh-plugin-deferred-prompts` (append `#v1.4.0` for a tag or
  `#<full commit>` for an updatable pin).

## Quick checks before pushing

```sh
node --check client.js
npm test
git status
```

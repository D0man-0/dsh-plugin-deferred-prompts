# Publishing and releases

This repository is published at
[github.com/D0man-0/dsh-plugin-deferred-prompts](https://github.com/D0man-0/dsh-plugin-deferred-prompts).

## Repository links

`package.json`, `README.md`, `README.ru.md`, and this file carry the GitHub
account in their links. If the repository moves to another account, update them in one step:

```sh
node scripts/set-github-owner.mjs <github-login>
git add -A && git commit -m "Set GitHub links"
```

## Releasing a new version

1. Bump `version` in `package.json` and add the matching section to
   [CHANGELOG.md](CHANGELOG.md).
2. Commit, tag, and push:

```sh
git add -A && git commit -m "Deferred prompts <version>"
git tag -a v<version> -m "Deferred prompts <version>"
git push origin main --follow-tags
```

3. Create a GitHub Release from the tag and paste the `## <version>` section of
   [CHANGELOG.md](CHANGELOG.md) as its notes.

## Installing from GitHub

In DSH open **Plugins → Add plugin** and paste
`https://github.com/D0man-0/dsh-plugin-deferred-prompts`. Append `#v1.4.0` for a
tag or `#<full commit>` for an updatable pin.

## Checks before pushing

```sh
npm run check
git status
```

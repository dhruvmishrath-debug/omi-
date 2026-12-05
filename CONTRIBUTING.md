# Contributing to Omi

For a small fix, you can open a pull request directly. For a larger feature, describe the use case in an [issue](https://github.com/dhruvmishrath-debug/omi-/issues) first so the maintainer can discuss the scope with you.

## Get access

If GitHub asks you to sign in or says this repository cannot be found, ask the owner, **@dhruvmishrath-debug**, for access and include your GitHub username. For a private repository, the owner must grant access before you can read the code or open a pull request.

## Send a pull request

1. Follow the [Mac setup instructions](README.md#run-omi-on-your-mac). If forking is available, clone your fork. Collaborators with write access can use a branch in this repository.
2. Create a branch for one change, for example `git switch -c fix/model-picker`.
3. Make the change and run the relevant checks below. For a Mac interface change, run the app and describe the steps you tried.
4. Review `git diff`, commit your changes, and push your branch with `git push -u origin fix/model-picker` (substitute your branch name).
5. In GitHub, open a pull request with **dhruvmishrath-debug/omi-** as the base repository and **main** as the base branch. Describe the user-facing change, how to reproduce or try it, and which checks passed. Include a screenshot for visual changes when practical.
6. Wait for maintainer review. Address feedback by pushing additional commits to the same branch.

## Local checks

Run these from the repository root after installing dependencies:

```sh
npm test -- --runInBand
npx tsc --noEmit
python3 -m unittest discover -s agent -p 'test_*.py'
```

Use sample projects and dummy credentials in examples and tests. Keep API keys, signing identities, personal chat history, local model weights and generated build folders out of contributions.

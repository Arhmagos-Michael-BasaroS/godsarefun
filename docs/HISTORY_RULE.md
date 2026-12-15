# The history rule: forward only

*Arhmagos's rule, 15 Dec 2026.*

Our commit history is our evidence. Colosseum Eternal counts only the progress shipped during our four-week sprint (from 14 Dec 2026, 07:10 Kyiv), and it reads the dates in this repository. A rewritten commit gets a new date, so old work would look new, and new work could vanish into one squashed commit. So the published history only ever moves forward.

1. **`main` moves by fast-forward only.** It follows the entry branch, `feat/g1-c2`: `git merge --ff-only feat/g1-c2`.
2. **Bringing a branch in:** fast-forward only. If it can't fast-forward because the two branches have diverged, stop and ask Seshat. The way out is a merge commit (`git merge --no-ff`), which keeps every commit with its own date. Never a rebase.
3. **Never on pushed or merged work:** `git rebase`, a squash (`git merge --squash`, or "Squash and merge" on GitHub), `git commit --amend`, a cherry-pick in place of a merge, `git push --force`, or deleting `main`.
4. **A mistake is fixed forward:** a new commit that corrects it, or `git revert`. Never by rewriting.

## The guard

`.githooks/pre-push` refuses a push that:

- is not a fast-forward of the branch on the remote;
- deletes `main`, the entry branch or a tag;
- moves a published tag;
- carries re-dated commits: written before the sprint start but committed inside it, or committed more than 24 hours after they were written.

Turn it on in every clone, once: `git config core.hooksPath .githooks`. The same folder runs the secret scan on every commit. On GitHub, `main` is protected too: no force pushes and no deletion. Skipping the guard (`--no-verify`) needs Arhmagos's word.

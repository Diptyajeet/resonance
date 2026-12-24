# For the owner

1. **To put the site online:** create a GitHub repository, push, and import it at a host that runs Next.js, such as Vercel. Set the root directory to `apps/web` and allow files outside it. No keys or variables are needed. This has not been tried, so check that `/works/undertow` plays and that `main` has `data-meter="shared"` after pressing play.
2. **When you want CI:** the workflow in `.github/workflows/ci.yml` runs after the first push. It has never run, so expect to check the first run.
3. **If you can, try the site on a phone and on a computer with its own graphics card.** Neither has been tested.

Accounts and keys are not needed until the backend milestone.

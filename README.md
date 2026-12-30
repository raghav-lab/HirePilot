# HirePilot | Mac and VS Code handover

30 December 2026 · Web package 0.8.0 · Chrome extension 0.8.0

## Start here

1. Extract the ZIP into a new directory. In VS Code choose File → Open Folder and select the inner HirePilot folder containing this README and package.json. Keep any earlier folder intact.
2. Open Codex in VS Code and paste the prompt below. The project instructions in AGENTS.md travel with this folder.
3. If you prefer to launch it yourself, open the VS Code terminal in this folder and run `bash Start.command`. The Python server uses http://127.0.0.1:9031 and opens it on macOS. Stop with Control-C. Keep the exact host and port for pairing.

## Prompt for Codex

> Read AGENTS.md, HANDOVER.md, README.md, TEST-REPORT.md and PROGRESS.md. Continue HirePilot from this folder. Run the checks and test the unpacked 0.8.0 extension in an isolated Chrome profile with synthetic data. Trace pairing, queue acceptance, PDF attachment, dispatch and receipt through to the dashboard. Use read-only preview against live employer pages without entering profile data or submitting. Fix reproducible failures, add regression tests, and report simulated and live evidence separately. Do not submit applications, send email, replace my personal Chrome profile or publish changes during testing. Ask only for access or actions you cannot perform locally.

## Local development

The current verification environment is Node.js 24.11.1 and Python 3.13.2. The startup script supports Python 3.10+ and installs packages in .venv. The prebuilt UI works without Node. For development use Node 22+ and run `bash Verify.command`. This installs locked dependencies, rebuilds the React overview, and runs JavaScript, Python and worker tests. First setup needs internet for pip and npm. Review scripts before running them.

The hosted workspace and local workspace use separate storage. A blank local profile is expected. Keep the hosted workspace intact. The ZIP contains no account password, vault, real contact list or resume. Files in examples are optional fixtures and import templates.

## Chrome setup for development

Use a separate Chrome profile for local testing. At chrome://extensions enable Developer mode, select Load unpacked and choose the extension folder containing manifest.json. Leave only one HirePilot extension enabled in that profile. Reload the dashboard after extension changes. The unpacked directory must remain on disk. Use the folder directly for local development.

In Automation, version 0.8.0 shows **Pair for 2 hours**. Confirm only synthetic data in a test workspace. Look for **Paired until**. **Prepare pairing** indicates the older path. Preview matches is for selection only. The extension’s **Preview form · read only** action inspects visible employer form structure without profile access or form submission. Run Autopilot can submit to real employers after approval. Use a controlled fixture for submission tests.

## Production readiness work

The local service can run with an in-process job cache, or use the optional PostgreSQL and Redis stack with `docker compose up --build`. The stack is loopback-only and persists only public ATS posting data. Its background worker refreshes the 107 configured public boards every 24 hours while the host and Docker services are running, even when the dashboard is closed. See [ARCHITECTURE.md](ARCHITECTURE.md), [DEPLOYMENT.md](DEPLOYMENT.md), [BENCHMARKS.md](BENCHMARKS.md), [TEST-REPORT.md](TEST-REPORT.md), [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md), and [INTERVIEW-PREP.md](INTERVIEW-PREP.md) for storage boundaries, measured local results, verification limits and design notes.

Run `npm run verify:boards` to check configured public ATS listing APIs. Add `-- --update` to save the checked date and observed listing counts in `web/boards.js`. This check reads job-board APIs and never opens an application form.

`requirements-persistence.txt` installs the optional PostgreSQL and Redis adapters. `requirements-load.txt` installs Locust for the synthetic local-only benchmark. The CI workflow runs service-backed PostgreSQL/Redis tests, security audits, a Locust smoke run, and a Docker build. The separate Cloudflare workflow is manual and needs account-specific D1 and OAuth settings before it can deploy.

Read HANDOVER.md for current limits and file locations, PROGRESS.md for milestone status, and TEST-REPORT.md for checks actually run.

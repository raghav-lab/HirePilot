# HirePilot engineering context

Read README.md, HANDOVER.md and TEST-REPORT.md before changing behavior. The user wants a zero-budget, full-time-first job assistant with a dark, accessible dashboard, minimal manual work and clear evidence of submission. Prefer completing work autonomously and reporting results together. The immediate priority is Chrome reliability.

- Keep synthetic test data separate from real profile data. Never commit vault exports, personal contacts, resumes, browser sessions, OAuth tokens or .env files. Do not log raw profile values or PDFs.
- Keep review and submission states distinct. Do not infer success from clicking submit. Avoid duplicate attempts when status is unknown. Keep employer eligibility, login, CAPTCHA, consent and missing answers in human review.
- Use controlled test forms and test accounts. Keep real applications, messages and deployment outside automated checks.
- Edit src/overview.tsx and src/overview.css for the React overview, then rebuild. Other screens use web/ JavaScript and CSS. Do not hand-edit vendored bundles.
- Run bash Verify.command on a fresh Mac. If dependencies already exist, run npm run build, npm test and python3 -m unittest discover -s tests in the active environment. Test the generated worker as shown in Verify.command.
- When changing the extension, check manifest version, website version detection, permitted origins, the packaged file list and download path in hosting/build.py and hosting/service.mjs, plus extension-site.py. Keep backwards compatibility explicit.

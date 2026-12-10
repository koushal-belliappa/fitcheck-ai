# Privacy & Data Handling

FitCheck AI is built with privacy by default:

- **Photos**: User photos are temporary, stored only under random IDs outside the database, stripped of EXIF metadata, served only via short-lived signed URLs, never logged, never sent to providers that train on inputs, and deleted when the try-on job finishes or after 1 hour (whichever comes first).
- **Measurements & Profiles**: Body measurements will be encrypted at rest (Phase 3), versioned per profile, and never included in share links unless explicitly opted in.
- **Data Rights**: Users can view stored data, export all data as JSON, delete all photos immediately, delete individual profiles, or delete their entire account (hard delete within 30 days, photos immediately).
- **Consent & Audit**: Consent records store timestamps and purpose; sign-ins, exports, deletions, and admin actions are written to `audit_log`.
- **Regional Compliance**: Designed to support GDPR and India's Digital Personal Data Protection (DPDP) Act requirements (purpose limitation, minimization, explicit consent, export/erasure).

*(Updated incrementally as Phases 1–6 implement persistence, photo handling, and the Privacy Center.)*

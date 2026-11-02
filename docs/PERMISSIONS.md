# Role and Resource Permissions

The backend central policy module is authoritative. Every list query is scoped before serialization, and every detail/update action performs an object-level check. Unlisted writes are denied by default. This matrix is a compact summary; endpoint-level tests should be generated from the policy declarations.

| Resource / action | Student | Teacher | HOD | Principal | Admin |
|---|---|---|---|---|---|
| Own profile, timetable, attendance, results | Own read; limited profile edits | No | Department read | Institution read | Full |
| Student records | Own only | Assigned classes only | Own department | All departments read | Full |
| Classes, subjects, assignments | No | Assigned scope read | Own department manage/review | Institution read; timetable manage | Full |
| Questions and exams | Eligible exam participation | Assigned classes/subjects create/manage | Own department oversight | Institution monitoring | Oversight/configuration |
| Hidden tests / answer keys | Never | Assigned exam authoring only | Own department oversight where permitted | No routine access | Authorized oversight |
| Timetables | Own view | Assigned view | Own department manage | All departments manage | Full + publish/configure |
| Calendar / announcements | Relevant audience read | Assigned class publish | Own department publish | College-wide publish | Full |
| Feedback | Own history; anonymous visibility per policy | No identifying confidential feedback | Own department, anonymous-safe | All, anonymous-safe | All, anonymous-safe |
| Materials | Assigned classes read/download | Assigned classes manage | Own department oversight | Institution read | Full |
| Reports / exports | Approved own results | Assigned scope | Own department | Institution | Full |
| Users / permissions / audit / system | No | No | Department-scoped people read | Institution monitoring | Full |
| Attendance connector | Own verified record | Authorized assigned scope | Own department overview | Institution overview | Configure/monitor |

## Enforcement requirements

1. Resolve actor role and scope from the authenticated server-side user, never request parameters.
2. Apply scoped querysets to list, search, aggregate, export, and background-job paths.
3. Check both source and destination scope on writes and reassignment operations.
4. Student result and report endpoints return only published/approved results.
5. Student-facing question payloads omit hidden test inputs/outputs and answer keys by construction.
6. Anonymous feedback schema omits student identity; logging must not reintroduce it.
7. Audit sensitive reads such as feedback access and attendance retrieval.

The permission test matrix must cover all five roles against endpoints and include cross-student, unassigned-class, and cross-department denial cases, plus Principal-wide read and Admin management cases.

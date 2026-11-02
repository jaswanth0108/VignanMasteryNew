# Open Decisions

| Topic | Default for demo | Production follow-up |
|---|---|---|
| Hosting | Docker Compose; frontend may use a free tier | Select a VPS/college host for PostgreSQL and Judge0; size from load tests |
| Leaderboard ties | Higher coding marks, then earlier server completion time | Make policy configurable per contest |
| Leaderboard display | Student display name, with configurable privacy policy | Confirm institutional privacy requirements |
| Dark mode | Light theme only; tokens allow future dark theme | Add after accessibility review |
| Attendance | Demo provider, visibly labeled | Written tracker-owner permission and feasibility before enabling Playwright |
| OCR | Feature flag off | Enable only after quality and data-handling review |
| College logo | Placeholder slot | Use supplied official asset |
| Email domain | Placeholder configuration | Configure institutional SMTP credentials and sender policy |
| Admin identity | One shared demo account | Individual named operator accounts in production |

These defaults are implementation choices for a clearly labeled demo, not claims about official college policy or integrations.

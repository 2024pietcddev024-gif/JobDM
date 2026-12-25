# InterviewIQ — Complete Integration Audit

## 1. Integration Map (Frontend → API → Database → Access)

| Module | Frontend Component(s) | Backend API | DB Tables | Auth / Role |
|---|---|---|---|---|
| **Auth & Roles** | `AuthContext.jsx`, `UnifiedAuth.jsx` | `/api/auth/*`, `/api/campus/me` | `users`, `campus_users`, `colleges` | JWT + DB role lookup |
| **College Admin — Notices** | `NoticesTab.jsx` | `/api/campus/admin/notices` | `college_notices`, `notice_recipients` (added in 018), `notifications` (added) | `COLLEGE_ADMIN` |
| **Student/Teacher — Notices Feed** | *(missing before fix)* → `NoticesFeedView.jsx` | `/api/campus/notices`, `/api/campus/notices/:id/read` | `college_notices`, `notice_recipients` | Scoped recipient only |
| **Mentorship & Classes** | `TutorDashboard.jsx`, `StudentConnectionsCard.jsx` | `/api/mentorship/classes*`, `/connections*` | `classes`, `class_members`, `teacher_student_connections` | `TUTOR` / `STUDENT` |
| **Daily Tasks & Assignments** | `TeacherAssignmentsTab.jsx`, `StudentMentorship.jsx`, `TaskPracticeModal.jsx` | `/api/mentorship/assignments*` | `assignments`, `assignment_questions`, `assignment_students`, `question_attempts`, `task_submissions` | Assigned student / owner teacher |
| **Teacher Feedback** | `TeacherStudentProfile.jsx`, `StudentMentorship.jsx` | `/api/mentorship/feedback*` | `teacher_feedback` | Connected teacher / student |
| **Real-Time Chat** | `ChatWorkspace.jsx`, `MentorshipContext.jsx` | `/api/mentorship/conversations*`, `/stream` | `conversations`, `conversation_participants`, `messages` | Participants only |
| **Central Notifications** | `NotificationsView.jsx`, `MentorshipContext.jsx`, `Navbar.jsx` | `/api/mentorship/notifications*`, `/stream` | `notifications` | Recipient owner only |
| **Placement Drives** | `PlacementsTab.jsx`, `StudentJobs.jsx`, `HRDashboard.jsx` | `/api/campus/admin/*`, `/api/campus/jobs*`, `/api/campus/hr/*` | `hr_jobs`, `hr_applications`, `hr_interviews`, `college_partner_companies` | Scoped college / candidate / HR |
| **Placement Readiness** | `PlacementReadinessTab.jsx` | `/api/placement-readiness/*` | `readiness_scoring_configs`, `role_skill_profiles`, `readiness_snapshots`, `training_programs`, `training_participants` | `COLLEGE_ADMIN` / assigned `TUTOR` / own `STUDENT` |

## 2. Root Causes Identified

1. **Notices did not resolve recipients or create notifications**: `POST /api/campus/admin/notices` only inserted into `college_notices`. No recipient resolution, no `notice_recipients` tracking, no `notifications` records, and no real-time emission existed.
2. **Missing Student & Teacher notice feeds**: Zero frontend components outside `NoticesTab.jsx` called `/api/campus/notices`.
3. **Unfiltered `GET /api/campus/notices` endpoint**: Previously returned every notice for `college_id` regardless of `target_type`, `target_department_id`, `target_batch_id`, or publication status.
4. **Missing notice status & read/unread tracking**: `college_notices` lacked `status` (`DRAFT`, `PUBLISHED`, `EXPIRED`, `ARCHIVED`), `published_at`, `target_student_ids`, and a per-user `notice_recipients` table.
5. **Missing RLS on `college_notices`**: Table existed without RLS enabled.
6. **Preserved working systems**: Migration `016` (mentorship, chat, notifications, SSE), Migration `017` (placement readiness & skill gap management), `MentorshipContext`, and `realtimeBus` are intact and reused directly.

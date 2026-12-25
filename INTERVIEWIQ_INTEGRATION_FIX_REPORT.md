# InterviewIQ — Integration Fix Report

## 1. Root Cause of Broken Notices Workflow
- **What was disconnected**: College Admin could create notices in `college_notices`, but publishing never resolved intended recipients, never created `notice_recipients` rows, never created central `notifications` records, and never emitted real-time events. Additionally, zero Student/Teacher frontend views called `/api/campus/notices`, and `GET /api/campus/notices` returned every notice in the college unfiltered.
- **Why**: `college_notices` lacked `status`, `published_at`, `target_student_ids`, and a per-recipient read-tracking table (`notice_recipients`).

## 2. Database & RLS Changes
- Applied **Migration 018** (`server/migrations/018_notices_delivery_and_rls.js`):
  - Added `status` (`DRAFT`, `PUBLISHED`, `EXPIRED`, `ARCHIVED`), `published_at`, and `target_student_ids` JSONB to `college_notices`.
  - Created `notice_recipients` with `UNIQUE (notice_id, user_id)` and indexes on `(user_id, is_read, created_at)` and `(notice_id, is_read)`.
  - Enabled PostgreSQL RLS on `college_notices` and `notice_recipients` (5 policies) and added both tables to the `supabase_realtime` publication.

## 3. Backend API & Service Changes
- Created `server/services/noticeService.js`:
  - `resolveNoticeRecipients`: resolves exact `user_id`s from `campus_users`, `student_enrollments`, `departments`, and `batches` for `ALL`, `ALL_STUDENTS`, `ALL_FACULTY`, `DEPARTMENT`, `BATCH`, and `SELECTED_STUDENTS`.
  - `publishNoticeAndNotify`: transactionally marks notice `PUBLISHED`, inserts idempotent `notice_recipients` rows, creates deduplicated central `notifications` (`dedupe_key = notice:${noticeId}:${userId}`), and pushes real-time SSE `notification` / `notice_published` events via `realtimeBus`.
- Updated `server/routes/campusAdmin.js`:
  - `GET /notices` now returns real `recipient_count`, `read_count`, and `unread_count`.
  - `POST /notices` supports `DRAFT` / `PUBLISHED` and runs `publishNoticeAndNotify` on publish.
  - Added `POST /notices/:id/publish` (idempotent retry) and `POST /notices/:id/archive`.
- Updated `server/routes/campus.js`:
  - `GET /campus/notices` strictly filters by `notice_recipients` for the authenticated user and `status = 'PUBLISHED'`.
  - Added `POST /campus/notices/:id/read` updating both `notice_recipients` and the matching central notification.

## 4. Frontend Integration Changes
- Created `src/components/mentorship/NoticesFeedView.jsx` (All/Unread/Read filters, Mark as Read, real-time SSE refresh, empty states).
- Added **College Notices** tab to `src/pages/StudentCommunication.jsx` and updated `VALID_COMM_TABS` in `src/App.jsx`.
- Updated `src/components/mentorship/NotificationsView.jsx` to route `NOTICE` notifications directly to the Notices feed.
- Updated `src/components/college-admin/NoticesTab.jsx` with `ALL_STUDENTS` / `ALL_FACULTY` audience options and real recipient/read/unread counts.

## 5. Preserved Systems & Remaining Notes
- Preserved Migration `016` (Teacher–Student mentorship, chat, SSE, notifications) and Migration `017` (Placement Readiness & Skill Gap Management) intact.
- For multi-instance/serverless deployments (e.g., Vercel), `college_notices` and `notice_recipients` are now added to `supabase_realtime` so database persistence remains the source of truth even when in-memory SSE events are unavailable.

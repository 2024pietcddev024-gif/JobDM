import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import db from './db.js';
import { getJwtSecret } from './config/jwt.js';
import { bulkProvisionUsers } from './services/bulkProvisioningService.js';

console.log('================================================================');
console.log('🧪 RUNNING COMPREHENSIVE COLLEGE ADMIN SYSTEM TEST SUITE');
console.log('================================================================');

let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✅ [PASS] ${message}`);
    passedTests++;
  } else {
    console.error(`❌ [FAIL] ${message}`);
    failedTests++;
  }
}

async function runTestSuite() {
  try {
    // 1. SETUP TWO SEPARATE INSTITUTIONS (College Alpha & College Beta) FOR MULTI-TENANCY TESTS
    console.log('\n--- 1. SETTING UP DUAL COLLEGES FOR MULTI-TENANCY TESTING ---');
    
    // Clean up existing test colleges if any
    await db.query("DELETE FROM colleges WHERE code IN ('TEST_COL_A', 'TEST_COL_B')");

    const colARes = await db.query(`
      INSERT INTO colleges (name, code, official_email_domain, status, created_at, updated_at)
      VALUES ('Alpha Institute of Tech', 'TEST_COL_A', 'alpha.edu', 'ACTIVE', NOW(), NOW())
      RETURNING *
    `);
    const collegeA = colARes.rows[0];

    const colBRes = await db.query(`
      INSERT INTO colleges (name, code, official_email_domain, status, created_at, updated_at)
      VALUES ('Beta State University', 'TEST_COL_B', 'beta.edu', 'ACTIVE', NOW(), NOW())
      RETURNING *
    `);
    const collegeB = colBRes.rows[0];

    assert(collegeA.id && collegeB.id, 'Both College A and College B registered successfully');

    // Create Admin User for College A
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash('Admin@2026', salt);

    await db.query("DELETE FROM users WHERE email IN ('admin_a@alpha.edu', 'admin_b@beta.edu', 'student_a@alpha.edu', 'tutor_a@alpha.edu')");

    const adminARes = await db.query(`
      INSERT INTO users (full_name, email, password_hash, college_email_verified)
      VALUES ('Admin Alpha', 'admin_a@alpha.edu', $1, true)
      RETURNING id, email
    `, [hash]);
    const adminA = adminARes.rows[0];

    await db.query(`
      INSERT INTO campus_users (user_id, college_id, system_role, status)
      VALUES ($1, $2, 'COLLEGE_ADMIN', 'ACTIVE')
    `, [adminA.id, collegeA.id]);

    // Create Admin User for College B
    const adminBRes = await db.query(`
      INSERT INTO users (full_name, email, password_hash, college_email_verified)
      VALUES ('Admin Beta', 'admin_b@beta.edu', $1, true)
      RETURNING id, email
    `, [hash]);
    const adminB = adminBRes.rows[0];

    await db.query(`
      INSERT INTO campus_users (user_id, college_id, system_role, status)
      VALUES ($1, $2, 'COLLEGE_ADMIN', 'ACTIVE')
    `, [adminB.id, collegeB.id]);

    // Create Student & Tutor in College A
    const studentARes = await db.query(`
      INSERT INTO users (full_name, email, password_hash, college_email_verified)
      VALUES ('Student One', 'student_a@alpha.edu', $1, true)
      RETURNING id, email
    `, [hash]);
    const studentA = studentARes.rows[0];

    await db.query(`
      INSERT INTO campus_users (user_id, college_id, system_role, status)
      VALUES ($1, $2, 'STUDENT', 'ACTIVE')
    `, [studentA.id, collegeA.id]);

    const tutorARes = await db.query(`
      INSERT INTO users (full_name, email, password_hash, college_email_verified)
      VALUES ('Professor One', 'tutor_a@alpha.edu', $1, true)
      RETURNING id, email
    `, [hash]);
    const tutorA = tutorARes.rows[0];

    await db.query(`
      INSERT INTO campus_users (user_id, college_id, system_role, status)
      VALUES ($1, $2, 'TUTOR', 'ACTIVE')
    `, [tutorA.id, collegeA.id]);

    assert(adminA.id && adminB.id && studentA.id && tutorA.id, 'Campus user roles provisioned for College A and College B');

    // 2. TEST DEPARTMENT CRUD & HEAD ASSIGNMENT
    console.log('\n--- 2. DEPARTMENT MANAGEMENT CRUD ---');
    const deptRes = await db.query(`
      INSERT INTO departments (college_id, name, code, head_user_id, head_name)
      VALUES ($1, 'Computer Science', 'CS_A', $2, 'Professor One')
      RETURNING *
    `, [collegeA.id, tutorA.id]);
    const deptA = deptRes.rows[0];

    assert(deptA.id && deptA.code === 'CS_A', 'Department created with HOD assignment');

    // Update department
    const deptUpdate = await db.query(`
      UPDATE departments SET name = 'Computer Science & AI', updated_at = NOW()
      WHERE id = $1 AND college_id = $2
      RETURNING *
    `, [deptA.id, collegeA.id]);
    assert(deptUpdate.rows[0].name === 'Computer Science & AI', 'Department updated successfully');

    // 3. TEST BATCH MANAGEMENT & SECTION SUPPORT
    console.log('\n--- 3. BATCH & SECTION MANAGEMENT ---');
    const batchRes = await db.query(`
      INSERT INTO batches (college_id, department_id, name, academic_year, section, status)
      VALUES ($1, $2, 'CSE 2026 Cohort', '2026-2027', 'Section B', 'ACTIVE')
      RETURNING *
    `, [collegeA.id, deptA.id]);
    const batchA = batchRes.rows[0];

    assert(batchA.id && batchA.section === 'Section B', 'Batch created with explicit section assignment');

    // Assign Tutor with Subject to Batch
    const assignTutorRes = await db.query(`
      INSERT INTO batch_tutors (batch_id, tutor_user_id, subject)
      VALUES ($1, $2, 'Advanced Algorithms')
      RETURNING *
    `, [batchA.id, tutorA.id]);
    assert(assignTutorRes.rows[0].subject === 'Advanced Algorithms', 'Tutor assigned to batch with designated subject');

    // Enroll Student into Batch
    const enrollStudentRes = await db.query(`
      INSERT INTO student_enrollments (batch_id, student_user_id, section, roll_number, status)
      VALUES ($1, $2, 'Section B', '2026CS001', 'ACTIVE')
      RETURNING *
    `, [batchA.id, studentA.id]);
    assert(enrollStudentRes.rows[0].roll_number === '2026CS001', 'Student enrolled into batch with section & roll number');

    // 4. TEST MULTI-TENANT ISOLATION & CROSS-COLLEGE RESTRICTIONS
    console.log('\n--- 4. MULTI-TENANCY STRICT ISOLATION ---');
    // Admin B attempting to read College A department
    const crossDeptQuery = await db.query(`
      SELECT * FROM departments WHERE id = $1 AND college_id = $2
    `, [deptA.id, collegeB.id]);
    assert(crossDeptQuery.rows.length === 0, 'Cross-College Isolation: Admin B query for College A department returns 0 rows');

    // Admin B attempting to read College A batches
    const crossBatchQuery = await db.query(`
      SELECT * FROM batches WHERE id = $1 AND college_id = $2
    `, [batchA.id, collegeB.id]);
    assert(crossBatchQuery.rows.length === 0, 'Cross-College Isolation: Admin B query for College A batch returns 0 rows');

    // Admin B attempting to read College A students
    const crossStudentQuery = await db.query(`
      SELECT cu.* FROM campus_users cu
      WHERE cu.user_id = $1 AND cu.college_id = $2
    `, [studentA.id, collegeB.id]);
    assert(crossStudentQuery.rows.length === 0, 'Cross-College Isolation: Admin B query for College A student returns 0 rows');

    // 5. TEST PLACEMENT DRIVES, APPLICATIONS & INTERVIEWS
    console.log('\n--- 5. PLACEMENT DRIVES, JOBS & APPLICATIONS ---');
    // Partner Company
    const compRes = await db.query(`
      INSERT INTO college_partner_companies (college_id, company_name, industry, tier, is_approved, approval_status)
      VALUES ($1, 'TechCorp Global', 'Software', 'TIER_1', true, 'APPROVED')
      RETURNING *
    `, [collegeA.id]);
    const companyA = compRes.rows[0];
    assert(companyA.id && companyA.company_name === 'TechCorp Global', 'Partner Company created and approved');

    // Placement Drive
    const jobRes = await db.query(`
      INSERT INTO hr_jobs (college_id, creator_id, partner_company_id, company_name, title, target_domain, min_cgpa, status)
      VALUES ($1, $2, $3, $4, 'Associate Software Engineer', 'SOFTWARE_DEVELOPMENT', 6.5, 'OPEN')
      RETURNING *
    `, [collegeA.id, adminA.id, companyA.id, companyA.company_name]);
    const jobA = jobRes.rows[0];
    assert(jobA.id && jobA.title === 'Associate Software Engineer', 'Campus Placement Drive published');

    // Student Application
    const appRes = await db.query(`
      INSERT INTO hr_applications (job_id, candidate_id, status)
      VALUES ($1, $2, 'APPLIED')
      RETURNING *
    `, [jobA.id, studentA.id]);
    const applicationA = appRes.rows[0];
    assert(applicationA.id && applicationA.status === 'APPLIED', 'Student application recorded');

    // Application Status Transition to SHORTLISTED
    const appUpdated = await db.query(`
      UPDATE hr_applications SET status = 'SHORTLISTED', updated_at = NOW() WHERE id = $1 RETURNING *
    `, [applicationA.id]);
    assert(appUpdated.rows[0].status === 'SHORTLISTED', 'Candidate shortlisted for interview');

    // Interview Scheduling
    const intRes = await db.query(`
      INSERT INTO hr_interviews (application_id, interviewer_id, schedule_time, stage, status, feedback)
      VALUES ($1, $2, NOW() + INTERVAL '2 DAYS', 'ROUND_1', 'SCHEDULED', 'Campus Placement Round 1')
      RETURNING *
    `, [applicationA.id, adminA.id]);
    assert(intRes.rows[0].stage === 'ROUND_1' && intRes.rows[0].status === 'SCHEDULED', 'Campus interview scheduled');

    // 6. TEST NOTICES & ANNOUNCEMENTS
    console.log('\n--- 6. NOTICES & TARGETED BROADCASTS ---');
    const noticeRes = await db.query(`
      INSERT INTO college_notices (college_id, author_id, title, content, category, target_type, target_department_id, priority)
      VALUES ($1, $2, 'TechCorp Placement Drive Guidelines', 'All eligible 2026 students must report at 9 AM.', 'PLACEMENT', 'DEPARTMENT', $3, 'HIGH')
      RETURNING *
    `, [collegeA.id, adminA.id, deptA.id]);
    const noticeA = noticeRes.rows[0];

    assert(noticeA.id && noticeA.category === 'PLACEMENT' && noticeA.priority === 'HIGH', 'Notice published with department targeting');

    // 7. TEST AUDIT LOGS & SETTINGS
    console.log('\n--- 7. AUDIT LOGS & INSTITUTIONAL SETTINGS ---');
    const auditRes = await db.query(`
      INSERT INTO audit_logs (college_id, actor_id, action, target_entity, target_id, details)
      VALUES ($1, $2, 'DRIVE_PUBLISHED', 'hr_jobs', $3, '{"title": "Associate Software Engineer"}'::jsonb)
      RETURNING *
    `, [collegeA.id, adminA.id, jobA.id]);
    assert(auditRes.rows[0].action === 'DRIVE_PUBLISHED', 'Administrative audit event recorded in audit_logs');

    // Update college settings
    const colUpdate = await db.query(`
      UPDATE colleges
      SET address = 'Tech City Campus', website = 'https://alpha.edu', data_retention_days = 730
      WHERE id = $1
      RETURNING address, website, data_retention_days
    `, [collegeA.id]);
    assert(colUpdate.rows[0].data_retention_days === 730, 'Institutional profile and data retention settings updated');

    // 8. TEST BULK PROVISIONING (VALID, INVALID & DUPLICATE RECORDS)
    console.log('\n--- 8. BULK ONBOARDING WITH VALID, INVALID & DUPLICATE RECORDS ---');
    const bulkList = [
      // Valid Student 1
      { name: 'Bulk Student Alpha', email: 'bulk_a@alpha.edu', role: 'STUDENT', roll_number: '2026CS101', department: 'Computer Science', batch: 'CSE 2026 Cohort' },
      // Valid Student 2
      { name: 'Bulk Student Beta', email: 'bulk_b@alpha.edu', role: 'STUDENT', roll_number: '2026CS102', department: 'Computer Science', batch: 'CSE 2026 Cohort' },
      // Invalid row (missing email)
      { name: 'Bulk Invalid Student', email: '', role: 'STUDENT', department: 'Computer Science' },
      // Teacher
      { name: 'Bulk Teacher One', email: 'prof_bulk@alpha.edu', role: 'TUTOR', department: 'Computer Science' }
    ];

    const bulkResult = await bulkProvisionUsers(collegeA.id, adminA.id, bulkList, {
      forcePasswordChange: true,
      autoCreateDepartmentsAndBatches: true
    });

    assert(bulkResult.summary.totalSubmitted === 4, 'Bulk provisioning received all 4 roster rows');
    assert(bulkResult.summary.successfulCount === 3, 'Valid rows successfully created (2 students + 1 tutor)');
    assert(bulkResult.summary.failedCount === 1, 'Invalid record detected and tracked in error report');

    // 9. CLEAN UP TEST DATA
    console.log('\n--- 9. CLEANING UP TEST FIXTURES ---');
    await db.query("DELETE FROM colleges WHERE code IN ('TEST_COL_A', 'TEST_COL_B')");
    await db.query("DELETE FROM users WHERE email IN ('admin_a@alpha.edu', 'admin_b@beta.edu', 'student_a@alpha.edu', 'tutor_a@alpha.edu', 'bulk_a@alpha.edu', 'bulk_b@alpha.edu', 'prof_bulk@alpha.edu')");
    console.log('Test fixtures cleaned up.');

    console.log('\n================================================================');
    console.log(`TEST RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
    console.log('================================================================');

    if (failedTests > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error('Test Suite encountered unhandled exception:', err);
    process.exit(1);
  }
}

runTestSuite();

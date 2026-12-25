import nodemailer from 'nodemailer';

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user, pass }
  });
}

/**
 * Send a secure onboarding invitation email.
 * Never logs raw invitation tokens or SMTP credentials.
 * Returns truthful delivery status — never reports delivered if SMTP is unconfigured or fails.
 */
export async function sendInvitationEmail({ to, fullName, role, collegeName, activationToken, expiresAt }) {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      sent: false,
      status: 'UNCONFIGURED',
      reason: 'SMTP credentials are not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS).'
    };
  }

  const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const activationUrl = `${baseUrl}/activate-invite?token=${encodeURIComponent(activationToken)}`;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const expiryText = expiresAt ? new Date(expiresAt).toUTCString() : '72 hours';

  try {
    await transporter.sendMail({
      from,
      to,
      subject: `You are invited to ${collegeName || 'InterviewIQ'} (${role})`,
      text: [
        `Hello ${fullName},`,
        '',
        `You have been invited to join ${collegeName || 'InterviewIQ'} with the role: ${role}.`,
        `Activate your account and set your password using the link below:`,
        activationUrl,
        '',
        `This link is single-use and expires on: ${expiryText}.`,
        'If you did not expect this invitation, you can safely ignore this email.'
      ].join('\n')
    });

    return { sent: true, status: 'SENT' };
  } catch (err) {
    console.error('[emailService] Invitation delivery failed:', err.message);
    return {
      sent: false,
      status: 'FAILED',
      reason: err.message || 'SMTP delivery failed'
    };
  }
}

/**
 * Send a password reset email.
 * Preserved for campusAdmin.js compatibility.
 */
export async function sendPasswordResetEmail(to, resetLinkOrToken, recipientName = 'User') {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      sent: false,
      status: 'UNCONFIGURED',
      reason: 'SMTP credentials are not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS).'
    };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  try {
    await transporter.sendMail({
      from,
      to,
      subject: 'InterviewIQ — Password Reset Instructions',
      text: [
        `Hello ${recipientName},`,
        '',
        'A password reset was requested for your InterviewIQ account.',
        `Reset details: ${resetLinkOrToken}`,
        '',
        'If you did not request this, please ignore this email.'
      ].join('\n')
    });
    return { sent: true, status: 'SENT' };
  } catch (err) {
    console.error('[emailService] Password reset delivery failed:', err.message);
    return { sent: false, status: 'FAILED', reason: err.message || 'SMTP delivery failed' };
  }
}

export default { sendInvitationEmail, sendPasswordResetEmail };

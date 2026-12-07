const env = require('../src/config/env');
const emailService = require('../src/emails/emailService');
const emailTemplates = require('../src/emails/emailTemplates');

async function sendTestEmail() {
  const recipient = (process.argv[2] || '').trim();
  if (!recipient || !recipient.includes('@')) {
    console.error('Usage: npm run brevo:test -- your-email@example.com');
    process.exitCode = 1;
    return;
  }

  console.log('\n=== AURELIA & CO. Live Brevo Delivery Test ===');
  const validation = env.validateBrevoConfig(env);
  if (!validation.valid) {
    validation.errors.forEach((issue) => console.error(` - ${issue}`));
    process.exitCode = 1;
    return;
  }

  try {
    await emailService.verifyBrevoAccount();
    const mail = emailTemplates.passwordResetConfirmationEmail({ name: 'Atelier Verification Tester' });
    const result = await emailService.sendMail({
      to: recipient,
      toName: 'Atelier Verification Tester',
      subject: `${env.brevo.senderName} — Brevo API Delivery Verification`,
      html: mail.html,
      text: mail.text,
    });
    console.log('Status    : ACCEPTED BY BREVO');
    console.log(`MessageId : ${result.messageId || '(none)'}`);
  } catch (err) {
    console.error('Delivery failed:', err.code, err.message);
    process.exitCode = 1;
  }
}

sendTestEmail();

const env = require('../src/config/env');
const emailService = require('../src/emails/emailService');

async function checkBrevo() {
  console.log('\n=== AURELIA & CO. Brevo API Check ===');
  console.log(`API Base URL : ${env.brevo.apiBaseUrl}`);
  console.log(`Sender       : ${env.brevo.senderName} <${env.brevo.senderEmail || '(not set)'}>`);
  console.log(`API Key      : ${env.brevo.apiKey ? 'SET (hidden)' : '(not set)'}`);

  const validation = env.validateBrevoConfig(env);
  if (!validation.valid) {
    console.error('\nConfiguration Error(s):');
    validation.errors.forEach((issue) => console.error(` - ${issue}`));
    process.exitCode = 1;
    return;
  }

  try {
    const status = await emailService.verifyBrevoAccount();
    console.log('\nStatus       : BREVO API AUTHENTICATED');
    console.log(`Account      : ${status.email}`);
    console.log(`Plan         : ${status.plan}`);
  } catch (err) {
    console.error('\nStatus       : BREVO AUTHENTICATION FAILED');
    console.error(`Error Code   : ${err.code || 'UNKNOWN'}`);
    console.error(`Message      : ${err.message}`);
    process.exitCode = 1;
  }
}

checkBrevo();

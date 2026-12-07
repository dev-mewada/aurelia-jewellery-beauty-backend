const brand = require('../config/brand');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout({ title, subtitle, bodyHtml }) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#F5EFE6;color:#202020;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5EFE6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#FFFFFF;border:1px solid #E5DCCD;">
          <tr>
            <td style="background:#202020;padding:28px 32px;text-align:center;">
              <div style="font-size:22px;letter-spacing:0.26em;color:#F5EFE6;font-weight:600;">${escapeHtml(brand.name)}</div>
              <div style="font-size:11px;letter-spacing:0.18em;color:#C6A46A;margin-top:6px;text-transform:uppercase;">${escapeHtml(brand.tagline)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:500;color:#202020;">${escapeHtml(title)}</h1>
              ${subtitle ? `<p style="margin:0 0 24px;font-size:14px;color:#49372F;">${escapeHtml(subtitle)}</p>` : ''}
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background:#F5EFE6;border-top:1px solid #E5DCCD;font-size:12px;color:#49372F;text-align:center;">
              ${escapeHtml(brand.name)} · Fine Jewellery &amp; Botanical Beauty<br />
              Need assistance? Contact ${escapeHtml(brand.supportEmail)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function otpVerificationEmail({ name, otp, purpose }) {
  const isReset = purpose === 'forgot_password';
  const title = isReset ? 'Password Reset Verification Code' : 'Verify Your Email Address';
  const subtitle = isReset
    ? 'Use this one-time code to reset your account password.'
    : `Welcome to ${brand.name}. Confirm your email to activate your account.`;

  const html = wrapLayout({
    title,
    subtitle,
    bodyHtml: `
      <p style="font-size:15px;line-height:1.6;margin:0 0 20px;">Dear ${escapeHtml(name || 'Client')},</p>
      <div style="background:#F5EFE6;border:1px solid #C6A46A;padding:20px;text-align:center;margin:0 0 24px;">
        <div style="font-size:11px;letter-spacing:0.2em;color:#49372F;text-transform:uppercase;margin-bottom:8px;">One-Time Passcode</div>
        <div style="font-size:32px;letter-spacing:0.35em;font-weight:700;color:#202020;">${escapeHtml(otp)}</div>
      </div>
      <p style="font-size:13px;line-height:1.6;color:#49372F;margin:0;">
        This code expires in <strong>5 minutes</strong> and allows up to 5 attempts. If you did not request this, you may safely ignore this message.
      </p>
    `,
  });

  const text = `${brand.name} — ${title}\nYour verification code is: ${otp}\nIt expires in 5 minutes.`;
  return { subject: `${brand.name} — ${title}`, html, text };
}

function passwordResetConfirmationEmail({ name }) {
  const html = wrapLayout({
    title: 'Password Updated Successfully',
    subtitle: 'Your account security credentials have been updated.',
    bodyHtml: `
      <p style="font-size:15px;line-height:1.6;margin:0 0 16px;">Dear ${escapeHtml(name || 'Client')},</p>
      <p style="font-size:14px;line-height:1.6;color:#49372F;margin:0;">
        Your ${escapeHtml(brand.name)} password was successfully changed. If you did not authorize this change, please contact concierge support immediately.
      </p>
    `,
  });
  return {
    subject: `${brand.name} — Password Reset Confirmation`,
    html,
    text: `Your ${brand.name} password has been updated successfully.`,
  };
}

function orderConfirmationEmail({ name, orderNumber, totalAmount, paymentMethod, items = [] }) {
  const itemRows = items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #EFE7DA;font-size:14px;">${escapeHtml(item.product_name_snapshot)} × ${Number(item.quantity)}</td>
        <td align="right" style="padding:10px 0;border-bottom:1px solid #EFE7DA;font-size:14px;">₹${Number(item.line_total).toFixed(2)}</td>
      </tr>`
    )
    .join('');

  const html = wrapLayout({
    title: 'Order Confirmed',
    subtitle: `Order ${orderNumber}`,
    bodyHtml: `
      <p style="font-size:15px;line-height:1.6;margin:0 0 18px;">Thank you, ${escapeHtml(name || 'Client')}. We have received your order.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
        ${itemRows}
        <tr>
          <td style="padding:14px 0 0;font-weight:700;font-size:15px;">Total (${escapeHtml(paymentMethod)})</td>
          <td align="right" style="padding:14px 0 0;font-weight:700;font-size:15px;color:#49372F;">₹${Number(totalAmount).toFixed(2)}</td>
        </tr>
      </table>
      <p style="font-size:13px;color:#49372F;margin:0;">You can track live order progress anytime from your My Orders page.</p>
    `,
  });

  return {
    subject: `${brand.name} — Order Confirmation (${orderNumber})`,
    html,
    text: `Thank you for your order ${orderNumber}. Total: ₹${Number(totalAmount).toFixed(2)} (${paymentMethod}).`,
  };
}

function orderStatusUpdateEmail({ name, orderNumber, status }) {
  const html = wrapLayout({
    title: 'Order Status Update',
    subtitle: `Order ${orderNumber}`,
    bodyHtml: `
      <p style="font-size:15px;line-height:1.6;margin:0 0 16px;">Dear ${escapeHtml(name || 'Client')},</p>
      <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">
        Your order <strong>${escapeHtml(orderNumber)}</strong> status is now:
        <span style="display:inline-block;padding:4px 10px;background:#F5EFE6;border:1px solid #C6A46A;text-transform:uppercase;font-size:12px;letter-spacing:0.12em;">${escapeHtml(status)}</span>
      </p>
    `,
  });
  return {
    subject: `${brand.name} — Order ${orderNumber} is now ${status}`,
    html,
    text: `Your order ${orderNumber} status is now ${status}.`,
  };
}

function adminNewOrderNotificationEmail({ orderNumber, customerEmail, totalAmount }) {
  const html = wrapLayout({
    title: 'New Customer Order Received',
    subtitle: `Order ${orderNumber}`,
    bodyHtml: `
      <p style="font-size:14px;line-height:1.6;margin:0 0 12px;">A new order has been placed on ${escapeHtml(brand.name)}.</p>
      <p style="font-size:14px;margin:0;">
        <strong>Order:</strong> ${escapeHtml(orderNumber)}<br />
        <strong>Customer:</strong> ${escapeHtml(customerEmail)}<br />
        <strong>Total:</strong> ₹${Number(totalAmount).toFixed(2)}
      </p>
    `,
  });
  return {
    subject: `[Admin Alert] New Order ${orderNumber}`,
    html,
    text: `New order ${orderNumber} from ${customerEmail}. Total: ₹${Number(totalAmount).toFixed(2)}.`,
  };
}

module.exports = {
  otpVerificationEmail,
  passwordResetConfirmationEmail,
  orderConfirmationEmail,
  orderStatusUpdateEmail,
  adminNewOrderNotificationEmail,
};

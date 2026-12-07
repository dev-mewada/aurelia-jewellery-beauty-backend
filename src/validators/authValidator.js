const { z } = require('zod');

const emailField = z.string().trim().email('Please provide a valid email address.').toLowerCase().max(191);
const passwordField = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password is too long.')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.');

const otpField = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code.');

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120),
  email: emailField,
  phone: z
    .string()
    .trim()
    .regex(/^[+\d\s()-]{7,20}$/, 'Please enter a valid phone number.')
    .optional()
    .or(z.literal('')),
  password: passwordField,
});

const verifyOtpSchema = z.object({
  email: emailField,
  otp: otpField,
});

const resendOtpSchema = z.object({
  email: emailField,
  purpose: z.enum(['register', 'forgot_password']).default('register'),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required.').max(128),
});

const forgotPasswordSchema = z.object({
  email: emailField,
});

const resetPasswordSchema = z.object({
  email: emailField,
  otp: otpField,
  newPassword: passwordField,
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d\s()-]{7,20}$/, 'Please enter a valid phone number.')
    .optional()
    .or(z.literal('')),
});

module.exports = {
  registerSchema,
  verifyOtpSchema,
  resendOtpSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
};

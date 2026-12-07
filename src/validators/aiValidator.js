const { z } = require('zod');
const { optionalPositiveNum } = require('./helpers');

const assistantMessageSchema = z.object({
  message: z.string().trim().min(2, 'Please enter your question.').max(600),
  sessionKey: z.string().trim().min(4).max(120).optional(),
});

const beautyFinderSchema = z.object({
  skinType: z.enum(['oily', 'dry', 'combination', 'sensitive', 'normal', 'all']).default('all'),
  concern: z.string().trim().min(2).max(140),
  preferredCategory: z
    .enum(['skincare', 'face-wash', 'face-cream', 'moisturizers', 'serums', 'sunscreen', 'makeup', 'any'])
    .default('any'),
  maxBudget: optionalPositiveNum,
  fragranceFree: z.boolean().optional().default(false),
});

const newsletterSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase().max(191),
});

module.exports = {
  assistantMessageSchema,
  beautyFinderSchema,
  newsletterSchema,
};

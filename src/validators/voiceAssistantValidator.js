const { z } = require('zod');

const SUPPORTED_LANGUAGES = ['en', 'hi', 'hinglish'];
const ALLOWED_VOICE_ACTIONS = ['add_to_cart', 'remove_from_cart', 'update_cart_qty'];

const voiceMessageSchema = z.object({
  message: z
    .string({ required_error: 'Voice or text message is required.' })
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(500, 'Message cannot exceed 500 characters.'),
  language: z.enum(SUPPORTED_LANGUAGES).optional().default('en'),
  sessionKey: z.string().trim().min(1).max(120).optional(),
  currentProductSlug: z.string().trim().min(1).max(180).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().max(400),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

const voiceActionSchema = z.object({
  action: z.enum(ALLOWED_VOICE_ACTIONS, {
    errorMap: () => ({ message: 'Action is not permitted via voice concierge.' }),
  }),
  language: z.enum(SUPPORTED_LANGUAGES).optional().default('en'),
  productId: z.coerce.number().int().positive().optional(),
  variantId: z.coerce.number().int().positive().nullable().optional(),
  itemId: z.coerce.number().int().positive().optional(),
  quantity: z.coerce.number().int().min(0).max(20).optional().default(1),
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Explicit confirmation is required before modifying your bag.' }),
  }),
  requestId: z.string().trim().min(4).max(120).optional(),
});

module.exports = {
  SUPPORTED_LANGUAGES,
  ALLOWED_VOICE_ACTIONS,
  voiceMessageSchema,
  voiceActionSchema,
};

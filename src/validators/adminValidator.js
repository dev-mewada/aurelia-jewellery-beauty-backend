const { z } = require('zod');
const { nullablePositiveNum, nullablePositiveInt, optionalNonNegativeInt } = require('./helpers');

const couponSchema = z.object({
  code: z.string().trim().min(2).max(60).toUpperCase(),
  description: z.string().trim().max(255).optional().nullable(),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.coerce.number().positive(),
  minOrderAmount: z.coerce.number().min(0).default(0),
  maxDiscountAmount: nullablePositiveNum,
  usageLimit: nullablePositiveInt,
  startsAt: z.string().trim().optional().nullable(),
  expiresAt: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

const bannerSchema = z.object({
  title: z.string().trim().min(2).max(180),
  subtitle: z.string().trim().max(300).optional().nullable(),
  placement: z.enum(['hero', 'editorial', 'department', 'announcement']).default('editorial'),
  imageUrl: z.string().trim().url().max(600).optional().nullable().or(z.literal('')),
  ctaLabel: z.string().trim().max(80).optional().nullable(),
  ctaLink: z.string().trim().max(255).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().optional().default(true),
});

const inventoryAdjustSchema = z.object({
  productId: z.coerce.number().int().positive(),
  variantId: z.coerce.number().int().positive().optional().nullable(),
  quantityDelta: z.coerce.number().int().refine((n) => n !== 0, 'Delta cannot be zero.'),
  lowStockThreshold: optionalNonNegativeInt,
  note: z.string().trim().max(255).optional().default('Manual inventory adjustment'),
});

const reviewModerationSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']),
});

module.exports = {
  couponSchema,
  bannerSchema,
  inventoryAdjustSchema,
  reviewModerationSchema,
};

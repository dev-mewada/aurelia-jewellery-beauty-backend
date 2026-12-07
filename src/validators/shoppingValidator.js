const { z } = require('zod');

const cartAddSchema = z.object({
  productId: z.coerce.number().int().positive(),
  variantId: z.coerce.number().int().positive().optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(20).default(1),
});

const cartUpdateSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(20),
});

const addressSchema = z.object({
  label: z.string().trim().min(1).max(60).default('Home'),
  recipientName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^[+\d\s()-]{7,20}$/, 'Enter a valid phone number.'),
  line1: z.string().trim().min(4).max(255),
  line2: z.string().trim().max(255).optional().nullable().or(z.literal('')),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(4).max(30),
  country: z.string().trim().min(2).max(80).default('India'),
  isDefault: z.boolean().optional().default(false),
});

const couponValidateSchema = z.object({
  code: z.string().trim().min(2).max(60).toUpperCase(),
  subtotal: z.coerce.number().min(0).optional(),
});

const checkoutSchema = z.object({
  addressId: z.coerce.number().int().positive().optional(),
  shippingAddress: addressSchema.optional(),
  couponCode: z.string().trim().max(60).toUpperCase().optional().nullable().or(z.literal('')),
  paymentMethod: z.enum(['COD', 'RAZORPAY']).default('COD'),
  customerNotes: z.string().trim().max(500).optional().default(''),
});

const orderStatusSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned']),
  reason: z.string().trim().max(300).optional(),
});

module.exports = {
  cartAddSchema,
  cartUpdateSchema,
  addressSchema,
  couponValidateSchema,
  checkoutSchema,
  orderStatusSchema,
};

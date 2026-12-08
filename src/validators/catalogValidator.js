const { z } = require('zod');
const {
  optionalNonNegativeNum,
  nullablePositiveNum,
  nullablePositiveInt,
} = require('./helpers');

const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(12),
  q: z.string().trim().max(160).optional(),
  category: z.string().trim().max(150).optional(),
  department: z.enum(['jewellery', 'accessories', 'beauty']).optional(),
  minPrice: optionalNonNegativeNum,
  maxPrice: optionalNonNegativeNum,
  material: z.string().trim().max(120).optional(),
  skinType: z.string().trim().max(120).optional(),
  color: z.string().trim().max(80).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  featured: z.enum(['true', 'false']).optional(),
  bestSeller: z.enum(['true', 'false']).optional(),
  newArrival: z.enum(['true', 'false']).optional(),
  prioritizeDepartment: z.enum(['true', 'false']).optional(),
  sort: z
    .enum(['newest', 'price_asc', 'price_desc', 'rating_desc', 'popular'])
    .default('newest'),
});

const imageItemSchema = z.object({
  imageUrl: z.string().trim().url('Image URL must be a valid URL.').max(600),
  altText: z.string().trim().max(220).optional().default(''),
  isPrimary: z.boolean().optional().default(false),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
});

const variantItemSchema = z.object({
  sku: z.string().trim().min(2).max(90),
  variantName: z.string().trim().min(1).max(140),
  color: z.string().trim().max(80).optional().nullable(),
  size: z.string().trim().max(80).optional().nullable(),
  material: z.string().trim().max(140).optional().nullable(),
  weight: z.string().trim().max(60).optional().nullable(),
  price: nullablePositiveNum,
  salePrice: nullablePositiveNum,
  stockQuantity: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().optional().default(true),
});

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(200),
  slug: z.string().trim().min(2).max(220).optional(),
  sku: z.string().trim().min(2).max(80),
  shortDescription: z.string().trim().max(400).optional().nullable(),
  description: z.string().trim().min(10).max(10000),
  categoryId: z.coerce.number().int().positive(),
  subcategoryId: nullablePositiveInt,
  brand: z.string().trim().min(1).max(120).default('AURELIA & CO.'),
  price: z.coerce.number().positive('Price must be greater than 0.'),
  salePrice: nullablePositiveNum,
  stockQuantity: z.coerce.number().int().min(0).default(0),
  attributes: z.record(z.any()).optional().nullable(),
  color: z.string().trim().max(80).optional().nullable(),
  size: z.string().trim().max(80).optional().nullable(),
  material: z.string().trim().max(140).optional().nullable(),
  weight: z.string().trim().max(60).optional().nullable(),
  skinType: z.string().trim().max(120).optional().nullable(),
  ingredients: z.string().trim().max(4000).optional().nullable(),
  usageInstructions: z.string().trim().max(4000).optional().nullable(),
  tags: z.array(z.string().trim().max(50)).optional().nullable(),
  isFeatured: z.boolean().optional().default(false),
  isBestSeller: z.boolean().optional().default(false),
  isNewArrival: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  seoTitle: z.string().trim().max(180).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  images: z.array(imageItemSchema).optional().default([]),
  variants: z.array(variantItemSchema).optional().default([]),
});

const updateProductSchema = createProductSchema.partial();

const createCategorySchema = z.object({
  parentId: z.coerce.number().int().positive().optional().nullable(),
  department: z.enum(['jewellery', 'accessories', 'beauty']),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  imageUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal('')),
  displayOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().optional().default(true),
  seoTitle: z.string().trim().max(180).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
});

const updateCategorySchema = createCategorySchema.partial();

const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(160).optional().default(''),
  comment: z.string().trim().min(5, 'Review comment must be at least 5 characters.').max(2000),
});

module.exports = {
  productQuerySchema,
  createProductSchema,
  updateProductSchema,
  createCategorySchema,
  updateCategorySchema,
  reviewSchema,
};

const db = require('../config/db');

async function listCategories({ includeInactive = false, department = null } = {}) {
  const conditions = [];
  const params = [];

  if (!includeInactive) {
    conditions.push('c.is_active = 1');
  }
  if (department) {
    conditions.push('c.department = ?');
    params.push(department);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return db.query(
    `SELECT c.id, c.parent_id, c.department, c.name, c.slug, c.description, c.image_url,
            c.display_order, c.is_active, c.seo_title, c.seo_description,
            COUNT(DISTINCT CASE WHEN p.is_active = 1 THEN p.id END) AS product_count
     FROM categories c
     LEFT JOIN products p ON (p.category_id = c.id OR p.subcategory_id = c.id)
     ${whereSql}
     GROUP BY c.id
     ORDER BY c.display_order ASC, c.name ASC`,
    params
  );
}

async function findBySlug(slug) {
  const rows = await db.query('SELECT * FROM categories WHERE slug = ? LIMIT 1', [slug]);
  return rows[0] || null;
}

async function findById(id) {
  const rows = await db.query('SELECT * FROM categories WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

async function createCategory(data) {
  const result = await db.query(
    `INSERT INTO categories (parent_id, department, name, slug, description, image_url, display_order, is_active, seo_title, seo_description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.parentId || null,
      data.department,
      data.name,
      data.slug,
      data.description || null,
      data.imageUrl || null,
      data.displayOrder ?? 0,
      data.isActive ? 1 : 0,
      data.seoTitle || null,
      data.seoDescription || null,
    ]
  );
  return findById(result.insertId);
}

async function updateCategory(id, data) {
  const fields = [];
  const params = [];
  const mapping = {
    parentId: 'parent_id',
    department: 'department',
    name: 'name',
    slug: 'slug',
    description: 'description',
    imageUrl: 'image_url',
    displayOrder: 'display_order',
    isActive: 'is_active',
    seoTitle: 'seo_title',
    seoDescription: 'seo_description',
  };

  Object.entries(mapping).forEach(([key, col]) => {
    if (data[key] !== undefined) {
      fields.push(`${col} = ?`);
      if (key === 'isActive') {
        params.push(data[key] ? 1 : 0);
      } else if (key === 'displayOrder') {
        params.push(data[key] ?? 0);
      } else {
        params.push(data[key] === '' ? null : (data[key] ?? null));
      }
    }
  });

  if (!fields.length) return findById(id);
  params.push(id);
  await db.query(`UPDATE categories SET ${fields.join(', ')} WHERE id = ?`, params);
  return findById(id);
}

async function deleteCategory(id) {
  const result = await db.query('DELETE FROM categories WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

module.exports = {
  listCategories,
  findBySlug,
  findById,
  createCategory,
  updateCategory,
  deleteCategory,
};

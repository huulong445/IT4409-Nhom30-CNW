const db = require("../../config/db.config");

const getById = async (id) => {
  const [rows] = await db.query(
    `SELECT med_id, name, active_ingredient, dosage_form,
            unit_price, quantity, min_stock,
            is_insurance_covered, is_controlled, unit, is_active
     FROM medicine
     WHERE med_id = ?`,
    [id],
  );
  return rows[0] || null;
};

const getAll = async ({ search = "", onlyActive = false, lowStockOnly = false, limit = 20, offset = 0 }) => {
  const conditions = [];
  const values = [];

  if (search) {
    conditions.push("(name LIKE ? OR unit LIKE ? OR active_ingredient LIKE ?)");
    values.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (onlyActive) conditions.push("is_active = TRUE");
  if (lowStockOnly) conditions.push("quantity <= min_stock");

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const [[countRows], [rows]] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total FROM medicine ${where}`, values),
    db.query(
      `SELECT med_id, name, active_ingredient, dosage_form,
              unit_price, quantity, min_stock,
              is_insurance_covered, is_controlled, unit, is_active
       FROM medicine
       ${where}
       ORDER BY is_active DESC, med_id DESC
       LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    ),
  ]);

  return { rows, total: countRows[0].total };
};

const create = async ({
  name,
  active_ingredient = null,
  dosage_form = null,
  unit_price,
  quantity,
  min_stock = 10,
  is_insurance_covered = false,
  is_controlled = false,
  unit,
  is_active = true,
}) => {
  const [result] = await db.query(
    `INSERT INTO medicine
      (name, active_ingredient, dosage_form, unit_price, quantity, min_stock,
       is_insurance_covered, is_controlled, unit, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      name,
      active_ingredient,
      dosage_form,
      unit_price,
      quantity,
      min_stock,
      is_insurance_covered,
      is_controlled,
      unit,
      is_active,
    ],
  );
  return getById(result.insertId);
};

const update = async (id, data) => {
  const fields = Object.keys(data);
  if (!fields.length) return getById(id);
  await db.query(
    `UPDATE medicine SET ${fields.map((f) => `${f} = ?`).join(", ")} WHERE med_id = ?`,
    [...fields.map((f) => data[f]), id],
  );
  return getById(id);
};

// Ngừng sử dụng mềm thay vì xóa cứng
const remove = async (id) => {
  const [result] = await db.query("UPDATE medicine SET is_active = FALSE WHERE med_id = ?", [id]);
  return result.affectedRows > 0;
};

module.exports = { getById, getAll, create, update, remove };

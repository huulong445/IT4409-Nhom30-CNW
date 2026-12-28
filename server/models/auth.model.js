const db = require("../config/db.config");

const findByIdentifier = async (identifier) => {
  const [rows] = await db.query(
    `SELECT u.user_id, u.username, u.password_hash, u.role, u.is_active,
            u.email, u.phone, s.staff_id, s.full_name AS staff_name
     FROM users u
     LEFT JOIN staff s ON s.user_id = u.user_id
     WHERE u.username = ? OR u.email = ? OR u.phone = ?
     LIMIT 1`,
    [identifier, identifier, identifier],
  );

  return rows[0] || null;
};

const register = async () => {
  const res = await db.query("INSERT FROM");
};
module.exports = { findByIdentifier };

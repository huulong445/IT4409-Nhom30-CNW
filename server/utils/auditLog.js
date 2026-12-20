const db = require("../config/db.config");

const logAudit = async (
  { userId = null, action, entityType, entityId, oldData = null, newData = null, reason = null },
  conn = db,
) => {
  try {
    await conn.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_data, new_data, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        String(action).slice(0, 60),
        String(entityType).slice(0, 60),
        String(entityId).slice(0, 64),
        oldData == null ? null : JSON.stringify(oldData),
        newData == null ? null : JSON.stringify(newData),
        reason ? String(reason).slice(0, 255) : null,
      ],
    );
  } catch (err) {
    console.warn("logAudit skipped:", err.message);
  }
};

module.exports = { logAudit };

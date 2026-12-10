const db = require("../config/db.config");

const getActiveServices = async () => {
  const [rows] = await db.query(
    `SELECT lab_service_id, code, name, unit_price, description
     FROM lab_services
     WHERE is_active = TRUE
     ORDER BY name`,
  );

  return rows.map((row) => ({ ...row, unit_price: Number(row.unit_price) }));
};

module.exports = { getActiveServices };

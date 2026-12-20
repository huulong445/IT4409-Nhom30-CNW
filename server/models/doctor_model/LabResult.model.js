const db = require("../../config/db.config.js");

const getByLabRequestId = async (lab_request_id, markViewed = true) => {
  const query = `
    SELECT
      lr.result_id,
      req.lab_request_id,
      req.patient_id,
      req.doctor_id,
      req.test_type,
      req.priority,
      req.preparation_note,
      req.reject_reason,
      req.doctor_viewed_at,
      req.status AS request_status,
      lr.lab_tech_id,
      st.full_name AS lab_tech_name,
      lr.result_data,
      lr.attachment_url,
      lr.is_critical,
      lr.critical_notified_at,
      lr.version,
      lr.completed_at
    FROM lab_requests req
    LEFT JOIN lab_results lr ON req.lab_request_id = lr.lab_request_id
    LEFT JOIN staff st ON lr.lab_tech_id = st.staff_id
    WHERE req.lab_request_id = ?
  `;

  const [rows] = await db.query(query, [lab_request_id]);
  if (rows.length === 0) return null;

  const record = rows[0];
  if (record.result_data && typeof record.result_data === "string") {
    try {
      record.result_data = JSON.parse(record.result_data);
    } catch {
      // keep raw
    }
  }

  if (markViewed && record.result_id && !record.doctor_viewed_at) {
    await db.query(
      `UPDATE lab_requests SET doctor_viewed_at = CURRENT_TIMESTAMP WHERE lab_request_id = ?`,
      [lab_request_id],
    );
  }

  return record;
};

module.exports = { getByLabRequestId };

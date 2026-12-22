const db = require("../config/db.config");

const getNotificationsByUserId = async (userId, limit) => {
  const [rows] = await db.query(
    `
    SELECT *
    FROM (
      -- 1. Đến giờ khám hoặc đến lượt khám trong ngày.
      SELECT
        CONCAT(
          CASE
            WHEN a.status = 'IN_PROGRESS' THEN 'turn:'
            ELSE 'due:'
          END,
          a.appointment_id
        ) AS notification_id,

        CASE
          WHEN a.status = 'IN_PROGRESS' THEN 'YOUR_TURN'
          ELSE 'APPOINTMENT_DUE'
        END AS type,

        CASE
          WHEN a.status = 'IN_PROGRESS' THEN 'Đã đến lượt khám'
          ELSE 'Đã đến giờ khám'
        END AS title,

        CONCAT(
          CASE
            WHEN a.status = 'IN_PROGRESS'
              THEN 'Đã đến lượt khám của '
            ELSE 'Đã đến giờ hẹn khám của '
          END,
          p.full_name,
          '. Vui lòng đến phòng ',
          r.room_number,
          ' - ',
          r.room_name,
          '.'
        ) AS message,

        p.patient_id,
        p.full_name AS patient_name,
        a.appointment_id,
        a.appointment_id AS reference_id,
        TIMESTAMP(
          a.appointment_date,
          a.appointment_time
        ) AS reference_time,

        '/api/v1/patients/appointments' AS detail_endpoint

      FROM appointments a
      JOIN patients p ON p.patient_id = a.patient_id
      JOIN rooms r ON r.room_id = a.room_id

      WHERE p.user_id = ?
        AND a.appointment_date =
            DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR))
        AND (
          a.status = 'IN_PROGRESS'
          OR (
            a.status = 'PENDING'
            AND TIMESTAMP(
              a.appointment_date,
              a.appointment_time
            ) <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)
          )
        )

      UNION ALL

      -- 2. Có kết quả khám: đã hoàn tất và có chẩn đoán.
      SELECT
        CONCAT('medical:', mr.record_id) AS notification_id,
        'MEDICAL_RESULT' AS type,
        'Đã có kết quả khám bệnh' AS title,

        CONCAT(
          'Kết quả khám của ',
          p.full_name,
          ' đã có. Vui lòng xem trong hồ sơ khám bệnh.'
        ) AS message,

        p.patient_id,
        p.full_name AS patient_name,
        a.appointment_id,
        mr.record_id AS reference_id,
        TIMESTAMP(
          a.appointment_date,
          a.appointment_time
        ) AS reference_time,

        '/api/v1/patients/medical-records' AS detail_endpoint

      FROM medical_records mr
      JOIN patients p ON p.patient_id = mr.patient_id
      JOIN appointments a
        ON a.appointment_id = mr.appointment_id
       AND a.patient_id = mr.patient_id

      WHERE p.user_id = ?
        AND a.status = 'COMPLETED'
        AND NULLIF(TRIM(mr.diagnosis_icd10), '') IS NOT NULL

      UNION ALL

      -- 3. Có kết quả xét nghiệm.
      SELECT
        CONCAT('lab:', result.result_id) AS notification_id,
        'LAB_RESULT' AS type,
        'Đã có kết quả xét nghiệm' AS title,

        CONCAT(
          'Đã có kết quả ',
          lr.test_type,
          ' của ',
          p.full_name,
          '. Vui lòng xem trong mục kết quả xét nghiệm.'
        ) AS message,

        p.patient_id,
        p.full_name AS patient_name,
        a.appointment_id,
        result.result_id AS reference_id,
        result.completed_at AS reference_time,

        '/api/v1/patients/lab-results' AS detail_endpoint

      FROM lab_results result
      JOIN lab_requests lr
        ON lr.lab_request_id = result.lab_request_id
      JOIN patients p ON p.patient_id = lr.patient_id
      JOIN medical_records mr
        ON mr.record_id = lr.record_id
       AND mr.patient_id = lr.patient_id
      JOIN appointments a
        ON a.appointment_id = mr.appointment_id
       AND a.patient_id = mr.patient_id

      WHERE p.user_id = ?
        AND lr.status = 'COMPLETED'
    ) AS notifications

    ORDER BY reference_time DESC, notification_id DESC
    LIMIT ?
    `,
    [userId, userId, userId, limit],
  );

  return rows;
};

module.exports = { getNotificationsByUserId };
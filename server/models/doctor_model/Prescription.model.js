const db = require("../../config/db.config.js");
const { logAudit } = require("../../utils/auditLog");

const normalizeText = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const buildSafetyWarnings = (medicinesMap, details, patientAllergies) => {
  const warnings = [];
  const allergyText = normalizeText(patientAllergies);
  const seenIngredients = new Map();

  for (const item of details) {
    const med = medicinesMap.get(Number(item.med_id));
    if (!med) continue;

    if (Number(item.quantity) > Number(med.quantity)) {
      warnings.push({
        type: "INSUFFICIENT_STOCK",
        severity: "HIGH",
        med_id: med.med_id,
        message: `Thuốc "${med.name}" chỉ còn ${med.quantity} ${med.unit} trong kho (đang kê ${item.quantity}).`,
      });
    }

    if (allergyText) {
      const medNameNorm = normalizeText(med.name);
      const ingNorm = normalizeText(med.active_ingredient);
      const tokens = [medNameNorm.split(/\s+/)[0], ingNorm].filter((t) => t && t.length >= 3);
      if (tokens.some((tok) => allergyText.includes(tok))) {
        warnings.push({
          type: "ALLERGY_ALERT",
          severity: "CRITICAL",
          med_id: med.med_id,
          message: `CẢNH BÁO DỊ ỨNG: Bệnh nhân có tiền sử dị ứng "${patientAllergies}" trùng với thuốc "${med.name}"${med.active_ingredient ? ` (${med.active_ingredient})` : ""}.`,
        });
      }
    }

    if (med.active_ingredient) {
      const ingKey = normalizeText(med.active_ingredient);
      if (seenIngredients.has(ingKey)) {
        warnings.push({
          type: "DUPLICATE_INGREDIENT",
          severity: "MEDIUM",
          med_id: med.med_id,
          message: `Trùng hoạt chất "${med.active_ingredient}" giữa "${seenIngredients.get(ingKey)}" và "${med.name}".`,
        });
      } else {
        seenIngredients.set(ingKey, med.name);
      }
    }

    if (med.is_controlled) {
      warnings.push({
        type: "CONTROLLED_DRUG",
        severity: "MEDIUM",
        med_id: med.med_id,
        message: `"${med.name}" thuộc nhóm thuốc kiểm soát đặc biệt, cần tuân thủ quy định lưu đơn.`,
      });
    }
  }

  return warnings;
};

const fetchAndValidateMedicines = async (connection, medication_details) => {
  const medIds = [...new Set(medication_details.map((i) => Number(i.med_id)))];
  if (medIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    const err = new Error("med_id trong danh sách thuốc không hợp lệ");
    err.status = 400;
    throw err;
  }

  const placeholders = medIds.map(() => "?").join(", ");
  const [medRows] = await connection.query(
    `SELECT med_id, name, active_ingredient, dosage_form, unit_price, quantity, unit, is_controlled, is_active
     FROM medicine
     WHERE med_id IN (${placeholders})`,
    medIds,
  );
  const medMap = new Map(medRows.map((m) => [Number(m.med_id), m]));

  for (const item of medication_details) {
    const med = medMap.get(Number(item.med_id));
    if (!med || !med.is_active) {
      const err = new Error(`Thuốc ID ${item.med_id} không tồn tại hoặc đã ngừng sử dụng`);
      err.status = 400;
      throw err;
    }
    const qty = Number(item.quantity);
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      const err = new Error(`Số lượng thuốc "${med.name}" phải là số nguyên dương`);
      err.status = 400;
      throw err;
    }
    if (typeof item.dosage !== "string" || !item.dosage.trim()) {
      const err = new Error(`Thiếu liều dùng cho thuốc "${med.name}"`);
      err.status = 400;
      throw err;
    }
  }

  return medMap;
};

const PrescriptionModel = {
  create: async ({ record_id, doctor_id, user_id, days_supply = null, medication_details }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [mrRows] = await connection.query(
        `SELECT mr.record_id, mr.doctor_id, mr.is_locked, p.allergies
         FROM medical_records mr
         JOIN patients p ON p.patient_id = mr.patient_id
         WHERE mr.record_id = ?
         LIMIT 1
         FOR UPDATE`,
        [record_id],
      );
      if (!mrRows.length) {
        const err = new Error("Không tìm thấy bệnh án để kê đơn");
        err.status = 404;
        throw err;
      }
      if (Number(mrRows[0].doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ phụ trách mới được kê đơn cho bệnh án này");
        err.status = 403;
        throw err;
      }
      if (mrRows[0].is_locked) {
        const err = new Error("Bệnh án đã khóa, không thể kê thêm đơn thuốc");
        err.status = 409;
        throw err;
      }

      const medMap = await fetchAndValidateMedicines(connection, medication_details);
      const warnings = buildSafetyWarnings(medMap, medication_details, mrRows[0].allergies);

      const [prescriptionResult] = await connection.query(
        `INSERT INTO prescriptions (record_id, doctor_id, status, days_supply)
         VALUES (?, ?, 'ACTIVE', ?)`,
        [record_id, doctor_id, days_supply ?? null],
      );
      const prescription_id = prescriptionResult.insertId;

      const values = medication_details.map((item) => {
        const med = medMap.get(Number(item.med_id));
        return [
          prescription_id,
          Number(item.med_id),
          Number(item.quantity),
          Number(med.unit_price),
          item.dosage.trim(),
          item.note ? String(item.note).trim().slice(0, 255) : null,
        ];
      });

      await connection.query(
        `INSERT INTO prescription_details
          (prescription_id, med_id, quantity, unit_price, dosage, note)
         VALUES ?`,
        [values],
      );

      await logAudit(
        {
          userId: user_id,
          action: "CREATE_PRESCRIPTION",
          entityType: "prescription",
          entityId: prescription_id,
          newData: { record_id, days_supply, items_count: values.length },
        },
        connection,
      );

      await connection.commit();
      return { insertId: prescription_id, warnings };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  getByFilters: async ({ record_id, patient_id, full_name }) => {
    let query = `
      SELECT
        p.*,
        mr.diagnosis_icd10,
        pt.full_name AS patient_name,
        pt.allergies AS patient_allergies,
        doc.full_name AS doctor_name,
        IF(
          COUNT(pd.detail_id) > 0,
          JSON_ARRAYAGG(
            JSON_OBJECT(
              'detail_id', pd.detail_id,
              'med_id', pd.med_id,
              'med_name', m.name,
              'active_ingredient', m.active_ingredient,
              'unit', m.unit,
              'stock_quantity', m.quantity,
              'quantity', pd.quantity,
              'unit_price', pd.unit_price,
              'dosage', pd.dosage,
              'note', pd.note
            )
          ),
          JSON_ARRAY()
        ) AS details
      FROM prescriptions p
      LEFT JOIN medical_records mr ON p.record_id = mr.record_id
      LEFT JOIN patients pt ON mr.patient_id = pt.patient_id
      LEFT JOIN staff doc ON doc.staff_id = p.doctor_id
      LEFT JOIN prescription_details pd ON p.prescription_id = pd.prescription_id
      LEFT JOIN medicine m ON pd.med_id = m.med_id
      WHERE 1=1
    `;

    const params = [];
    if (record_id) {
      query += ` AND p.record_id = ?`;
      params.push(record_id);
    }
    if (patient_id) {
      query += ` AND mr.patient_id = ?`;
      params.push(patient_id);
    }
    if (full_name) {
      query += ` AND pt.full_name LIKE ?`;
      params.push(`%${full_name}%`);
    }

    query += ` GROUP BY p.prescription_id ORDER BY p.created_at DESC`;

    const [rows] = await db.query(query, params);
    return rows.map((row) => ({
      ...row,
      details: typeof row.details === "string" ? JSON.parse(row.details) : row.details,
    }));
  },

  update: async (prescription_id, doctor_id, user_id, { days_supply, medication_details }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query(
        `SELECT p.prescription_id, p.doctor_id, p.status, mr.is_locked, pt.allergies
         FROM prescriptions p
         JOIN medical_records mr ON mr.record_id = p.record_id
         JOIN patients pt ON pt.patient_id = mr.patient_id
         WHERE p.prescription_id = ?
         FOR UPDATE`,
        [prescription_id],
      );
      if (!rows.length) {
        const err = new Error("Không tìm thấy đơn thuốc để cập nhật");
        err.status = 404;
        throw err;
      }

      const current = rows[0];
      if (Number(current.doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ kê đơn mới được chỉnh sửa đơn thuốc này");
        err.status = 403;
        throw err;
      }
      if (current.status === "CANCELLED") {
        const err = new Error("Không thể sửa đơn thuốc đã hủy");
        err.status = 409;
        throw err;
      }
      if (current.is_locked) {
        const err = new Error("Bệnh án đã khóa, không thể sửa đơn thuốc");
        err.status = 409;
        throw err;
      }

      const medMap = await fetchAndValidateMedicines(connection, medication_details);
      const warnings = buildSafetyWarnings(medMap, medication_details, current.allergies);

      if (days_supply !== undefined) {
        await connection.query(`UPDATE prescriptions SET days_supply = ? WHERE prescription_id = ?`, [
          days_supply ?? null,
          prescription_id,
        ]);
      }

      await connection.query(`DELETE FROM prescription_details WHERE prescription_id = ?`, [
        prescription_id,
      ]);

      const values = medication_details.map((item) => {
        const med = medMap.get(Number(item.med_id));
        return [
          prescription_id,
          Number(item.med_id),
          Number(item.quantity),
          Number(med.unit_price),
          item.dosage.trim(),
          item.note ? String(item.note).trim().slice(0, 255) : null,
        ];
      });

      await connection.query(
        `INSERT INTO prescription_details
          (prescription_id, med_id, quantity, unit_price, dosage, note)
         VALUES ?`,
        [values],
      );

      await logAudit(
        {
          userId: user_id,
          action: "UPDATE_PRESCRIPTION",
          entityType: "prescription",
          entityId: prescription_id,
          newData: { days_supply, items_count: values.length },
        },
        connection,
      );

      await connection.commit();
      return { affectedRows: 1, warnings };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  cancel: async (prescription_id, doctor_id, user_id, reason = "Bác sĩ hủy đơn thuốc") => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query(
        `SELECT p.prescription_id, p.doctor_id, p.status, mr.is_locked
         FROM prescriptions p
         JOIN medical_records mr ON mr.record_id = p.record_id
         WHERE p.prescription_id = ?
         FOR UPDATE`,
        [prescription_id],
      );
      if (!rows.length) {
        const err = new Error("Không tìm thấy đơn thuốc để hủy");
        err.status = 404;
        throw err;
      }
      if (Number(rows[0].doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ kê đơn mới được hủy đơn thuốc này");
        err.status = 403;
        throw err;
      }
      if (rows[0].is_locked) {
        const err = new Error("Bệnh án đã khóa, không thể hủy đơn thuốc");
        err.status = 409;
        throw err;
      }

      await connection.query(`UPDATE prescriptions SET status = 'CANCELLED' WHERE prescription_id = ?`, [
        prescription_id,
      ]);

      await logAudit(
        {
          userId: user_id,
          action: "CANCEL_PRESCRIPTION",
          entityType: "prescription",
          entityId: prescription_id,
          oldData: { status: rows[0].status },
          newData: { status: "CANCELLED" },
          reason,
        },
        connection,
      );

      await connection.commit();
      return { affectedRows: 1 };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },
};

module.exports = PrescriptionModel;

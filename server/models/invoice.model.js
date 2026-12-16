const db = require("../config/db.config");

const createInvoiceItemsForAppointment = async (invoice_id) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [invoiceRows] = await connection.query(
      `SELECT i.invoice_id, i.appointment_id, i.status,
              mr.record_id, mr.doctor_id, s.full_name AS doctor_name, s.title,
              COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee
       FROM invoices i
       JOIN appointments a ON a.appointment_id = i.appointment_id
       LEFT JOIN medical_records mr ON mr.appointment_id = a.appointment_id
       LEFT JOIN staff s ON s.staff_id = a.doctor_id
       LEFT JOIN consultation_fees f ON f.title = s.title
       LEFT JOIN consultation_fees default_fee ON default_fee.title = 'DEFAULT'
       WHERE i.invoice_id = ?
       FOR UPDATE`,
      [invoice_id],
    );
    const invoice = invoiceRows[0];

    if (!invoice) {
      const error = new Error("INVOICE_NOT_FOUND");
      error.code = "INVOICE_NOT_FOUND";
      throw error;
    }
    if (invoice.status !== "DRAFT") {
      const error = new Error("INVOICE_NOT_DRAFT");
      error.code = "INVOICE_NOT_DRAFT";
      throw error;
    }
    if (!invoice.record_id || invoice.consultation_fee === null) {
      const error = new Error(
        !invoice.record_id
          ? "APPOINTMENT_RECORD_NOT_FOUND"
          : "CONSULTATION_FEE_NOT_CONFIGURED",
      );
      error.code = !invoice.record_id
        ? "APPOINTMENT_RECORD_NOT_FOUND"
        : "CONSULTATION_FEE_NOT_CONFIGURED";
      throw error;
    }

    const addedItems = [];
    const [existingConsultation] = await connection.query(
      `SELECT item_id
       FROM invoice_items
       WHERE invoice_id = ? AND item_type = 'CONSULTATION'
       LIMIT 1`,
      [invoice_id],
    );
    if (existingConsultation.length === 0) {
      const [result] = await connection.query(
        `INSERT INTO invoice_items
           (invoice_id, item_type, description, quantity, unit_price)
         VALUES (?, 'CONSULTATION', ?, 1, ?)`,
        [
          invoice_id,
          `Phí khám - ${invoice.doctor_name} (${invoice.title || "Mặc định"})`,
          invoice.consultation_fee,
        ],
      );
      addedItems.push({
        item_id: result.insertId,
        item_type: "CONSULTATION",
        unit_price: Number(invoice.consultation_fee),
      });
    }

    const [labRequests] = await connection.query(
      `SELECT lr.lab_request_id, lr.test_type, ls.name AS service_name,
              ls.unit_price
       FROM lab_requests lr
       LEFT JOIN lab_services ls ON ls.lab_service_id = lr.lab_service_id
       WHERE lr.record_id = ? AND lr.status <> 'CANCELLED'
       ORDER BY lr.lab_request_id`,
      [invoice.record_id],
    );

    for (const labRequest of labRequests) {
      if (labRequest.unit_price === null) {
        const error = new Error("LAB_SERVICE_PRICE_NOT_CONFIGURED");
        error.code = "LAB_SERVICE_PRICE_NOT_CONFIGURED";
        error.lab_request_id = labRequest.lab_request_id;
        throw error;
      }

      const [existingLabItem] = await connection.query(
        `SELECT item_id
         FROM invoice_items
         WHERE invoice_id = ? AND lab_request_id = ?
         LIMIT 1`,
        [invoice_id, labRequest.lab_request_id],
      );
      if (existingLabItem.length > 0) continue;

      const [result] = await connection.query(
        `INSERT INTO invoice_items
           (invoice_id, item_type, description, quantity, unit_price, lab_request_id)
         VALUES (?, 'LAB', ?, 1, ?, ?)`,
        [
          invoice_id,
          labRequest.service_name || labRequest.test_type,
          labRequest.unit_price,
          labRequest.lab_request_id,
        ],
      );
      addedItems.push({
        item_id: result.insertId,
        item_type: "LAB",
        lab_request_id: labRequest.lab_request_id,
        unit_price: Number(labRequest.unit_price),
      });
    }

    await connection.commit();
    return addedItems;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = { createInvoiceItemsForAppointment };

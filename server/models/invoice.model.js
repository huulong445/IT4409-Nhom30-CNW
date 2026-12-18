const db = require("../config/db.config");

const issueInvoiceForAppointment = async (appointmentId, userId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [appointments] = await connection.query(
      `SELECT a.appointment_id,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              p.patient_id, p.address AS patient_address,
              p.full_name AS patient_name, p.dob, p.gender, u.phone,
              mr.record_id, s.full_name AS doctor_name, s.title,
              COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       LEFT JOIN users u ON u.user_id = p.user_id
       JOIN staff s ON s.staff_id = a.doctor_id
       LEFT JOIN medical_records mr ON mr.appointment_id = a.appointment_id
       LEFT JOIN consultation_fees f ON f.title = s.title
       LEFT JOIN consultation_fees default_fee ON default_fee.title = 'DEFAULT'
       WHERE a.appointment_id = ? AND s.user_id = ?
       FOR UPDATE`,
      [appointmentId, userId],
    );
    const appointment = appointments[0];

    if (!appointment) {
      const error = new Error("APPOINTMENT_NOT_FOUND");
      error.code = "APPOINTMENT_NOT_FOUND";
      throw error;
    }
    if (!appointment.record_id) {
      const error = new Error("APPOINTMENT_RECORD_NOT_FOUND");
      error.code = "APPOINTMENT_RECORD_NOT_FOUND";
      throw error;
    }
    if (appointment.consultation_fee === null) {
      const error = new Error("CONSULTATION_FEE_NOT_CONFIGURED");
      error.code = "CONSULTATION_FEE_NOT_CONFIGURED";
      throw error;
    }

    await connection.query(
      `INSERT IGNORE INTO invoices (appointment_id, created_by)
       VALUES (?, ?)`,
      [appointmentId, userId],
    );
    const [invoiceRows] = await connection.query(
      `SELECT invoice_id, status,
              DATE_FORMAT(created_at, '%Y-%m-%d') AS created_at
       FROM invoices
       WHERE appointment_id = ?
       FOR UPDATE`,
      [appointmentId],
    );
    const invoice = invoiceRows[0];

    if (invoice.status === "CANCELLED") {
      const error = new Error("INVOICE_CANCELLED");
      error.code = "INVOICE_CANCELLED";
      throw error;
    }

    if (invoice.status === "DRAFT") {
      const [existingConsultation] = await connection.query(
        `SELECT item_id
         FROM invoice_items
         WHERE invoice_id = ? AND item_type = 'CONSULTATION'
         LIMIT 1`,
        [invoice.invoice_id],
      );
      if (existingConsultation.length === 0) {
        await connection.query(
          `INSERT INTO invoice_items
             (invoice_id, item_type, description, quantity, unit_price)
           VALUES (?, 'CONSULTATION', ?, 1, ?)`,
          [
            invoice.invoice_id,
            `Phí khám - ${appointment.doctor_name} (${appointment.title || "Mặc định"})`,
            appointment.consultation_fee,
          ],
        );
      }

      const [labRequests] = await connection.query(
        `SELECT lr.lab_request_id, lr.test_type, ls.name AS service_name,
                ls.unit_price
         FROM lab_requests lr
         LEFT JOIN lab_services ls ON ls.lab_service_id = lr.lab_service_id
         WHERE lr.record_id = ? AND lr.status <> 'CANCELLED'
         ORDER BY lr.lab_request_id`,
        [appointment.record_id],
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
          [invoice.invoice_id, labRequest.lab_request_id],
        );
        if (existingLabItem.length > 0) continue;

        await connection.query(
          `INSERT INTO invoice_items
             (invoice_id, item_type, description, quantity, unit_price, lab_request_id)
           VALUES (?, 'LAB', ?, 1, ?, ?)`,
          [
            invoice.invoice_id,
            labRequest.service_name || labRequest.test_type,
            labRequest.unit_price,
            labRequest.lab_request_id,
          ],
        );
      }

      await connection.query(
        `UPDATE invoices SET status = 'ISSUED' WHERE invoice_id = ?`,
        [invoice.invoice_id],
      );
    }

    const [items] = await connection.query(
      `SELECT item_id, item_type, description, quantity, unit_price,
              quantity * unit_price AS line_total
       FROM invoice_items
       WHERE invoice_id = ? AND item_type IN ('CONSULTATION', 'LAB')
       ORDER BY item_id`,
      [invoice.invoice_id],
    );
    const [paymentRows] = await connection.query(
      `SELECT GROUP_CONCAT(DISTINCT method ORDER BY method SEPARATOR ', ') AS payment_methods
       FROM payment_transactions
       WHERE invoice_id = ?
         AND transaction_type = 'PAYMENT'
         AND status = 'SUCCEEDED'`,
      [invoice.invoice_id],
    );

    await connection.commit();
    return {
      invoice_id: Number(invoice.invoice_id),
      status: invoice.status === "DRAFT" ? "ISSUED" : invoice.status,
      created_at: invoice.created_at,
      appointment_id: Number(appointment.appointment_id),
      appointment_date: appointment.appointment_date,
      patient_id: Number(appointment.patient_id),
      patient_name: appointment.patient_name,
      patient_address: appointment.patient_address,
      patient_phone: appointment.phone,
      patient_dob: appointment.dob,
      patient_gender: appointment.gender,
      doctor_name: appointment.doctor_name,
      doctor_title: appointment.title,
      items: items.map((item) => ({
        ...item,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
        line_total: Number(item.line_total),
      })),
      total_amount: items.reduce(
        (total, item) => total + Number(item.line_total),
        0,
      ),
      payment_methods: paymentRows[0]?.payment_methods || null,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = { issueInvoiceForAppointment };

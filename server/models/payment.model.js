const db = require("../config/db.config");

const getInvoiceByIdForUser = async (invoiceId, userId) => {
  const [rows] = await db.query(
    `SELECT i.invoice_id, i.status, i.created_at,
            a.appointment_id, a.appointment_date,
            p.patient_id, p.full_name AS patient_name,
            COALESCE(SUM(ii.quantity * ii.unit_price), 0) AS total_amount,
            COALESCE(SUM(
              CASE WHEN pt.status = 'SUCCEEDED'
                     AND pt.transaction_type = 'PAYMENT'
                   THEN pt.amount ELSE 0 END
            ), 0) AS paid_amount
     FROM invoices i
     JOIN appointments a ON a.appointment_id = i.appointment_id
     JOIN patients p ON p.patient_id = a.patient_id
     JOIN users u ON u.user_id = p.user_id
     LEFT JOIN invoice_items ii ON ii.invoice_id = i.invoice_id
     LEFT JOIN payment_transactions pt ON pt.invoice_id = i.invoice_id
     WHERE i.invoice_id = ? AND u.user_id = ?
     GROUP BY i.invoice_id`,
    [invoiceId, userId],
  );

  const row = rows[0];
  if (!row) return null;

  row.total_amount = Number(row.total_amount);
  row.paid_amount = Number(row.paid_amount);
  row.balance = row.total_amount - row.paid_amount;
  return row;
};

const getInvoicesForUser = async (userId) => {
  // Có thể tái sử dụng cùng truy vấn tổng hợp ở trên,
  // thay WHERE invoice_id = ? bằng WHERE u.user_id = ?
  // và trả về danh sách rows.
};

const createPaymentRequest = async ({
  invoiceId,
  userId,
  amount,
  method,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Khóa hóa đơn trong lúc tính số dư để tránh ghi nhận đồng thời vượt số tiền còn nợ.
    const [rows] = await connection.query(
      `SELECT i.invoice_id, i.status,
              COALESCE((
                SELECT SUM(ii.quantity * ii.unit_price)
                FROM invoice_items ii
                WHERE ii.invoice_id = i.invoice_id
              ), 0) AS total_amount,
              COALESCE((
                SELECT SUM(pt.amount)
                FROM payment_transactions pt
                WHERE pt.invoice_id = i.invoice_id
                  AND pt.status = 'SUCCEEDED'
                  AND pt.transaction_type = 'PAYMENT'
              ), 0) AS paid_amount
       FROM invoices i
       JOIN appointments a ON a.appointment_id = i.appointment_id
       JOIN patients p ON p.patient_id = a.patient_id
       WHERE i.invoice_id = ? AND p.user_id = ?
       FOR UPDATE`,
      [invoiceId, userId],
    );

    const invoice = rows[0];
    if (!invoice) {
      const error = new Error("INVOICE_NOT_FOUND");
      error.code = "INVOICE_NOT_FOUND";
      throw error;
    }

    if (!["ISSUED", "PARTIALLY_PAID"].includes(invoice.status)) {
      const error = new Error("INVOICE_NOT_PAYABLE");
      error.code = "INVOICE_NOT_PAYABLE";
      throw error;
    }

    const balance =
      Number(invoice.total_amount) - Number(invoice.paid_amount);

    if (amount > balance) {
      const error = new Error("AMOUNT_EXCEEDS_BALANCE");
      error.code = "AMOUNT_EXCEEDS_BALANCE";
      throw error;
    }

    const [result] = await connection.query(
      `INSERT INTO payment_transactions
         (invoice_id, payer_user_id, transaction_type, amount, method, status)
       VALUES (?, ?, 'PAYMENT', ?, ?, 'PENDING')`,
      [invoiceId, userId, amount, method],
    );

    await connection.commit();
    return { payment_id: result.insertId, status: "PENDING" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = {
  getInvoiceByIdForUser,
  getInvoicesForUser,
  createPaymentRequest,
};
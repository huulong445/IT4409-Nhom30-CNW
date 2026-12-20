const db = require("../config/db.config");
const { logAudit } = require("../utils/auditLog");

const timeToMinutes = (value) => {
  const [hours, minutes] = String(value).slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
};

const generateBookingCode = (id) => `APT-${String(id).padStart(6, "0")}`;

const getBookingOptions = async () => {
  const [departments] = await db.query(
    `SELECT DISTINCT d.department_id, d.department_name, d.description
     FROM departments d
     JOIN staff s ON s.department_id = d.department_id
     JOIN users u ON u.user_id = s.user_id
     JOIN rooms r ON r.department_id = d.department_id
     WHERE u.role = 'DOCTOR'
       AND u.is_active = TRUE
       AND r.room_type = 'CLINIC'
       AND r.is_active = TRUE
     ORDER BY d.department_name`,
  );
  const [doctors] = await db.query(
    `SELECT s.staff_id AS doctor_id, s.full_name AS doctor_name, s.title,
            COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee,
            d.department_id, d.department_name
     FROM staff s
     JOIN users u ON u.user_id = s.user_id
     JOIN departments d ON d.department_id = s.department_id
     JOIN rooms r ON r.department_id = d.department_id
     LEFT JOIN consultation_fees f ON f.title = s.title
     LEFT JOIN consultation_fees default_fee ON default_fee.title = 'DEFAULT'
     WHERE u.role = 'DOCTOR'
       AND u.is_active = TRUE
       AND r.room_type = 'CLINIC'
       AND r.is_active = TRUE
     GROUP BY s.staff_id, s.full_name, s.title, f.fee_amount,
              default_fee.fee_amount,
              d.department_id, d.department_name
     ORDER BY d.department_name, s.full_name`,
  );
  const [rooms] = await db.query(
    `SELECT r.room_id, r.room_number, r.room_name, r.department_id,
            d.department_name, b.building_name,
            CASE
              WHEN r.room_number REGEXP '^[A-Za-z][0-9]'
                THEN CAST(SUBSTRING(r.room_number, 2, 1) AS UNSIGNED)
              ELSE NULL
            END AS floor_number
     FROM rooms r
     JOIN departments d ON d.department_id = r.department_id
     JOIN building b ON b.building_id = r.building_id
     WHERE r.room_type = 'CLINIC' AND r.is_active = TRUE
     ORDER BY d.department_name, b.building_name, r.room_number`,
  );

  return {
    departments,
    doctors: doctors.map((doctor) => ({
      ...doctor,
      consultation_fee:
        doctor.consultation_fee === null
          ? null
          : Number(doctor.consultation_fee),
    })),
    rooms,
  };
};

const verifyDoctorShiftSlot = async (connection, { doctor_id, room_id, appointment_date, appointment_time }) => {
  const [shifts] = await connection.query(
    `SELECT ss.staff_shift_id, ss.max_patients, sh.start_time, sh.end_time, r.department_id
     FROM staff_shifts ss
     JOIN shifts sh ON sh.shift_id = ss.shift_id
     JOIN rooms r ON r.room_id = ss.room_id
     JOIN staff s ON s.staff_id = ss.staff_id
     JOIN users u ON u.user_id = s.user_id
     WHERE ss.staff_id = ?
       AND ss.room_id = ?
       AND r.room_type = 'CLINIC'
       AND r.is_active = TRUE
       AND u.role = 'DOCTOR'
       AND u.is_active = TRUE
       AND (
         (ss.work_date = ?
           AND sh.start_time < sh.end_time
           AND ? >= sh.start_time AND ? < sh.end_time)
         OR
         (ss.work_date = ?
           AND sh.start_time > sh.end_time
           AND ? >= sh.start_time)
         OR
         (ss.work_date = DATE_SUB(?, INTERVAL 1 DAY)
           AND sh.start_time > sh.end_time
           AND ? < sh.end_time)
       )
     LIMIT 1`,
    [
      doctor_id,
      room_id,
      appointment_date,
      appointment_time,
      appointment_time,
      appointment_date,
      appointment_time,
      appointment_date,
      appointment_time,
    ],
  );
  const requestedMinute = timeToMinutes(appointment_time);
  const matchedShift = shifts.find((shift) => {
    const start = timeToMinutes(shift.start_time);
    const end = timeToMinutes(shift.end_time);
    return (
      end > start &&
      requestedMinute >= start &&
      requestedMinute + 15 <= end &&
      (requestedMinute - start) % 15 === 0
    );
  });
  return matchedShift || null;
};

const createAppointment = async ({
  patient_id,
  user_id,
  doctor_id,
  room_id,
  appointment_date,
  appointment_time,
  patient_reason,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [patients] = await connection.query(
      `SELECT patient_id
       FROM patients
       WHERE patient_id = ? AND user_id = ? AND merged_into_patient_id IS NULL
       LIMIT 1`,
      [patient_id, user_id],
    );
    if (patients.length === 0) {
      const error = new Error("PATIENT_NOT_FOUND");
      error.code = "PATIENT_NOT_FOUND";
      throw error;
    }

    await connection.query("SELECT staff_id FROM staff WHERE staff_id = ? FOR UPDATE", [doctor_id]);
    await connection.query("SELECT room_id FROM rooms WHERE room_id = ? FOR UPDATE", [room_id]);

    const matchedShift = await verifyDoctorShiftSlot(connection, {
      doctor_id,
      room_id,
      appointment_date,
      appointment_time,
    });
    if (!matchedShift) {
      const error = new Error("DOCTOR_SLOT_UNAVAILABLE");
      error.code = "DOCTOR_SLOT_UNAVAILABLE";
      throw error;
    }

    // Chặn bệnh nhân đặt trùng khung giờ hoặc cùng chuyên khoa trong ngày
    const [patientConflicts] = await connection.query(
      `SELECT a.appointment_id
       FROM appointments a
       JOIN rooms r ON r.room_id = a.room_id
       WHERE a.patient_id = ?
         AND a.appointment_date = ?
         AND a.status NOT IN ('CANCELLED', 'NO_SHOW', 'LEFT_EARLY')
         AND (a.appointment_time = ? OR r.department_id = ?)
       LIMIT 1
       FOR UPDATE`,
      [patient_id, appointment_date, appointment_time, matchedShift.department_id],
    );
    if (patientConflicts.length > 0) {
      const error = new Error("PATIENT_DOUBLE_BOOKING");
      error.code = "PATIENT_DOUBLE_BOOKING";
      throw error;
    }

    const [occupiedSlots] = await connection.query(
      `SELECT appointment_id
       FROM appointments
       WHERE appointment_date = ?
         AND appointment_time = ?
         AND status NOT IN ('CANCELLED', 'NO_SHOW', 'LEFT_EARLY')
         AND (doctor_id = ? OR room_id = ?)
       LIMIT 1
       FOR UPDATE`,
      [appointment_date, appointment_time, doctor_id, room_id],
    );
    if (occupiedSlots.length > 0) {
      const error = new Error("APPOINTMENT_SLOT_TAKEN");
      error.code = "APPOINTMENT_SLOT_TAKEN";
      throw error;
    }

    const [noShowRows] = await connection.query(
      `SELECT COUNT(*) AS cnt
       FROM appointments
       WHERE patient_id = ?
         AND status = 'NO_SHOW'
         AND appointment_date >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)`,
      [patient_id],
    );

    // Không tạo sẵn medical_records khi mới đặt lịch online
    const [result] = await connection.query(
      `INSERT INTO appointments
        (patient_id, doctor_id, room_id, visit_type, priority_level,
         appointment_date, appointment_time, status, reason, booked_by_user_id)
       VALUES (?, ?, ?, 'BOOKED', 1, ?, ?, 'BOOKED', ?, ?)`,
      [
        patient_id,
        doctor_id,
        room_id,
        appointment_date,
        appointment_time,
        patient_reason,
        user_id,
      ],
    );

    const bookingCode = generateBookingCode(result.insertId);
    await connection.query(`UPDATE appointments SET booking_code = ? WHERE appointment_id = ?`, [
      bookingCode,
      result.insertId,
    ]);

    await logAudit(
      {
        userId: user_id,
        action: "BOOK_APPOINTMENT",
        entityType: "appointment",
        entityId: result.insertId,
        newData: {
          booking_code: bookingCode,
          patient_id,
          doctor_id,
          room_id,
          appointment_date,
          appointment_time,
        },
      },
      connection,
    );

    const [appointments] = await connection.query(
      `SELECT a.appointment_id, a.booking_code, a.patient_id, p.full_name AS patient_name,
              a.doctor_id, s.full_name AS doctor_name, a.room_id, r.room_name,
              a.visit_type, a.priority_level, a.reason AS patient_reason,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              TIME_FORMAT(a.appointment_time, '%H:%i') AS appointment_time,
              a.status, a.created_at
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       JOIN staff s ON s.staff_id = a.doctor_id
       JOIN rooms r ON r.room_id = a.room_id
       WHERE a.appointment_id = ?`,
      [result.insertId],
    );

    await connection.commit();
    return {
      ...appointments[0],
      no_show_warning:
        Number(noShowRows[0]?.cnt || 0) >= 3
          ? "Hồ sơ này đã vắng mặt từ 3 lần trở lên trong 90 ngày gần đây. Vui lòng đến đúng giờ hoặc hủy trước ít nhất 2 giờ."
          : null,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const cancelAppointmentByPatient = async ({ appointment_id, user_id, cancel_reason }) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT a.appointment_id, a.status,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              TIME_FORMAT(a.appointment_time, '%H:%i:%s') AS appointment_time
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       WHERE a.appointment_id = ? AND p.user_id = ?
       FOR UPDATE`,
      [appointment_id, user_id],
    );
    if (!rows.length) {
      const err = new Error("APPOINTMENT_NOT_FOUND");
      err.code = "APPOINTMENT_NOT_FOUND";
      throw err;
    }

    const apt = rows[0];
    if (!["BOOKED", "PENDING"].includes(apt.status)) {
      const err = new Error("CANNOT_CANCEL_STATUS");
      err.code = "CANNOT_CANCEL_STATUS";
      throw err;
    }

    if (apt.appointment_time) {
      const scheduledAt = new Date(`${apt.appointment_date}T${apt.appointment_time}`);
      if (scheduledAt.getTime() - Date.now() < 2 * 60 * 60 * 1000) {
        const err = new Error("CANCEL_TOO_LATE");
        err.code = "CANCEL_TOO_LATE";
        throw err;
      }
    }

    await connection.query(
      `UPDATE appointments
       SET status = 'CANCELLED',
           cancel_reason = ?,
           cancelled_by = ?,
           cancelled_at = CURRENT_TIMESTAMP
       WHERE appointment_id = ?`,
      [cancel_reason || "Bệnh nhân hủy lịch", user_id, appointment_id],
    );

    await logAudit(
      {
        userId: user_id,
        action: "CANCEL_APPOINTMENT",
        entityType: "appointment",
        entityId: appointment_id,
        oldData: { status: apt.status },
        newData: { status: "CANCELLED" },
        reason: cancel_reason || "Bệnh nhân hủy lịch",
      },
      connection,
    );

    await connection.commit();
    return { appointment_id, status: "CANCELLED" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const rescheduleAppointmentByPatient = async ({
  appointment_id,
  user_id,
  doctor_id,
  room_id,
  appointment_date,
  appointment_time,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.room_id, a.status,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              TIME_FORMAT(a.appointment_time, '%H:%i:%s') AS appointment_time
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       WHERE a.appointment_id = ? AND p.user_id = ?
       FOR UPDATE`,
      [appointment_id, user_id],
    );
    if (!rows.length) {
      const err = new Error("APPOINTMENT_NOT_FOUND");
      err.code = "APPOINTMENT_NOT_FOUND";
      throw err;
    }

    const current = rows[0];
    if (!["BOOKED", "PENDING"].includes(current.status)) {
      const err = new Error("CANNOT_RESCHEDULE_STATUS");
      err.code = "CANNOT_RESCHEDULE_STATUS";
      throw err;
    }

    if (current.appointment_time) {
      const scheduledAt = new Date(`${current.appointment_date}T${current.appointment_time}`);
      if (scheduledAt.getTime() - Date.now() < 2 * 60 * 60 * 1000) {
        const err = new Error("RESCHEDULE_TOO_LATE");
        err.code = "RESCHEDULE_TOO_LATE";
        throw err;
      }
    }

    const nextDoctorId = doctor_id || current.doctor_id;
    const nextRoomId = room_id || current.room_id;

    await connection.query("SELECT staff_id FROM staff WHERE staff_id = ? FOR UPDATE", [nextDoctorId]);
    await connection.query("SELECT room_id FROM rooms WHERE room_id = ? FOR UPDATE", [nextRoomId]);

    const matchedShift = await verifyDoctorShiftSlot(connection, {
      doctor_id: nextDoctorId,
      room_id: nextRoomId,
      appointment_date,
      appointment_time,
    });
    if (!matchedShift) {
      const err = new Error("DOCTOR_SLOT_UNAVAILABLE");
      err.code = "DOCTOR_SLOT_UNAVAILABLE";
      throw err;
    }

    const [occupied] = await connection.query(
      `SELECT appointment_id FROM appointments
       WHERE appointment_id <> ?
         AND appointment_date = ?
         AND appointment_time = ?
         AND status NOT IN ('CANCELLED', 'NO_SHOW', 'LEFT_EARLY')
         AND (doctor_id = ? OR room_id = ? OR patient_id = ?)
       LIMIT 1
       FOR UPDATE`,
      [appointment_id, appointment_date, appointment_time, nextDoctorId, nextRoomId, current.patient_id],
    );
    if (occupied.length > 0) {
      const err = new Error("APPOINTMENT_SLOT_TAKEN");
      err.code = "APPOINTMENT_SLOT_TAKEN";
      throw err;
    }

    await connection.query(
      `UPDATE appointments
       SET doctor_id = ?, room_id = ?, appointment_date = ?, appointment_time = ?, status = 'BOOKED'
       WHERE appointment_id = ?`,
      [nextDoctorId, nextRoomId, appointment_date, appointment_time, appointment_id],
    );

    await logAudit(
      {
        userId: user_id,
        action: "RESCHEDULE_APPOINTMENT",
        entityType: "appointment",
        entityId: appointment_id,
        oldData: {
          doctor_id: current.doctor_id,
          room_id: current.room_id,
          appointment_date: current.appointment_date,
          appointment_time: current.appointment_time,
        },
        newData: {
          doctor_id: nextDoctorId,
          room_id: nextRoomId,
          appointment_date,
          appointment_time,
        },
      },
      connection,
    );

    await connection.commit();
    return {
      appointment_id,
      doctor_id: nextDoctorId,
      room_id: nextRoomId,
      appointment_date,
      appointment_time: appointment_time.slice(0, 5),
      status: "BOOKED",
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const getDoctorAvailabilityByDate = async (appointment_date, filters = {}) => {
  const conditions = [];
  const values = [appointment_date];
  if (filters.department_id) {
    conditions.push("d.department_id = ?");
    values.push(filters.department_id);
  }
  if (filters.doctor_id) {
    conditions.push("ss.staff_id = ?");
    values.push(filters.doctor_id);
  }
  if (filters.room_id) {
    conditions.push("ss.room_id = ?");
    values.push(filters.room_id);
  }
  const filterSql = conditions.length ? ` AND ${conditions.join(" AND ")}` : "";
  const [shifts] = await db.query(
    `SELECT ss.staff_shift_id, ss.staff_id AS doctor_id,
            s.full_name AS doctor_name,
            s.title AS doctor_title,
            COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee,
            d.department_id, d.department_name,
            ss.room_id, ss.max_patients,
            r.room_name, r.room_number, b.building_name,
            CASE
              WHEN r.room_number REGEXP '^[A-Za-z][0-9]'
                THEN CAST(SUBSTRING(r.room_number, 2, 1) AS UNSIGNED)
              ELSE NULL
            END AS floor_number,
            sh.shift_id, sh.shift_name, sh.start_time, sh.end_time
     FROM staff_shifts ss
     JOIN shifts sh ON sh.shift_id = ss.shift_id
     JOIN rooms r ON r.room_id = ss.room_id
     JOIN building b ON b.building_id = r.building_id
     JOIN departments d ON d.department_id = r.department_id
     JOIN staff s ON s.staff_id = ss.staff_id
     JOIN users u ON u.user_id = s.user_id
     LEFT JOIN consultation_fees f ON f.title = s.title
     LEFT JOIN consultation_fees default_fee ON default_fee.title = 'DEFAULT'
     WHERE ss.work_date = ?
       AND r.room_type = 'CLINIC'
       AND r.is_active = TRUE
       AND u.role = 'DOCTOR'
       AND u.is_active = TRUE${filterSql}
     ORDER BY d.department_name, r.room_name, s.full_name, sh.start_time`,
    values,
  );

  const [appointments] = await db.query(
    `SELECT doctor_id, room_id, TIME_FORMAT(appointment_time, '%H:%i') AS appointment_time
     FROM appointments
     WHERE appointment_date = ?
       AND appointment_time IS NOT NULL
       AND status NOT IN ('CANCELLED', 'NO_SHOW', 'LEFT_EARLY')`,
    [appointment_date],
  );
  const bookedDoctors = new Set(
    appointments.map((appointment) => `${appointment.doctor_id}:${appointment.appointment_time}`),
  );
  const bookedRooms = new Set(
    appointments.map((appointment) => `${appointment.room_id}:${appointment.appointment_time}`),
  );
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const currentMinute = now.getHours() * 60 + now.getMinutes();

  return shifts.map((shift) => {
    const [startHour, startMinute] = String(shift.start_time).slice(0, 5).split(":").map(Number);
    const [endHour, endMinute] = String(shift.end_time).slice(0, 5).split(":").map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    const available_slots = [];

    for (let minute = start; minute + 15 <= end && minute < 1440; minute += 15) {
      if (appointment_date === today && minute <= currentMinute) continue;
      const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      const occupied =
        bookedDoctors.has(`${shift.doctor_id}:${time}`) ||
        bookedRooms.has(`${shift.room_id}:${time}`);
      if (!occupied) available_slots.push(time);
    }

    return {
      ...shift,
      consultation_fee: shift.consultation_fee === null ? null : Number(shift.consultation_fee),
      available_slots,
    };
  });
};

module.exports = {
  createAppointment,
  cancelAppointmentByPatient,
  rescheduleAppointmentByPatient,
  getBookingOptions,
  getDoctorAvailabilityByDate,
};

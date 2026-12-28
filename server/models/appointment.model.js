const db = require("../config/db.config");
const {
  getVietnamDateTime,
  isPastAppointment,
} = require("../utils/vietnamTime");
const MAX_PATIENTS_PER_SLOT = 3;

const timeToMinutes = (value) => {
  const [hours, minutes] = String(value).slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
};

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
     WHERE r.room_type = 'CLINIC'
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

const createAppointment = async ({
  patient_id,
  user_id,
  doctor_id,
  room_id,
  appointment_date,
  appointment_time,
  patient_reason,
}) => {
  if (isPastAppointment(appointment_date, appointment_time)) {
    const error = new Error("Không thể đặt lịch cho khung giờ đã qua");
    error.code = "APPOINTMENT_TIME_PAST";
    throw error;
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [patients] = await connection.query(
      `SELECT patient_id
       FROM patients
       WHERE patient_id = ? AND user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [patient_id, user_id],
    );
    if (patients.length === 0) {
      const error = new Error("PATIENT_NOT_FOUND");
      error.code = "PATIENT_NOT_FOUND";
      throw error;
    }

    const [dailyAppointments] = await connection.query(
      `SELECT appointment_id
       FROM appointments
       WHERE patient_id = ?
         AND appointment_date = ?
         AND status <> 'CANCELLED'
       LIMIT 1
       FOR UPDATE`,
      [patient_id, appointment_date],
    );
    if (dailyAppointments.length > 0) {
      const error = new Error("PATIENT_DAILY_APPOINTMENT");
      error.code = "PATIENT_DAILY_APPOINTMENT";
      throw error;
    }

    // Serialize bookings for the doctor and room so concurrent requests cannot
    // claim the same available slot.
    await connection.query(
      "SELECT staff_id FROM staff WHERE staff_id = ? FOR UPDATE",
      [doctor_id],
    );
    await connection.query(
      "SELECT room_id FROM rooms WHERE room_id = ? FOR UPDATE",
      [room_id],
    );

    const [shifts] = await connection.query(
      `SELECT ss.staff_shift_id, sh.start_time, sh.end_time
       FROM staff_shifts ss
       JOIN shifts sh ON sh.shift_id = ss.shift_id
       JOIN rooms r ON r.room_id = ss.room_id
       JOIN staff s ON s.staff_id = ss.staff_id
       JOIN users u ON u.user_id = s.user_id
       WHERE ss.staff_id = ?
         AND ss.room_id = ?
         AND r.room_type = 'CLINIC'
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
    const matchesSlotGrid = shifts.some((shift) => {
      const start = timeToMinutes(shift.start_time);
      const end = timeToMinutes(shift.end_time);
      return (
        end > start &&
        requestedMinute >= start &&
        requestedMinute + 15 <= end &&
        (requestedMinute - start) % 15 === 0
      );
    });
    if (!matchesSlotGrid) {
      const error = new Error("DOCTOR_SLOT_UNAVAILABLE");
      error.code = "DOCTOR_SLOT_UNAVAILABLE";
      throw error;
    }

    const [slotBookings] = await connection.query(
      `SELECT appointment_id, doctor_id, room_id
       FROM appointments
       WHERE appointment_date = ?
           AND TIME_FORMAT(appointment_time, '%H:%i') = TIME_FORMAT(?, '%H:%i')
         AND status <> 'CANCELLED'
         FOR UPDATE`,
      [appointment_date, appointment_time],
    );
    const doctorSlotCount = slotBookings.filter(
      (booking) => Number(booking.doctor_id) === doctor_id,
    ).length;
    const roomSlotCount = slotBookings.filter(
      (booking) => Number(booking.room_id) === room_id,
    ).length;
    if (
      doctorSlotCount >= MAX_PATIENTS_PER_SLOT ||
      roomSlotCount >= MAX_PATIENTS_PER_SLOT
    ) {
      const error = new Error("APPOINTMENT_SLOT_TAKEN");
      error.code = "APPOINTMENT_SLOT_TAKEN";
      throw error;
    }

    const uniqueDailySlots = new Set();
    shifts.forEach((shift) => {
      const start = timeToMinutes(shift.start_time);
      const end = timeToMinutes(shift.end_time);
      for (let minute = start; minute + 15 <= end; minute += 15) {
          uniqueDailySlots.add(minute);
      }
    });
    const dailyCapacity = uniqueDailySlots.size * MAX_PATIENTS_PER_SLOT;
    const [dailyBookings] = await connection.query(
      `SELECT COUNT(*) AS booking_count
         FROM appointments
         WHERE doctor_id = ?
           AND appointment_date = ?
           AND status <> 'CANCELLED'
         FOR UPDATE`,
      [doctor_id, appointment_date],
    );
    const dailyCount = Number(dailyBookings[0]?.booking_count || 0);
    if (dailyCount >= dailyCapacity) {
      const error = new Error("DOCTOR_DAILY_LIMIT");
      error.code = "DOCTOR_DAILY_LIMIT";
      throw error;
    }

    const orderedDailyMinutes = Array.from(uniqueDailySlots).sort(
      (a, b) => a - b,
    );
    const slotIndex = orderedDailyMinutes.indexOf(requestedMinute);
    if (slotIndex < 0) {
      const error = new Error("DOCTOR_SLOT_UNAVAILABLE");
      error.code = "DOCTOR_SLOT_UNAVAILABLE";
      throw error;
    }
    const queueNumber =
      slotIndex * MAX_PATIENTS_PER_SLOT + doctorSlotCount + 1;

    const [result] = await connection.query(
      `INSERT INTO appointments
        (patient_id, doctor_id, room_id, appointment_date, appointment_time,
         status, queue_number, visit_type)
       VALUES (?, ?, ?, ?, ?, 'PENDING', ?, 'BOOKED')`,
      [patient_id, doctor_id, room_id, appointment_date, appointment_time, queueNumber],
    );
    await connection.query(
      `INSERT INTO medical_records
        (appointment_id, patient_id, doctor_id, patient_notes)
       VALUES (?, ?, ?, ?)`,
      [result.insertId, patient_id, doctor_id, patient_reason],
    );

    const [appointments] = await connection.query(
      `SELECT a.appointment_id, a.patient_id, p.full_name AS patient_name,
              a.doctor_id, s.full_name AS doctor_name, a.room_id, r.room_name,
              a.appointment_date, a.appointment_time, a.status, a.queue_number,
              a.visit_type, a.created_at
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       JOIN staff s ON s.staff_id = a.doctor_id
       JOIN rooms r ON r.room_id = a.room_id
       WHERE a.appointment_id = ?`,
      [result.insertId],
    );

    await connection.commit();
    return appointments[0] || null;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const cancelAppointment = async ({ appointment_id, user_id }) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [appointments] = await connection.query(
      `SELECT a.appointment_id, a.status
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       WHERE a.appointment_id = ? AND p.user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [appointment_id, user_id],
    );

    if (appointments.length === 0) {
      const error = new Error(
        "Không tìm thấy lịch hẹn thuộc tài khoản này.",
      );
      error.code = "APPOINTMENT_NOT_FOUND";
      throw error;
    }

    if (appointments[0].status !== "PENDING") {
      const error = new Error(
        `Không thể hủy lịch hẹn khi trạng thái là ${appointments[0].status}.`,
      );
      error.code = "INVALID_STATUS_TRANSITION";
      throw error;
    }

    const [result] = await connection.query(
      `UPDATE appointments
       SET status = 'CANCELLED'
       WHERE appointment_id = ?
         AND status = 'PENDING'`,
      [appointment_id],
    );
    if (result.affectedRows === 0) {
      const error = new Error("Không thể hủy lịch hẹn.");
      error.code = "INVALID_STATUS_TRANSITION";
      throw error;
    }

    await connection.commit();
    return {
      appointment_id,
      status: "CANCELLED",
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
  const filterSql = conditions.length
    ? ` AND ${conditions.join(" AND ")}`
    : "";
  const [shifts] = await db.query(
    `SELECT ss.staff_shift_id, ss.staff_id AS doctor_id,
            s.full_name AS doctor_name,
            s.title AS doctor_title,
            COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee,
            d.department_id, d.department_name,
            ss.room_id,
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
       AND u.role = 'DOCTOR'
       AND u.is_active = TRUE${filterSql}
     ORDER BY d.department_name, r.room_name, s.full_name, sh.start_time`,
    values,
  );

  const [appointments] = await db.query(
    `SELECT doctor_id, room_id, TIME_FORMAT(appointment_time, '%H:%i') AS appointment_time
     FROM appointments
     WHERE appointment_date = ?
       AND status <> 'CANCELLED'`,
    [appointment_date],
  );
  const doctorSlotCounts = new Map();
  const roomSlotCounts = new Map();
  const dailyDoctorCounts = new Map();
  appointments.forEach((appointment) => {
    const doctorSlotKey =
      `${appointment.doctor_id}:${appointment.appointment_time}`;
    const roomSlotKey =
      `${appointment.room_id}:${appointment.appointment_time}`;
    doctorSlotCounts.set(
      doctorSlotKey,
      (doctorSlotCounts.get(doctorSlotKey) || 0) + 1,
    );
    roomSlotCounts.set(
      roomSlotKey,
      (roomSlotCounts.get(roomSlotKey) || 0) + 1,
    );
    dailyDoctorCounts.set(
      Number(appointment.doctor_id),
      (dailyDoctorCounts.get(Number(appointment.doctor_id)) || 0) + 1,
    );
  });
  const vietnamNow = getVietnamDateTime();
  const today = vietnamNow.date;
  const currentMinute = vietnamNow.minute;

  return shifts.map((shift) => {
    const [startHour, startMinute] = String(shift.start_time)
      .slice(0, 5)
      .split(":")
      .map(Number);
    const [endHour, endMinute] = String(shift.end_time)
      .slice(0, 5)
      .split(":")
      .map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    const available_slots = [];
    const doctorShifts = shifts.filter(
      (item) => Number(item.doctor_id) === Number(shift.doctor_id),
    );
    const uniqueDailyMinutes = new Set();
    doctorShifts.forEach((item) => {
      const itemStart = timeToMinutes(item.start_time);
      const itemEnd = timeToMinutes(item.end_time);
      if (itemEnd > itemStart) {
        for (let minute = itemStart; minute + 15 <= itemEnd; minute += 15) {
          uniqueDailyMinutes.add(minute);
        }
      }
    });
    const dailyCapacity =
      uniqueDailyMinutes.size * MAX_PATIENTS_PER_SLOT;
    const dailyCount =
      dailyDoctorCounts.get(Number(shift.doctor_id)) || 0;
    if (dailyCount >= dailyCapacity) {
      return {
        ...shift,
        consultation_fee:
          shift.consultation_fee === null
            ? null
            : Number(shift.consultation_fee),
        available_slots,
        remaining_daily_slots: Math.max(
          0,
          dailyCapacity - dailyCount,
        ),
        remaining_daily_slots: 0,
      };
    }

    for (let minute = start; minute + 15 <= end && minute < 1440; minute += 15) {
      const isPast =
        appointment_date === today && minute <= currentMinute;
      const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(
        minute % 60,
      ).padStart(2, "0")}`;
      const doctorCount =
        doctorSlotCounts.get(`${shift.doctor_id}:${time}`) || 0;
      const roomCount =
        roomSlotCounts.get(`${shift.room_id}:${time}`) || 0;
      const remaining =
        MAX_PATIENTS_PER_SLOT -
        Math.max(doctorCount, roomCount);
      if (remaining > 0) {
        const orderedDailyMinutes = Array.from(uniqueDailyMinutes).sort(
          (a, b) => a - b,
        );
        const slotIndex = orderedDailyMinutes.indexOf(minute);
        const predictedQueueNumber =
          slotIndex < 0
            ? doctorCount + 1
            : slotIndex * MAX_PATIENTS_PER_SLOT + doctorCount + 1;
        available_slots.push({
          time,
          remaining,
          predicted_queue_number: predictedQueueNumber,
          is_past: isPast,
          disabled: isPast,
        });
      }
    }

    return {
      ...shift,
      consultation_fee:
        shift.consultation_fee === null
          ? null
          : Number(shift.consultation_fee),
      available_slots,
    };
  });
};

module.exports = {
  createAppointment,
  cancelAppointment,
  getBookingOptions,
  getDoctorAvailabilityByDate,
};

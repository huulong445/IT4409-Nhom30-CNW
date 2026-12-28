const db = require("../config/db.config");
const { getVietnamDateTime } = require("../utils/vietnamTime");
const WALK_IN_SLOT_CAPACITY = 3;

const timeToMinutes = (value) => {
  const [hours, minutes] = String(value).slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
};

const searchPatients = async (query) => {
  const pattern = `%${query}%`;
  const [rows] = await db.query(
    `SELECT p.patient_id, p.full_name, DATE_FORMAT(p.dob, '%Y-%m-%d') AS dob,
            p.gender, p.address, p.identity_card, p.insurance_number,
            COALESCE(p.phone, u.phone) AS phone, p.created_at
     FROM patients p
     LEFT JOIN users u ON u.user_id = p.user_id
     WHERE p.full_name LIKE ?
        OR p.identity_card LIKE ?
        OR COALESCE(p.phone, u.phone) LIKE ?
     ORDER BY
       CASE
         WHEN p.identity_card = ? THEN 0
         WHEN COALESCE(p.phone, u.phone) = ? THEN 1
         ELSE 2
       END,
       p.full_name
     LIMIT 20`,
    [pattern, pattern, pattern, query, query],
  );

  return rows;
};

const createPatient = async ({
  full_name,
  dob,
  gender,
  address,
  identity_card,
  phone,
}) => {
  const [existing] = await db.query(
    `SELECT patient_id
     FROM patients
     WHERE identity_card = ?
     LIMIT 1`,
    [identity_card],
  );
  if (existing.length > 0) {
    const error = new Error("Hồ sơ bệnh nhân với CCCD này đã tồn tại");
    error.code = "PATIENT_IDENTITY_EXISTS";
    throw error;
  }

  const [result] = await db.query(
    `INSERT INTO patients
      (user_id, full_name, dob, gender, address, identity_card,
       insurance_number, phone)
     VALUES (NULL, ?, ?, ?, ?, ?, NULL, ?)`,
    [
      full_name,
      dob,
      gender,
      address,
      identity_card,
      phone,
    ],
  );

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name,
            DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
            gender, address, identity_card, insurance_number, phone,
            created_at
     FROM patients
     WHERE patient_id = ?`,
    [result.insertId],
  );

  return rows[0] || null;
};

const createWalkIn = async ({
  patient_id,
  department_id,
  doctor_id,
  room_id,
  appointment_date,
  appointment_time,
  reason,
  receptionist_id,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [patients] = await connection.query(
      `SELECT patient_id
       FROM patients
       WHERE patient_id = ?
       LIMIT 1
       FOR UPDATE`,
      [patient_id],
    );
    if (patients.length === 0) {
      const error = new Error("Không tìm thấy hồ sơ bệnh nhân.");
      error.code = "PATIENT_NOT_FOUND";
      throw error;
    }

    const vietnamNow = getVietnamDateTime();
    const appointmentDate = appointment_date || vietnamNow.date;
    const [dailyAppointments] = await connection.query(
      `SELECT appointment_id
       FROM appointments
       WHERE patient_id = ?
         AND appointment_date = ?
         AND status <> 'CANCELLED'
       LIMIT 1
       FOR UPDATE`,
      [patient_id, appointmentDate],
    );
    if (dailyAppointments.length > 0) {
      const error = new Error("Bệnh nhân đã có lịch khám trong ngày này.");
      error.code = "PATIENT_DAILY_APPOINTMENT";
      throw error;
    }

    const [doctors] = await connection.query(
      `SELECT s.staff_id, s.department_id
       FROM staff s
       JOIN users u ON u.user_id = s.user_id
       WHERE s.staff_id = ?
         AND u.role = 'DOCTOR'
         AND u.is_active = TRUE
       LIMIT 1
       FOR UPDATE`,
      [doctor_id],
    );
    if (
      doctors.length === 0 ||
      Number(doctors[0].department_id) !== department_id
    ) {
      const error = new Error(
        "Bác sĩ không tồn tại hoặc không thuộc khoa đã chọn.",
      );
      error.code = "DOCTOR_NOT_FOUND";
      throw error;
    }

    let selectedRoomId = room_id;
    if (selectedRoomId) {
      const [rooms] = await connection.query(
        `SELECT room_id
         FROM rooms
         WHERE room_id = ?
           AND department_id = ?
           AND room_type = 'CLINIC'
         LIMIT 1
         FOR UPDATE`,
        [selectedRoomId, department_id],
      );
      if (rooms.length === 0) {
        const error = new Error("Phòng khám không thuộc khoa đã chọn.");
        error.code = "ROOM_NOT_FOUND";
        throw error;
      }
    } else {
      const [rooms] = await connection.query(
        `SELECT room_id
         FROM rooms
         WHERE department_id = ?
           AND room_type = 'CLINIC'
         ORDER BY room_id
         LIMIT 1
         FOR UPDATE`,
        [department_id],
      );
      if (rooms.length === 0) {
        const error = new Error("Khoa chưa có phòng khám.");
        error.code = "ROOM_NOT_FOUND";
        throw error;
      }
      selectedRoomId = rooms[0].room_id;
    }

    const [shifts] = await connection.query(
      `SELECT ss.room_id, sh.start_time, sh.end_time
       FROM staff_shifts ss
       JOIN shifts sh ON sh.shift_id = ss.shift_id
       WHERE ss.staff_id = ?
         AND ss.work_date = ?
       FOR UPDATE`,
      [doctor_id, appointmentDate],
    );
    if (shifts.length === 0) {
      const error = new Error("Bác sĩ không có ca trực trong ngày.");
      error.code = "DOCTOR_SLOT_UNAVAILABLE";
      throw error;
    }

    const currentMinute = vietnamNow.minute;
    const isToday = appointmentDate === vietnamNow.date;
    const requestedMinute = appointment_time
      ? timeToMinutes(appointment_time)
      : null;
    let nextMinute = null;
    const uniqueDailyMinutes = new Set();
    shifts.forEach((shift) => {
      const start = timeToMinutes(shift.start_time);
      const end = timeToMinutes(shift.end_time);
      if (end <= start) return;
      for (let minute = start; minute + 15 <= end; minute += 15) {
        uniqueDailyMinutes.add(minute);
      }
    });
    const selectedRoomShifts = shifts.filter(
      (shift) => Number(shift.room_id) === Number(selectedRoomId),
    );
    const selectedRoomMinutes = new Set();
    selectedRoomShifts.forEach((shift) => {
      const start = timeToMinutes(shift.start_time);
      const end = timeToMinutes(shift.end_time);
      if (end <= start) return;
      for (let minute = start; minute + 15 <= end; minute += 15) {
        selectedRoomMinutes.add(minute);
        if (
          isToday &&
          minute >= currentMinute &&
          (nextMinute === null || minute < nextMinute)
        ) {
          nextMinute = minute;
        }
      }
    });

    if (requestedMinute !== null) {
      if (!selectedRoomMinutes.has(requestedMinute)) {
        const error = new Error(
          "Khung giờ không thuộc ca trực của bác sĩ.",
        );
        error.code = "DOCTOR_SLOT_UNAVAILABLE";
        throw error;
      }
      if (isToday && requestedMinute <= currentMinute) {
        const error = new Error("Khung giờ khám đã qua.");
        error.code = "DOCTOR_SLOT_UNAVAILABLE";
        throw error;
      }
      nextMinute = requestedMinute;
    }

    if (nextMinute === null) {
      const error = new Error("Bác sĩ đã hết khung giờ khám trong ngày.");
      error.code = "DOCTOR_DAILY_LIMIT";
      throw error;
    }

    const [existingAppointments] = await connection.query(
      `SELECT appointment_time, room_id
       FROM appointments
       WHERE doctor_id = ?
         AND appointment_date = ?
         AND status <> 'CANCELLED'
       FOR UPDATE`,
      [doctor_id, appointmentDate],
    );
    while (nextMinute !== null && requestedMinute === null) {
      const slotCount = existingAppointments.filter(
        (appointment) =>
          timeToMinutes(appointment.appointment_time) === nextMinute,
      ).length;
      const roomCount = existingAppointments.filter(
        (appointment) =>
          timeToMinutes(appointment.appointment_time) === nextMinute &&
          Number(appointment.room_id) === Number(selectedRoomId),
      ).length;
      if (
        slotCount < WALK_IN_SLOT_CAPACITY &&
        roomCount < WALK_IN_SLOT_CAPACITY
      ) break;
      const allMinutes = Array.from(uniqueDailyMinutes).sort((a, b) => a - b);
      const index = allMinutes.indexOf(nextMinute);
      nextMinute =
        index >= 0 && index + 1 < allMinutes.length
          ? allMinutes[index + 1]
          : null;
    }
    if (requestedMinute !== null) {
      const slotCount = existingAppointments.filter(
        (appointment) =>
          timeToMinutes(appointment.appointment_time) === requestedMinute,
      ).length;
      const roomCount = existingAppointments.filter(
        (appointment) =>
          timeToMinutes(appointment.appointment_time) === requestedMinute &&
          Number(appointment.room_id) === Number(selectedRoomId),
      ).length;
      if (
        slotCount >= WALK_IN_SLOT_CAPACITY ||
        roomCount >= WALK_IN_SLOT_CAPACITY
      ) {
        const error = new Error("Khung giờ khám đã kín.");
        error.code = "APPOINTMENT_SLOT_TAKEN";
        throw error;
      }
    }

    if (nextMinute === null) {
      const error = new Error("Không còn khung giờ trống trong ngày.");
      error.code = "DOCTOR_DAILY_LIMIT";
      throw error;
    }

    const dailyCapacity =
      uniqueDailyMinutes.size * WALK_IN_SLOT_CAPACITY;
    if (existingAppointments.length >= dailyCapacity) {
      const error = new Error("Bác sĩ đã đạt giới hạn số bệnh nhân trong ngày.");
      error.code = "DOCTOR_DAILY_LIMIT";
      throw error;
    }

    const appointmentTime = `${String(Math.floor(nextMinute / 60)).padStart(2, "0")}:${String(
      nextMinute % 60,
    ).padStart(2, "0")}:00`;

    const orderedDailyMinutes = Array.from(uniqueDailyMinutes).sort(
      (a, b) => a - b,
    );
    const slotIndex = orderedDailyMinutes.indexOf(nextMinute);
    if (slotIndex < 0) {
      const error = new Error("Không xác định được khung giờ.");
      error.code = "DOCTOR_SLOT_UNAVAILABLE";
      throw error;
    }
    const slotCount = existingAppointments.filter(
      (appointment) =>
        timeToMinutes(appointment.appointment_time) === nextMinute,
    ).length;
    const queueNumber =
      slotIndex * WALK_IN_SLOT_CAPACITY + slotCount + 1;

    const [result] = await connection.query(
      `INSERT INTO appointments
        (patient_id, doctor_id, room_id, appointment_date,
         appointment_time, status, queue_number,
         visit_type, reason, receptionist_id, check_in_at)
       VALUES
         (?, ?, ?, ?, ?, 'WAITING', ?, 'WALK_IN',
         ?, ?, CURRENT_TIMESTAMP)`,
      [
        patient_id,
        doctor_id,
        selectedRoomId,
        appointmentDate,
        appointmentTime,
        queueNumber,
        reason,
        receptionist_id,
      ],
    );

    await connection.query(
      `INSERT INTO medical_records
        (appointment_id, patient_id, doctor_id, patient_notes)
       VALUES (?, ?, ?, ?)`,
      [result.insertId, patient_id, doctor_id, reason || null],
    );

    const [appointments] = await connection.query(
      `SELECT a.appointment_id, a.patient_id, p.full_name AS patient_name,
              a.doctor_id, s.full_name AS doctor_name,
              a.room_id, r.room_name, r.room_number,
              d.department_id, d.department_name,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              TIME_FORMAT(a.appointment_time, '%H:%i:%s') AS appointment_time,
              a.status, a.queue_number, a.visit_type,
              a.reason, a.check_in_at, a.created_at
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       JOIN staff s ON s.staff_id = a.doctor_id
       JOIN rooms r ON r.room_id = a.room_id
       JOIN departments d ON d.department_id = s.department_id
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

const checkInAppointment = async ({
  appointment_id,
  receptionist_id,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const vietnamToday = getVietnamDateTime().date;

    const [appointments] = await connection.query(
      `SELECT appointment_id, doctor_id, appointment_date, status
       FROM appointments
       WHERE appointment_id = ?
         AND appointment_date = ?
       LIMIT 1
       FOR UPDATE`,
      [appointment_id, vietnamToday],
    );
    if (appointments.length === 0) {
      const error = new Error("Không tìm thấy lịch hẹn trong ngày.");
      error.code = "APPOINTMENT_NOT_FOUND";
      throw error;
    }
    if (appointments[0].status !== "PENDING") {
      const error = new Error(
        "Chỉ có thể check-in lịch hẹn đang ở trạng thái PENDING.",
      );
      error.code = "INVALID_APPOINTMENT_STATUS";
      throw error;
    }

    await connection.query(
      "SELECT staff_id FROM staff WHERE staff_id = ? FOR UPDATE",
      [appointments[0].doctor_id],
    );
    await connection.query(
      `UPDATE appointments
       SET status = 'WAITING',
           receptionist_id = ?,
           check_in_at = CURRENT_TIMESTAMP
       WHERE appointment_id = ?
         AND status = 'PENDING'`,
      [
        receptionist_id,
        appointment_id,
      ],
    );

    const [rows] = await connection.query(
      `SELECT a.appointment_id, a.patient_id, p.full_name AS patient_name,
              a.doctor_id, s.full_name AS doctor_name,
              a.room_id, r.room_name, r.room_number,
              d.department_id, d.department_name,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              TIME_FORMAT(a.appointment_time, '%H:%i:%s') AS appointment_time,
              a.status, a.queue_number, a.visit_type,
              a.reason, a.check_in_at, a.created_at
       FROM appointments a
       JOIN patients p ON p.patient_id = a.patient_id
       JOIN staff s ON s.staff_id = a.doctor_id
       JOIN rooms r ON r.room_id = a.room_id
       JOIN departments d ON d.department_id = s.department_id
       WHERE a.appointment_id = ?`,
      [appointment_id],
    );

    await connection.commit();
    return rows[0] || null;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const getReceptionOptions = async () => {
  const [departments] = await db.query(
    `SELECT DISTINCT d.department_id, d.department_name
     FROM departments d
     JOIN staff s ON s.department_id = d.department_id
     JOIN users u ON u.user_id = s.user_id
     WHERE u.role = 'DOCTOR' AND u.is_active = TRUE
     ORDER BY d.department_name`,
  );
  const [doctors] = await db.query(
    `SELECT s.staff_id AS doctor_id, s.full_name AS doctor_name,
            s.department_id, d.department_name
     FROM staff s
     JOIN users u ON u.user_id = s.user_id
     JOIN departments d ON d.department_id = s.department_id
     WHERE u.role = 'DOCTOR' AND u.is_active = TRUE
     ORDER BY d.department_name, s.full_name`,
  );
  const [rooms] = await db.query(
    `SELECT room_id, room_number, room_name, department_id
     FROM rooms
     WHERE room_type = 'CLINIC'
     ORDER BY department_id, room_number`,
  );

  return { departments, doctors, rooms };
};

module.exports = {
  searchPatients,
  createPatient,
  createWalkIn,
  checkInAppointment,
  getReceptionOptions,
};

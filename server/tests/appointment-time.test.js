import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");
const appointmentModel = require("../models/appointment.model");

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Appointment time validation", () => {
  it("đánh dấu khung giờ đã qua trong availability theo giờ Việt Nam", async () => {
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    vi.spyOn(db, "query")
      .mockResolvedValueOnce([
        [
          {
            staff_shift_id: 1,
            doctor_id: 8,
            doctor_name: "BS. Test",
            doctor_title: null,
            consultation_fee: null,
            department_id: 3,
            department_name: "Nội",
            room_id: 9,
            room_name: "Phòng khám",
            room_number: "A101",
            building_name: "A",
            floor_number: 1,
            shift_id: 1,
            shift_name: "Sáng",
            start_time: "09:00:00",
            end_time: "12:00:00",
          },
        ],
      ])
      .mockResolvedValueOnce([[]]);

    const availability =
      await appointmentModel.getDoctorAvailabilityByDate("2026-12-28");

    expect(availability[0].available_slots[0]).toMatchObject({
      time: "09:00",
      is_past: true,
      disabled: true,
    });
  });

  it("tạo khung giờ cho ca đêm qua ngày", async () => {
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    vi.spyOn(db, "query")
      .mockResolvedValueOnce([
        [
          {
            staff_shift_id: 3,
            doctor_id: 8,
            doctor_name: "BS. Test",
            doctor_title: null,
            consultation_fee: null,
            department_id: 3,
            department_name: "Nội",
            room_id: 9,
            room_name: "Phòng khám",
            room_number: "A101",
            building_name: "A",
            floor_number: 1,
            shift_id: 3,
            shift_name: "Ca Đêm",
            start_time: "18:00:00",
            end_time: "06:00:00",
          },
        ],
      ])
      .mockResolvedValueOnce([[]]);

    const availability =
      await appointmentModel.getDoctorAvailabilityByDate("2026-12-28");

    expect(availability[0].available_slots[0]).toMatchObject({
      time: "18:00",
      is_past: false,
      disabled: false,
    });
    expect(availability[0].available_slots.at(-1).time).toBe("23:45");
  });

  it("cho phép đặt lịch trong ca đêm qua ngày", async () => {
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    const connection = {
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ patient_id: 1 }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([
          [
            {
              staff_shift_id: 3,
              room_id: 9,
              start_time: "18:00:00",
              end_time: "06:00:00",
            },
          ],
        ])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[{ booking_count: 0 }]])
        .mockResolvedValueOnce([[{ insertId: 55 }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([
          [
            {
              appointment_id: 55,
              patient_id: 1,
              doctor_id: 8,
              room_id: 9,
              appointment_date: "2026-12-28",
              appointment_time: "18:00:00",
              status: "PENDING",
            },
          ],
        ]),
    };
    vi.spyOn(db, "getConnection").mockResolvedValue(connection);

    const appointment = await appointmentModel.createAppointment({
      patient_id: 1,
      user_id: 2,
      doctor_id: 8,
      room_id: 9,
      appointment_date: "2026-12-28",
      appointment_time: "18:00",
      patient_reason: "Khám bệnh",
    });

    expect(appointment.appointment_id).toBe(55);
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).not.toHaveBeenCalled();
  });
});

describe("Overnight booking across New Year", () => {
  const shift = {
    doctor_id: 4, room_id: 3, shift_date: "2098-12-31",
    start_time: "18:00:00", end_time: "06:00:00",
  };
  const nextDay = "2099-01-01";

  it("chỉ trả về phần rạng sáng của ca hôm trước và bỏ giờ đã kín", async () => {
    const query = vi.spyOn(db, "query")
      .mockResolvedValueOnce([[shift]])
      .mockResolvedValueOnce([Array(3).fill({
        doctor_id: 4, room_id: 3, appointment_time: "01:00",
      })]);
    const [result] = await appointmentModel.getDoctorAvailabilityByDate(nextDay);
    expect(query.mock.calls[0][1]).toEqual([nextDay, nextDay]);
    const times = result.available_slots.map((slot) => slot.time);
    expect(times).toHaveLength(23);
    expect(times[0]).toBe("00:00");
    expect(times.at(-1)).toBe("05:45");
    expect(times).not.toContain("01:00");
  });

  it.each([
    [shift.shift_date, "23:45", true],
    [nextDay, "00:00", true],
    [nextDay, "05:45", true],
    [nextDay, "06:00", false],
  ])("kiểm tra ghi lịch %s %s", async (date, time, valid) => {
    const connection = {
      beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn(),
      query: vi.fn(async (sql) => {
        if (sql.includes("FROM patients")) return [[{ patient_id: 1 }]];
        if (sql.includes("FROM staff_shifts")) return [[shift]];
        if (sql.includes("COUNT(*)")) return [[{ booking_count: 0 }]];
        if (sql.includes("INSERT INTO appointments")) return [{ insertId: 1 }];
        return [[]];
      }),
    };
    vi.spyOn(db, "getConnection").mockResolvedValue(connection);
    const booking = appointmentModel.createAppointment({
      user_id: 1, patient_id: 1, doctor_id: 4, room_id: 3,
      appointment_date: date, appointment_time: time, patient_reason: "",
    });
    if (!valid) {
      await expect(booking).rejects.toMatchObject({ code: "DOCTOR_SLOT_UNAVAILABLE" });
      expect(connection.rollback).toHaveBeenCalled();
      return;
    }
    await booking;
    const insert = connection.query.mock.calls.find(([sql]) =>
      sql.includes("INSERT INTO appointments"),
    );
    expect(insert[1].slice(3, 5)).toEqual([date, time]);
    expect(connection.commit).toHaveBeenCalled();
  });
});

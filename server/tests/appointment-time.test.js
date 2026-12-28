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
});

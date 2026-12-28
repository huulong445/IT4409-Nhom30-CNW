import { createRequire } from "node:module";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");
const shiftChangeModel = require("../models/ShiftChangeRequest.model");

const connection = {
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
};

vi.spyOn(db, "getConnection").mockResolvedValue(connection);

const requestRow = {
  request_id: 15,
  requester_id: 8,
  current_staff_shift_id: 44,
  target_staff_shift_id: 55,
  desired_work_date: null,
  desired_shift_id: null,
  desired_room_id: null,
  status: "PENDING",
};

const assignments = {
  44: {
    staff_shift_id: 44,
    staff_id: 8,
    shift_id: 1,
    room_id: 4,
    work_date: "2026-12-29",
  },
  55: {
    staff_shift_id: 55,
    staff_id: 9,
    shift_id: 2,
    room_id: 5,
    work_date: "2026-12-30",
  },
};

const slots = {
  "1|2026-12-29": {
    start_at: "2026-12-29 08:00:00",
    end_at: "2026-12-29 12:00:00",
    is_future: 1,
  },
  "2|2026-12-30": {
    start_at: "2026-12-30 13:00:00",
    end_at: "2026-12-30 17:00:00",
    is_future: 1,
  },
};

let hasScheduleConflict;

beforeEach(() => {
  vi.clearAllMocks();
  hasScheduleConflict = false;

  connection.query.mockImplementation(async (sql, params = []) => {
    if (
      sql.includes("FROM shift_change_requests") &&
      sql.includes("WHERE request_id = ?")
    ) {
      return [[requestRow]];
    }

    if (
      sql.includes("FROM staff_shifts") &&
      sql.includes("WHERE staff_shift_id = ?")
    ) {
      return [[assignments[params[0]]]];
    }

    if (sql.includes("FROM staff s")) {
      return [
        [
          {
            staff_id: params[0],
            department_id: 3,
            role: "DOCTOR",
            is_active: 1,
          },
        ],
      ];
    }

    if (sql.includes("FROM rooms")) {
      return [
        [
          {
            room_id: params[0],
            room_type: "CLINIC",
            department_id: 3,
          },
        ],
      ];
    }

    if (
      sql.includes("FROM shifts") &&
      sql.includes("WHERE shift_id = ?")
    ) {
      return [[slots[`${params[3]}|${params[0]}`]]];
    }

    if (sql.includes("SELECT ss.staff_shift_id")) {
      return [hasScheduleConflict ? [{ staff_shift_id: 99 }] : []];
    }

    if (sql.includes("SELECT appointment_id")) {
      return [[]];
    }

    if (
      sql.includes("UPDATE staff_shifts") ||
      sql.includes("UPDATE shift_change_requests")
    ) {
      return [{ affectedRows: 1 }];
    }

    throw new Error(`Unexpected SQL: ${sql}`);
  });
});

describe("Shift change model", () => {
  it("admin duyệt đổi chéo thì cập nhật cả hai ca trong transaction", async () => {
    const result = await shiftChangeModel.review(
      15,
      1,
      "APPROVED",
      "Đã duyệt",
    );

    expect(result).toEqual({ request_id: 15, status: "APPROVED" });
    expect(connection.beginTransaction).toHaveBeenCalledOnce();
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledOnce();

    const updateCalls = connection.query.mock.calls.filter(([sql]) =>
      sql.includes("UPDATE staff_shifts"),
    );

    expect(updateCalls).toHaveLength(2);
    expect(updateCalls[0][1]).toEqual([
      2,
      5,
      "2026-12-30",
      44,
    ]);
    expect(updateCalls[1][1]).toEqual([
      1,
      4,
      "2026-12-29",
      55,
    ]);
  });

  it("không duyệt nếu bác sĩ hoặc phòng đích bị trùng lịch", async () => {
    hasScheduleConflict = true;

    await expect(
      shiftChangeModel.review(15, 1, "APPROVED", "Đã duyệt"),
    ).rejects.toMatchObject({
      status: 409,
      message: "Bác sĩ hoặc phòng đích bị trùng lịch",
    });

    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(connection.release).toHaveBeenCalledOnce();
  });
});

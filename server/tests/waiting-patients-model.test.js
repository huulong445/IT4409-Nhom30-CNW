import { createRequire } from "node:module";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");

const connection = {
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    release: vi.fn(),
    query: vi.fn(),
};

vi.spyOn(db, "getConnection").mockResolvedValue(connection);

const {
    updateAppointmentStatus,
} = require("../models/doctor_model/WaitingPatients.model");

describe("updateAppointmentStatus", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("cho phép trạng thái IN_PROGRESS chuyển sang IN_PROGRESS", async () => {
        connection.query
            .mockResolvedValueOnce([[{ status: "IN_PROGRESS" }]])
            .mockResolvedValueOnce([{ affectedRows: 1 }]);

        await expect(
            updateAppointmentStatus(10, 2, "IN_PROGRESS"),
        ).resolves.toEqual({ affectedRows: 1 });

        expect(connection.query).toHaveBeenNthCalledWith(
            2,
            expect.stringContaining("UPDATE appointments"),
            ["IN_PROGRESS", 10, 2, "IN_PROGRESS"],
        );
    });

    it("cho phép trạng thái WAITING của vãng lai chuyển sang IN_PROGRESS", async () => {
        connection.query
            .mockResolvedValueOnce([[{ status: "WAITING" }]])
            .mockResolvedValueOnce([{ affectedRows: 1 }]);

        await expect(
            updateAppointmentStatus(10, 2, "IN_PROGRESS"),
        ).resolves.toEqual({ affectedRows: 1 });

        expect(connection.query).toHaveBeenNthCalledWith(
            2,
            expect.stringContaining("UPDATE appointments"),
            ["IN_PROGRESS", 10, 2, "WAITING"],
        );
    });

    it("cho phép trạng thái IN_PROGRESS chuyển sang COMPLETED", async () => {
        connection.query
            .mockResolvedValueOnce([[{ status: "IN_PROGRESS" }]])
            .mockResolvedValueOnce([{ affectedRows: 1 }]);

        await expect(
            updateAppointmentStatus(10, 2, "COMPLETED"),
        ).resolves.toEqual({ affectedRows: 1 });

        expect(connection.query).toHaveBeenNthCalledWith(
            2,
            expect.stringContaining("UPDATE appointments"),
            ["COMPLETED", 10, 2, "IN_PROGRESS"],
        );
    });
});

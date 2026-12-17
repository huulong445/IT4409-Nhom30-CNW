USE hospital_db;

CREATE TABLE IF NOT EXISTS shift_change_requests (
    request_id INT AUTO_INCREMENT PRIMARY KEY,

    -- 1. Người gửi yêu cầu & Ca làm hiện tại muốn đổi
    requester_id INT NOT NULL,              -- FK -> staff.staff_id
    current_staff_shift_id INT NOT NULL,    -- FK -> staff_shifts.staff_shift_id

    -- 2. Đích đến (Hỗ trợ cả 2 kiểu: đổi sang 1 ca có sẵn của đồng nghiệp HOẶC xin chuyển sang ngày/ca mới)
    target_staff_shift_id INT NULL,         -- FK -> staff_shifts.staff_shift_id (nếu đổi chéo ca với NV khác)
    desired_work_date DATE NULL,            -- Ngày muốn chuyển sang
    desired_shift_id INT NULL,              -- FK -> shifts.shift_id (Ca Sáng/Chiều/Đêm muốn chuyển sang)
    desired_room_id INT NULL,               -- FK -> rooms.room_id (Tùy chọn: phòng muốn chuyển sang nếu có)

    reason TEXT NOT NULL,
    status ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',

    -- 4. Thông tin Admin xét duyệt
    reviewed_by INT NULL,                   -- FK -> users.user_id
    admin_note TEXT NULL,
    reviewed_at DATETIME NULL,

    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_shift_req_requester
        FOREIGN KEY (requester_id) REFERENCES staff(staff_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_shift_req_current_shift
        FOREIGN KEY (current_staff_shift_id) REFERENCES staff_shifts(staff_shift_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_shift_req_target_shift
        FOREIGN KEY (target_staff_shift_id) REFERENCES staff_shifts(staff_shift_id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_shift_req_desired_shift
        FOREIGN KEY (desired_shift_id) REFERENCES shifts(shift_id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_shift_req_desired_room
        FOREIGN KEY (desired_room_id) REFERENCES rooms(room_id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_shift_req_reviewer
        FOREIGN KEY (reviewed_by) REFERENCES users(user_id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_shift_req_status ON shift_change_requests(status);
CREATE INDEX idx_shift_req_requester ON shift_change_requests(requester_id, status);
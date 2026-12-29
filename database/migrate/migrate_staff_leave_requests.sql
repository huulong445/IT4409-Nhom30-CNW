-- Apply to the selected hospital database before deploying the API.
-- Snapshot the original shift so the request survives manual reassignment.
CREATE TABLE IF NOT EXISTS staff_leave_requests (
  leave_id INT AUTO_INCREMENT PRIMARY KEY,
  staff_id INT NOT NULL,
  staff_shift_id INT NULL,
  shift_id INT NULL,
  shift_label VARCHAR(150) NULL,
  room_label VARCHAR(255) NULL,
  from_date DATE NOT NULL,
  to_date DATE NOT NULL,
  leave_type ENUM('ANNUAL','SICK','PERSONAL','BUSINESS') NOT NULL,
  reason TEXT NOT NULL,
  suggested_replacement VARCHAR(255) NOT NULL DEFAULT '',
  status ENUM('PENDING','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  reviewed_by INT NULL,
  reviewed_at DATETIME NULL,
  admin_note TEXT NULL,
  replacement_staff_name VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(staff_id),
  FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL,
  INDEX idx_leave_period (staff_id, status, from_date, to_date),
  CHECK (to_date >= from_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

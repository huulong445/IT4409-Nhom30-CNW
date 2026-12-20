-- =============================================================================
-- MIGRATION: CLINICAL WORKFLOW V2 (5 Roles: PATIENT, RECEPTIONIST, DOCTOR, LAB_TECH, ADMIN)
-- Tương thích MySQL 8.0+ & MariaDB 10.5+, chạy idempotent.
-- =============================================================================

USE hospital_db;
SET SQL_SAFE_UPDATES = 0;

DROP PROCEDURE IF EXISTS sp_add_col_if_missing;
DROP PROCEDURE IF EXISTS sp_add_fk_if_missing;
DROP PROCEDURE IF EXISTS sp_add_idx_if_missing;

DELIMITER $$
CREATE PROCEDURE sp_add_col_if_missing(
    IN p_table VARCHAR(64),
    IN p_column VARCHAR(64),
    IN p_definition TEXT
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = p_table
          AND COLUMN_NAME = p_column
    ) THEN
        SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
        PREPARE stmt FROM @ddl;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$

CREATE PROCEDURE sp_add_fk_if_missing(
    IN p_table VARCHAR(64),
    IN p_constraint VARCHAR(64),
    IN p_definition TEXT
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = p_table
          AND CONSTRAINT_NAME = p_constraint
    ) THEN
        SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD CONSTRAINT `', p_constraint, '` ', p_definition);
        PREPARE stmt FROM @ddl;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$

CREATE PROCEDURE sp_add_idx_if_missing(
    IN p_table VARCHAR(64),
    IN p_index VARCHAR(64),
    IN p_definition TEXT
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = p_table
          AND INDEX_NAME = p_index
    ) THEN
        SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD ', p_definition);
        PREPARE stmt FROM @ddl;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$
DELIMITER ;

-- 1. Mở rộng bảng rooms & staff_shifts & lab_services
CALL sp_add_col_if_missing('rooms', 'is_active', 'BOOLEAN NOT NULL DEFAULT TRUE AFTER room_type');
CALL sp_add_col_if_missing('rooms', 'max_daily_patients', 'INT NULL AFTER is_active');
CALL sp_add_col_if_missing('staff_shifts', 'max_patients', 'INT NOT NULL DEFAULT 20 AFTER work_date');

CREATE TABLE IF NOT EXISTS lab_services (
    lab_service_id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    unit_price DECIMAL(12, 0) NOT NULL DEFAULT 0,
    description TEXT NULL,
    preparation_note VARCHAR(255) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_lab_services_unit_price CHECK (unit_price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CALL sp_add_col_if_missing('lab_services', 'preparation_note', 'VARCHAR(255) NULL AFTER description');

-- 2. Mở rộng bảng patients (SĐT vãng lai, dị ứng, tiền sử, người giám hộ, hồ sơ tạm, gộp hồ sơ)
CALL sp_add_col_if_missing('patients', 'phone', 'VARCHAR(20) NULL AFTER gender');
CALL sp_add_col_if_missing('patients', 'allergies', 'TEXT NULL AFTER insurance_number');
CALL sp_add_col_if_missing('patients', 'medical_history', 'TEXT NULL AFTER allergies');
CALL sp_add_col_if_missing('patients', 'guardian_name', 'VARCHAR(100) NULL AFTER medical_history');
CALL sp_add_col_if_missing('patients', 'guardian_phone', 'VARCHAR(20) NULL AFTER guardian_name');
CALL sp_add_col_if_missing('patients', 'guardian_relation', 'VARCHAR(50) NULL AFTER guardian_phone');
CALL sp_add_col_if_missing('patients', 'is_temporary', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER guardian_relation');
CALL sp_add_col_if_missing('patients', 'merged_into_patient_id', 'INT NULL AFTER is_temporary');
CALL sp_add_fk_if_missing('patients', 'fk_patients_merged_into', 'FOREIGN KEY (merged_into_patient_id) REFERENCES patients(patient_id) ON DELETE SET NULL ON UPDATE CASCADE');

UPDATE patients p
JOIN users u ON u.user_id = p.user_id
SET p.phone = u.phone
WHERE p.phone IS NULL;

-- 3. Mở rộng bảng appointments (2 luồng, check-in, hàng đợi ưu tiên Ưu tiên > Đủ KQ CLS > Giờ hẹn > Giờ đến, tái khám)
ALTER TABLE appointments
    MODIFY COLUMN appointment_time TIME NULL,
    MODIFY COLUMN status ENUM(
        'BOOKED',
        'PENDING',
        'CHECKED_IN',
        'IN_PROGRESS',
        'WAITING_LAB',
        'LAB_READY',
        'COMPLETED',
        'CANCELLED',
        'NO_SHOW',
        'LEFT_EARLY'
    ) NOT NULL DEFAULT 'BOOKED';

CALL sp_add_col_if_missing('appointments', 'visit_type', "ENUM('BOOKED', 'WALK_IN', 'FOLLOW_UP') NOT NULL DEFAULT 'BOOKED' AFTER room_id");
CALL sp_add_col_if_missing('appointments', 'priority_level', 'TINYINT NOT NULL DEFAULT 0 AFTER visit_type');
CALL sp_add_col_if_missing('appointments', 'queue_number', 'INT NULL AFTER priority_level');
CALL sp_add_col_if_missing('appointments', 'checked_in_at', 'DATETIME NULL AFTER queue_number');
CALL sp_add_col_if_missing('appointments', 'called_count', 'TINYINT NOT NULL DEFAULT 0 AFTER checked_in_at');
CALL sp_add_col_if_missing('appointments', 'booking_code', 'VARCHAR(30) NULL AFTER called_count');
CALL sp_add_col_if_missing('appointments', 'reason', 'TEXT NULL AFTER booking_code');
CALL sp_add_col_if_missing('appointments', 'parent_appointment_id', 'INT NULL AFTER reason');
CALL sp_add_col_if_missing('appointments', 'booked_by_user_id', 'INT NULL AFTER parent_appointment_id');
CALL sp_add_col_if_missing('appointments', 'cancel_reason', 'VARCHAR(255) NULL AFTER booked_by_user_id');
CALL sp_add_col_if_missing('appointments', 'cancelled_by', 'INT NULL AFTER cancel_reason');
CALL sp_add_col_if_missing('appointments', 'cancelled_at', 'DATETIME NULL AFTER cancelled_by');

UPDATE appointments SET status = 'BOOKED' WHERE status = 'PENDING';
UPDATE appointments SET booking_code = CONCAT('APT-', LPAD(appointment_id, 6, '0')) WHERE booking_code IS NULL;
UPDATE appointments a
JOIN medical_records mr ON mr.appointment_id = a.appointment_id
SET a.reason = mr.patient_notes
WHERE a.reason IS NULL AND mr.patient_notes IS NOT NULL AND mr.patient_notes <> '';

CALL sp_add_idx_if_missing('appointments', 'idx_appointments_patient', 'INDEX idx_appointments_patient (patient_id)');

SET @idx_old_slot := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'appointments'
      AND INDEX_NAME = 'uq_appointments_patient_doctor_slot'
);
SET @sql_drop_old_slot := IF(
    @idx_old_slot > 0,
    'ALTER TABLE appointments DROP INDEX uq_appointments_patient_doctor_slot',
    'SELECT 1'
);
PREPARE stmt FROM @sql_drop_old_slot;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CALL sp_add_idx_if_missing('appointments', 'uq_appointments_booking_code', 'UNIQUE INDEX uq_appointments_booking_code (booking_code)');
CALL sp_add_fk_if_missing('appointments', 'fk_appointments_parent', 'FOREIGN KEY (parent_appointment_id) REFERENCES appointments(appointment_id) ON DELETE SET NULL ON UPDATE CASCADE');
CALL sp_add_fk_if_missing('appointments', 'fk_appointments_booked_by', 'FOREIGN KEY (booked_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE');

-- 4. Mở rộng bảng medical_records
CALL sp_add_col_if_missing('medical_records', 'preliminary_diagnosis', 'VARCHAR(255) NULL AFTER symptoms');
CALL sp_add_col_if_missing('medical_records', 'secondary_icd10', 'VARCHAR(100) NULL AFTER diagnosis_icd10');
CALL sp_add_col_if_missing('medical_records', 'disposition', "ENUM('OUTPATIENT', 'PROCEDURE', 'ADMIT', 'TRANSFER', 'FOLLOW_UP', 'NO_DISEASE') NULL AFTER vital_signs");
CALL sp_add_col_if_missing('medical_records', 'follow_up_date', 'DATE NULL AFTER disposition');
CALL sp_add_col_if_missing('medical_records', 'follow_up_note', 'VARCHAR(255) NULL AFTER follow_up_date');
CALL sp_add_col_if_missing('medical_records', 'transfer_destination', 'VARCHAR(150) NULL AFTER follow_up_note');
CALL sp_add_col_if_missing('medical_records', 'transfer_reason', 'TEXT NULL AFTER transfer_destination');
CALL sp_add_col_if_missing('medical_records', 'is_locked', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER transfer_reason');
CALL sp_add_col_if_missing('medical_records', 'locked_at', 'DATETIME NULL AFTER is_locked');
CALL sp_add_col_if_missing('medical_records', 'updated_at', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at');

-- 5. Danh mục ICD-10
CREATE TABLE IF NOT EXISTS icd10_codes (
    code VARCHAR(20) PRIMARY KEY,
    name_vi VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NULL,
    group_name VARCHAR(150) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO icd10_codes (code, name_vi, name_en, group_name) VALUES
('A09', 'Tiêu chảy và viêm dạ dày ruột có nguồn gốc nhiễm khuẩn', 'Infectious gastroenteritis and colitis', 'Bệnh nhiễm trùng'),
('A97', 'Sốt xuất huyết Dengue', 'Dengue', 'Bệnh nhiễm trùng'),
('B01', 'Thủy đậu', 'Varicella [chickenpox]', 'Bệnh nhiễm trùng'),
('E11', 'Đái tháo đường không phụ thuộc insulin (Tuýp 2)', 'Type 2 diabetes mellitus', 'Nội tiết - Chuyển hóa'),
('E78.0', 'Tăng cholesterol máu đơn thuần', 'Pure hypercholesterolaemia', 'Nội tiết - Chuyển hóa'),
('E79.0', 'Tăng acid uric máu chưa có dấu hiệu viêm khớp', 'Hyperuricaemia without signs of inflammatory arthritis', 'Nội tiết - Chuyển hóa'),
('G43', 'Đau nửa đầu (Migraine)', 'Migraine', 'Thần kinh'),
('G44.2', 'Đau đầu căng thẳng', 'Tension-type headache', 'Thần kinh'),
('H10', 'Viêm kết mạc', 'Conjunctivitis', 'Mắt'),
('H66', 'Viêm tai giữa có mủ', 'Suppurative and unspecified otitis media', 'Tai Mũi Họng'),
('I10', 'Tăng huyết áp vô căn (nguyên phát)', 'Essential (primary) hypertension', 'Tim mạch'),
('I20', 'Cơn đau thắt ngực', 'Angina pectoris', 'Tim mạch'),
('I25', 'Bệnh tim thiếu máu cục bộ mạn tính', 'Chronic ischaemic heart disease', 'Tim mạch'),
('I50', 'Suy tim', 'Heart failure', 'Tim mạch'),
('J00', 'Viêm mũi họng cấp (cảm lạnh thông thường)', 'Acute nasopharyngitis [common cold]', 'Hô hấp'),
('J02.9', 'Viêm họng cấp không đặc hiệu', 'Acute pharyngitis, unspecified', 'Hô hấp'),
('J03.9', 'Viêm amidan cấp', 'Acute tonsillitis', 'Hô hấp'),
('J06.9', 'Nhiễm khuẩn đường hô hấp trên cấp tính', 'Acute upper respiratory infection, unspecified', 'Hô hấp'),
('J11', 'Cúm, chưa xác định được virus', 'Influenza, virus not identified', 'Hô hấp'),
('J18.9', 'Viêm phổi, không đặc hiệu', 'Pneumonia, unspecified', 'Hô hấp'),
('J20.9', 'Viêm phế quản cấp', 'Acute bronchitis, unspecified', 'Hô hấp'),
('J30', 'Viêm mũi dị ứng và vận mạch', 'Vasomotor and allergic rhinitis', 'Hô hấp'),
('J45', 'Hen phế quản', 'Asthma', 'Hô hấp'),
('K21', 'Bệnh trào ngược dạ dày - thực quản (GERD)', 'Gastro-oesophageal reflux disease', 'Tiêu hóa'),
('K25', 'Loét dạ dày', 'Gastric ulcer', 'Tiêu hóa'),
('K29.7', 'Viêm dạ dày không đặc hiệu', 'Gastritis, unspecified', 'Tiêu hóa'),
('K30', 'Chứng khó tiêu chức năng', 'Functional dyspepsia', 'Tiêu hóa'),
('K58', 'Hội chứng ruột kích thích', 'Irritable bowel syndrome', 'Tiêu hóa'),
('K76.0', 'Gan nhiễm mỡ', 'Fatty (change of) liver', 'Tiêu hóa'),
('L20', 'Viêm da cơ địa', 'Atopic dermatitis', 'Da liễu'),
('L50', 'Mày đay', 'Urticaria', 'Da liễu'),
('M10', 'Bệnh Gút (Gout)', 'Gout', 'Cơ xương khớp'),
('M17', 'Thoái hóa khớp gối', 'Gonarthrosis [arthrosis of knee]', 'Cơ xương khớp'),
('M47', 'Thoái hóa cột sống', 'Spondylosis', 'Cơ xương khớp'),
('M54.5', 'Đau thắt lưng', 'Low back pain', 'Cơ xương khớp'),
('N20', 'Sỏi thận và niệu quản', 'Calculus of kidney and ureter', 'Tiết niệu'),
('N39.0', 'Nhiễm khuẩn đường tiết niệu', 'Urinary tract infection, site not specified', 'Tiết niệu'),
('R50.9', 'Sốt không rõ nguyên nhân', 'Fever, unspecified', 'Triệu chứng'),
('R51', 'Đau đầu', 'Headache', 'Triệu chứng'),
('Z00.0', 'Khám sức khỏe tổng quát', 'General medical examination', 'Khám dự phòng');

-- 6. Mở rộng bảng lab_requests & lab_results
ALTER TABLE lab_requests
    MODIFY COLUMN status ENUM(
        'REQUESTED',
        'SAMPLE_COLLECTED',
        'PROCESSING',
        'COMPLETED',
        'SAMPLE_REJECTED',
        'CANCELLED'
    ) NOT NULL DEFAULT 'REQUESTED';

CALL sp_add_col_if_missing('lab_requests', 'lab_service_id', 'INT NULL AFTER doctor_id');
CALL sp_add_col_if_missing('lab_requests', 'priority', "ENUM('ROUTINE', 'URGENT') NOT NULL DEFAULT 'ROUTINE' AFTER test_type");
CALL sp_add_col_if_missing('lab_requests', 'preparation_note', 'VARCHAR(255) NULL AFTER priority');
CALL sp_add_col_if_missing('lab_requests', 'reject_reason', 'VARCHAR(255) NULL AFTER status');
CALL sp_add_col_if_missing('lab_requests', 'doctor_viewed_at', 'DATETIME NULL AFTER reject_reason');

CALL sp_add_col_if_missing('lab_results', 'is_critical', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER attachment_url');
CALL sp_add_col_if_missing('lab_results', 'critical_notified_at', 'DATETIME NULL AFTER is_critical');
CALL sp_add_col_if_missing('lab_results', 'version', 'INT NOT NULL DEFAULT 1 AFTER critical_notified_at');
CALL sp_add_col_if_missing('lab_results', 'updated_at', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER completed_at');

-- 7. Mở rộng bảng medicine & prescriptions
CALL sp_add_col_if_missing('medicine', 'active_ingredient', 'VARCHAR(150) NULL AFTER name');
CALL sp_add_col_if_missing('medicine', 'dosage_form', 'VARCHAR(50) NULL AFTER active_ingredient');
CALL sp_add_col_if_missing('medicine', 'min_stock', 'INT NOT NULL DEFAULT 10 AFTER quantity');
CALL sp_add_col_if_missing('medicine', 'is_controlled', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER is_insurance_covered');
CALL sp_add_col_if_missing('medicine', 'is_active', 'BOOLEAN NOT NULL DEFAULT TRUE AFTER unit');

CALL sp_add_col_if_missing('prescriptions', 'status', "ENUM('ACTIVE', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE' AFTER doctor_id");
CALL sp_add_col_if_missing('prescriptions', 'days_supply', 'INT NULL AFTER status');

-- 8. Bảng audit_logs (BR11) & consent_forms (BR10)
CREATE TABLE IF NOT EXISTS audit_logs (
    log_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    action VARCHAR(60) NOT NULL,
    entity_type VARCHAR(60) NOT NULL,
    entity_id VARCHAR(64) NOT NULL,
    old_data JSON NULL,
    new_data JSON NULL,
    reason VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_entity (entity_type, entity_id),
    INDEX idx_audit_user (user_id, created_at),
    CONSTRAINT fk_audit_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS consent_forms (
    consent_id INT AUTO_INCREMENT PRIMARY KEY,
    record_id INT NOT NULL,
    patient_id INT NOT NULL,
    procedure_name VARCHAR(200) NOT NULL,
    signed_by_name VARCHAR(100) NOT NULL,
    relationship VARCHAR(50) NOT NULL DEFAULT 'Bản thân',
    notes TEXT NULL,
    signed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by INT NULL,
    CONSTRAINT fk_consent_record FOREIGN KEY (record_id)
        REFERENCES medical_records(record_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_consent_patient FOREIGN KEY (patient_id)
        REFERENCES patients(patient_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_consent_creator FOREIGN KEY (created_by)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Index bổ sung
CALL sp_add_idx_if_missing('patients', 'idx_patients_phone', 'INDEX idx_patients_phone (phone)');
CALL sp_add_idx_if_missing('appointments', 'idx_appointments_queue', 'INDEX idx_appointments_queue (doctor_id, appointment_date, status, priority_level)');

DROP PROCEDURE IF EXISTS sp_add_col_if_missing;
DROP PROCEDURE IF EXISTS sp_add_fk_if_missing;
DROP PROCEDURE IF EXISTS sp_add_idx_if_missing;

SET SQL_SAFE_UPDATES = 1;

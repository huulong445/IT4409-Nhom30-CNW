USE hospital_db;
SET SQL_SAFE_UPDATES = 0;
CREATE TABLE IF NOT EXISTS lab_services (
    lab_service_id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    unit_price DECIMAL(12, 0) NOT NULL,
    description TEXT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_lab_services_unit_price CHECK (unit_price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO lab_services (code, name, unit_price, description) VALUES
('XN-HH-01', 'Tổng phân tích tế bào máu ngoại vi (24 thông số)', 150000, 'Có thể cần nhịn ăn theo hướng dẫn của nhân viên y tế.'),
('XN-SH-01', 'Định lượng Glucose máu', 40000, 'Nhịn ăn 8-12 giờ nếu được chỉ định xét nghiệm đường huyết lúc đói.'),
('XN-SH-02', 'Đo hoạt độ men gan (AST/ALT)', 80000, NULL),
('XN-SH-03', 'Bộ mỡ máu toàn phần (Cholesterol, Triglycerid, HDL-C, LDL-C)', 120000, 'Thường cần nhịn ăn 9-12 giờ theo hướng dẫn của bác sĩ.'),
('XN-SH-04', 'Định lượng Ure, Creatinin máu (Đánh giá chức năng thận)', 90000, NULL),
('CDHA-ECG', 'Điện tâm đồ thông thường (ECG 12 chuyển đạo)', 80000, 'Mặc trang phục thuận tiện; thông báo cho nhân viên nếu đang dùng thuốc.'),
('CDHA-XQN', 'Chụp X-quang ngực thẳng kỹ thuật số (CR/DR)', 150000, 'Thông báo nếu đang mang thai hoặc nghi ngờ mang thai.');

ALTER TABLE lab_requests
    ADD COLUMN lab_service_id INT NULL AFTER doctor_id,
    ADD CONSTRAINT fk_lab_requests_service
        FOREIGN KEY (lab_service_id) REFERENCES lab_services(lab_service_id)
        ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE lab_requests lr
JOIN lab_services ls
  ON ls.name = lr.test_type OR ls.code = lr.test_type
SET lr.lab_service_id = ls.lab_service_id
WHERE lr.lab_service_id IS NULL;

CREATE TABLE IF NOT EXISTS consultation_fees (
    fee_id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(50) NOT NULL UNIQUE,
    fee_amount DECIMAL(12, 0) NOT NULL,
    description VARCHAR(255) NULL,
    CONSTRAINT chk_consultation_fees_amount CHECK (fee_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO consultation_fees (title, fee_amount, description) VALUES
('Bác sĩ', 150000, 'Giá khám cơ bản theo chức danh bác sĩ.'),
('Thạc sĩ', 180000, 'Giá khám cơ bản theo chức danh thạc sĩ.'),
('Tiến sĩ', 220000, 'Giá khám cơ bản theo chức danh tiến sĩ.'),
('PGS.TS', 250000, 'Giá khám cơ bản theo chức danh phó giáo sư, tiến sĩ.'),
('GS.TS', 300000, 'Giá khám cơ bản theo chức danh giáo sư, tiến sĩ.'),
('DEFAULT', 150000, 'Giá mặc định khi không nhận diện được chức danh.');

ALTER TABLE staff
    ADD COLUMN title_original VARCHAR(50) NULL AFTER title;

UPDATE staff
SET title_original = title,
    title = CASE
        WHEN (title LIKE '%GS.TS%' AND title NOT LIKE '%PGS.TS%') OR
             (title LIKE '%Giáo sư%' AND title NOT LIKE '%Phó Giáo sư%')
            THEN 'GS.TS'
        WHEN title LIKE '%PGS.TS%' OR title LIKE '%Phó Giáo sư%'
            THEN 'PGS.TS'
        WHEN title LIKE '%Tiến sĩ%' OR title LIKE '%TS.%'
            THEN 'Tiến sĩ'
        WHEN title LIKE '%Thạc sĩ%'
            THEN 'Thạc sĩ'
        WHEN title LIKE '%Bác sĩ%' OR title LIKE '%BS.%'
            THEN 'Bác sĩ'
        ELSE title
    END
WHERE title IS NOT NULL
  AND title_original IS NULL
  AND (
      title LIKE '%Giáo sư%' OR title LIKE '%GS.TS%' OR
      title LIKE '%Tiến sĩ%' OR title LIKE '%TS.%' OR
      title LIKE '%Thạc sĩ%' OR title LIKE '%Bác sĩ%' OR title LIKE '%BS.%'
  );
SET SQL_SAFE_UPDATES = 1;

-- =============================================================================
-- HOSPITAL MANAGEMENT SYSTEM (HMS) - RESET & FULL SEED DATA
-- Target DB: MySQL 8.0+ / MariaDB 10.5+
-- Engine: InnoDB | Charset: utf8mb4_unicode_ci
-- Thời gian dữ liệu: Tháng 12/2026 (Mốc hôm nay: 17/12/2026)
-- =============================================================================

USE hospital_db;
SET NAMES utf8mb4;

-- =============================================================================
-- PHẦN 1: XÓA SẠCH DỮ LIỆU CŨ (THEO THỨ TỰ AN TOÀN)
-- =============================================================================
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE payment_transactions;
TRUNCATE TABLE invoice_items;
TRUNCATE TABLE invoices;
TRUNCATE TABLE lab_results;
TRUNCATE TABLE lab_requests;
TRUNCATE TABLE prescription_details;
TRUNCATE TABLE prescriptions;
TRUNCATE TABLE medical_records;
TRUNCATE TABLE appointments;
TRUNCATE TABLE shift_change_requests;
TRUNCATE TABLE staff_shifts;
TRUNCATE TABLE shifts;
TRUNCATE TABLE staff;
TRUNCATE TABLE patients;
TRUNCATE TABLE rooms;
TRUNCATE TABLE building;
TRUNCATE TABLE departments;
TRUNCATE TABLE medicine;
TRUNCATE TABLE lab_services;
TRUNCATE TABLE consultation_fees;
TRUNCATE TABLE users;

SET FOREIGN_KEY_CHECKS = 1;

-- =============================================================================
-- PHẦN 2: DỮ LIỆU DANH MỤC CƠ BẢN (MASTER DATA)
-- =============================================================================

-- 1. CONSULTATION_FEES (Bảng giá khám theo chức danh)
INSERT INTO consultation_fees (fee_id, title, fee_amount, description) VALUES
(1, 'Bác sĩ',   150000, 'Giá khám cơ bản theo chức danh bác sĩ.'),
(2, 'Thạc sĩ',  180000, 'Giá khám cơ bản theo chức danh thạc sĩ.'),
(3, 'Tiến sĩ',  220000, 'Giá khám cơ bản theo chức danh tiến sĩ.'),
(4, 'PGS.TS',   250000, 'Giá khám cơ bản theo chức danh phó giáo sư, tiến sĩ.'),
(5, 'GS.TS',    300000, 'Giá khám cơ bản theo chức danh giáo sư, tiến sĩ.'),
(6, 'DEFAULT',  150000, 'Giá mặc định khi không nhận diện được chức danh.');

-- 2. LAB_SERVICES (Danh mục dịch vụ xét nghiệm & CĐHA)
INSERT INTO lab_services (lab_service_id, code, name, unit_price, description, is_active) VALUES
(1, 'XN-HH-01', 'Tổng phân tích tế bào máu ngoại vi (24 thông số)', 150000, 'Có thể cần nhịn ăn theo hướng dẫn của nhân viên y tế.', TRUE),
(2, 'XN-SH-01', 'Định lượng Glucose máu', 40000, 'Nhịn ăn 8-12 giờ nếu được chỉ định xét nghiệm đường huyết lúc đói.', TRUE),
(3, 'XN-SH-02', 'Đo hoạt độ men gan (AST/ALT)', 80000, NULL, TRUE),
(4, 'XN-SH-03', 'Bộ mỡ máu toàn phần (Cholesterol, Triglycerid, HDL-C, LDL-C)', 120000, 'Thường cần nhịn ăn 9-12 giờ theo hướng dẫn của bác sĩ.', TRUE),
(5, 'XN-SH-04', 'Định lượng Ure, Creatinin máu (Đánh giá chức năng thận)', 90000, NULL, TRUE),
(6, 'CDHA-ECG', 'Điện tâm đồ thông thường (ECG 12 chuyển đạo)', 80000, 'Mặc trang phục thuận tiện; thông báo cho nhân viên nếu đang dùng thuốc.', TRUE),
(7, 'CDHA-XQN', 'Chụp X-quang ngực thẳng kỹ thuật số (CR/DR)', 150000, 'Thông báo nếu đang mang thai hoặc nghi ngờ mang thai.', TRUE);

-- 3. MEDICINE (Danh mục & tồn kho thuốc)
INSERT INTO medicine (med_id, name, unit_price, quantity, is_insurance_covered, unit) VALUES
(1,  'Paracetamol 500mg',         2000,  500, TRUE,  'Viên'),
(2,  'Amoxicillin 500mg',         5000,  300, TRUE,  'Viên'),
(3,  'Omeprazole 20mg',           6000,  250, TRUE,  'Viên'),
(4,  'Amlodipine 5mg',            4000,  400, TRUE,  'Viên'),
(5,  'Loratadine 10mg',           3000,  350, FALSE, 'Viên'),
(6,  'Vitamin C 500mg',           2500,  600, FALSE, 'Viên'),
(7,  'Oresol 245',                5000,  200, TRUE,  'Gói'),
(8,  'Clarithromycin 500mg',      12000, 150, TRUE,  'Viên'),
(9,  'Salbutamol Siro 100ml',     45000, 80,  TRUE,  'Chai'),
(10, 'Ibuprofen 400mg',           3500,  300, FALSE, 'Viên');

-- 4. DEPARTMENTS (Khoa / Phòng ban)
INSERT INTO departments (department_id, code, department_name, description) VALUES
(1, 'BAN QUẢN TRỊ',     'Ban Quản trị & Điều hành', 'Quản lý hệ thống và điều phối bệnh viện'),
(2, 'KHOA NỘI',     'Khoa Nội tổng hợp',        'Khám và điều trị các bệnh lý nội khoa'),
(3, 'KHOA NGOẠI',   'Khoa Ngoại tổng hợp',      'Khám và xử trí các bệnh lý ngoại khoa'),
(4, 'KHOA NHI',     'Khoa Nhi',                 'Khám và chăm sóc sức khỏe trẻ em'),
(5, 'KHOA SẢN',     'Khoa Sản phụ khoa',        'Khám thai và bệnh lý phụ khoa'),
(6, 'KHOA TIM MẠCH',     'Khoa Tim mạch',            'Chẩn đoán và điều trị bệnh lý tim mạch'),
(7, 'LAB',       'Khoa Xét nghiệm & CĐHA',   'Thực hiện xét nghiệm sinh hóa, huyết học, X-quang'),
(8, 'RECEPTION', 'Bộ phận Tiếp đón',         'Đăng ký khám, thu ngân và hướng dẫn bệnh nhân');

-- 5. BUILDING (Tòa nhà)
INSERT INTO building (building_id, building_name) VALUES
(1, 'Tòa nhà A - Khu Khám bệnh'),
(2, 'Tòa nhà B - Khu Cận lâm sàng');

-- 6. ROOMS (Phòng khám / Phòng xét nghiệm / Quầy tiếp đón)
INSERT INTO rooms (room_id, building_id, department_id, room_number, room_name, room_type) VALUES
(1,  1, 2, 'A101', 'Phòng khám Nội 1',       'CLINIC'),
(2,  1, 2, 'A102', 'Phòng khám Nội 2',       'CLINIC'),
(3,  1, 3, 'A103', 'Phòng khám Ngoại 1',     'CLINIC'),
(4,  1, 4, 'A201', 'Phòng khám Nhi 1',       'CLINIC'),
(5,  1, 5, 'A202', 'Phòng khám Sản 1',       'CLINIC'),
(6,  1, 6, 'A203', 'Phòng khám Tim mạch 1',  'CLINIC'),
(7,  2, 7, 'B101', 'Phòng Xét nghiệm Máu',   'LAB'),
(8,  2, 7, 'B102', 'Phòng X-Quang & ECG',    'LAB'),
(9,  1, 8, 'A001', 'Quầy Tiếp đón - Thu ngân','OTHER'),
(10, 1, 1, 'A301', 'Phòng Điều hành Admin',  'OTHER');

-- 7. SHIFTS (Ca làm việc)
INSERT INTO shifts (shift_id, shift_name, start_time, end_time) VALUES
(1, 'Ca Sáng',  '07:30:00', '11:30:00'),
(2, 'Ca Chiều', '13:30:00', '17:30:00'),
(3, 'Ca Đêm',   '18:00:00', '06:00:00');

-- =============================================================================
-- PHẦN 3: TÀI KHOẢN & NHÂN SỰ / BỆNH NHÂN
-- =============================================================================


-- 8. USERS (11 nhân sự + 10 bệnh nhân có tài khoản app = 21 users)
INSERT INTO users (user_id, username, password_hash, email, phone, role, is_active) VALUES
-- Nhân sự (user_id 1..11)
(1,  'admin',     '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'admin@hospital.vn',     '0901000001', 'ADMIN',        TRUE),
(2,  'bs_an',     '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bs.an@hospital.vn',     '0901000002', 'DOCTOR',       TRUE),
(3,  'bs_binh',   '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bs.binh@hospital.vn',   '0901000003', 'DOCTOR',       TRUE),
(4,  'bs_cuong',  '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bs.cuong@hospital.vn',  '0901000004', 'DOCTOR',       TRUE),
(5,  'bs_dung',   '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bs.dung@hospital.vn',   '0901000005', 'DOCTOR',       TRUE),
(6,  'bs_hoa',    '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bs.hoa@hospital.vn',    '0901000006', 'DOCTOR',       TRUE),
(7,  'bs_khanh',  '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bs.khanh@hospital.vn',  '0901000007', 'DOCTOR',       TRUE),
(8,  'tt_lan',    '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'tt.lan@hospital.vn',    '0901000008', 'RECEPTIONIST', TRUE),
(9,  'tt_mai',    '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'tt.mai@hospital.vn',    '0901000009', 'RECEPTIONIST', TRUE),
(10, 'ktv_nam',   '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'ktv.nam@hospital.vn',   '0901000010', 'LAB_TECH',     TRUE),
(11, 'ktv_phong', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'ktv.phong@hospital.vn', '0901000011', 'LAB_TECH',     TRUE),
-- Bệnh nhân có tài khoản (user_id 12..21)
(12, 'bn_01', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn01@gmail.com', '0912000001', 'PATIENT', TRUE),
(13, 'bn_02', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn02@gmail.com', '0912000002', 'PATIENT', TRUE),
(14, 'bn_03', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn03@gmail.com', '0912000003', 'PATIENT', TRUE),
(15, 'bn_04', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn04@gmail.com', '0912000004', 'PATIENT', TRUE),
(16, 'bn_05', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn05@gmail.com', '0912000005', 'PATIENT', TRUE),
(17, 'bn_06', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn06@gmail.com', '0912000006', 'PATIENT', TRUE),
(18, 'bn_07', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn07@gmail.com', '0912000007', 'PATIENT', TRUE),
(19, 'bn_08', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn08@gmail.com', '0912000008', 'PATIENT', TRUE),
(20, 'bn_09', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn09@gmail.com', '0912000009', 'PATIENT', TRUE),
(21, 'bn_10', '$2b$10$mHKbkH4SN1zklnY1n6Bp9.ZS1KXpt2KK3vfE7oU87F1hXDIyrQz.q', 'bn10@gmail.com', '0912000010', 'PATIENT', TRUE);

-- 9. STAFF (Hồ sơ nhân viên — có đầy đủ title và title_original khớp ERD)
INSERT INTO staff (staff_id, user_id, department_id, full_name, title, title_original, license_number) VALUES
(1,  1,  1, 'Nguyễn Quản Trị',   'Quản trị viên', 'Quản trị viên hệ thống', 'ADM-0001'),
(2,  2,  2, 'BS. Nguyễn Văn An', 'PGS.TS',        'PGS.TS. Bác sĩ',         'CCHN-1001'),
(3,  3,  2, 'BS. Trần Văn Bình', 'Thạc sĩ',        'Thạc sĩ Nội khoa',       'CCHN-1002'),
(4,  4,  3, 'BS. Lê Minh Cường', 'Tiến sĩ',       'Tiến sĩ Ngoại khoa',     'CCHN-1003'),
(5,  5,  4, 'BS. Phạm Thị Dung', 'Bác sĩ',        'Bác sĩ CK1 Nhi',         'CCHN-1004'),
(6,  6,  5, 'BS. Hoàng Thị Hoa', 'Thạc sĩ',       'Thạc sĩ Sản phụ khoa',   'CCHN-1005'),
(7,  7,  6, 'BS. Đỗ Quang Khánh','GS.TS',         'GS.TS. Tim mạch',        'CCHN-1006'),
(8,  8,  8, 'Vũ Thị Lan',        'Tiếp tân',      'Nhân viên Tiếp đón',     NULL),
(9,  9,  8, 'Bùi Thị Mai',       'Tiếp tân',      'Nhân viên Tiếp đón',     NULL),
(10, 10, 7, 'Ngô Văn Nam',       'Kỹ thuật viên', 'KTV Xét nghiệm',         'KTV-2001'),
(11, 11, 7, 'Đặng Văn Phong',    'Kỹ thuật viên', 'KTV Chẩn đoán hình ảnh', 'KTV-2002');


-- 10. PATIENTS (15 bệnh nhân: 10 có tài khoản, 5 vãng lai user_id = NULL)
INSERT INTO patients (patient_id, user_id, full_name, dob, gender, address, identity_card, insurance_number) VALUES
(1,  12,   'Nguyễn Minh Anh',   '1995-04-12', 'FEMALE', 'Cầu Giấy, Hà Nội',          '001095000101', 'HN4010000001'),
(2,  13,   'Trần Văn Bảo',      '1988-09-20', 'MALE',   'Đống Đa, Hà Nội',           '001088000102', 'HN4010000002'),
(3,  14,   'Lê Thị Chi',        '2001-01-15', 'FEMALE', 'Thanh Xuân, Hà Nội',        '001201000103', 'HN4010000003'),
(4,  15,   'Phạm Quốc Dũng',    '1992-07-08', 'MALE',   'Hai Bà Trưng, Hà Nội',      '001092000104', 'HN4010000004'),
(5,  16,   'Hoàng Thị Giang',   '2018-05-22', 'FEMALE', 'Hoàng Mai, Hà Nội',         '001218000105', 'HN4010000005'),
(6,  17,   'Vũ Minh Hải',       '1975-11-30', 'MALE',   'Ba Đình, Hà Nội',           '001075000106', 'HN4010000006'),
(7,  18,   'Đỗ Thị Hạnh',       '1969-03-14', 'FEMALE', 'Tây Hồ, Hà Nội',            '001069000107', 'HN4010000007'),
(8,  19,   'Bùi Văn Hùng',      '1990-08-19', 'MALE',   'Long Biên, Hà Nội',         '001090000108', 'HN4010000008'),
(9,  20,   'Ngô Thị Lan Anh',   '1998-12-03', 'FEMALE', 'Nam Từ Liêm, Hà Nội',       '001098000109', 'HN4010000009'),
(10, 21,   'Đặng Quang Minh',   '1984-06-25', 'MALE',   'Bắc Từ Liêm, Hà Nội',       '001084000110', 'HN4010000010'),
(11, NULL, 'Trịnh Thị Ngọc',    '1993-02-11', 'FEMALE', 'Hà Đông, Hà Nội',           '001093000111', 'HN4010000011'),
(12, NULL, 'Dương Văn Phúc',    '1980-10-05', 'MALE',   'Thanh Trì, Hà Nội',         '001080000112', 'HN4010000012'),
(13, NULL, 'Lý Thị Quỳnh',      '1996-07-29', 'FEMALE', 'Hoài Đức, Hà Nội',          '001096000113', 'HN4010000013'),
(14, NULL, 'Mai Văn Sơn',       '1987-04-17', 'MALE',   'Gia Lâm, Hà Nội',           '001087000114', 'HN4010000014'),
(15, NULL, 'Phan Thị Thảo',     '2000-09-09', 'FEMALE', 'Đông Anh, Hà Nội',          '001200000115', NULL);

UPDATE patients p
JOIN users u ON u.user_id = p.user_id
SET p.phone = u.phone
WHERE p.user_id IS NOT NULL;

-- =============================================================================
-- PHẦN 4: LỊCH TRỰC & YÊU CẦU ĐỔI CA (07/12/2026 - 31/12/2026)
-- =============================================================================

-- 11. STAFF_SHIFTS
INSERT INTO staff_shifts (staff_id, shift_id, room_id, work_date)
SELECT p.staff_id, p.shift_id, p.room_id, d.work_date
FROM (
    SELECT DATE_ADD('2026-12-07', INTERVAL n.num DAY) AS work_date
    FROM (
        SELECT 0 AS num UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
        UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
        UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14
        UNION ALL SELECT 15 UNION ALL SELECT 16 UNION ALL SELECT 17 UNION ALL SELECT 18 UNION ALL SELECT 19
        UNION ALL SELECT 20 UNION ALL SELECT 21 UNION ALL SELECT 22 UNION ALL SELECT 23 UNION ALL SELECT 24
    ) AS n
) AS d
JOIN (
    SELECT 1 AS staff_id, 1 AS shift_id, 10 AS room_id
    UNION ALL SELECT 2, 1, 1
    UNION ALL SELECT 3, 1, 2
    UNION ALL SELECT 4, 1, 3
    UNION ALL SELECT 5, 1, 4
    UNION ALL SELECT 6, 1, 5
    UNION ALL SELECT 7, 1, 6
    UNION ALL SELECT 7, 2, 6
    UNION ALL SELECT 8, 1, 9
    UNION ALL SELECT 9, 2, 9
    UNION ALL SELECT 10, 1, 7
    UNION ALL SELECT 10, 2, 7
    UNION ALL SELECT 11, 1, 8
    UNION ALL SELECT 11, 2, 8
) AS p
ON (
    DAYOFWEEK(d.work_date) BETWEEN 2 AND 6
    OR (
        DAYOFWEEK(d.work_date) IN (1, 7)
        AND p.staff_id IN (2, 7, 8, 10, 11)
    )
);

-- Ca đêm bổ sung
INSERT INTO staff_shifts (staff_id, shift_id, room_id, work_date) VALUES
(2,  3, 1, '2026-12-07'),
(10, 3, 7, '2026-12-07'),
(7,  3, 6, '2026-12-10'),
(10, 3, 7, '2026-12-12'),
(2,  3, 1, '2026-12-14'),
(10, 3, 7, '2026-12-14'),
(7,  3, 6, '2026-12-17'),
(10, 3, 7, '2026-12-19'),
(2,  3, 1, '2026-12-21'),
(7,  3, 6, '2026-12-24'),
(2,  3, 1, '2026-12-28'),
(10, 3, 7, '2026-12-30');

-- 12. SHIFT_CHANGE_REQUESTS (Mẫu yêu cầu đổi ca để test workflow Admin duyệt)
INSERT INTO shift_change_requests
(request_id, requester_id, current_staff_shift_id, target_staff_shift_id, desired_work_date, desired_shift_id, desired_room_id, reason, status, reviewed_by, admin_note, reviewed_at)
VALUES
(1, 3,
 (SELECT staff_shift_id FROM staff_shifts WHERE staff_id = 3 AND shift_id = 1 AND work_date = '2026-12-18' LIMIT 1),
 (SELECT staff_shift_id FROM staff_shifts WHERE staff_id = 2 AND shift_id = 1 AND work_date = '2026-12-19' LIMIT 1),
 '2026-12-19', 1, 1,
 'Có việc gia đình đột xuất sáng 18/12, xin đổi sang ca sáng 19/12.',
 'PENDING', NULL, NULL, NULL),
(2, 10,
 (SELECT staff_shift_id FROM staff_shifts WHERE staff_id = 10 AND shift_id = 1 AND work_date = '2026-12-15' LIMIT 1),
 NULL,
 '2026-12-16', 2, 7,
 'Xin chuyển sang ca chiều ngày hôm sau.',
 'APPROVED', 1, 'Đã duyệt điều phối nhân sự thay thế.', '2026-12-14 16:00:00');

-- =============================================================================
-- PHẦN 5: LỊCH HẸN & BỆNH ÁN ĐIỆN TỬ
-- =============================================================================

-- 13. APPOINTMENTS (Từ 07/12/2026 đến 31/12/2026)
INSERT INTO appointments (appointment_id, patient_id, doctor_id, room_id, appointment_date, appointment_time, status, created_at) VALUES
-- Tuần 1: 07/12 - 13/12
(1,  1,  2, 1, '2026-12-07', '08:00:00', 'COMPLETED',   '2026-12-05 09:10:00'),
(2,  2,  3, 2, '2026-12-07', '08:30:00', 'COMPLETED',   '2026-12-06 10:20:00'),
(3,  3,  7, 6, '2026-12-07', '09:00:00', 'CANCELLED',   '2026-12-06 14:00:00'),
(4,  4,  4, 3, '2026-12-08', '08:00:00', 'COMPLETED',   '2026-12-06 08:30:00'),
(5,  5,  5, 4, '2026-12-08', '09:00:00', 'COMPLETED',   '2026-12-06 11:15:00'),
(6,  6,  7, 6, '2026-12-09', '08:00:00', 'COMPLETED',   '2026-12-07 09:00:00'),
(7,  7,  2, 1, '2026-12-10', '08:00:00', 'COMPLETED',   '2026-12-08 08:30:00'),
(8,  8,  6, 5, '2026-12-11', '08:00:00', 'COMPLETED',   '2026-12-09 14:00:00'),
(9,  9,  2, 1, '2026-12-12', '08:00:00', 'COMPLETED',   '2026-12-10 11:00:00'),
-- Tuần hiện tại: 14/12 - 17/12 (Hôm nay 17/12)
(10, 10, 2, 1, '2026-12-14', '08:00:00', 'COMPLETED',   '2026-12-12 09:00:00'),
(11, 11, 3, 2, '2026-12-15', '08:30:00', 'COMPLETED',   '2026-12-13 10:00:00'),
(12, 12, 7, 6, '2026-12-16', '09:00:00', 'COMPLETED',   '2026-12-14 08:30:00'),
(13, 13, 5, 4, '2026-12-17', '08:00:00', 'COMPLETED',   '2026-12-15 09:00:00'),
(14, 14, 6, 5, '2026-12-17', '08:30:00', 'IN_PROGRESS', '2026-12-15 10:30:00'),
(15, 15, 7, 6, '2026-12-17', '09:30:00', 'PENDING',     '2026-12-16 08:20:00'),
-- Các ngày sắp tới: 18/12 - 31/12
(16, 1,  2, 1, '2026-12-18', '08:00:00', 'PENDING',     '2026-12-16 09:15:00'),
(17, 2,  3, 2, '2026-12-18', '09:00:00', 'PENDING',     '2026-12-16 10:00:00'),
(18, 3,  2, 1, '2026-12-19', '08:30:00', 'PENDING',     '2026-12-17 08:00:00'),
(19, 4,  7, 6, '2026-12-20', '08:00:00', 'PENDING',     '2026-12-17 09:00:00'),
(20, 5,  4, 3, '2026-12-21', '08:30:00', 'PENDING',     '2026-12-17 10:00:00'),
(21, 6,  5, 4, '2026-12-22', '08:00:00', 'PENDING',     '2026-12-17 11:00:00'),
(22, 7,  6, 5, '2026-12-23', '09:00:00', 'PENDING',     '2026-12-17 13:00:00'),
(23, 8,  2, 1, '2026-12-24', '08:00:00', 'PENDING',     '2026-12-17 14:00:00'),
(24, 9,  7, 6, '2026-12-26', '08:30:00', 'PENDING',     '2026-12-17 15:00:00'),
(25, 10, 3, 2, '2026-12-28', '08:00:00', 'PENDING',     '2026-12-17 16:00:00'),
(26, 11, 4, 3, '2026-12-29', '09:00:00', 'PENDING',     '2026-12-17 17:00:00'),
(27, 12, 2, 1, '2026-12-30', '08:30:00', 'PENDING',     '2026-12-17 18:00:00'),
(28, 13, 5, 4, '2026-12-31', '08:00:00', 'PENDING',     '2026-12-17 19:00:00');

SET SQL_SAFE_UPDATES = 0;
UPDATE appointments
SET queue_number = 1,
    visit_type = 'BOOKED'
WHERE queue_number IS NULL;
SET SQL_SAFE_UPDATES = 1;

-- Ngày 18 trở đi, mỗi bác sí đang có 5 bệnh nhân chờ khám
DELETE FROM appointments
WHERE appointment_date BETWEEN '2026-12-18' AND '2026-12-31';

-- 2. Sinh tự động: mỗi bác sĩ có lịch trực trong ngày sẽ có đúng 5 bệnh nhân PENDING
INSERT INTO appointments (
    patient_id,
    doctor_id,
    room_id,
    appointment_date,
    appointment_time,
    status,
    queue_number,
    visit_type,
    created_at
)
SELECT
    -- Xoay vòng patient_id từ 1 đến 15 để mỗi bác sĩ có 5 bệnh nhân khác nhau trong ngày
    ((doc_day.doctor_id + slot.slot_no + DAY(doc_day.work_date)) % 15) + 1 AS patient_id,
    doc_day.doctor_id,
    doc_day.room_id,
    doc_day.work_date AS appointment_date,
    slot.appointment_time,
    'PENDING' AS status,
    slot.slot_no + 1 AS queue_number,
    'BOOKED' AS visit_type,
    '2026-12-17 09:00:00' AS created_at
FROM (
    -- Lấy danh sách bác sĩ & phòng khám theo từng ngày trực từ 18/12 đến 31/12
    SELECT
        ss.work_date,
        ss.staff_id AS doctor_id,
        MIN(ss.room_id) AS room_id
    FROM staff_shifts ss
    JOIN staff s ON s.staff_id = ss.staff_id
    JOIN users u ON u.user_id = s.user_id
    WHERE u.role = 'DOCTOR'
      AND ss.work_date BETWEEN '2026-12-18' AND '2026-12-31'
    GROUP BY ss.work_date, ss.staff_id
) AS doc_day
CROSS JOIN (
    -- 5 khung giờ khám cho 5 bệnh nhân mỗi ngày
    SELECT 0 AS slot_no, '08:00:00' AS appointment_time
    UNION ALL SELECT 1, '08:30:00'
    UNION ALL SELECT 2, '09:00:00'
    UNION ALL SELECT 3, '09:30:00'
    UNION ALL SELECT 4, '10:00:00'
) AS slot
ORDER BY doc_day.work_date, doc_day.doctor_id, slot.appointment_time;

-- 14. MEDICAL_RECORDS (13 bệnh án cho các lịch COMPLETED và IN_PROGRESS)
INSERT INTO medical_records (record_id, appointment_id, patient_id, doctor_id, symptoms, diagnosis_icd10, notes, patient_notes, vital_signs, created_at) VALUES
(1,  1,  1,  2, 'Sốt nhẹ, đau họng, ho khan 2 ngày.',             'J06.9', 'Nhiễm khuẩn hô hấp trên cấp.',         'Uống nhiều nước, nghỉ ngơi.',       '{"temp": 37.8, "bp": "120/80", "hr": 82}', '2026-12-07 08:20:00'),
(2,  2,  2,  3, 'Đau thượng vị sau ăn, ợ chua, đầy bụng.',        'K29.7', 'Viêm dạ dày. Hạn chế cay nóng.',       'Ăn đúng giờ, kiêng cà phê.',        '{"temp": 36.6, "bp": "118/76", "hr": 75}', '2026-12-07 08:50:00'),
(3,  4,  4,  4, 'Đau bụng vùng hố chậu phải, buồn nôn nhẹ.',      'K35.8', 'Theo dõi nghi viêm ruột thừa.',        'Nhập viện theo dõi nếu đau tăng.',  '{"temp": 38.0, "bp": "125/82", "hr": 90}', '2026-12-08 08:20:00'),
(4,  5,  5,  5, 'Trẻ sốt, ho có đờm, ăn kém từ đêm qua.',         'J20.9', 'Viêm phế quản cấp.',                   'Theo dõi nhiệt độ 4h/lần.',         '{"temp": 38.4, "bp": "100/65", "hr": 108}','2026-12-08 09:20:00'),
(5,  6,  6,  7, 'Đau đầu vùng chẩm, chóng mặt, huyết áp tăng.',   'I10',   'Tăng huyết áp nguyên phát.',           'Giảm muối, đo HA mỗi sáng.',        '{"temp": 36.5, "bp": "150/95", "hr": 86}', '2026-12-09 08:20:00'),
(6,  7,  7,  2, 'Ho, hắt hơi, sổ mũi, mệt mỏi toàn thân.',        'J06.9', 'Viêm đường hô hấp trên.',              'Tái khám sau 5 ngày nếu còn sốt.',  '{"temp": 37.5, "bp": "122/80", "hr": 78}', '2026-12-10 08:20:00'),
(7,  8,  8,  6, 'Khí hư bất thường, ngứa nhẹ.',                   'N76.0', 'Nghi viêm âm đạo.',                    'Giữ vệ sinh sạch sẽ.',              '{"temp": 36.7, "bp": "115/75", "hr": 74}', '2026-12-11 08:20:00'),
(8,  9,  9,  2, 'Tái khám ho, họng giảm sưng đỏ.',                'J06.9', 'Tình trạng cải thiện tốt.',            'Tiếp tục uống thuốc đủ liều.',      '{"temp": 36.8, "bp": "118/78", "hr": 76}', '2026-12-12 08:20:00'),
(9,  10, 10, 2, 'Mệt mỏi, đau nhức cơ, sốt nhẹ.',                 'J06.9', 'Theo dõi cảm cúm mùa.',                'Nghỉ ngơi tại nhà.',                '{"temp": 37.9, "bp": "120/80", "hr": 84}', '2026-12-14 08:20:00'),
(10, 11, 11, 3, 'Đau rát dạ dày buổi sáng, buồn nôn.',            'K29.7', 'Viêm loét dạ dày - tá tràng.',         'Uống thuốc trước ăn 30 phút.',      '{"temp": 36.6, "bp": "116/74", "hr": 72}', '2026-12-15 08:50:00'),
(11, 12, 12, 7, 'Tức ngực nhẹ khi leo cầu thang.',                'I10',   'Chỉ định đo ECG và xét nghiệm mỡ máu.','Tránh gắng sức đột ngột.',          '{"temp": 36.5, "bp": "145/90", "hr": 88}', '2026-12-16 09:20:00'),
(12, 13, 13, 5, 'Trẻ sốt 38.2 độ, sổ mũi trong.',                 'J06.9', 'Viêm mũi họng cấp ở trẻ em.',          'Bù nước Oresol đầy đủ.',            '{"temp": 38.2, "bp": "102/68", "hr": 102}','2026-12-17 08:20:00'),
(13, 14, 14, 6, 'Khám phụ khoa định kỳ.',                         'Z01.4', 'Đang chờ kết quả thăm khám.',          NULL,                                '{"temp": 36.6, "bp": "118/76", "hr": 75}', '2026-12-17 08:50:00');
SET SQL_SAFE_UPDATES = 0;
UPDATE medical_records
SET exam_notes = notes
WHERE exam_notes IS NULL AND notes IS NOT NULL;
SET SQL_SAFE_UPDATES = 1;
-- =============================================================================
-- PHẦN 6: ĐƠN THUỐC & XÉT NGHIỆM
-- =============================================================================

-- 15. PRESCRIPTIONS
INSERT INTO prescriptions (prescription_id, record_id, doctor_id, created_at) VALUES
(1, 1,  2, '2026-12-07 08:30:00'),
(2, 2,  3, '2026-12-07 09:00:00'),
(3, 4,  5, '2026-12-08 09:30:00'),
(4, 5,  7, '2026-12-09 08:30:00'),
(5, 9,  2, '2026-12-14 08:30:00'),
(6, 10, 3, '2026-12-15 09:00:00'),
(7, 12, 5, '2026-12-17 08:30:00');

-- 16. PRESCRIPTION_DETAILS
INSERT INTO prescription_details (detail_id, prescription_id, med_id, quantity, unit_price, dosage, note) VALUES
(1, 1, 1, 10, 2000,  'Sáng 1 viên, Tối 1 viên',       'Uống sau ăn khi sốt trên 38.5 độ'),
(2, 1, 6, 10, 2500,  'Sáng 1 viên',                   'Tăng đề kháng'),
(3, 2, 3, 14, 6000,  'Sáng 1 viên trước ăn 30 phút',  'Uống đủ 2 tuần'),
(4, 3, 9, 1,  45000, 'Ngày 3 lần, mỗi lần 5ml',       'Lắc đều trước khi uống'),
(5, 3, 7, 5,  5000,  'Pha 1 gói với 200ml nước sôi để nguội', 'Uống thay nước'),
(6, 4, 4, 30, 4000,  'Sáng 1 viên cố định giờ',       'Không tự ý ngưng thuốc'),
(7, 5, 1, 10, 2000,  'Uống 1 viên mỗi 6 giờ nếu sốt', 'Tối đa 4 viên/ngày'),
(8, 5, 5, 5,  3000,  'Tối 1 viên',                    'Có thể gây buồn ngủ nhẹ'),
(9, 6, 3, 14, 6000,  'Sáng 1 viên trước ăn',          'Kiêng rượu bia'),
(10,7, 7, 4,  5000,  'Uống rải rác trong ngày',       'Bù điện giải');

-- 17. LAB_REQUESTS (Có gắn lab_service_id đầy đủ)
INSERT INTO lab_requests (lab_request_id, record_id, patient_id, doctor_id, lab_service_id, test_type, status, created_at) VALUES
(1, 3,  4,  4, 1, 'Tổng phân tích tế bào máu ngoại vi (24 thông số)', 'COMPLETED',  '2026-12-08 08:25:00'),
(2, 5,  6,  7, 4, 'Bộ mỡ máu toàn phần (Cholesterol, Triglycerid, HDL-C, LDL-C)', 'COMPLETED', '2026-12-09 08:25:00'),
(3, 5,  6,  7, 6, 'Điện tâm đồ thông thường (ECG 12 chuyển đạo)', 'COMPLETED',    '2026-12-09 08:26:00'),
(4, 11, 12, 7, 6, 'Điện tâm đồ thông thường (ECG 12 chuyển đạo)', 'COMPLETED',    '2026-12-16 09:25:00'),
(5, 11, 12, 7, 7, 'Chụp X-quang ngực thẳng kỹ thuật số (CR/DR)',  'PROCESSING',   '2026-12-16 09:26:00');

-- 18. LAB_RESULTS
INSERT INTO lab_results (result_id, lab_request_id, lab_tech_id, result_data, attachment_url, completed_at) VALUES
(1, 1, 10, '{"WBC": "13.2 G/L", "RBC": "4.8 T/L", "HGB": "142 g/L", "PLT": "250 G/L", "note": "Bạch cầu tăng nhẹ"}', 'https://pacs.hospital.vn/results/lab_01.pdf', '2026-12-08 09:10:00'),
(2, 2, 10, '{"Cholesterol": "6.1 mmol/L", "Triglycerid": "2.4 mmol/L", "HDL_C": "1.1 mmol/L", "LDL_C": "3.9 mmol/L"}', 'https://pacs.hospital.vn/results/lab_02.pdf', '2026-12-09 09:40:00'),
(3, 3, 11, '{"heart_rate": "86 bpm", "rhythm": "Nhịp xoang đều", "conclusion": "Chưa ghi nhận bất thường cấp tính"}', 'https://pacs.hospital.vn/results/ecg_03.pdf', '2026-12-09 09:05:00'),
(4, 4, 11, '{"heart_rate": "88 bpm", "rhythm": "Nhịp xoang đều", "conclusion": "Theo dõi thiếu máu cơ tim nhẹ"}', 'https://pacs.hospital.vn/results/ecg_04.pdf', '2026-12-16 10:15:00');

-- =============================================================================
-- PHẦN 7: HÓA ĐƠN & GIAO DỊCH THANH TOÁN
-- =============================================================================

-- 19. INVOICES
INSERT INTO invoices (invoice_id, appointment_id, status, created_by, created_at) VALUES
(1, 1,  'PAID',           8, '2026-12-07 08:40:00'),
(2, 2,  'PAID',           8, '2026-12-07 09:10:00'),
(3, 5,  'PAID',           8, '2026-12-08 09:40:00'),
(4, 6,  'PAID',           8, '2026-12-09 09:50:00'),
(5, 10, 'PARTIALLY_PAID', 8, '2026-12-14 08:45:00'),
(6, 12, 'ISSUED',         9, '2026-12-16 10:30:00');

-- 20. INVOICE_ITEMS (Khớp giá khám theo chức danh, giá thuốc, giá xét nghiệm)
INSERT INTO invoice_items (item_id, invoice_id, item_type, description, quantity, unit_price, prescription_detail_id, lab_request_id) VALUES
-- Hóa đơn 1 (BS An - PGS.TS: 250k + thuốc)
(1,  1, 'CONSULTATION', 'Phí khám bệnh (PGS.TS)',            1, 250000, NULL, NULL),
(2,  1, 'MEDICINE',     'Paracetamol 500mg',                 10, 2000,  1,    NULL),
(3,  1, 'MEDICINE',     'Vitamin C 500mg',                   10, 2500,  2,    NULL),
-- Hóa đơn 2 (BS Bình - Thạc sĩ: 180k + thuốc)
(4,  2, 'CONSULTATION', 'Phí khám bệnh (Thạc sĩ)',           1, 180000, NULL, NULL),
(5,  2, 'MEDICINE',     'Omeprazole 20mg',                   14, 6000,  3,    NULL),
-- Hóa đơn 3 (BS Dung - Bác sĩ: 150k + thuốc)
(6,  3, 'CONSULTATION', 'Phí khám bệnh (Bác sĩ)',            1, 150000, NULL, NULL),
(7,  3, 'MEDICINE',     'Salbutamol Siro 100ml',             1, 45000,  4,    NULL),
(8,  3, 'MEDICINE',     'Oresol 245',                        5, 5000,   5,    NULL),
-- Hóa đơn 4 (BS Khánh - GS.TS: 300k + thuốc + 2 lab)
(9,  4, 'CONSULTATION', 'Phí khám bệnh (GS.TS)',             1, 300000, NULL, NULL),
(10, 4, 'MEDICINE',     'Amlodipine 5mg',                    30, 4000,  6,    NULL),
(11, 4, 'LAB',          'Bộ mỡ máu toàn phần',               1, 120000, NULL, 2),
(12, 4, 'LAB',          'Điện tâm đồ thông thường (ECG)',    1, 80000,  NULL, 3),
-- Hóa đơn 5 (BS An - PGS.TS: 250k + thuốc)
(13, 5, 'CONSULTATION', 'Phí khám bệnh (PGS.TS)',            1, 250000, NULL, NULL),
(14, 5, 'MEDICINE',     'Paracetamol 500mg',                 10, 2000,  7,    NULL),
(15, 5, 'MEDICINE',     'Loratadine 10mg',                   5, 3000,   8,    NULL),
-- Hóa đơn 6 (BS Khánh - GS.TS: 300k + ECG)
(16, 6, 'CONSULTATION', 'Phí khám bệnh (GS.TS)',             1, 300000, NULL, NULL),
(17, 6, 'LAB',          'Điện tâm đồ thông thường (ECG)',    1, 80000,  NULL, 4);

-- 21. PAYMENT_TRANSACTIONS
INSERT INTO payment_transactions (payment_id, invoice_id, payer_user_id, received_by_user_id, transaction_type, amount, method, status, transaction_ref, created_at) VALUES
(1, 1, 12,   8, 'PAYMENT', 295000, 'CASH',          'SUCCEEDED', 'TXN-20261207-001', '2026-12-07 08:45:00'),
(2, 2, 13,   8, 'PAYMENT', 264000, 'BANK_TRANSFER', 'SUCCEEDED', 'TXN-20261207-002', '2026-12-07 09:15:00'),
(3, 3, 16,   8, 'PAYMENT', 220000, 'CARD',          'SUCCEEDED', 'TXN-20261208-003', '2026-12-08 09:45:00'),
(4, 4, 17,   8, 'PAYMENT', 620000, 'BANK_TRANSFER', 'SUCCEEDED', 'TXN-20261209-004', '2026-12-09 09:55:00'),
(5, 5, 21,   8, 'PAYMENT', 200000, 'CASH',          'SUCCEEDED', 'TXN-20261214-005', '2026-12-14 08:50:00');

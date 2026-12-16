-- =============================================================================
-- HMS SAMPLE DATA - NGHIEP VU 7 NGAY
-- Tuan: 07/12/2026 - 13/12/2026
-- Giu nguyen cac phan 1-7 cua file seed cu:
-- USERS, DEPARTMENTS, PATIENTS, BUILDING, ROOMS, STAFF, SHIFTS.
-- Thay the toan bo cac phan 8-15 cu bang cac phan duoi day.
-- Chay sau hospital_schema.sql va sau cac phan 1-7.
-- =============================================================================

USE hospital_db;
SET NAMES utf8mb4;

-- Xoa du lieu nghiep vu cu theo thu tu con -> cha.
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE lab_results;
TRUNCATE TABLE lab_requests;
TRUNCATE TABLE prescription_details;
TRUNCATE TABLE prescriptions;
TRUNCATE TABLE medical_records;
TRUNCATE TABLE appointments;
TRUNCATE TABLE staff_shifts;
SET FOREIGN_KEY_CHECKS = 1;

-- -----------------------------------------------------------------------------
-- 8. STAFF_SHIFTS: lich truc tu thu Hai 07/12 den Chu Nhat 13/12/2026
-- Ngay thuong: lich truc day du.
-- Cuoi tuan: bo tri mot so nhan su truc.
-- -----------------------------------------------------------------------------
INSERT INTO staff_shifts (staff_id, shift_id, room_id, work_date)
SELECT p.staff_id, p.shift_id, p.room_id, d.work_date
FROM (
    SELECT DATE_ADD('2026-12-07', INTERVAL 0 DAY) AS work_date
    UNION ALL SELECT DATE_ADD('2026-12-07', INTERVAL 1 DAY)
    UNION ALL SELECT DATE_ADD('2026-12-07', INTERVAL 2 DAY)
    UNION ALL SELECT DATE_ADD('2026-12-07', INTERVAL 3 DAY)
    UNION ALL SELECT DATE_ADD('2026-12-07', INTERVAL 4 DAY)
    UNION ALL SELECT DATE_ADD('2026-12-07', INTERVAL 5 DAY)
    UNION ALL SELECT DATE_ADD('2026-12-07', INTERVAL 6 DAY)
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

-- Ca dem bo sung trong tuan.
INSERT INTO staff_shifts (staff_id, shift_id, room_id, work_date) VALUES
(2,  3, 1, '2026-12-07'),
(10, 3, 7, '2026-12-07'),
(7,  3, 6, '2026-12-10'),
(10, 3, 7, '2026-12-12');

-- -----------------------------------------------------------------------------
-- 9. APPOINTMENTS (21): 3 lich moi ngay trong 7 ngay.
-- Trang thai: PENDING, IN_PROGRESS, COMPLETED, CANCELLED.
-- -----------------------------------------------------------------------------
INSERT INTO appointments
(appointment_id, patient_id, doctor_id, room_id, appointment_date,
 appointment_time, status, created_at)
VALUES
(1,  1,  2, 1, '2026-12-07', '08:00:00', 'COMPLETED',   '2026-12-05 09:10:00'),
(2,  2,  3, 2, '2026-12-07', '08:30:00', 'IN_PROGRESS', '2026-12-06 10:20:00'),
(3,  3,  7, 6, '2026-12-07', '09:00:00', 'PENDING',     '2026-12-06 14:00:00'),

(4,  4,  4, 3, '2026-12-08', '08:00:00', 'COMPLETED',   '2026-12-06 08:30:00'),
(5,  5,  5, 4, '2026-12-08', '09:00:00', 'COMPLETED',   '2026-12-06 11:15:00'),
(6,  6,  6, 5, '2026-12-08', '10:00:00', 'PENDING',     '2026-12-07 08:00:00'),

(7,  7,  7, 6, '2026-12-09', '08:00:00', 'COMPLETED',   '2026-12-07 09:00:00'),
(8,  8,  2, 1, '2026-12-09', '08:30:00', 'CANCELLED',   '2026-12-07 09:20:00'),
(9,  9,  3, 2, '2026-12-09', '09:00:00', 'PENDING',     '2026-12-07 10:00:00'),

(10, 10, 2, 1, '2026-12-10', '08:00:00', 'COMPLETED',   '2026-12-08 08:30:00'),
(11, 11, 4, 3, '2026-12-10', '08:30:00', 'IN_PROGRESS', '2026-12-09 09:10:00'),
(12, 12, 5, 4, '2026-12-10', '09:00:00', 'PENDING',     '2026-12-09 10:00:00'),

(13, 13, 6, 5, '2026-12-11', '08:00:00', 'COMPLETED',   '2026-12-09 14:00:00'),
(14, 14, 2, 1, '2026-12-11', '08:30:00', 'COMPLETED',   '2026-12-10 08:15:00'),
(15, 15, 7, 6, '2026-12-11', '09:00:00', 'PENDING',     '2026-12-10 10:30:00'),

(16, 1,  2, 1, '2026-12-12', '08:00:00', 'COMPLETED',   '2026-12-10 11:00:00'),
(17, 3,  3, 2, '2026-12-12', '08:30:00', 'PENDING',     '2026-12-11 09:00:00'),
(18, 5,  5, 4, '2026-12-12', '09:00:00', 'CANCELLED',   '2026-12-11 10:00:00'),

(19, 8,  7, 6, '2026-12-13', '08:00:00', 'PENDING',     '2026-12-11 13:00:00'),
(20, 10, 2, 1, '2026-12-13', '08:30:00', 'PENDING',     '2026-12-12 08:00:00'),
(21, 12, 5, 4, '2026-12-13', '09:00:00', 'PENDING',     '2026-12-12 09:00:00');

-- -----------------------------------------------------------------------------
-- 10. MEDICAL_RECORDS (10): chi tao cho lich COMPLETED / IN_PROGRESS.
-- -----------------------------------------------------------------------------
INSERT INTO medical_records
(record_id, appointment_id, patient_id, doctor_id, symptoms,
 diagnosis_icd10, notes, created_at)
VALUES
(1,  1,  1,  2,
 'Sot nhe, dau hong, ho khan va met moi trong 2 ngay.',
 'J06.9',
 'Chan doan nhiem khuan ho hap tren cap. Huong dan nghi ngoi, uong du nuoc va tai kham neu trieu chung tang.',
 '2026-12-07 08:15:00'),

(2,  2,  2,  3,
 'Dau thuong vi sau an, day bung va oc ai keo dai mot tuan.',
 'K29.7',
 'Dang danh gia tinh trang viem da day. Tu van dieu chinh che do an va cho ket qua can lam sang.',
 '2026-12-07 08:45:00'),

(3,  4,  4,  4,
 'Dau bung vung ha vi phai, buon non, dau tang khi van dong.',
 'K35.8',
 'Theo doi nghi ngo viem ruot thua. Chi dinh cong thuc mau va sieu am bung.',
 '2026-12-08 08:15:00'),

(4,  5,  5,  5,
 'Tre sot, ho co dom, an kem va kho ngu tu dem qua.',
 'J20.9',
 'Chan doan viem phe quan cap. Huong dan theo doi nhiet do va nhip tho.',
 '2026-12-08 09:15:00'),

(5,  7,  7,  7,
 'Dau dau vung cham, chong mat, huyet ap tai nha tang.',
 'I10',
 'Tang huyet ap. Tu van giam muoi, theo doi huyet ap hang ngay va tai kham.',
 '2026-12-09 08:15:00'),

(6,  10, 10,  2,
 'Ho, hat hoi, so mui, dau hong va sot nhe tu hom qua.',
 'J06.9',
 'Nhiem khuan ho hap tren cap. Dieu tri trieu chung va huong dan theo doi.',
 '2026-12-10 08:15:00'),

(7,  11, 11,  4,
 'Dau that lung lan xuong chan phai, te bi khi di lai.',
 'M54.5',
 'Dang tham kham dau cot song that lung. Can danh gia them truoc khi ket luan.',
 '2026-12-10 08:45:00'),

(8,  13, 13,  6,
 'Khi hu bat thuong, ngua va kho chiu vung kin.',
 'N76.0',
 'Nghi viem am dao. Chi dinh xet nghiem dich am dao de xac dinh tac nhan.',
 '2026-12-11 08:15:00'),

(9,  14, 14,  2,
 'Met moi, dau co, ho va sot nhe trong hai ngay.',
 'J06.9',
 'Nhiem khuan ho hap tren cap. Dieu tri trieu chung, nghi ngoi va tai kham neu sot keo dai.',
 '2026-12-11 08:45:00'),

(10, 16,  1,  2,
 'Tai kham sau dot dieu tri ho va dau hong. Hien con ho nhe vao buoi sang.',
 'J06.9',
 'Trieu chung cai thien. Tiep tuc theo doi va cham soc tai nha.',
 '2026-12-12 08:15:00');

-- -----------------------------------------------------------------------------
-- 11. MEDICINE: giu nguyen danh muc va ton kho tu file seed cu.
-- Khong INSERT lai neu da chay phan MEDICINE cu.
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- 12. PRESCRIPTIONS (8): don thuoc cho mot so benh an da duoc xu ly.
-- -----------------------------------------------------------------------------
INSERT INTO prescriptions (prescription_id, record_id, doctor_id, created_at) VALUES
(1,  1,  2, '2026-12-07 08:25:00'),
(2,  3,  4, '2026-12-08 08:30:00'),
(3,  4,  5, '2026-12-08 09:25:00'),
(4,  5,  7, '2026-12-09 08:30:00'),
(5,  6,  2, '2026-12-10 08:30:00'),
(6,  8,  6, '2026-12-11 08:30:00'),
(7,  9,  2, '2026-12-11 09:00:00'),
(8, 10,  2, '2026-12-12 08:25:00');

-- -----------------------------------------------------------------------------
-- 13. PRESCRIPTION_DETAILS (19): don gia tai thoi diem ke don.
-- med_id phai ton tai trong bang medicine cua phan seed cu.
-- -----------------------------------------------------------------------------
INSERT INTO prescription_details
(detail_id, prescription_id, med_id, quantity, unit_price, dosage, note)
VALUES
(1,  1,  1, 10,  800, '1 vien khi sot hoac dau', 'Cach nhau toi thieu 6 gio'),
(2,  1,  8, 10, 2200, '1 goi x 2 lan/ngay', 'Pha voi nuoc, dung sau an'),

(3,  2, 21, 10, 1200, '1 vien/ngay', 'Uong sau an no'),
(4,  2, 22, 21, 2000, '1 vien x 3 lan/ngay', 'Uong sau an'),

(5,  3,  1, 10,  800, '1 vien khi sot', 'Khong dung qua lieu khuyen cao'),
(6,  3,  9, 10,  400, 'Theo huong dan bac si', 'Theo doi dap ung dieu tri'),

(7,  4, 13, 30,  500, '1 vien buoi sang', 'Dung deu hang ngay'),
(8,  4, 14, 30, 3500, '1 vien buoi sang', 'Theo doi huyet ap'),

(9,  5,  1, 10,  800, '1 vien khi sot hoac dau', NULL),
(10, 5, 28,  5,  600, '1 vien buoi toi', 'Neu co trieu chung di ung'),

(11, 6, 26, 14, 1500, 'Theo chi dinh bac si', 'Chi su dung khi bac si xac nhan can thiet'),
(12, 6, 27,  6, 6000, '1 vien dat moi toi', 'Dung du lieu trinh theo don'),

(13, 7,  1, 10,  800, '1 vien khi sot', NULL),
(14, 7,  8, 10, 2200, '1 goi x 2 lan/ngay', 'Pha voi nuoc'),

(15, 8,  1, 10,  800, '1 vien khi dau hoac sot', 'Cach nhau toi thieu 6 gio'),
(16, 8,  3, 10,  700, 'Theo huong dan bac si', NULL),
(17, 8, 28,  5,  600, '1 vien buoi toi', NULL),
(18, 8,  4, 14, 1500, '1 vien buoi sang', 'Uong truoc an'),
(19, 8,  8, 10, 2200, '1 goi/ngay', 'Pha voi nuoc');

-- -----------------------------------------------------------------------------
-- 14. LAB_REQUESTS (12): ngay yeu cau nam trong tuan nghiep vu.
-- -----------------------------------------------------------------------------
INSERT INTO lab_requests
(lab_request_id, record_id, patient_id, doctor_id, test_type, status, created_at)
VALUES
(1,  1,  1,  2, 'Cong thuc mau toan phan (CBC)',          'COMPLETED',  '2026-12-07 08:20:00'),
(2,  2,  2,  3, 'Test nhanh H. pylori',                    'PROCESSING', '2026-12-07 08:50:00'),
(3,  3,  4,  4, 'Cong thuc mau toan phan (CBC)',          'COMPLETED',  '2026-12-08 08:20:00'),
(4,  3,  4,  4, 'Sieu am bung',                            'COMPLETED',  '2026-12-08 08:20:00'),
(5,  4,  5,  5, 'Xet nghiem virus ho hap',                 'COMPLETED',  '2026-12-08 09:20:00'),
(6,  5,  7,  7, 'Dien tam do (ECG)',                       'COMPLETED',  '2026-12-09 08:20:00'),
(7,  5,  7,  7, 'Xet nghiem lipid mau',                    'REQUESTED',  '2026-12-09 08:20:00'),
(8,  6, 10,  2, 'Cong thuc mau toan phan (CBC)',          'COMPLETED',  '2026-12-10 08:20:00'),
(9,  7, 11,  4, 'Chup MRI cot song that lung',             'PROCESSING', '2026-12-10 08:50:00'),
(10, 8, 13,  6, 'Xet nghiem dich am dao',                  'COMPLETED',  '2026-12-11 08:20:00'),
(11, 9, 14,  2, 'Cong thuc mau toan phan (CBC)',          'COMPLETED',  '2026-12-11 08:50:00'),
(12,10,  1,  2, 'Xet nghiem CRP',                          'CANCELLED',  '2026-12-12 08:20:00');

-- -----------------------------------------------------------------------------
-- 15. LAB_RESULTS (8): chi tao ket qua cho yeu cau COMPLETED.
-- -----------------------------------------------------------------------------
INSERT INTO lab_results
(result_id, lab_request_id, lab_tech_id, result_data, attachment_url, completed_at)
VALUES
(1, 1, 10,
 '{"wbc":{"value":8.2,"unit":"G/L","ref":"4.0-10.0","flag":"NORMAL"},"hgb":{"value":145,"unit":"g/L","ref":"130-170","flag":"NORMAL"},"plt":{"value":255,"unit":"G/L","ref":"150-400","flag":"NORMAL"}}',
 'https://pacs.hospital.vn/results/2026/12/LR0001.pdf',
 '2026-12-07 09:10:00'),

(2, 3, 10,
 '{"wbc":{"value":14.1,"unit":"G/L","ref":"4.0-10.0","flag":"HIGH"},"neutrophil_pct":{"value":82,"unit":"%","ref":"40-75","flag":"HIGH"},"hgb":{"value":142,"unit":"g/L","ref":"130-170","flag":"NORMAL"}}',
 'https://pacs.hospital.vn/results/2026/12/LR0002.pdf',
 '2026-12-08 09:00:00'),

(3, 4, 11,
 '{"conclusion":"Hinh anh sieu am ghi nhan vung nghi ngo viem ruot thua, de nghi bac si lam sang doi chieu.","finding":"Gan, mat, tuy va than chua ghi nhan bat thuong ro rang."}',
 'https://pacs.hospital.vn/dicom/2026/12/US0003.dcm',
 '2026-12-08 09:15:00'),

(4, 5, 10,
 '{"respiratory_panel":{"result":"Am tinh","method":"Test nhanh"}}',
 'https://pacs.hospital.vn/results/2026/12/LR0004.pdf',
 '2026-12-08 10:00:00'),

(5, 6, 10,
 '{"heart_rate":{"value":82,"unit":"bpm"},"rhythm":"Nhip xoang","conclusion":"Chua ghi nhan bat thuong cap tinh tren dien tam do."}',
 'https://pacs.hospital.vn/results/2026/12/ECG0005.pdf',
 '2026-12-09 08:45:00'),

(6, 8, 10,
 '{"wbc":{"value":7.4,"unit":"G/L","ref":"4.0-10.0","flag":"NORMAL"},"hgb":{"value":140,"unit":"g/L","ref":"130-170","flag":"NORMAL"},"plt":{"value":248,"unit":"G/L","ref":"150-400","flag":"NORMAL"}}',
 'https://pacs.hospital.vn/results/2026/12/LR0006.pdf',
 '2026-12-10 09:00:00'),

(7,10, 10,
 '{"microscopy":"Te bao viem tang","conclusion":"Ket qua can duoc bac si dieu tri doi chieu voi trieu chung lam sang."}',
 'https://pacs.hospital.vn/results/2026/12/LR0007.pdf',
 '2026-12-11 09:00:00'),

(8,11, 10,
 '{"wbc":{"value":6.8,"unit":"G/L","ref":"4.0-10.0","flag":"NORMAL"},"neutrophil_pct":{"value":60,"unit":"%","ref":"40-75","flag":"NORMAL"},"hgb":{"value":138,"unit":"g/L","ref":"130-170","flag":"NORMAL"},"plt":{"value":239,"unit":"G/L","ref":"150-400","flag":"NORMAL"}}',
 'https://pacs.hospital.vn/results/2026/12/LR0008.pdf',
 '2026-12-11 09:30:00');

-- -----------------------------------------------------------------------------
-- KIEM TRA SO LUONG BAN GHI NGHIEP VU
-- -----------------------------------------------------------------------------
SELECT 'staff_shifts' AS tbl, COUNT(*) AS total FROM staff_shifts
UNION ALL SELECT 'appointments', COUNT(*) FROM appointments
UNION ALL SELECT 'medical_records', COUNT(*) FROM medical_records
UNION ALL SELECT 'prescriptions', COUNT(*) FROM prescriptions
UNION ALL SELECT 'prescription_details', COUNT(*) FROM prescription_details
UNION ALL SELECT 'lab_requests', COUNT(*) FROM lab_requests
UNION ALL SELECT 'lab_results', COUNT(*) FROM lab_results;

-- Kiem tra cac ngay nghiep vu co nam trong 07-13/12/2026 hay khong.
SELECT 'staff_shifts' AS tbl, MIN(work_date) AS min_date, MAX(work_date) AS max_date
FROM staff_shifts
UNION ALL
SELECT 'appointments', MIN(appointment_date), MAX(appointment_date)
FROM appointments
UNION ALL
SELECT 'medical_records', MIN(DATE(created_at)), MAX(DATE(created_at))
FROM medical_records
UNION ALL
SELECT 'prescriptions', MIN(DATE(created_at)), MAX(DATE(created_at))
FROM prescriptions
UNION ALL
SELECT 'lab_requests', MIN(DATE(created_at)), MAX(DATE(created_at))
FROM lab_requests;

-- Cho phép nhiều hồ sơ bệnh nhân dùng cùng số điện thoại.
ALTER TABLE patients
    DROP INDEX uq_patients_phone;

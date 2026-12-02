ALTER TABLE medical_records
    ADD COLUMN patient_notes TEXT NULL,
    ADD COLUMN vital_signs JSON NULL;

ALTER TABLE medical_records
    ADD COLUMN preliminary_diagnosis TEXT NULL AFTER symptoms,
    ADD COLUMN exam_notes TEXT NULL AFTER diagnosis_icd10,
    ADD COLUMN diagnosis_details TEXT NULL AFTER exam_notes,
    ADD COLUMN doctor_advice TEXT NULL AFTER diagnosis_details;

UPDATE medical_records
SET exam_notes = notes
WHERE exam_notes IS NULL AND notes IS NOT NULL;

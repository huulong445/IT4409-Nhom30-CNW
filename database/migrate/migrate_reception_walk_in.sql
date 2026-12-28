ALTER TABLE patients
    ADD COLUMN phone VARCHAR(20) NULL AFTER identity_card,
    ADD INDEX idx_patients_phone (phone);

ALTER TABLE appointments
    ADD COLUMN queue_number INT NULL AFTER status,
    ADD COLUMN visit_type ENUM('BOOKED', 'WALK_IN', 'FOLLOW_UP')
        NOT NULL DEFAULT 'BOOKED' AFTER queue_number,
    ADD COLUMN reason TEXT NULL AFTER visit_type,
    ADD COLUMN receptionist_id INT NULL AFTER reason,
    ADD COLUMN check_in_at DATETIME NULL AFTER receptionist_id,
    MODIFY COLUMN status ENUM(
        'PENDING', 'WAITING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'
    ) NOT NULL DEFAULT 'PENDING',
    ADD CONSTRAINT fk_appointments_receptionist
        FOREIGN KEY (receptionist_id) REFERENCES staff(staff_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT uq_appointments_doctor_queue
        UNIQUE (doctor_id, appointment_date, queue_number);

CREATE INDEX idx_appointments_queue
    ON appointments(doctor_id, appointment_date, status, queue_number);

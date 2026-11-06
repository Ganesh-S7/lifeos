-- Append the new value without changing existing enum ordinals, defaults or nullability.
-- MySQL stores enums per column: application status and both history columns must agree.
ALTER TABLE `career_applications`
    MODIFY `status` ENUM('INTERESTED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'NO_RESPONSE') NOT NULL DEFAULT 'INTERESTED';

ALTER TABLE `career_application_status_history`
    MODIFY `fromStatus` ENUM('INTERESTED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'NO_RESPONSE') NULL,
    MODIFY `toStatus` ENUM('INTERESTED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'NO_RESPONSE') NOT NULL;

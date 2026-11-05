-- CreateTable
CREATE TABLE `career_applications` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `company` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `status` ENUM('INTERESTED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN') NOT NULL DEFAULT 'INTERESTED',
    `statusVersion` INTEGER NOT NULL DEFAULT 0,
    `location` VARCHAR(191) NULL,
    `jobDescription` TEXT NULL,
    `jobUrl` TEXT NULL,
    `employmentType` VARCHAR(191) NULL,
    `workMode` VARCHAR(191) NULL,
    `applicationSource` VARCHAR(191) NULL,
    `appliedOn` DATE NULL,
    `expectedSalaryMin` DECIMAL(18, 2) NULL,
    `expectedSalaryMax` DECIMAL(18, 2) NULL,
    `salaryCurrency` CHAR(3) NULL,
    `resumeLabel` VARCHAR(191) NULL,
    `recruiterName` VARCHAR(191) NULL,
    `recruiterEmail` VARCHAR(254) NULL,
    `recruiterPhone` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `nextFollowUpOn` DATE NULL,
    `followUpNote` TEXT NULL,
    `archivedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `career_applications_userId_archivedAt_updatedAt_id_idx`(`userId`, `archivedAt`, `updatedAt`, `id`),
    INDEX `career_applications_userId_archivedAt_status_updatedAt_id_idx`(`userId`, `archivedAt`, `status`, `updatedAt`, `id`),
    INDEX `career_applications_userId_archivedAt_nextFollowUpOn_idx`(`userId`, `archivedAt`, `nextFollowUpOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `career_interviews` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `roundNumber` INTEGER NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `interviewType` ENUM('TECHNICAL', 'HR', 'MANAGERIAL', 'SCREENING', 'ASSIGNMENT', 'OTHER') NOT NULL,
    `scheduledAt` DATETIME(3) NULL,
    `timeZone` VARCHAR(191) NULL,
    `interviewerName` VARCHAR(191) NULL,
    `meetingUrl` TEXT NULL,
    `status` ENUM('PLANNED', 'SCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PLANNED',
    `preparationNotes` TEXT NULL,
    `questionsAsked` TEXT NULL,
    `feedback` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `career_interviews_applicationId_scheduledAt_idx`(`applicationId`, `scheduledAt`),
    UNIQUE INDEX `career_interviews_applicationId_roundNumber_key`(`applicationId`, `roundNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `career_application_status_history` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `fromStatus` ENUM('INTERESTED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN') NULL,
    `toStatus` ENUM('INTERESTED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN') NOT NULL,
    `changedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `career_application_status_history_applicationId_changedAt_id_idx`(`applicationId`, `changedAt`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `career_applications` ADD CONSTRAINT `career_applications_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `career_interviews` ADD CONSTRAINT `career_interviews_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `career_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `career_application_status_history` ADD CONSTRAINT `career_application_status_history_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `career_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


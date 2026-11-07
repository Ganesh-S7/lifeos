-- CreateTable
CREATE TABLE `goals` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `trackingType` ENUM('OUTCOME', 'MEASURABLE', 'MILESTONE') NOT NULL,
    `category` ENUM('CAREER', 'FINANCE', 'HEALTH', 'HOME', 'LEARNING', 'PERSONAL', 'OTHER') NULL,
    `description` TEXT NULL,
    `targetDate` DATE NULL,
    `status` ENUM('NOT_STARTED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'NOT_STARTED',
    `currentValue` DECIMAL(18, 2) NULL,
    `targetValue` DECIMAL(18, 2) NULL,
    `unit` VARCHAR(191) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `goals_userId_status_updatedAt_id_idx`(`userId`, `status`, `updatedAt`, `id`),
    INDEX `goals_userId_targetDate_id_idx`(`userId`, `targetDate`, `id`),
    INDEX `goals_userId_createdAt_id_idx`(`userId`, `createdAt`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `goal_milestones` (
    `id` VARCHAR(191) NOT NULL,
    `goalId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `isCompleted` BOOLEAN NOT NULL DEFAULT false,
    `position` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `goal_milestones_goalId_position_id_idx`(`goalId`, `position`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `habits` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `goalId` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `category` ENUM('CAREER', 'FINANCE', 'HEALTH', 'HOME', 'LEARNING', 'PERSONAL', 'OTHER') NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `habits_userId_updatedAt_id_idx`(`userId`, `updatedAt`, `id`),
    INDEX `habits_goalId_idx`(`goalId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `habit_periods` (
    `id` VARCHAR(191) NOT NULL,
    `habitId` VARCHAR(191) NOT NULL,
    `effectiveFrom` DATE NOT NULL,
    `effectiveTo` DATE NULL,
    `lifecycleState` ENUM('ACTIVE', 'PAUSED', 'ARCHIVED') NOT NULL,
    `frequencyType` ENUM('DAILY', 'SELECTED_DAYS', 'WEEKLY_TARGET') NOT NULL,
    `selectedWeekdays` INTEGER NOT NULL DEFAULT 0,
    `weeklyTarget` INTEGER NULL,
    `restoreState` ENUM('ACTIVE', 'PAUSED') NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `habit_periods_habitId_effectiveFrom_effectiveTo_idx`(`habitId`, `effectiveFrom`, `effectiveTo`),
    INDEX `habit_periods_lifecycleState_effectiveFrom_effectiveTo_habit_idx`(`lifecycleState`, `effectiveFrom`, `effectiveTo`, `habitId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `habit_completions` (
    `id` VARCHAR(191) NOT NULL,
    `habitId` VARCHAR(191) NOT NULL,
    `completedOn` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `habit_completions_habitId_completedOn_key`(`habitId`, `completedOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `goals` ADD CONSTRAINT `goals_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goal_milestones` ADD CONSTRAINT `goal_milestones_goalId_fkey` FOREIGN KEY (`goalId`) REFERENCES `goals`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `habits` ADD CONSTRAINT `habits_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `habits` ADD CONSTRAINT `habits_goalId_fkey` FOREIGN KEY (`goalId`) REFERENCES `goals`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `habit_periods` ADD CONSTRAINT `habit_periods_habitId_fkey` FOREIGN KEY (`habitId`) REFERENCES `habits`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `habit_completions` ADD CONSTRAINT `habit_completions_habitId_fkey` FOREIGN KEY (`habitId`) REFERENCES `habits`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Domain integrity for the newly created tables only.
ALTER TABLE `goals` ADD CONSTRAINT `goals_version_check` CHECK (`version` >= 0),
    ADD CONSTRAINT `goals_measurement_check` CHECK (
        (`trackingType` = 'MEASURABLE' AND `currentValue` IS NOT NULL AND `currentValue` >= 0 AND `targetValue` IS NOT NULL AND `targetValue` > 0 AND `unit` IS NOT NULL AND CHAR_LENGTH(TRIM(`unit`)) > 0)
        OR (`trackingType` IN ('OUTCOME', 'MILESTONE') AND `currentValue` IS NULL AND `targetValue` IS NULL AND `unit` IS NULL)
    );
ALTER TABLE `goal_milestones` ADD CONSTRAINT `goal_milestones_position_check` CHECK (`position` >= 0);
ALTER TABLE `habits` ADD CONSTRAINT `habits_version_check` CHECK (`version` >= 0);
ALTER TABLE `habit_periods` ADD CONSTRAINT `habit_periods_dates_check` CHECK (`effectiveTo` IS NULL OR `effectiveTo` >= `effectiveFrom`),
    ADD CONSTRAINT `habit_periods_schedule_check` CHECK (
        (`frequencyType` = 'DAILY' AND `selectedWeekdays` = 0 AND `weeklyTarget` IS NULL)
        OR (`frequencyType` = 'SELECTED_DAYS' AND `selectedWeekdays` BETWEEN 1 AND 127 AND `weeklyTarget` IS NULL)
        OR (`frequencyType` = 'WEEKLY_TARGET' AND `selectedWeekdays` = 0 AND `weeklyTarget` IS NOT NULL AND `weeklyTarget` BETWEEN 1 AND 7)
    ),
    ADD CONSTRAINT `habit_periods_restore_check` CHECK (
        (`lifecycleState` = 'ARCHIVED' AND `restoreState` IS NOT NULL)
        OR (`lifecycleState` IN ('ACTIVE', 'PAUSED') AND `restoreState` IS NULL)
    );

-- Tracking-type immutability is enforced by the strict update contract.
-- No trigger: the restricted local account must not need elevated binlog privileges.

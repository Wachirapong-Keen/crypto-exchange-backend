-- AlterTable
ALTER TABLE `wallet` ADD COLUMN `locked_balance` DECIMAL(20, 8) NOT NULL DEFAULT 0;

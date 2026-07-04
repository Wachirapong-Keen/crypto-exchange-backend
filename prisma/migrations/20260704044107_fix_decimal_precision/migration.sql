/*
  Warnings:

  - You are about to alter the column `price` on the `order` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(18,2)`.
  - You are about to alter the column `amount` on the `order` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(20,8)`.
  - You are about to alter the column `remaining_amount` on the `order` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(20,8)`.
  - You are about to alter the column `price` on the `trade` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(18,2)`.
  - You are about to alter the column `amount` on the `trade` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(20,8)`.
  - You are about to alter the column `amount` on the `transaction` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(20,8)`.
  - You are about to alter the column `balance` on the `wallet` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `Decimal(20,8)`.

*/
-- AlterTable
ALTER TABLE `order` MODIFY `price` DECIMAL(18, 2) NOT NULL,
    MODIFY `amount` DECIMAL(20, 8) NOT NULL,
    MODIFY `remaining_amount` DECIMAL(20, 8) NOT NULL;

-- AlterTable
ALTER TABLE `trade` MODIFY `price` DECIMAL(18, 2) NOT NULL,
    MODIFY `amount` DECIMAL(20, 8) NOT NULL;

-- AlterTable
ALTER TABLE `transaction` MODIFY `amount` DECIMAL(20, 8) NOT NULL;

-- AlterTable
ALTER TABLE `wallet` MODIFY `balance` DECIMAL(20, 8) NOT NULL;

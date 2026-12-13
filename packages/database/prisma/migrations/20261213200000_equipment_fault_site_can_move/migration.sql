-- A fault must stay on the same site as its equipment.
-- Moving equipment updates both rows in one transaction, so this check waits until the transaction commits.

ALTER TABLE public."EquipmentFault"
  ALTER CONSTRAINT "EquipmentFault_equipmentId_siteId_fkey" DEFERRABLE INITIALLY IMMEDIATE;
